// @vitest-environment jsdom
import { beforeAll, describe, expect, it } from 'vitest';
import 'zone.js';
import { ChangeDetectorRef } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { BrowserDynamicTestingModule, platformBrowserDynamicTesting } from '@angular/platform-browser-dynamic/testing';
import { NEVER, Observable, of, throwError } from 'rxjs';
import { StateService } from '@app/services/state.service';
import { WebsocketService } from '@app/services/websocket.service';
import { ALL_COINS, CoinsMadeComponent, coinsMade, nextHalving, rewardAt } from './coins-made';

describe('how many bitcoins exist', () => {
  beforeAll(() => TestBed.initTestEnvironment(BrowserDynamicTestingModule, platformBrowserDynamicTesting()));
  it('follows the reward rules of Bitcoin exactly', () => {
    expect(ALL_COINS).toBe(2099999997690000n);
    expect([coinsMade(0), coinsMade(209_999), coinsMade(210_000)]).toEqual([5_000_000_000n, 1_050_000_000_000_000n, 1_050_002_500_000_000n]);
    expect(coinsMade(839_999)).toBe(1_968_750_000_000_000n);
    expect(coinsMade(6_930_000)).toBe(ALL_COINS); expect(coinsMade(99_000_000)).toBe(ALL_COINS);
    expect([rewardAt(839_999), rewardAt(840_000), rewardAt(6_930_000)]).toEqual([625_000_000n, 312_500_000n, 0n]);
  });
  it('knows no coins for a height that is not one', () => { for (const height of [-1, 1.5, NaN]) { expect(coinsMade(height)).toBe(0n); } });
  it('names the next halving block', () => {
    const next = nextHalving(981_600, Date.UTC(2026, 11, 26));
    expect(next.block).toBe(1_050_000); expect(next.when.getUTCFullYear()).toBe(2028);
    expect(nextHalving(840_000, 0).block).toBe(1_050_000);
  });
  it('asks our node for the height when the live feed is silent, and never invents one', () => {
    const page = (answer: Observable<string>) => {
      const state = { network: '', env: { ROOT_NETWORK: 'mainnet' }, isBrowser: true, chainTip$: NEVER };
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({ providers: [{ provide: StateService, useValue: state }, { provide: WebsocketService, useValue: { want: () => undefined } }, { provide: HttpClient, useValue: { get: () => answer } }, { provide: ChangeDetectorRef, useValue: { markForCheck: () => undefined } }] });
      const made = TestBed.runInInjectionContext(() => new CoinsMadeComponent());
      made.ngOnInit();
      return made;
    };
    const good = page(of('981742')); expect(good.height).toBe(981_742); expect(good.failed).toBe(false);
    for (const answer of [of('<html>'), of(''), of('0'), throwError(() => new Error('off'))]) { const bad = page(answer); expect(bad.height).toBeNull(); expect(bad.failed).toBe(true); }
    const waiting = page(NEVER); expect(waiting.height).toBeNull(); expect(waiting.failed).toBe(false); waiting.ngOnDestroy();
  });
});
