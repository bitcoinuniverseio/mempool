// @vitest-environment jsdom
import 'zone.js';
import { TestBed } from '@angular/core/testing';
import { BrowserDynamicTestingModule, platformBrowserDynamicTesting } from '@angular/platform-browser-dynamic/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { StateService } from '@app/services/state.service';
import { SeoService } from '@app/services/seo.service';
import { BlockToComeComponent, calendarEntry, stillToCome, whenMined, windowFor } from './block-to-come.component';

describe('a block that is not mined yet', () => {
  beforeAll(() => TestBed.initTestEnvironment(BrowserDynamicTestingModule, platformBrowserDynamicTesting()));
  afterEach(() => { TestBed.resetTestingModule(); vi.useRealTimers(); });
  const seo = { setTitle: vi.fn(), setDescription: vi.fn() };
  const open = (height: number, tip = 981_700): string => {
    TestBed.resetTestingModule();
    vi.useFakeTimers({ toFake: ['Date'], now: Date.UTC(2026, 11, 26, 12) });
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: SeoService, useValue: seo }, { provide: StateService, useValue: { network: '', env: { ROOT_NETWORK: 'mainnet', BASE_MODULE: 'mempool' } } }] });
    const page = TestBed.createComponent(BlockToComeComponent);
    page.componentRef.setInput('tip', tip); page.componentRef.setInput('height', height); page.detectChanges();
    return page.nativeElement.textContent.replace(/\s+/g, ' ').trim();
  };

  it('says when it is expected, more roughly the further away it is', () => {
    expect(open(1_000_000)).toMatch(/Not mined yet ?18,300 blocks to go ?Expected between April 29, 2027 and May 5, 2027/);
    expect(open(981_710)).toMatch(/10 blocks to go ?Expected around 26 December, /);
    expect(open(1_260_000)).toMatch(/Expected in (March|April) 2032/);
    expect(open(1_890_000)).toMatch(/Expected in 2044/);
    expect(open(99_999_999)).toMatch(/More than 100 years away/);
  });

  it('counts down in the tab title and again with every new block', () => {
    open(1_000_000);
    expect(seo.setTitle).toHaveBeenLastCalledWith('Block 1,000,000: 18,300 to go');
    open(1_000_000, 981_701);
    expect(seo.setTitle).toHaveBeenLastCalledWith('Block 1,000,000: 18,299 to go');
  });

  it('follows the pace of today only until Bitcoin corrects it', () => {
    const slow = { adjustedTimeAvg: 660_000, remainingBlocks: 1_000 };
    expect(whenMined(1_100, 1_000, 0, slow).getTime()).toBe(100 * 660_000);
    expect(whenMined(3_000, 1_000, 0, slow).getTime()).toBe(1_000 * 660_000 + 1_000 * 600_000);
    expect(whenMined(1_100, 1_000, 0, { adjustedTimeAvg: 0, remainingBlocks: 50 }).getTime()).toBe(100 * 600_000);
  });

  it('says what a halving block changes', () => {
    expect(open(1_050_000)).toContain('miners make 1.5625 new BTC per block');
    expect(open(1_050_001)).not.toContain('halving');
  });

  it('puts the first day to expect it in a calendar, with the link', () => {
    const [from] = windowFor(new Date(Date.UTC(2027, 4, 2)), Date.UTC(2026, 11, 30));
    const entry = calendarEntry(1_000_000, from, 'https://explorer.bitcoinuniverse.io/block/1000000', 'Bitcoin block 1,000,000 is close', 0);
    expect(entry).toContain('DTSTART;VALUE=DATE:20270428\r\nDTEND;VALUE=DATE:20270429\r\n');
    expect(entry).toContain('SUMMARY:Bitcoin block 1\\,000\\,000 is close\r\nURL:https://explorer.bitcoinuniverse.io/block/1000000\r\n');
    expect(entry).toContain('DTSTAMP:19700101T000000Z');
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
