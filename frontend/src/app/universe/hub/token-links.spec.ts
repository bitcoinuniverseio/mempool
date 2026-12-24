// @vitest-environment jsdom
import 'zone.js';
import { TestBed } from '@angular/core/testing';
import { BrowserDynamicTestingModule, platformBrowserDynamicTesting } from '@angular/platform-browser-dynamic/testing';
import { Router, provideRouter } from '@angular/router';
import { firstValueFrom, of } from 'rxjs';
import { beforeAll, describe, expect, it } from 'vitest';
import { UniverseHubService } from './universe-hub.service';
import { runeReference } from '../rune/rune.component';

describe('token links', () => {
  beforeAll(() => {
    TestBed.resetTestEnvironment();
    TestBed.initTestEnvironment(BrowserDynamicTestingModule, platformBrowserDynamicTesting());
  });

  const link = async (): Promise<string> => {
    const http = { get: () => of({ data: [{ runeId: '840000:41', name: 'PUPS•WORLD•PEACE' }] }) };
    const rows = await firstValueFrom(new UniverseHubService(http as never).runes$());
    return rows![0].link;
  };

  it('opens the rune the row names, through the real router', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const router = TestBed.inject(Router);
    const address = router.serializeUrl(router.createUrlTree([await link()]));
    expect(address).toBe('/rune/840000:41');
    expect(router.parseUrl(address).root.children['primary'].segments.map(s => s.path)).toEqual(['rune', '840000:41']);
  });

  it('still opens links shared while they were encoded twice', () => {
    expect(runeReference('840000%3A41')).toBe('840000:41');
    expect(runeReference(' DOG•GO•TO•THE•MOON ')).toBe('DOG•GO•TO•THE•MOON');
    expect(runeReference('%zz')).toBe('%zz');
    expect(runeReference(null)).toBe('');
  });
});
