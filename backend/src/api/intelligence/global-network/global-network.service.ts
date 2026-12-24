import * as crypto from 'crypto';
import * as dns from 'dns';
import * as net from 'net';
import config from '../../../config';
import logger from '../../../logger';
import bitcoinClient from '../../bitcoin/bitcoin-client';
import { IdentityError, isPrivateAddress, resolvePublicAddress } from '../identity/developer-identity';
import {
  GlobalNetworkSensor,
  GlobalNetworkCrawlEpoch,
  GlobalNetworkObservation,
  GlobalNetworkDnsSeed,
  GlobalNetworkSelfCheckRequest,
  GlobalNetworkSelfCheckResult,
  GlobalNetworkSnapshot,
  GlobalNetworkOverview,
  GlobalNetworkOwnedContext,
  GlobalNetworkNodesReport,
  GlobalNetworkSensorsReport,
  GlobalNetworkDnsReport,
  GlobalNetworkSnapshotsReport,
} from './global-network.models';

/**
 * The network as seen from this deployment's own node.
 *
 * The revision this replaces described a global crawl that never ran:
 * 18,450 discovered nodes, four sample peers with invented latencies, ASNs
 * and countries, DNS seed statistics nobody queried, and a self-check that
 * reported every endpoint reachable with a BIP324 handshake in 38 ms.
 *
 * What exists here is one sensor, the owned Bitcoin Core node: its peers
 * from getpeerinfo, its capabilities from getnetworkinfo, DNS seeds resolved
 * on request, and a self-check that opens a real TCP connection. Geography
 * and ASN need a data source this deployment does not have and are reported
 * as absent, not guessed.
 */

export class GlobalNetworkUnavailableError extends Error {
  constructor(public readonly code: string, message: string, public readonly status = 503) { super(message); }
}

export interface PeerInfo {
  id: number;
  addr: string;
  network?: string;
  services: string;
  servicesnames?: string[];
  relaytxes?: boolean;
  subver: string;
  startingheight: number;
  pingtime?: number;
  transport_protocol_type?: string;
  inbound?: boolean;
  version?: number;
  conntime?: number;
}

export interface NetworkInfo {
  version: number;
  protocolversion?: number;
  relayfee?: number;
  subversion: string;
  localservices: string;
  localservicesnames?: string[];
  connections: number;
  connections_in?: number;
  connections_out?: number;
  networks: { name: string; reachable: boolean }[];
}

/** Why there is no peer list: the node keeps it private, or it did not answer. */
export type MissingPeers = 'not-shared' | 'unavailable';
export type NodeReader = () => Promise<{ peers: PeerInfo[] | null; missingPeers?: MissingPeers; info: NetworkInfo; genesisHash?: string }>;
interface OwnedNodeCapture { at: number; peers: PeerInfo[] | null; missingPeers?: MissingPeers; info: NetworkInfo; genesisHash?: string }
export type SeedResolver = (hostname: string) => Promise<string[]>;
export type TcpProber = (address: string, port: number, timeoutMs: number) => Promise<{ reachable: boolean; latency_ms: number | null; error: string | null }>;

/** DNS seeds from Bitcoin Core chainparams for the configured network. */
export const DNS_SEEDS: Record<string, { hostname: string; maintainer: string }[]> = {
  mainnet: [
    { hostname: 'seed.bitcoin.sipa.be', maintainer: 'Pieter Wuille' }, { hostname: 'dnsseed.bluematt.me', maintainer: 'Matt Corallo' },
    { hostname: 'dnsseed.bitcoin.dashjr-list-of-p2p-nodes.us', maintainer: 'Luke Dashjr' }, { hostname: 'seed.bitcoin.jonasschnelli.ch', maintainer: 'Jonas Schnelli' },
    { hostname: 'seed.btc.petertodd.net', maintainer: 'Peter Todd' }, { hostname: 'seed.bitcoin.sprovoost.nl', maintainer: 'Sjors Provoost' },
    { hostname: 'dnsseed.emzy.de', maintainer: 'Stephan Oeste' }, { hostname: 'seed.bitcoin.wiz.biz', maintainer: 'Jason Maurice' },
    { hostname: 'seed.mainnet.achownodes.xyz', maintainer: 'Ava Chow' },
  ],
  testnet: [
    { hostname: 'testnet-seed.bitcoin.jonasschnelli.ch', maintainer: 'Jonas Schnelli' }, { hostname: 'seed.tbtc.petertodd.net', maintainer: 'Peter Todd' },
    { hostname: 'seed.testnet.bitcoin.sprovoost.nl', maintainer: 'Sjors Provoost' }, { hostname: 'testnet-seed.bluematt.me', maintainer: 'Matt Corallo' },
    { hostname: 'seed.testnet.achownodes.xyz', maintainer: 'Ava Chow' },
  ],
  testnet4: [{ hostname: 'seed.testnet4.bitcoin.sprovoost.nl', maintainer: 'Sjors Provoost' }, { hostname: 'seed.testnet4.wiz.biz', maintainer: 'Jason Maurice' }],
  signet: [{ hostname: 'seed.signet.bitcoin.sprovoost.nl', maintainer: 'Sjors Provoost' }, { hostname: 'seed.signet.achownodes.xyz', maintainer: 'Ava Chow' }],
};

const NODE_CACHE_MS = 30_000;
const SEED_CACHE_MS = 10 * 60_000;
const SELF_CHECK_TIMEOUT_MS = 5_000;

/** @asyncUnsafe The service turns a rejection into an unavailable state. */
const defaultNodeReader: NodeReader = async () => {
  let missingPeers: MissingPeers | undefined;
  const [peers, info, genesisHash] = await Promise.all([
    (bitcoinClient.getPeerInfo() as Promise<PeerInfo[]>).catch((error: { code?: unknown; message?: unknown }) => {
      // The node's RPC relay refuses the calls it does not allow with a 403; Core says -32601 for one it does not know.
      missingPeers = error?.code === -32601 || (error?.code === 'ERPC_HTTP' && error?.message === 'RPC response status 403') ? 'not-shared' : 'unavailable';
      return null;
    }),
    bitcoinClient.getNetworkInfo() as Promise<NetworkInfo>, bitcoinClient.getBlockHash(0) as Promise<string>,
  ]);
  return { peers, ...(missingPeers ? { missingPeers } : {}), info, genesisHash };
};

/** @asyncUnsafe The service records a rejection on the seed entry. */
export const defaultSeedResolver: SeedResolver = async hostname => {
  const results = await Promise.allSettled([dns.promises.resolve4(hostname), dns.promises.resolve6(hostname)]);
  if (results.some(result => result.status === 'rejected' && !['ENODATA','ENOTFOUND'].includes((result.reason as NodeJS.ErrnoException)?.code ?? ''))) throw new Error('DNS observation unavailable.');
  return results.flatMap(result => result.status === 'fulfilled' ? result.value : []);
};

const defaultTcpProber: TcpProber = (address, port, timeoutMs) => new Promise(resolve => {
  const started = Date.now();
  const socket = net.connect({ host: address, port, timeout: timeoutMs });
  let settled = false;
  const finish = (result: { reachable: boolean; latency_ms: number | null; error: string | null }): void => { if (!settled) { settled = true; socket.destroy(); resolve(result); } };
  socket.on('connect', () => finish({ reachable: true, latency_ms: Date.now() - started, error: null }));
  socket.on('timeout', () => finish({ reachable: false, latency_ms: null, error: 'timeout' }));
  socket.on('error', error => finish({ reachable: false, latency_ms: null, error: (error as NodeJS.ErrnoException).code ?? error.message }));
});

function splitAddress(addr: string): { host: string; port: number } {
  const match = addr.match(/^\[?([^\]]+?)\]?:(\d+)$/);
  if (!match) { return { host: addr, port: 0 }; }
  return { host: match[1], port: Number(match[2]) };
}

export class GlobalNetworkService {
  private static instance: GlobalNetworkService;
  private cache: OwnedNodeCapture | null = null;
  private nodeFlight: Promise<OwnedNodeCapture> | null = null;
  private nodeGeneration = 0;
  private seedCache = new Map<string, { at: number; addresses: string[]; error: string | null }>();
  private snapshots: GlobalNetworkSnapshot[] = [];
  private snapshotTimer: NodeJS.Timeout | null = null;

  public nodeReader: NodeReader = defaultNodeReader;
  public seedResolver: SeedResolver = defaultSeedResolver;
  public tcpProber: TcpProber = defaultTcpProber;

  private constructor() {}

  public static getInstance(): GlobalNetworkService {
    if (!GlobalNetworkService.instance) {
      GlobalNetworkService.instance = new GlobalNetworkService();
    }
    return GlobalNetworkService.instance;
  }

  /** Test seam. */
  public resetForTests(): void {
    this.cache = null;
    this.nodeFlight = null; this.nodeGeneration++;
    this.seedCache.clear();
    this.snapshots = [];
  }

  /** @asyncUnsafe Callers turn a rejection into an exact HTTP answer. */
  private async node(now = Date.now()): Promise<OwnedNodeCapture> {
    if (this.cache && now >= this.cache.at && now - this.cache.at < NODE_CACHE_MS) return this.cache;
    if (this.nodeFlight) return this.waitNode(this.nodeFlight);
    const generation = this.nodeGeneration;
    const pending = (async () => {
      try {
        const fresh = await this.nodeReader();
        if ((fresh.peers !== null && (!Array.isArray(fresh.peers) || fresh.peers.length > 10000)) || !fresh.info || !Array.isArray(fresh.info.networks)) throw new Error('Invalid owned node snapshot.');
        const captured = { ...fresh, at: now };
        if (generation === this.nodeGeneration) this.cache = captured;
        return captured;
      } catch (error) {
        throw new GlobalNetworkUnavailableError('node-unreachable', 'The owned node did not provide a complete network observation.');
      }
    })();
    this.nodeFlight = pending;
    const settled = () => { if (this.nodeFlight === pending) this.nodeFlight = null; };
    pending.then(settled, settled);
    return this.waitNode(pending);
  }

  private async waitNode<T>(pending: Promise<T>): Promise<T> {
    let timer: NodeJS.Timeout | undefined;
    try { return await Promise.race([pending, new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new GlobalNetworkUnavailableError('node-timeout', 'Owned Core observation exceeded 10 seconds.')), 10000); })]); }
    finally { if (timer) clearTimeout(timer); }
  }

  /** Shared owned Core observation; never relabel a different chain as this network.  @asyncUnsafe rejections propagate to the caller, which handles them. */
  public async getOwnedNodeSnapshot(now = Date.now()) {
    const { peers, ...snapshot } = await this.getOwnedNodeObservation(now);
    if (!peers) throw new GlobalNetworkUnavailableError('node-unreachable', 'The owned node did not provide a complete network observation.');
    return { ...snapshot, peers };
  }

  /** The same observation for readers that can say what is missing: `peers` is null when the node keeps its list private or did not answer for it.  @asyncUnsafe rejections propagate to the caller, which handles them. */
  public async getOwnedNodeObservation(now = Date.now()) {
    const configured = config.MEMPOOL.NETWORK;
    const snapshot = await this.node(now);
    if (config.MEMPOOL.NETWORK !== configured) throw new GlobalNetworkUnavailableError('configured-network-changed', 'Configured owned-node selection changed during acquisition.');
    const genesis: Record<string,string> = {
      mainnet: '000000000019d6689c085ae165831e934ff763ae46a2a6c172b3f1b60a8ce26f',
      signet: '00000008819873e925422c1ff0f99f7cc9bbb232af63a077a480a3633bee1ef6',
      testnet: '000000000933ea01ad0ee984209779baaec3ced90fa3f408719526f8d77f4943',
      testnet4: '00000000da84f2bafbbc53dee25a72ae507ff4914b867c565be350b0da8bf043',
      regtest: '0f9188f13cb7b2c71f2a335e3a4fc328bf5beb436012afca590b1a11466e2206',
    };
    if (!snapshot.genesisHash || snapshot.genesisHash !== genesis[configured]) throw new GlobalNetworkUnavailableError('node-network-mismatch', 'The owned Core genesis does not match the configured network.');
    const observed = snapshot.at;
    return { ...snapshot, genesisHash: snapshot.genesisHash, network: configured, observed_at_utc: new Date(observed).toISOString(), age_ms: Math.max(0, now-observed), freshness_limit_ms: NODE_CACHE_MS };
  }

  private ownedContext(snapshot: Awaited<ReturnType<GlobalNetworkService['getOwnedNodeSnapshot']>>): GlobalNetworkOwnedContext {
    return {
      chain_network: snapshot.network, genesis_hash: snapshot.genesisHash,
      observed_at_utc: snapshot.observed_at_utc, age_ms: snapshot.age_ms,
      freshness_limit_ms: snapshot.freshness_limit_ms,
      scope: 'Peers and capabilities observed by the owned node at the reported genesis; not a global crawl or independent operator attestation.',
    };
  }

  private observation(peer: PeerInfo, epochId: string, at: number): GlobalNetworkObservation {
    const { host, port } = splitAddress(peer.addr);
    return {
      id: `peer-${peer.id}`, epoch_id: epochId, endpoint_id: peer.addr, ip_or_onion: host, port,
      services: /^[0-9a-f]{1,16}$/i.test(peer.services) && Number.isSafeInteger(Number.parseInt(peer.services,16)) ? Number.parseInt(peer.services,16) : null, services_hex: /^[0-9a-f]{1,16}$/i.test(peer.services) ? peer.services.toLowerCase().padStart(16,'0') : null, user_agent: peer.subver, start_height: peer.startingheight,
      relay: typeof peer.relaytxes === 'boolean' ? peer.relaytxes : null, transport_v2: peer.transport_protocol_type === 'v2' ? true : peer.transport_protocol_type === 'v1' ? false : null, addrv2: null,
      latency_ms: typeof peer.pingtime === 'number' && Number.isFinite(peer.pingtime) && peer.pingtime >= 0 ? Math.round(peer.pingtime * 1000) : null, country_code: undefined, asn: undefined,
      observed_at: new Date(at).toISOString(), inbound: typeof peer.inbound === 'boolean' ? peer.inbound : null, network: peer.network ?? 'unknown',
    };
  }

  private epoch(peers: PeerInfo[], at: number, network = config.MEMPOOL.NETWORK): GlobalNetworkCrawlEpoch {
    return {
      epoch_id: `peers-${network}-${Math.floor(at / NODE_CACHE_MS)}`, network, started_at: new Date(at).toISOString(), completed_at: new Date(at).toISOString(),
      discovered_nodes: peers.length, reachable_nodes: peers.length, v2_nodes: peers.filter(peer => peer.transport_protocol_type === 'v2').length, status: 'completed',
      scope: 'peers connected to the owned node; not a network crawl',
    };
  }

  /** @asyncUnsafe Callers turn a rejection into an exact HTTP answer. */
  public async getOverview(now = Date.now()): Promise<GlobalNetworkOverview> {
    const snapshot = await this.getOwnedNodeSnapshot(now);
    const { peers, info } = snapshot;
    const agents = new Map<string, number>();
    const transports = new Map<string, number>();
    for (const peer of peers) {
      agents.set(peer.subver, (agents.get(peer.subver) ?? 0) + 1);
      const transport = peer.transport_protocol_type === 'v1' || peer.transport_protocol_type === 'v2' ? peer.transport_protocol_type : 'unknown';
      transports.set(transport, (transports.get(transport) ?? 0) + 1);
    }
    const total = peers.length;
    const pct = (part: number): number => total > 0 ? Math.round((part / total) * 10000) / 100 : 0;
    return {
      active_epoch: this.epoch(peers, Date.parse(snapshot.observed_at_utc), snapshot.network),
      sensors_count: 1,
      total_reachable_nodes: total,
      bip324_v2_adoption_percentage: total && peers.every(peer => ['v1','v2'].includes(peer.transport_protocol_type ?? '')) ? pct(peers.filter(peer => peer.transport_protocol_type === 'v2').length) : null,
      addrv2_adoption_percentage: null,
      top_user_agents: [...agents.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([agent, count]) => ({ agent, count, percentage: pct(count) })),
      geographic_distribution: [],
      geo_source: null,
      transport_breakdown: [...transports.entries()].map(([transport, count]) => ({ transport, count })),
      node: { version: info.version, subversion: info.subversion, connections: info.connections, connections_in: info.connections_in ?? null, connections_out: info.connections_out ?? null, reachable_networks: info.networks.filter(n => n.reachable).map(n => n.name) },
      last_updated: snapshot.observed_at_utc,
    };
  }

  /** @asyncUnsafe Callers turn a rejection into an exact HTTP answer. */
  public async getNodes(limit = 50, offset = 0, now = Date.now()): Promise<GlobalNetworkNodesReport> {
    const snapshot = await this.getOwnedNodeSnapshot(now);
    const { peers } = snapshot;
    const at = Date.parse(snapshot.observed_at_utc);
    const epochId = this.epoch(peers, at, snapshot.network).epoch_id;
    const bounded = Math.max(1, Math.min(500, limit));
    const start = Math.max(0, offset);
    return { nodes: peers.slice(start, start + bounded).map(peer => this.observation(peer, epochId, at)), total: peers.length, ...this.ownedContext(snapshot) };
  }

  /** @asyncUnsafe Callers turn a rejection into an exact HTTP answer. */
  public async getNodeByEndpoint(endpointId: string, now = Date.now()): Promise<(GlobalNetworkObservation & GlobalNetworkOwnedContext) | null> {
    const snapshot = await this.getOwnedNodeSnapshot(now);
    const { peers } = snapshot;
    const peer = peers.find(entry => entry.addr === endpointId);
    const at = Date.parse(snapshot.observed_at_utc);
    return peer ? { ...this.observation(peer, this.epoch(peers, at, snapshot.network).epoch_id, at), ...this.ownedContext(snapshot) } : null;
  }

  /** @asyncUnsafe Callers turn a rejection into an exact HTTP answer. */
  public async getDnsSeeds(now = Date.now()): Promise<GlobalNetworkDnsSeed[]> {
    const seeds = DNS_SEEDS[config.MEMPOOL.NETWORK] ?? [];
    const results: GlobalNetworkDnsSeed[] = [];
    for (const seed of seeds) {
      let entry = this.seedCache.get(seed.hostname);
      if (!entry || now - entry.at >= SEED_CACHE_MS) {
        try {
          entry = { at: now, addresses: await this.seedResolver(seed.hostname), error: null };
        } catch (error) {
          entry = { at: now, addresses: [], error: 'DNS observation unavailable.' };
        }
        this.seedCache.set(seed.hostname, entry);
      }
      results.push({
        seed_id: `seed-${seed.hostname}`, hostname: seed.hostname, maintainer: seed.maintainer, active: entry.error ? null : entry.addresses.length > 0,
        last_query_at: new Date(entry.at).toISOString(), discovered_addrs_count: entry.error ? null : entry.addresses.length,
        // Reachability of discovered addresses is not probed; that is a crawl this deployment does not run.
        reachable_ratio: null, error: entry.error,
      });
    }
    return results;
  }

  /** @asyncUnsafe The configured seed selection is not a native chain observation. */
  public async getDnsSeedsReport(now = Date.now()): Promise<GlobalNetworkDnsReport> {
    const configured = config.MEMPOOL.NETWORK;
    const seeds = await this.getDnsSeeds(now);
    if (config.MEMPOOL.NETWORK !== configured) throw new GlobalNetworkUnavailableError('configured-network-changed', 'Configured DNS seed selection changed during acquisition.');
    return { seeds, total: seeds.length, configured_network: configured, scope: 'Configured DNS seed selection; DNS answers do not attest the native chain or address reachability.' };
  }

  /** @asyncUnsafe A snapshot of the peer set, taken on the snapshot schedule. */
  public async takeSnapshot(blockHeight: number, now = Date.now()): Promise<GlobalNetworkSnapshot> {
    const observed = await this.getOwnedNodeSnapshot(now);
    const { peers } = observed;
    const clients = new Map<string, number>();
    for (const peer of peers) { clients.set(peer.subver, (clients.get(peer.subver) ?? 0) + 1); }
    const snapshot: GlobalNetworkSnapshot = {
      snapshot_id: `snap-${observed.network}-${now}`, network: observed.network, block_height: blockHeight, timestamp_utc: observed.observed_at_utc,
      total_nodes: peers.length, v2_percentage: peers.length && peers.every(peer => ['v1','v2'].includes(peer.transport_protocol_type ?? '')) ? Math.round((peers.filter(peer => peer.transport_protocol_type === 'v2').length / peers.length) * 10000) / 100 : null,
      top_asns: [], top_clients: [...clients.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([client, count]) => ({ client, count })), geo_distribution: [],
      scope: 'peers connected to the owned node',
    };
    this.snapshots.unshift(snapshot);
    if (this.snapshots.length > 288) { this.snapshots.pop(); }
    return snapshot;
  }

  public startSnapshots(intervalMs = 10 * 60_000, height: () => number): void {
    if (this.snapshotTimer) { return; }
    this.snapshotTimer = setInterval(() => { this.takeSnapshot(height()).catch(error => logger.debug(`peer snapshot failed: ${error instanceof Error ? error.message : error}`)); }, intervalMs);
    this.snapshotTimer.unref?.();
  }

  public getSnapshots(): GlobalNetworkSnapshot[] {
    return this.snapshots;
  }

  public getSnapshotsReport(): GlobalNetworkSnapshotsReport {
    const snapshots = this.getSnapshots();
    return { snapshots, total: snapshots.length, configured_network: config.MEMPOOL.NETWORK, scope: 'Retained owned-node peer snapshots; each record carries its captured network and scope. No new native observation is acquired by this read.' };
  }

  /** @asyncUnsafe Callers turn a rejection into an exact HTTP answer. */
  public async getSensors(now = Date.now()): Promise<GlobalNetworkSensor[]> {
    return (await this.getSensorsReport(now)).sensors;
  }

  /** @asyncUnsafe Metadata and sensors come from one owned-node snapshot. */
  public async getSensorsReport(now = Date.now()): Promise<GlobalNetworkSensorsReport> {
    const snapshot = await this.getOwnedNodeSnapshot(now);
    const { peers, info } = snapshot;
    const sensors: GlobalNetworkSensor[] = [{
      sensor_id: 'sensor-owned-node', region: 'Universe infrastructure', asn: undefined, software_version: info.subversion,
      status: 'active', v1_supported: peers.some(peer => peer.transport_protocol_type === 'v1') ? true : null, v2_bip324_supported: peers.some(peer => peer.transport_protocol_type === 'v2') ? true : null, addrv2_bip155_supported: null,
      last_probe_utc: snapshot.observed_at_utc, reachable_networks: info.networks.filter(n => n.reachable).map(n => n.name),
    }];
    return { sensors, total: sensors.length, ...this.ownedContext(snapshot) };
  }

  public validateSelfCheckEndpoint(endpointAddress: string, port: number): { valid: boolean; error?: string } {
    if (!endpointAddress || typeof endpointAddress !== 'string' || endpointAddress.length > 253) {
      return { valid: false, error: 'Endpoint address is required.' };
    }
    if (!port || isNaN(port) || port < 1 || port > 65535) {
      return { valid: false, error: 'Port must be between 1 and 65535.' };
    }
    const trimmed = endpointAddress.trim().toLowerCase().replace(/^\[|\]$/g, '');
    if (trimmed === 'localhost' || trimmed.endsWith('.internal') || trimmed.endsWith('.local') || trimmed.endsWith('.localhost') || (net.isIP(trimmed) !== 0 && isPrivateAddress(trimmed))) {
      return { valid: false, error: 'Access to private, link-local, or loopback networks is prohibited.' };
    }
    if (!/^[a-z0-9.:-]+$/.test(trimmed)) {
      return { valid: false, error: 'Endpoint address must be a hostname or IP address.' };
    }
    return { valid: true };
  }

  /** @asyncUnsafe Opens one TCP connection from this deployment; nothing more is claimed. */
  public async performSelfCheck(req: GlobalNetworkSelfCheckRequest, now = Date.now()): Promise<GlobalNetworkSelfCheckResult> {
    const validation = this.validateSelfCheckEndpoint(req.endpoint_address, req.port);
    if (!validation.valid) {
      throw new Error(validation.error || 'Invalid self check endpoint.');
    }
    const host = req.endpoint_address.trim().replace(/^\[|\]$/g, '');
    let pinned: { address: string; family: 4 | 6 };
    try {
      pinned = await resolvePublicAddress(new URL(`https://${net.isIP(host) === 6 ? `[${host}]` : host}/`));
    } catch (error) {
      throw new Error(error instanceof IdentityError ? error.message : 'Endpoint does not resolve to a public address.');
    }
    const probe = await this.tcpProber(pinned.address, req.port, SELF_CHECK_TIMEOUT_MS);
    return {
      check_id: 'chk-' + crypto.randomBytes(4).toString('hex'), endpoint_address: req.endpoint_address, port: req.port, resolved_address: pinned.address,
      probed_from_region: 'Universe infrastructure', reachable: probe.reachable, latency_ms: probe.latency_ms,
      // A TCP connect proves a listener; the Bitcoin handshake is not attempted here.
      bip324_handshake: null, user_agent: undefined, services: undefined, error: probe.error, probed_at: new Date(now).toISOString(),
    };
  }
}

export const globalNetworkService = GlobalNetworkService.getInstance();
