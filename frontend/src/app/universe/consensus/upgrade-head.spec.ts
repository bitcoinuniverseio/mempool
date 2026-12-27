import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { UpgradeHeadComponent } from './upgrade-head.component';

const here = 'src/app/universe/consensus/';

describe('heading of the upgrade and vault pages', () => {
  it('breaks a long proposal name only between its words', () => {
    const head = new UpgradeHeadComponent();
    head.heading = 'CheckTemplateVerify';
    expect(head.parts).toEqual(['Check', 'Template', 'Verify']);
    head.heading = 'Bitcoin vaults';
    expect(head.parts).toEqual(['Bitcoin vaults']);
  });
  it('is the only heading on each page, with a tab that exists', () => {
    const tabs = new UpgradeHeadComponent().tabs.map(tab => tab.id as string);
    const pages = readdirSync(here).filter(name => /^(vaults|consensus)-.*\.component\.ts$/.test(name));
    expect(pages.length).toBe(6);
    for (const page of pages) {
      const text = readFileSync(here + page, 'utf8');
      expect(tabs, page).toContain(/<app-upgrade-head on="([a-z]+)"/.exec(text)?.[1]);
      expect(text.includes('<h1'), page).toBe(false);
    }
  });
});
