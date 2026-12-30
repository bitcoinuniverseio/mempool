// @vitest-environment jsdom
import 'zone.js';
import 'zone.js/testing';
import { TestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { provideRouter } from '@angular/router';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { BehaviorSubject, NEVER, Subject, of, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StateService } from '@app/services/state.service';
import { UniverseLocalService } from '@app/universe/universe-local.service';
import { IntelligenceApiService } from './intelligence-api.service';
import { OwnerKeyService } from './owner-key.service';
import { WatchlistLiveService } from './watchlist-live.service';
import { WatchlistsComponent, isRealAddress, tidyWatch } from './watchlists.component';

try { TestBed.initTestEnvironment(BrowserTestingModule, platformBrowserTesting()); } catch { /* already set up */ }

const ADDRESS = 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq';
const PAYMENT = 'a1'.repeat(32);
const LIST = { watchlist_id: 'w1', name: 'My list', entities: [], rules: [] };

async function page(over: Record<string, unknown> = {}, bookmarks: unknown[] = []) {
  const key = new BehaviorSubject<string | null>(null);
  let lists: unknown[] = [];
  const api = {
    createOwner$: vi.fn(() => of({ secret_key: 'uip_live_made_up', network: 'mainnet' })),
    createWatchlist$: vi.fn(() => { lists = [LIST]; return of(LIST); }),
    addWatchlistEntity$: vi.fn(() => of({})), addWatchlistRule$: vi.fn(() => of({})),
    getWatchlists$: vi.fn(() => of({ watchlists: lists })), getWebhooks$: () => of({ webhooks: [] }), getWatchlistNotifications$: () => of({ notifications: [] }), ...over,
  };
  const owner = { key$: key, get key() { return key.value; }, set: vi.fn((value: string) => { if (!value.startsWith('uip_live_')) { return false; } key.next(value); return true; }) };
  TestBed.configureTestingModule({ providers: [provideRouter([]),
    { provide: IntelligenceApiService, useValue: api }, { provide: OwnerKeyService, useValue: owner }, { provide: WatchlistLiveService, useValue: { stream: () => NEVER } },
    { provide: UniverseLocalService, useValue: { bookmarks$: of(bookmarks) } },
    { provide: StateService, useValue: { network: '', networkChanged$: new Subject(), env: { BASE_MODULE: 'mempool', ROOT_NETWORK: '' } } }] });
  TestBed.overrideComponent(WatchlistsComponent, { set: { template: readFileSync(resolve(__dirname, 'watchlists.component.html'), 'utf8'), templateUrl: undefined, styleUrls: [], styles: [] } });
  const view = TestBed.createComponent(WatchlistsComponent), root = view.nativeElement as HTMLElement;
  const settle = async () => { view.changeDetectorRef.markForCheck(); view.detectChanges(); await view.whenStable(); view.detectChanges(); };
  await settle();
  const paste = async (text: string) => { view.componentInstance.startRaw = text; await settle(); root.querySelector<HTMLFormElement>('form.hello')!.dispatchEvent(new Event('submit')); await settle(); };
  return { api, owner, view, root, settle, paste, text: () => root.textContent!.replace(/\s+/g, ' ') };
}

describe('the first thing a person watches', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('knows a real address from one with a wrong character', () => {
    expect(isRealAddress(ADDRESS, '')).toBe(true);
    expect(isRealAddress('1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa', '')).toBe(true);
    expect(isRealAddress('3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy', '')).toBe(true);
    expect(isRealAddress('bc1p5cyxnuxmeuwuvkwfem96lqzszd02n6xdcjrs20cac6yqjjwudpxqkedrcr', '')).toBe(true);
    for (const wrong of [ADDRESS.replace('ar0s', 'ar0t'), '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNb', 'hello', '']) { expect(isRealAddress(wrong, '')).toBe(false); }
    expect(tidyWatch(` ${ADDRESS.toUpperCase()} `)).toBe(ADDRESS);
    expect(tidyWatch('1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa')).toBe('1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa');
  });

  it('needs one address and one press', async () => {
    const { api, paste, root, text } = await page();
    expect(root.querySelectorAll('form.hello input[type=text]')).toHaveLength(1);
    await paste(ADDRESS);
    expect(api.createOwner$).toHaveBeenCalledTimes(1);
    expect(api.addWatchlistEntity$).toHaveBeenCalledWith('w1', 'address', ADDRESS, 'Address', undefined);
    expect(api.addWatchlistRule$).toHaveBeenCalledWith('w1', 'value_transfer', 'in_app');
    expect(root.querySelector('form.hello')).toBeNull();
    expect(text()).toContain('My list'); expect(text()).toContain('Copy my key');
    expect(text()).not.toContain('uip_live_made_up');
  });

  it('watches a payment until it is in a block', async () => {
    const { api, paste } = await page();
    await paste(PAYMENT);
    expect(api.addWatchlistRule$).toHaveBeenCalledWith('w1', 'confirmation', 'in_app');
  });

  it.each([ADDRESS.replace('ar0s', 'ar0t'), 'not an address', Array(11).fill('abandon').join(' ') + ' about'])('makes no account for %s', async (bad) => {
    const { api, paste, root } = await page();
    await paste(bad);
    expect(api.createOwner$).not.toHaveBeenCalled();
    expect(root.querySelector('#watch-first-problem')!.textContent!.trim()).not.toBe('');
  });

  it('makes one account however often the button is pressed', async () => {
    const answer = new Subject<unknown>(), createOwner$ = vi.fn(() => answer);
    const { paste, view } = await page({ createOwner$ });
    await paste(ADDRESS); view.componentInstance.start(); view.componentInstance.start();
    expect(createOwner$).toHaveBeenCalledTimes(1);
  });

  it('keeps what was pasted when a later step fails', async () => {
    const { paste, view, text } = await page({ addWatchlistEntity$: () => throwError(() => ({ status: 503 })) });
    await paste(ADDRESS);
    expect(view.componentInstance.entityRaw['w1']).toBe(ADDRESS);
    expect(text()).toContain('Not available right now');
  });

  it('says when an address is saved without its alert, and turns on only that', async () => {
    const saved = { ...LIST, entities: [{ entity_id: 'e1', entity_type: 'address', label: 'Address', blinded_hash: 'x', added_at_utc: '2026-12-27T00:00:00Z' }] };
    const rule = vi.fn().mockReturnValueOnce(throwError(() => ({ status: 503 }))).mockReturnValue(of({}));
    let lists: unknown[] = [];
    const { api, paste, root, settle, text } = await page({ addWatchlistRule$: rule, addWatchlistEntity$: vi.fn(() => { lists = [saved]; return of({}); }), getWatchlists$: () => of({ watchlists: lists }) });
    await paste(ADDRESS);
    expect(text()).toContain('No alert is on'); expect(text()).not.toContain('Not available right now');
    lists = [{ ...saved, rules: [{ rule_id: 'r1', condition_type: 'value_transfer', delivery_channel: 'in_app' }] }];
    [...root.querySelectorAll('button')].find(b => b.textContent!.includes('Turn on the alert'))!.click(); await settle();
    expect(rule).toHaveBeenCalledTimes(2); expect(rule).toHaveBeenLastCalledWith('w1', 'value_transfer', 'in_app');
    expect(api.addWatchlistEntity$).toHaveBeenCalledTimes(1);
    expect(text()).not.toContain('No alert is on');
  });

  it('keeps the field when no account could be made', async () => {
    const { paste, view, root } = await page({ createOwner$: () => throwError(() => ({ status: 503 })) });
    await paste(ADDRESS);
    expect(view.componentInstance.startRaw).toBe(ADDRESS);
    expect(root.querySelector('#watch-first-problem')!.textContent).toContain('Not available right now');
  });

  it('offers saved addresses of this network and starts with one press', async () => {
    const entry = { chain: 'bitcoin', network: 'mainnet', kind: 'address', value: ADDRESS, label: 'Savings' };
    const { api, root, settle } = await page({}, [entry, { ...entry, network: 'signet', label: 'Elsewhere' }, { ...entry, kind: 'transaction', label: 'A payment' }]);
    const offers = root.querySelectorAll<HTMLButtonElement>('.saved button');
    expect([...offers].map(b => b.textContent!.trim())).toEqual(['Savings']);
    offers[0].click(); await settle();
    expect(api.addWatchlistEntity$).toHaveBeenCalledWith('w1', 'address', ADDRESS, 'Savings', undefined);
  });

  it('opens lists made on another device', async () => {
    const { owner, settle, root } = await page();
    const open = async (key: string) => {
      const field = root.querySelector<HTMLInputElement>('input[name=key]')!;
      field.value = key; field.dispatchEvent(new Event('input')); await settle();
      [...root.querySelectorAll('button')].find(b => b.textContent!.includes('Open my lists'))!.click(); await settle();
    };
    await open('nonsense');
    expect(root.querySelector('#watch-first-problem')!.textContent).toContain('not a watch list key');
    await open(' uip_live_other ');
    expect(owner.key).toBe('uip_live_other');
  });
});
