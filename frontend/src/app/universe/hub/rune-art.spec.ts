import { firstValueFrom, of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { RuneComponent } from '@app/universe/rune/rune.component';
import { UniverseHubService, etchingArt } from './universe-hub.service';

const TXID = 'e7'.repeat(32);
const GENESIS = '0'.repeat(64);

describe('rune artwork', () => {
  it('asks for the picture of an etching, never for a guessed inscription', async () => {
    const data = [TXID, GENESIS, null, 'not-a-txid'].map((etchingTxid, i) => ({ runeId: `840000:${i}`, name: `RUNE${i}`, etchingTxid }));
    const hub = new UniverseHubService({ get: vi.fn(() => of({ data })) } as never);
    const rows = await firstValueFrom(hub.runes$());
    expect(rows?.map(row => row.image)).toEqual([`/api/v1/art/etching/${TXID}`, null, null, null]);
  });

  it('uses the same picture on the rune page, and another parent only when the index names one', () => {
    const art = (rune: object) => RuneComponent.prototype.art.call(null, rune as never);
    expect(art({ etchingTxid: TXID, parentInscriptionId: null })).toBe(etchingArt(TXID));
    expect(art({ etchingTxid: TXID, parentInscriptionId: `${TXID}i0` })).toBe(etchingArt(TXID));
    expect(art({ etchingTxid: GENESIS, parentInscriptionId: null })).toBeNull();
    const other = 'ab'.repeat(32) + 'i2';
    expect(art({ etchingTxid: TXID, parentInscriptionId: other })).toBe(`/hub/ordinals/content/${other}`);
  });
});
