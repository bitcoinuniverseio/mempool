// @vitest-environment jsdom
import 'zone.js';
import 'zone.js/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { Router, RouterModule, provideRouter } from '@angular/router';
import { afterEach, describe, expect, it } from 'vitest';
import { TabLightDirective } from './tab-light.directive';

try { TestBed.initTestEnvironment(BrowserTestingModule, platformBrowserTesting()); } catch { /* already set up */ }

@Component({ selector: 'app-blank', standalone: true, template: '' })
class BlankComponent {}
@Component({
  selector: 'app-tabs', standalone: true, imports: [RouterModule, TabLightDirective],
  template: `<a routerLink="/swaps" [appTabLight]="['/swaps/submarine']">Swap</a><a routerLink="/swaps/providers" [appTabLight]="['/swaps/provider']">Services</a><a routerLink="/swaps/inspect" [appTabLight]="undefined">Check</a>`,
})
class TabsComponent {}

async function lit(url: string): Promise<string[]> {
  TestBed.configureTestingModule({ providers: [provideRouter([{ path: '**', component: BlankComponent }])] });
  const view = TestBed.createComponent(TabsComponent);
  view.detectChanges();
  await TestBed.inject(Router).navigateByUrl(url);
  view.detectChanges();
  return [...(view.nativeElement as HTMLElement).querySelectorAll('a.active')].map(a => `${a.textContent} ${a.getAttribute('aria-current')}`);
}

describe('a tab shows where you are', () => {
  afterEach(() => TestBed.resetTestingModule());
  it.each([
    ['/swaps', ['Swap page']],
    ['/swaps?amount=1#top', ['Swap page']],
    ['/swaps/submarine', ['Swap true']],
    ['/testnet4/swaps/submarine', ['Swap true']],
    ['/swaps/providers', ['Services page']],
    ['/swaps/provider/boltz', ['Services true']],
    ['/swaps/inspect', ['Check page']],
    ['/swaps/submarine-extra', []],
    ['/blocks', []],
  ])('%s', async (url, expected) => { expect(await lit(url)).toEqual(expected); });
});
