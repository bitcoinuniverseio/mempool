import { firstValueFrom, of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { UniverseHubService } from './universe-hub.service';

const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();

async function floorOf(timestamp: unknown) {
  const row = { slug: 'nodemonkes', floor: 2_720_000, listedCount: 315, sevenDayChange: 7.1, thirtyDayChange: 43.6, timestamp };
  const hub = new UniverseHubService({ get: vi.fn(() => of({ data: [row] })) } as never);
  return (await firstValueFrom(hub.floors$(['nodemonkes'])))?.get('nodemonkes');
}

describe('collection floors', () => {
  it('dates a floor that is more than a day old and drops the changes that end on it', async () => {
    expect(await floorOf(hoursAgo(9 * 24 + 5))).toMatchObject({ floor: 2_720_000, age: '9 days ago', change7d: null, change30d: null });
    expect(await floorOf(hoursAgo(25))).toMatchObject({ age: '1 day ago', change7d: null });
  });

  it('shows a floor of today as it is', async () => {
    expect(await floorOf(hoursAgo(20))).toMatchObject({ floor: 2_720_000, age: null, change7d: 7.1, change30d: 43.6 });
  });

  it('claims no age for a floor without a readable date', async () => {
    for (const timestamp of [undefined, null, 'soon']) {expect(await floorOf(timestamp)).toMatchObject({ age: null, change7d: 7.1 });}
  });
});
