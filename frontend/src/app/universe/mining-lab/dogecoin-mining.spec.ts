// @vitest-environment jsdom
import 'zone.js';
import { TestBed } from '@angular/core/testing';
import { BrowserDynamicTestingModule, platformBrowserDynamicTesting } from '@angular/platform-browser-dynamic/testing';
import { firstValueFrom, of, throwError } from 'rxjs';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { UniverseApiService } from '@app/universe/universe-api.service';
import { DogecoinMiningComponent } from './dogecoin-mining.component';

describe('Dogecoin recent blocks', () => {
  beforeAll(() => TestBed.initTestEnvironment(BrowserDynamicTestingModule, platformBrowserDynamicTesting()));
  afterEach(() => TestBed.resetTestingModule());

  function create(response: unknown) {
    const getChainRecentBlocks$ = vi.fn(() => response);
    TestBed.configureTestingModule({ providers: [{ provide: UniverseApiService, useValue: { getChainRecentBlocks$ } }] });
    const component = TestBed.runInInjectionContext(() => new DogecoinMiningComponent());
    return { component, getChainRecentBlocks$ };
  }

  it('asks for no more blocks than the route will return', async () => {
    const { component, getChainRecentBlocks$ } = create(of({ blocks: [] }));
    const stats = await firstValueFrom(component.stats$);
    expect(getChainRecentBlocks$).toHaveBeenCalledWith('dogecoin', 50);
    expect(stats).toMatchObject({ unavailable: false, window: 0 });
  });

  it('reports a failed read as unavailable, not as an empty chain', async () => {
    const { component } = create(throwError(() => new Error('400')));
    expect(await firstValueFrom(component.stats$)).toMatchObject({ unavailable: true, window: 0 });
  });
});
