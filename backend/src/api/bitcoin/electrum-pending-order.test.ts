import { newestFirst } from './electrum-transaction-page';

describe('order of an address history', () => {
  it('puts a payment with a pending parent (height -1) before every confirmed one', () => {
    const history = [
      { tx_hash: 'old', height: 100 },
      { tx_hash: 'new', height: 900000 },
      { tx_hash: 'pending', height: 0 },
      { tx_hash: 'pending-parent', height: -1 },
    ];
    history.sort(newestFirst);
    expect(history.map(row => row.tx_hash)).toEqual(['pending', 'pending-parent', 'new', 'old']);
  });

  it('keeps the server order inside one block and among pending payments', () => {
    const history = [
      { tx_hash: 'a', height: -1 }, { tx_hash: 'b', height: 0 }, { tx_hash: 'c', height: 7 }, { tx_hash: 'd', height: 7 },
    ];
    history.sort(newestFirst);
    expect(history.map(row => row.tx_hash)).toEqual(['a', 'b', 'c', 'd']);
  });
});
