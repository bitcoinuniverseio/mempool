import { Directive, Input, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { filter } from 'rxjs';

const plain = (url: string): string => url.split(/[?#]/)[0].replace(/\/+$/, '') + '/';

/**
 * Lights a tab on its own page and on the pages it leads to, so a detail page still shows where it belongs.
 * The input lists those further pages. Screen readers hear "current page" only on the tab's own page.
 */
@Directive({
  selector: 'a[appTabLight]',
  standalone: true,
  host: { '[class.active]': '!!here()', '[attr.aria-current]': 'here()' },
})
export class TabLightDirective {
  @Input() set appTabLight(pages: readonly string[] | undefined) { this.further.set(pages ?? []); }
  private readonly further = signal<readonly string[]>([]);
  private readonly router = inject(Router);
  private readonly link = inject(RouterLink);
  private readonly moved = toSignal(this.router.events.pipe(filter(event => event instanceof NavigationEnd)));

  readonly here = computed((): 'page' | 'true' | null => {
    this.moved();
    const tree = this.link.urlTree;
    const at = plain(this.router.url);
    if (tree && plain(this.router.serializeUrl(tree)) === at) { return 'page'; }
    // A test network puts its name in front, so the page is looked for inside the address.
    return this.further().some(page => at.includes(plain(page))) ? 'true' : null;
  });
}
