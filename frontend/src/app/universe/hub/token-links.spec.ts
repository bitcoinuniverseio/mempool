// @vitest-environment jsdom
import 'zone.js';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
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

  it('opens the token itself in the market, not a list that forgets which one was asked for', async () => {
    const row = { ticker: 'A/B 50%', id: '2:0', name: 'DIESEL' };
    const hub = new UniverseHubService({ get: () => of({ data: [row] }) } as never);
    // The market reads the token from the path. It has no `tick` parameter.
    expect((await firstValueFrom(hub.op20$()))![0].link).toBe('https://bitcoinuniverse.io/trade/op_return/A%2FB%2050%25');
    expect((await firstValueFrom(hub.alkanes$()))![0].link).toBe('https://bitcoinuniverse.io/trade/alkanes/2%3A0');
  });

  it('keeps a Zcash name of any characters whole', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const router = TestBed.inject(Router);
    for (const tick of ['ZERO', '\u{1D6D1}', 'A/B?', '50%']) {
      const address = router.serializeUrl(router.createUrlTree(['/zcash/protocols', 'zrc20', tick]));
      expect(router.parseUrl(address).root.children['primary'].segments.map(s => s.path)).toEqual(['zcash', 'protocols', 'zrc20', tick]);
    }
  });

  it('never encodes a link inside the app before the router does', () => {
    const root = join(__dirname, '../..');
    const twice = /['"`]\/(?:rune|zcash|dogecoin|fractal|protocols|collection|inscription|sat|name)\/.*encodeURIComponent/;
    const found = readdirSync(root, { recursive: true, encoding: 'utf8' })
      .filter(file => /\.(?:ts|html)$/.test(file) && !file.endsWith('.spec.ts') && !file.endsWith('universe-api.service.ts'))
      .flatMap(file => readFileSync(join(root, file), 'utf8').split('\n').filter(line => twice.test(line)).map(line => file + ': ' + line.trim()));
    expect(found).toEqual([]);
  });

  it('still opens links shared while they were encoded twice', () => {
    expect(runeReference('840000%3A41')).toBe('840000:41');
    expect(runeReference(' DOG•GO•TO•THE•MOON ')).toBe('DOG•GO•TO•THE•MOON');
    expect(runeReference('%zz')).toBe('%zz');
    expect(runeReference(null)).toBe('');
  });
});
