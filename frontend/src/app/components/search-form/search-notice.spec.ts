import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const html = readFileSync(join(process.cwd(), 'src/app/components/search-form/search-results/search-results.component.html'), 'utf8');

describe('search notice', () => {
  it('says a private address once, in sentence case', () => {
    expect(html).toContain('results.universeNotice && results.universeNotice !== results.feedbackMessage');
    expect(html).not.toMatch(/card-title[^>]*results\.(feedbackMessage|universeNotice)/);
  });

  it('keeps its rows plain buttons: an option without a list around it means nothing to a screen reader', () => {
    expect(html).not.toContain('role="option"');
    expect(html.match(/<button[^>]*class="dropdown-item/g)?.length).toBeGreaterThan(10);
  });
});
