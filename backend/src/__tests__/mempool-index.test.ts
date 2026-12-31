import { MempoolIndex } from '../api/mempool-index';

describe('which transactions the mempool holds', () => {
  test('answers like a plain set through many arrivals, departures and snapshots', () => {
    const index = new MempoolIndex(), held = new Set<string>();
    let seed = 3, made = 0;
    const random = (n: number): number => { seed = (seed * 48271) % 2147483647; return seed % n; };
    for (let poll = 0; poll < 400; poll++) {
      // Large and small in turn, so that the list of places grows and is compacted.
      const target = poll % 100 < 50 ? 3000 : 20;
      const snapshot = new Set([...held].filter(() => random(100) < (held.size > target ? 60 : 98)));
      while (snapshot.size < target) { snapshot.add('t' + made++); }

      index.beginSnapshot();
      const unknown = [...snapshot].filter(txid => !index.list(txid));
      expect(unknown).toEqual([...snapshot].filter(txid => !held.has(txid)));
      for (const txid of unknown) {
        index.add(txid);
        index.list(txid);
        held.add(txid);
      }
      const gone = index.unlisted();
      expect(gone).toEqual([...held].filter(txid => !snapshot.has(txid)));
      for (const txid of gone) {
        index.delete(txid);
        held.delete(txid);
      }
      expect(index.size).toBe(held.size);
    }
  });

  test('holds a transaction once, and forgets what it never had without harm', () => {
    const index = new MempoolIndex();
    index.rebuild(['a', 'b']);
    index.add('a');
    index.delete('never');
    expect(index.size).toBe(2);
    index.delete('a');
    index.add('a');
    index.beginSnapshot();
    index.list('b');
    expect(index.unlisted()).toEqual(['a']);
  });
});
