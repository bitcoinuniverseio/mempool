import { featureGuideFor } from './feature-guide';

describe('featureGuideFor', () => {
  it('picks the longest whole-segment prefix and ignores network prefixes', () => {
    expect(featureGuideFor('/payments/payjoin/analyze')?.summary).toContain('who paid');
    expect(featureGuideFor('/signet/payments/payjoin')?.summary).toContain('who paid');
    expect(featureGuideFor('/payments')?.summary).toContain('pay and get paid');
    expect(featureGuideFor('/mining/stratum-v2?x=1')?.steps[0].label).toBe('Miner connects');
  });

  it('gives no guide to the home page, blocks or transactions', () => {
    expect(featureGuideFor('/')).toBeNull();
    expect(featureGuideFor('/blocks')).toBeNull();
    expect(featureGuideFor('/tx/abc')).toBeNull();
    expect(featureGuideFor('/mempool-block/0')).toBeNull();
  });

  it('steps aside where the page draws it itself, not on the pages below', () => {
    expect([featureGuideFor('/node/bootstrap'), featureGuideFor('/signet/network/light-client')]).toEqual([null, null]);
    expect(featureGuideFor('/node/bootstrap/planner')?.steps).toHaveLength(3);
    expect(featureGuideFor('/network/light-client/scan')?.steps).toHaveLength(3);
  });

  it('always has three short steps and two links', () => {
    for (const url of ['/ark/vtxo/1', '/rgb', '/lightning', '/network/global/node/1.2.3.4:8333', '/tools/script', '/intelligence/staking']) {
      const guide = featureGuideFor(url)!;
      expect(guide.steps).toHaveLength(3);
      expect(guide.links).toHaveLength(2);
      for (const step of guide.steps) expect(step.label.split(' ').length).toBeLessThanOrEqual(4);
    }
  });

  it('stays away where the page has its own picture', () => {
    for (const url of ['/network/global', '/ecash', '/signet/network/global/self-check?x=1']) { expect(featureGuideFor(url)).toBeNull(); }
  });

  it('leads from every tool to the two checks people need before paying', () => {
    expect(featureGuideFor('/tools/script')?.links.map(l => l.path)).toEqual(['/tools/psbt', '/tools/package']);
    expect(featureGuideFor('/tools/psbt')?.links[0].path).toBe('/tools/package');
    expect(featureGuideFor('/signet/tools/package')?.links.map(l => l.path)).toEqual(['/tx/push', '/tools/psbt']);
  });
});
