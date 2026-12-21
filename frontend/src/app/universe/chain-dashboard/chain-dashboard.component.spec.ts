import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const template = readFileSync(
  new URL('./chain-dashboard.component.html', import.meta.url),
  'utf8'
);

describe('chain dashboard template', () => {
  it('opens with the chain showcase stage, then the block cubes, then the showcase sections', () => {
    // The owner asked for the block cubes directly under the first banner on
    // every network: stage (logo orbit and live bar) first, cubes next.
    const stage = template.indexOf('<app-chain-showcase [chain]="chain" part="stage">');
    const timeline = template.indexOf('class="panel timeline-panel"');
    const sections = template.indexOf('<app-chain-showcase [chain]="chain" part="sections">');

    expect(stage).toBeGreaterThan(-1);
    expect(timeline).toBeGreaterThan(stage);
    expect(sections).toBeGreaterThan(timeline);
    expect(template).toContain('class="cd-livebar"');
  });

  it('closes with a wallet tracker band and lists protocols only once', () => {
    expect(template).toContain('class="cd-closing"');
    expect(template).toContain('<app-track-address');
    // The showcase sections own the protocol grid with logos; a second
    // protocols panel in the dashboard grid only repeated it.
    expect(template).not.toContain('dash-protocols-heading');
  });

  it('keeps indexer and subsystem diagnostics off the page', () => {
    // Failures are logged and shown on the system status page, never as
    // banners or status rails on a chain dashboard.
    for (const marker of [
      'class="status-rail"',
      'class="status-details"',
      'class="not-ready"',
      'class="panel subsystems"',
      'app-chain-health-details',
      'vm.viewStale',
      'protocol.reasons',
    ]) {
      expect(template).not.toContain(marker);
    }
  });
});
