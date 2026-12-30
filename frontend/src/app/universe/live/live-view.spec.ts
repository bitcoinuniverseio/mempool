import { describe, expect, it } from 'vitest';
import { UniverseLiveEnvelope } from '@app/universe/universe-websocket.service';
import { LiveEntry } from './live-buffer';
import { HEARTBEAT_MS, lane, stories, waitingCount } from './live-view';

let sequence = 0;
function entry(chain: string, channel: UniverseLiveEnvelope['channel'], data: unknown, receivedAt: number,
  completeness: UniverseLiveEnvelope['completeness'] = 'complete'): LiveEntry {
  sequence += 1;
  return { receivedAt, envelope: { schemaVersion: 'universe-websocket-v1', chain, network: 'mainnet', channel, snapshotId: 's',
    sequenceAtomic: String(sequence), observedAt: '2026-12-23T00:00:00Z', completeness, data } as UniverseLiveEnvelope };
}
const tip = (height: number) => ({ tip: { heightAtomic: String(height) } });
const buckets = (...counts: unknown[]) => ({ buckets: counts.map((txCountAtomic) => ({ txCountAtomic })) });

describe('live stories', () => {
  it('tells a height once, then only when it grows', () => {
    const told = stories([
      entry('bitcoin', 'chain-status', tip(100), 1), entry('bitcoin', 'chain-status', tip(100), 2),
      entry('dogecoin', 'chain-status', tip(7), 3), entry('bitcoin', 'chain-status', tip(99), 4),
      entry('bitcoin', 'chain-status', tip(101), 5),
    ]);
    expect(told.map(({ chain, kind, value }) => [chain, kind, value])).toEqual([
      ['bitcoin', 'block', 101], ['dogecoin', 'tip', 7], ['bitcoin', 'tip', 100],
    ]);
  });

  it('tells a waiting count only when it changed, and a reorg when one is named', () => {
    const told = stories([
      entry('zcash', 'candidate-buckets', buckets('3', '1'), 1), entry('zcash', 'candidate-buckets', buckets('4'), 2),
      entry('zcash', 'block-assets', { reorged: [] }, 3), entry('zcash', 'block-assets', { reorged: [{}, {}] }, 4),
    ]);
    expect(told.map(({ kind, value }) => [kind, value])).toEqual([['reorg', 2], ['waiting', 4]]);
  });

  it('never turns a missing, partial or malformed count into a number', () => {
    expect(waitingCount(entry('zcash', 'candidate-buckets', buckets('3'), 1, 'partial').envelope)).toBeNull();
    expect(waitingCount(entry('zcash', 'candidate-buckets', buckets('3', undefined), 1).envelope)).toBeNull();
    expect(waitingCount(entry('bitcoin', 'candidate-buckets', { state: 'unavailable' }, 1).envelope)).toBeNull();
    expect(waitingCount(entry('bitcoin', 'mempool-snapshot', null, 1).envelope)).toBeNull();
  });
});

describe('live lane', () => {
  it('shows the latest height and count, and one beat per second of the last two minutes', () => {
    const now = 1_000_000;
    const entries = [
      entry('zcash', 'chain-status', tip(5), now - HEARTBEAT_MS - 5_000),
      entry('zcash', 'chain-status', tip(6), now - 60_000), entry('zcash', 'candidate-buckets', buckets('2'), now - 60_000),
      entry('bitcoin', 'chain-status', tip(900), now), entry('zcash', 'chain-status', tip(6), now),
    ];
    expect(lane('zcash', entries, now)).toEqual({ chain: 'zcash', height: 6, waiting: 2, lastReceivedAt: now,
      beats: [{ left: 50, block: true }, { left: 100, block: false }] });
  });

  it('stays empty for a chain that has said nothing', () => {
    expect(lane('dogecoin', [], 5)).toEqual({ chain: 'dogecoin', height: null, waiting: null, lastReceivedAt: null, beats: [] });
  });
});
