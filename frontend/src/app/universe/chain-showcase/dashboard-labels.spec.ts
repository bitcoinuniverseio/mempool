import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const template = (path: string): string => readFileSync(`src/app/${path}`, 'utf8');

describe('dashboard labels', () => {
  it('names the icon beside a block whose time looks out of order', () => {
    const link = template('components/blockchain-blocks/blockchain-blocks.component.html')
      .match(/<a [^>]*class="timestamp-info"[^>]*>/)?.[0] ?? '';
    expect(link).toMatch(/aria-label="[^"]+"/);
    expect(link).toContain('i18n-aria-label=');
  });

  it('says what a token percentage is on the dashboard, as the token page does', () => {
    for (const page of ['chain-showcase', 'chain-protocol-gallery']) {
      const html = template(`universe/chain-showcase/${page}.component.html`);
      expect(html).toMatch(/\* 100 \| number:'1\.0-0' \}\}%\s*<(small|span)[^>]*>minted</);
    }
  });

  it('leaves the art wall to the art, with no label or blur over it', () => {
    const wall = template('universe/art/art-wall.component.scss');
    expect(wall).not.toMatch(/\.new\b|radial-gradient\(|blur\(/);
  });

  it('gives the half white OP-20 mark its dark plate wherever it is shown', () => {
    expect(readFileSync('src/styles/_universe-logo-tiles.scss', 'utf8')).toMatch(/protocols\/op20\.svg'\] \{[^}]*background-color: #1d1d27/);
  });

  it('leaves the speed bar to the number written on it', () => {
    expect(template('components/footer/footer.component.html')).not.toContain('role="progressbar"');
  });
});
