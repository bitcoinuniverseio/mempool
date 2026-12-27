// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { of, throwError, Subject } from 'rxjs';
import { IntelligenceApiService } from './intelligence-api.service';
import { PolicyLabComponent } from './policy-lab.component';
import { ScriptWorkbenchComponent } from './script-workbench.component';
import { VerifyProofComponent } from './verify-proof.component';
import { RelayObservatoryComponent } from './relay-observatory.component';
import { TimeMachineComponent } from './time-machine.component';
import { MiningTemplatesComponent } from './mining-templates.component';
import { UtxoIntelligenceComponent } from './utxo-intelligence.component';
import { UtxoEvidenceService } from '../utxo-set/utxo-evidence.service';
import { TransactionGraphComponent } from './transaction-graph.component';
import { IncidentCenterComponent } from './incident-center.component';
import { KnowledgeRegistryComponent } from './knowledge-registry.component';
import { DeveloperPlatformComponent } from './developer-platform.component';
import { QueryStudioComponent } from './query-studio.component';
import { WatchlistsComponent } from './watchlists.component';
import { OwnerKeyService } from './owner-key.service';
import { ProtocolExplorerComponent } from './protocol-explorer.component';

describe('Unified Intelligence Platform Frontend Services', () => {
  const recordedCalls: Array<{ method: string; url: string; body?: any }> = [];

  const mockHttp: any = {
    get: (url: string) => {
      recordedCalls.push({ method: 'GET', url });
      if (url.includes('/relay/overview')) {
        return of({ fleet_size: 1, online_sensor_regions_count: null, latency_percentiles: null, recent_propagation_sample: [] });
      }
      if (url.includes('/history/coverage')) {
        return of({ total_checkpoints: 5 });
      }
      if (url.includes('/utxo/overview')) {
        return of({ network: 'mainnet', total_utxos: 175420100, block_height: 887412, block_hash: 'ab'.repeat(32), total_amount_sats: 1, muhash: 'cd'.repeat(32), bogo_size: '90', block_time: 1791158400, observed_at_utc: '2026-10-05T00:00:00.000Z', dormant_10yr_sats: null, uneconomical_at_10_sat_vb_sats: null, last_reconciled_utc: null, reconciled: false, projection_configured: false, scope: 'Controlled owning DTO checkpoint.', source: { method: 'owned Core gettxoutsetinfo muhash via coinstatsindex', observed_at_utc: '2026-10-05T00:00:00.000Z', freshness_limit_ms: 30000 } });
      }
      if (url.includes('/watchlists')) {
        return of({ watchlists: [{ name: 'Vault', privacy_mode: 'blinded' }] });
      }
      if (url.includes('/protocols')) {
        return of({ protocols: [{ name: 'Ordinals', active: true }] });
      }
      if (url.includes('/templates/overview')) {
        return of({ sources: [{ name: 'Core GBT' }], latest_templates: [{ template_id: 't1' }, { template_id: 't2' }] });
      }
      if (url.includes('/incidents')) {
        return of({ incidents: [] });
      }
      if (url.includes('/knowledge/labels')) {
        return of({ schema: 'universe-knowledge-labels-v1', network: 'mainnet', count: 1, labels: [{
          label_id: 'controlled-pool', entity_type: 'pool', entity_id: 'controlled-pool', name: 'Controlled Pool',
          category: 'mining_pool', status: 'verified', confidence_level: 3, confidence_score: 1,
          source: 'pools_definition', evidence: [], created_at: '2026-10-04T12:00:00.000Z', updated_at: '2026-10-04T12:00:00.000Z',
        }] });
      }
      if (url.includes('/knowledge/audit-log')) {
        return of({ schema: 'universe-knowledge-audit-v1', network: 'mainnet', count: 0, audit_events: [] });
      }
      if (url.includes('/developer/keys')) {
        return of({ keys: [] });
      }
      if (url.includes('/developer/webhooks')) {
        return of({ webhooks: [] });
      }
      if (url.includes('/developer/usage')) {
        return throwError(() => ({ status: 503, error: { error: 'usage metrics unavailable' } }));
      }
      if (url.includes('/watchlists/notifications')) {
        return of({ notifications: [] });
      }
      if (url.includes('/query/schema')) {
        return of({ tables: [{ table_name: 'mempool_transactions' }] });
      }
      return of({ ok: true });
    },
    post: (url: string, body: any) => {
      recordedCalls.push({ method: 'POST', url, body });
      if (url.includes('/policy/evaluations')) {
        return of({ package_report: { overall_allowed: true } });
      }
      if (url.includes('/history/replays')) {
        return of({ target_block_height: body.block_height, state_hash: 'abc123' });
      }
      if (url.includes('/graph/queries')) {
        return of({ root_entity: body.root_entity, nodes: [], edges: [] });
      }
      if (url.includes('/workbench/script/analyze')) {
        return of({ is_standard: true });
      }
      if (url.includes('/query/execute')) {
        return of({ row_count: 10, rows: [], columns: [] });
      }
      if (url.includes('/protocols/decode')) {
        return of({ decoded: [{ protocol_name: 'Runes', operation_type: 'edicts' }] });
      }
      if (url.includes('/proofs/spv')) {
        return of({ tx_index: 2, merkle_root: 'root123', hashes: [] });
      }
      return of({ ok: true, body });
    },
  };

  const mockStateService: any = {
    isBrowser: true,
    env: {
      NGINX_PROTOCOL: 'http',
      NGINX_HOSTNAME: 'localhost',
      NGINX_PORT: 8080,
    },
  };

  // A held key makes owner-scoped calls possible; the stub never touches localStorage.
  const ownerKey = { key$:of('uip_live_' + 'a'.repeat(48)), key: 'uip_live_' + 'a'.repeat(48), headers: () => ({}), set: () => undefined, clear: () => undefined } as unknown as OwnerKeyService;
  const service = new IntelligenceApiService(mockHttp, mockStateService, ownerKey);
  const mockCdr: any = { markForCheck: () => {} };

  it('evaluates transaction packages via POST /api/v1/intelligence/policy/evaluations', () => {
    const rawTxs = ['020000000100...'];
    service.evaluatePackage$(rawTxs).subscribe((res) => {
      expect(res.package_report.overall_allowed).toBe(true);
    });

    const call = recordedCalls[recordedCalls.length - 1];
    expect(call.method).toBe('POST');
    expect(call.url).toContain('/api/v1/intelligence/policy/evaluations');
    expect(call.body.transactions).toEqual(rawTxs);
  });

  it('fetches relay overview via GET /api/v1/intelligence/relay/overview', () => {
    service.getRelayOverview$().subscribe((res) => {
      expect(res.fleet_size).toBe(1);
    });

    const call = recordedCalls[recordedCalls.length - 1];
    expect(call.method).toBe('GET');
    expect(call.url).toContain('/api/v1/intelligence/relay/overview');
  });

  it('replays mempool state via POST /api/v1/intelligence/history/replays', () => {
    service.replayHistory$(undefined, 860020).subscribe((res) => {
      expect(res.target_block_height).toBe(860020);
    });

    const call = recordedCalls[recordedCalls.length - 1];
    expect(call.method).toBe('POST');
    expect(call.url).toContain('/api/v1/intelligence/history/replays');
    expect(call.body.block_height).toBe(860020);
  });

  it('queries multi-hop transaction graph via POST /api/v1/intelligence/graph/queries', () => {
    service.queryGraph$('tx123', 2, 'both', 5000).subscribe((res) => {
      expect(res.root_entity).toBe('tx123');
    });

    const call = recordedCalls[recordedCalls.length - 1];
    expect(call.method).toBe('POST');
    expect(call.url).toContain('/api/v1/intelligence/graph/queries');
    expect(call.body.root_entity).toBe('tx123');
  });

  it('analyzes scripts via POST /api/v1/intelligence/workbench/script/analyze', () => {
    service.analyzeScript$('0014...').subscribe((res) => {
      expect(res.is_standard).toBe(true);
    });

    const call = recordedCalls[recordedCalls.length - 1];
    expect(call.method).toBe('POST');
    expect(call.url).toContain('/api/v1/intelligence/workbench/script/analyze');
  });

  it('executes sandboxed developer queries via POST /api/v1/intelligence/query/execute', () => {
    service.executeDevQuery$('SELECT * FROM mempool_transactions').subscribe((res) => {
      expect(res.row_count).toBe(10);
    });

    const call = recordedCalls[recordedCalls.length - 1];
    expect(call.method).toBe('POST');
    expect(call.url).toContain('/api/v1/intelligence/query/execute');
  });

  it('manages privacy-first watchlists via /api/v1/intelligence/watchlists', () => {
    service.getWatchlists$().subscribe((res) => {
      expect(res.watchlists.length).toBe(1);
    });

    const call = recordedCalls[recordedCalls.length - 1];
    expect(call.method).toBe('GET');
    expect(call.url).toContain('/api/v1/intelligence/watchlists');
  });

  it('decodes protocol payloads via POST /api/v1/intelligence/protocols/decode', () => {
    service.decodeProtocolPayload$('6a5d04140105e80702').subscribe((res) => {
      expect(res.decoded.length).toBe(1);
    });

    const call = recordedCalls[recordedCalls.length - 1];
    expect(call.method).toBe('POST');
    expect(call.url).toContain('/api/v1/intelligence/protocols/decode');
  });

  // Component rendering and lifecycle assertions
  describe('Component Lifecycle and State Verification', () => {
    it('PolicyLabComponent: does not evaluate transactions on ngOnInit', () => {
      const cmp = new PolicyLabComponent(service, mockCdr, mockStateService);
      cmp.ngOnInit();
      expect(cmp.evaluationResult).toBeNull();
      expect(cmp.loading).toBe(false);
      expect(cmp.rawTransactionsInput).toBe('');
    });

    it('ScriptWorkbenchComponent: does not analyze script on ngOnInit', () => {
      const cmp = new ScriptWorkbenchComponent(service, mockCdr, { ...mockStateService, networkChanged$: new Subject<string>() }, mockHttp);
      cmp.ngOnInit();
      expect(cmp.scriptResult).toBeNull();
      expect(cmp.loading).toBe(false);
      expect(cmp.scriptInput).toBe('');
      cmp.ngOnDestroy();
    });

    it('VerifyProofComponent: does not generate SPV proof on construction', () => {
      const cmp = new VerifyProofComponent(mockHttp, { ...mockStateService, networkChanged$: new Subject<string>() }, mockCdr);
      expect(cmp.spvResult).toBeNull();
      expect(cmp.loadingSpv).toBe(false);
      expect(cmp.spvTxid).toBe('');
      expect(cmp.spvBlockHash).toBe('');
      cmp.ngOnDestroy();
    });

    it('TimeMachineComponent: does not trigger replay on ngOnInit', () => {
      const cmp = new TimeMachineComponent(service, mockCdr);
      cmp.ngOnInit();
      expect(cmp.currentState).toBeNull();
      expect(cmp.loading).toBe(false);
      expect(cmp.targetHeight).toBeNull();
    });

    it('TransactionGraphComponent: does not expand graph on ngOnInit', () => {
      const cmp = new TransactionGraphComponent(service, mockCdr, {network:'signet',networkChanged$:new Subject<string>()} as any);
      cmp.ngOnInit();
      expect(cmp.activeResult).toBeNull();
      expect(cmp.loading).toBe(false);
      expect(cmp.rootEntity).toBe('');
    });

    it('QueryStudioComponent: does not execute query on ngOnInit', () => {
      const cmp = new QueryStudioComponent(service, mockCdr, mockStateService, ownerKey);
      cmp.ngOnInit();
      expect(cmp.queryResult).toBeNull();
      expect(cmp.loading).toBe(false);
      expect(cmp.sqlQuery).toBe('');
    });

    it('ProtocolExplorerComponent: does not decode payload on ngOnInit', () => {
      const cmp = new ProtocolExplorerComponent(service, mockCdr);
      cmp.ngOnInit();
      expect(cmp.decodedResults).toEqual([]);
      expect(cmp.decoding).toBe(false);
      expect(cmp.decodeInput).toBe('');
    });

    it('RelayObservatoryComponent: populates overview without hardcoded sensor counts', () => {
      const start = recordedCalls.length;
      const state: any = { ...mockStateService, isBrowser: false, network: 'signet', networkChanged$: new Subject<string>() };
      const cmp = new RelayObservatoryComponent(mockHttp, state, mockCdr);
      cmp.ngOnInit();
      expect(cmp.overview).toBeDefined();
      expect(cmp.overview.fleet_size).toBe(1);
      expect(cmp.overview.online_sensor_regions_count).toBeNull();
      expect(cmp.overview.latency_percentiles).toBeNull();
      expect(recordedCalls.slice(start).every(call => call.url.includes('/signet/api/v1/intelligence/relay/'))).toBe(true);
      expect(recordedCalls.slice(start).some(call => call.url.includes('/transactions/'))).toBe(false);
      cmp.ngOnDestroy();
      expect(cmp.activeLifecycle).toBeNull();
    });

    it('MiningTemplatesComponent: loads sources and does not auto-diff', () => {
      const cmp = new MiningTemplatesComponent(service, mockCdr);
      cmp.ngOnInit();
      expect(cmp.overview).toBeDefined();
      expect(cmp.activeDiff).toBeNull();
    });

    it('UtxoIntelligenceComponent: binds block height from overview', () => {
      const cmp = new UtxoIntelligenceComponent(new UtxoEvidenceService(mockHttp, { ...mockStateService, isBrowser:false, networkChanged$:new Subject<string>() }), mockCdr);
      cmp.ngOnInit();
      expect(cmp.overview).toBeDefined();
      expect(cmp.overview.block_height).toBe(887412);
      cmp.ngOnDestroy();
    });

    it('IncidentCenterComponent: tracks active divergences dynamically', () => {
      const cmp = new IncidentCenterComponent(service, mockCdr);
      cmp.ngOnInit();
      expect(cmp.incidents).toEqual([]);
      expect(cmp.activeIncidentsCount).toBe(0);
    });

    it('KnowledgeRegistryComponent: keeps the verified status and filters', () => {
      const cmp = new KnowledgeRegistryComponent(service, mockCdr, { ...mockStateService, networkChanged$: new Subject<string>() });
      cmp.ngOnInit();
      expect(cmp.labels.length).toBe(1);
      expect(cmp.labels.filter(label => label.status === 'verified').length).toBe(1);
      expect([...cmp.now, ...cmp.others]).toEqual(cmp.labels);
      cmp.search('nonexistent');
      expect([...cmp.now, ...cmp.others]).toEqual([]);
      expect(cmp.loadError).toBeNull();
      expect(cmp.auditError).toBeNull();
      cmp.ngOnDestroy();
    });

    it('DeveloperPlatformComponent: lists owner keys, reports unavailable usage, shows a minted key once', () => {
      const cmp = new DeveloperPlatformComponent(service, ownerKey, mockCdr);
      cmp.ngOnInit();
      expect(cmp.keys).toEqual([]);
      expect(cmp.usage).toBeNull();
      cmp.newKeyLabel = 'Test Key';
      cmp.createKey();
      const call = recordedCalls[recordedCalls.length - 1];
      expect(call.body).toEqual({ name: 'Test Key', scopes: ['read'] });
      // The mock answered { ok: true } without a secret_key, so nothing is shown as a key.
      expect(cmp.generatedKeySecret).toBeNull();
      expect(cmp.loadError).toContain('No key was returned');
    });

    it('WatchlistsComponent: renders the owner watchlists from the backend and never a local sample', () => {
      const cmp = new WatchlistsComponent(service, ownerKey, mockCdr);
      cmp.ngOnInit();
      expect(cmp.watchlists.length).toBe(1);
      expect(cmp.watchlists[0].name).toBe('Vault');
      expect((cmp as any).createSampleWatchlist).toBeUndefined();
      const noKey = new WatchlistsComponent(service, { key: null } as unknown as OwnerKeyService, mockCdr);
      noKey.ngOnInit();
      expect(noKey.hasKey).toBe(false);
      expect(noKey.watchlists).toEqual([]);
    });
  });
});
