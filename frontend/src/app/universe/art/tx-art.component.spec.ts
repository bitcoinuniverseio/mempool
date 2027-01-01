import { describe, expect, it } from 'vitest';
import { Subject } from 'rxjs';
import { TxArtComponent } from './tx-art.component';
import { TxArt } from './onchain-art.service';

const ART = { txid: 'a', inscriptions: [{ id: 'ai0', kind: 'image', size: 10 }] } as unknown as TxArt;

function open() {
  const reads: { txid: string; answer: Subject<TxArt | null> }[] = [];
  const service = { available: true, tx$: (txid: string) => { const answer = new Subject<TxArt | null>(); reads.push({ txid, answer }); return answer; } };
  const component = new TxArtComponent(service as never, { markForCheck: () => undefined } as never, {} as never);
  const loaded: (TxArt | null)[] = [];
  component.loaded.subscribe((art) => loaded.push(art));
  const set = (txid: string, revision: string | null) => { component.txid = txid; component.revision = revision; component.ngOnChanges(); };
  const answer = (index: number, art: TxArt | null) => { reads[index].answer.next(art); reads[index].answer.complete(); };
  return { component, reads, loaded, set, answer };
}

describe('the art of a transaction', () => {
  it('is read once when the status becomes known after or during the read', () => {
    for (const during of [true, false]) {
      const page = open();
      page.set('a', null);
      if (during) { page.set('a', 'hash'); }
      page.answer(0, ART);
      if (!during) { page.set('a', 'hash'); }
      expect(page.reads.length).toBe(1);
      expect(page.component.art).toBe(ART);
      expect(page.loaded).toEqual([ART]);
    }
  });

  it('is read again when the first read failed', () => {
    const page = open();
    page.set('a', null);
    page.answer(0, null);
    page.set('a', 'hash');
    expect(page.reads.length).toBe(2);
    page.answer(1, ART);
    expect(page.component.art).toBe(ART);
  });

  it('stays on screen while a confirmation is read, and when that read fails', () => {
    const page = open();
    page.set('a', 'unconfirmed');
    page.answer(0, ART);
    page.set('a', 'hash');
    expect(page.reads.length).toBe(2);
    expect(page.component.art).toBe(ART);
    page.answer(1, null);
    expect(page.component.art).toBe(ART);
    expect(page.loaded).not.toContain(null);
  });

  it('leaves at once when another transaction opens', async () => {
    const page = open();
    page.set('a', 'hash');
    page.answer(0, ART);
    page.set('b', null);
    await Promise.resolve();
    expect(page.component.art).toBe(null);
    expect(page.loaded).toEqual([ART, null]);
    expect(page.reads[1].txid).toBe('b');
  });
});
