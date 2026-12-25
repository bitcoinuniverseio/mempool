import { expect, it } from 'vitest';
import { intelligenceFixtures as X } from '../../../../../scripts/universe/visual-qa/intelligence-fixtures.mjs';
import { parseGlobalOverview, parseGlobalNodes, parseGlobalSnapshots, parseGlobalSensors, parseGlobalDns, parseGlobalDetail } from './global-network-observations';
import { validIncidentResponse } from '../intelligence-platform/incident-observations';
const g = (p: string): any => (X as any)['GET /api/v1/intelligence/' + p];
it('samples are answers the pages accept', () => {
  parseGlobalOverview(g('network/global/overview'), 'mainnet'); parseGlobalNodes(g('network/global/nodes'), 'mainnet', 100, 0);
  parseGlobalSnapshots(g('network/global/snapshots'), 'mainnet'); parseGlobalSensors(g('network/global/sensors'), 'mainnet');
  parseGlobalDns(g('network/global/seeds'), 'mainnet'); parseGlobalDetail(g('network/global/nodes/node-ashburn-01'), 'mainnet', 'node-ashburn-01');
  expect(validIncidentResponse(g('incidents'), 'mainnet')).toBe(true);
});
