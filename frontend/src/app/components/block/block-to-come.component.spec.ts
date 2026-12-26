// @vitest-environment jsdom
import 'zone.js';
import { TestBed } from '@angular/core/testing';
import { BrowserDynamicTestingModule, platformBrowserDynamicTesting } from '@angular/platform-browser-dynamic/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { StateService } from '@app/services/state.service';
import { BlockToComeComponent, stillToCome, whenMined } from './block-to-come.component';

describe('a block that is not mined yet', () => {
  beforeAll(() => TestBed.initTestEnvironment(BrowserDynamicTestingModule, platformBrowserDynamicTesting()));
  afterEach(() => { TestBed.resetTestingModule(); vi.useRealTimers(); });
  const open = (height: number): string => {
    TestBed.resetTestingModule();
    vi.useFakeTimers({ toFake: ['Date'], now: Date.UTC(2026, 11, 26, 12) });
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: StateService, useValue: { network: '', env: { ROOT_NETWORK: 'mainnet', BASE_MODULE: 'mempool' } } }] });
    const page = TestBed.createComponent(BlockToComeComponent);
    page.componentRef.setInput('tip', 981_700); page.componentRef.setInput('height', height); page.detectChanges();
    return page.nativeElement.textContent.replace(/\s+/g, ' ').trim();
  };

  it('says when it is expected, more roughly the further away it is', () => {
    expect(open(1_000_000)).toMatch(/Not mined yet ?Expected in May 2027 ?18,300 blocks to go/);
    expect(open(981_710)).toMatch(/Expected around 26 December, .*10 blocks to go/);
    expect(open(99_999_999)).toMatch(/Expected in 39\d\d/);
  });

  it('does not claim that the very next block is not mined, only that we do not have it', () => {
    expect(open(981_701)).toMatch(/Not here yet ?The newest block we know is 981,700 ?It can arrive any minute/);
    expect(open(981_701)).not.toContain('Not mined');
  });

  it('says nothing about the future when the newest block is unknown or old', () => {
    const at = 1_798_286_400, blocks = [{ height: 981_700, timestamp: at - 600 }], now = at * 1000;
    expect(stillToCome(1_000_000, 981_700, blocks, now)).toBe(1_000_000);
    expect(stillToCome(1_000_000, -1, [], now)).toBeNull();
    expect(stillToCome(1_000_000, 981_700, [], now)).toBeNull();
    expect(stillToCome(1_000_000, 981_700, [{ height: 981_700, timestamp: at - 10_801 }], now)).toBeNull();
    expect(stillToCome(981_700, 981_700, blocks, now)).toBeNull();
    expect(stillToCome(null, 981_700, blocks, now)).toBeNull();
  });

  it('names no date for a number nobody can place', () => {
    expect(whenMined(9_007_199_254_740_991, 981_700, 0)).toBeNull();
    expect(open(9_007_199_254_740_991)).not.toContain('Expected');
  });
});
