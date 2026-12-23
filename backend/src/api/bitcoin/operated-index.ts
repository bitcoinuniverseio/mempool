import axios from 'axios';
import http from 'http';
import { isFirstPartyEndpoint } from '../capabilities.preflight';

/** A block this backend took from the owned node earlier and still holds. */
export interface HeldBlock { height: number; id: string }

const GENESIS: Readonly<Record<string, string>> = {
  mainnet: '000000000019d6689c085ae165831e934ff763ae46a2a6c172b3f1b60a8ce26f',
  testnet: '000000000933ea01ad0ee984209779baaec3ced90fa3f408719526f8d77f4943',
  testnet4: '00000000da84f2bafbbc53dee25a72ae507ff4914b867c565be350b0da8bf043',
  // Every custom Signet has the same genesis, so without the node none can be told apart.
};
const ANCHOR_TTL_MS = 5000;
/** Two sources that contradict each other are never reported as one that is merely down or late. */
export const disagrees = (message: string): Error => Object.assign(new Error(message), { code: 'EADDRESSSOURCE' });
export const behind = (message: string): Error => Object.assign(new Error(message), { code: 'EADDRESSBEHIND' });
/** How long whole transactions are left alone after the index failed to deliver one. */
const BODY_PAUSE_MS = 10 * 60_000;
const BODY_READS = 4;

/**
 * An operated electrs read over loopback HTTP. It answers from its own store
 * while the node is unreachable, so nothing it says is taken on trust: `anchor`
 * ties its chain to the blocks this backend already holds.
 */
export class OperatedIndex<Block extends HeldBlock = HeldBlock> {
  private readonly origin: string;
  // Its own few sockets: a failing live read must not be able to use these up.
  private readonly connection = axios.create({
    httpAgent: new http.Agent({ keepAlive: true, maxSockets: 8, maxTotalSockets: 8 }),
    proxy: false, maxRedirects: 0, maxContentLength: 8 * 1024 * 1024,
    responseType: 'text', transformResponse: [], headers: { 'Cache-Control': 'no-store' },
  });
  private bodyReads = 0;
  private bodiesPausedUntil = 0;
  private bodiesFailed = false;
  private shared: { at: number; block: Promise<Block> } | null = null;

  constructor(url: string, private readonly network: string, readonly blocks: () => readonly Block[],
    readonly budgetMs = 3000, private readonly now: () => number = Date.now) {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' || !isFirstPartyEndpoint(url) || parsed.search || parsed.hash || parsed.pathname !== '/') {
      throw new Error('INDEX_HTTP_URL requires an explicit operated loopback HTTP origin');
    }
    this.origin = parsed.origin;
  }

  /** @asyncUnsafe */
  async text(path: string, signal: AbortSignal, limitMs = this.budgetMs): Promise<string> {
    const { data } = await this.connection.get<string>(this.origin + path, { signal, timeout: limitMs });
    return data.trim();
  }

  /** @asyncUnsafe */
  async json(path: string, signal: AbortSignal, limitMs = this.budgetMs): Promise<any> { return JSON.parse(await this.text(path, signal, limitMs)); }

  /**
   * Whole transactions only. An electrs in light mode stores none and asks the
   * node for each one, and while the node hangs every such request holds one of
   * its threads for as long as that takes. Ours giving up does not free it. So
   * one that never answers stops them all for a while, and then a single one
   * tries again. Reads of confirmations and heights never come through here.
   * @asyncUnsafe
   */
  async body(path: string, signal: AbortSignal): Promise<string> {
    if (this.now() < this.bodiesPausedUntil || this.bodyReads >= (this.bodiesFailed ? 1 : BODY_READS)) {
      throw new Error('The index cannot deliver whole transactions at the moment');
    }
    this.bodyReads++;
    try {
      const answer = await this.text(path, signal);
      this.bodiesFailed = false;
      return answer;
    } catch (error) {
      if (!(error as { response?: unknown } | null)?.response) {
        this.bodiesFailed = true;
        this.bodiesPausedUntil = this.now() + BODY_PAUSE_MS;
      }
      throw error;
    } finally {
      this.bodyReads--;
    }
  }

  /**
   * The newest block that both chains hold. electrs keeps one linked header
   * chain, so agreeing on this block means agreeing on every block below it.
   * Readers share one answer for a moment, bounded on its own.
   */
  anchor(): Promise<Block> {
    if (!this.shared || this.now() - this.shared.at > ANCHOR_TTL_MS) {
      const entry = { at: this.now(), block: this.readAnchor(AbortSignal.timeout(this.budgetMs)) };
      this.shared = entry;
      entry.block.catch(() => { if (this.shared === entry) { this.shared = null; } });
    }
    return this.shared.block;
  }

  /** False once either chain has moved off the block. @asyncUnsafe */
  async stillHolds(block: Block, signal: AbortSignal): Promise<boolean> {
    return this.blocks().some(held => held.height === block.height && held.id === block.id)
      && await this.text('/block-height/' + block.height, signal) === block.id;
  }

  /** @asyncUnsafe */
  private async readAnchor(signal: AbortSignal): Promise<Block> {
    const held = this.blocks(), genesis = GENESIS[this.network];
    if (!genesis || !held.length) { throw behind('No verified chain to compare the index with'); }
    const [tip, first] = await Promise.all([this.text('/blocks/tip/height', signal), this.text('/block-height/0', signal)]);
    if (!/^(0|[1-9][0-9]{0,9})$/.test(tip) || first !== genesis) { throw disagrees('The index follows another chain'); }
    const height = Math.min(Number(tip), held[held.length - 1].height);
    const block = held.find(candidate => candidate.height === height);
    if (!block) { throw behind('The index is too far behind to be compared'); }
    if (await this.text('/block-height/' + height, signal) !== block.id) { throw disagrees('The index disagrees with the owned chain'); }
    return block;
  }
}
