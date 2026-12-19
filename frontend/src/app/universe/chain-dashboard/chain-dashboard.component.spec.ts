import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const template = readFileSync(
  new URL('./chain-dashboard.component.html', import.meta.url),
  'utf8'
);

describe('chain dashboard template', () => {
  it('opens with the chain logo and name, then the block timeline', () => {
    const hero = template.indexOf('class="cd-hero"');
    const timeline = template.indexOf('class="panel timeline-panel"');

    expect(hero).toBeGreaterThan(-1);
    expect(template).toContain("'/resources/universe/chains/' + chain + '.png'");
    expect(timeline).toBeGreaterThan(hero);
  });

  it('closes with a wallet tracker band and labels protocols with logos', () => {
    expect(template).toContain('class="cd-closing"');
    expect(template).toContain('<app-track-address');
    expect(template).toContain('protocolLogo(');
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
