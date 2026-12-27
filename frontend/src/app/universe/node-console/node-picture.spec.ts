import { describe, expect, it } from 'vitest';
import { boxProblem, compact, findQuestions, headline, MAX_SPOKES, openAnswers, questionFor, seenAt, software, spokes } from './node-picture';
import { NodeOverview, RpcMethod } from './node-console.types';

const ready = <T>(data: T) => ({ state: 'ready' as const, data, reason: null });
const silent = { state: 'unavailable' as const, data: null, reason: 'x' };
const overview = {
  observedAt: '2026-12-23T10:50:42.969Z',
  chain: ready({ chain: 'main', blocks: 981302, headers: 981302, initialBlockDownload: false, verificationProgress: 1, pruned: false, sizeOnDiskBytes: 1, difficulty: 134676186573113.9, blocksBehindHeaders: 0 }),
  indexes: ready([{ name: 'txindex', synced: true, bestBlockHeight: 1 }, { name: 'other', synced: false, bestBlockHeight: 0 }]),
  mempool: ready({ transactionCount: 87771 }),
  network: ready({ subversion: '/Satoshi:31.0.0/', connections: 10 }),
  peers: silent,
} as unknown as NodeOverview;
const method = (name: string, summary = 'Server words.'): RpcMethod =>
  ({ name, summary, category: 'chain', params: [], immutable: false, redacted: false, redactionNote: null });

describe('node questions', () => {
  it('asks in plain words, and falls back to the server for a method it does not know', () => {
    expect(questionFor(method('getblockcount')).text).toBe('What is the newest block?');
    expect(questionFor(method('getnewthing')).text).toBe('Server words.');
    expect(questionFor(method('constructor')).text).toBe('Server words.');
  });

  it('points to a page here only where one shows the same thing', () => {
    expect(seenAt('estimatesmartfee')).toBe('/mempool-block/0');
    expect(seenAt('getpeerinfo')).toBeNull();
    expect(seenAt('constructor')).toBeNull();
  });

  it('finds a card by the words on it, the method name or the summary', () => {
    const all = [method('getblockcount'), method('getpeerinfo', 'Every link.')];
    expect(findQuestions(all, ' Newest ').map((m) => m.name)).toEqual(['getblockcount']);
    expect(findQuestions(all, 'peerinfo').map((m) => m.name)).toEqual(['getpeerinfo']);
    expect(findQuestions(all, 'every link').map((m) => m.name)).toEqual(['getpeerinfo']);
    expect(findQuestions(all, '')).toHaveLength(2);
    expect(findQuestions(all, 'zzz')).toEqual([]);
  });
});

describe('openAnswers', () => {
  it('reads the public answers', () => {
    expect(openAnswers(overview)).toEqual({
      getblockcount: '981,302', getblockchaininfo: 'Yes', getdifficulty: '134.68 T', getindexinfo: '1 of 2',
      getmempoolinfo: '87,771', getnetworkinfo: 'Bitcoin Core 31.0.0', getconnectioncount: '10',
    });
  });

  it('leaves out what the node did not answer instead of showing zero', () => {
    expect(openAnswers(null)).toEqual({});
    expect(openAnswers({ ...overview, chain: silent, mempool: silent, network: silent, indexes: silent })).toEqual({});
  });

  it('does not call a node that is behind up to date', () => {
    const behind = { ...overview, chain: ready({ ...overview.chain.data!, blocksBehindHeaders: 3 }) };
    expect(openAnswers(behind)['getblockchaininfo']).toBe('Not yet');
  });
});

describe('headline', () => {
  it('answers in one line where one line is enough', () => {
    expect(headline('getblockcount', 981302)).toBe('981,302');
    expect(headline('getbestblockhash', '00ab')).toBe('00ab');
    expect(headline('estimatesmartfee', { feerate: 0.00001234, blocks: 2 })).toBe('1.23 sat/vB');
    expect(headline('validateaddress', { isvalid: false })).toBe('Not valid');
    expect(headline('gettxout', null)).toContain('spent or never existed');
    expect(headline('gettxout', { value: 0.5 })).toBe('Unspent: 0.5 BTC');
  });

  it('leaves the rest to the full answer', () => {
    expect(headline('getblockstats', { totalfee: 1 })).toBeNull();
    expect(headline('estimatesmartfee', { errors: ['none'] })).toBeNull();
  });
});

describe('small pieces', () => {
  it('names the software', () => {
    expect(software('/Satoshi:31.0.0/')).toBe('Bitcoin Core 31.0.0');
    expect(software('/Satoshi:29.1.0/Knots:20250903/')).toBe('Satoshi:29.1.0/Knots:20250903');
  });

  it('shortens large numbers only', () => {
    expect(compact(950)).toBe('950');
    expect(compact(2_500_000)).toBe('2.5 M');
  });

  it('says what is wrong with a box', () => {
    const p = { name: 'nblocks', type: 'count', required: true, description: '', max: 1008 };
    expect(boxProblem(p, ' ')).toBe('Fill this in');
    expect(boxProblem(p, '9999')).toBe('A whole number from 1 to 1,008');
  });

  it('draws one spoke per connection, up to a limit, keeping the mix', () => {
    expect(spokes(10, 0)).toHaveLength(10);
    expect(spokes(10, 0).some((s) => s.inbound)).toBe(false);
    expect(spokes(0, 0)).toEqual([]);
    const many = spokes(10, 90);
    expect(many).toHaveLength(MAX_SPOKES);
    expect(many.filter((s) => !s.inbound)).toHaveLength(3);
    expect(many.every((s) => s.x >= 0 && s.x <= 200 && s.y >= 0 && s.y <= 200)).toBe(true);
  });
});
