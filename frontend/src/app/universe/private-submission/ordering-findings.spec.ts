// @vitest-environment jsdom
import 'zone.js';
import { describe, expect, it } from 'vitest';
import { OrderingFindingsComponent } from './ordering-findings.component';

const hash = 'a'.repeat(64);
const finding = (n: number, over: object = {}): any => ({
  txid: n.toString(16).padStart(64, '0'), block_hash: hash, block_height: 981471, block_position: 12, fee_sats_vb: 3.71,
  evidence_state: 'ordering_changed_between_template_and_block', template_position: 349, ...over,
});
const data = (findings: any[]): any => ({
  network: 'mainnet', state: 'observed', findings, retention: { blocks: 50, retained_blocks: 1 },
  coverage: [{ block_hash: hash, height: 981471, template_coverage: 'template-observed', transactions: 3602, findings: findings.length }],
});
const make = (findings: any[]): OrderingFindingsComponent => {
  const c = new OrderingFindingsComponent();
  c.data = data(findings);
  return c;
};

describe('transaction order picture', () => {
  it('counts places from 1 and says which way a payment moved', () => {
    const c = make([finding(1), finding(2, { block_position: 400 })]);
    expect(c.shown.map(r => [r.mined, r.expected, r.label])).toEqual([[13, 350, 'Up 337 places'], [401, 350, 'Back 51 places']]);
    expect(c.spoken(c.shown[0])).toBe('Expected at place 350, mined at place 13 of 3,602');
  });

  it('puts the biggest move first', () => {
    const c = make([finding(1, { block_position: 348 }), finding(2, { block_position: 3000 }), finding(3)]);
    expect(c.shown.map(r => r.label)).toEqual(['Back 2,651 places', 'Up 337 places', 'Up 1 place']);
  });

  it('never invents an expected place', () => {
    const c = make([finding(1, { evidence_state: 'included_without_public_observation', template_position: null })]);
    expect(c.kind).toBe('new');
    expect(c.shown[0].expected).toBeNull();
    expect(c.shown[0].expectedAt).toBeNull();
    expect(c.spoken(c.shown[0])).toBe('Mined at place 13 of 3,602');
  });

  it('draws twelve at a time, however many arrive', () => {
    const c = make(Array.from({ length: 9800 }, (_, i) => finding(i)));
    expect([c.shown.length, c.left]).toEqual([12, 9788]);
    c.more();
    expect(c.shown.length).toBe(24);
    c.pick('moved');
    expect(c.shown.length).toBe(12);
  });

  it('keeps every dot inside its block', () => {
    const c = make([finding(1, { block_position: 0, template_position: 9000 }), finding(2, { block_position: 3601 })]);
    for (const r of c.shown) {
      for (const at of [r.minedAt, r.expectedAt!]) { expect(at).toBeGreaterThanOrEqual(0); expect(at).toBeLessThanOrEqual(100); }
    }
    expect(c.shown.some(r => r.minedAt === 100)).toBe(true);
  });
});
