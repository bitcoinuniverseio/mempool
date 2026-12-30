// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MasterPageComponent } from '@components/master-page/master-page.component';

describe('the skip link', () => {
  afterEach(() => { document.body.innerHTML = ''; });

  it('stays on this page and moves the focus to its content', () => {
    window.history.replaceState(null, '', '/zcash/protocols/zerdinals?view=all');
    document.head.innerHTML = '<base href="/">';
    document.body.innerHTML = '<header class="site-header"><a class="skip-to-main" href="#main-content">Skip</a></header><main id="main-content"><button>First</button></main>';
    window.scrollTo = vi.fn() as never;
    const entries = window.history.length;
    const link = document.querySelector('a')!;
    link.addEventListener('click', (event) => MasterPageComponent.prototype.skipToMain.call({}, event));
    link.click();
    const main = document.getElementById('main-content')!;
    expect(document.activeElement).toBe(main);
    expect(window.location.pathname + window.location.search + window.location.hash).toBe('/zcash/protocols/zerdinals?view=all');
    expect(window.history.length).toBe(entries);
    main.blur();
    expect(main.hasAttribute('tabindex')).toBe(false);
  });
});
