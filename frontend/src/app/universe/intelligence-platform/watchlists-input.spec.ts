// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { of } from 'rxjs';
import { WatchlistsComponent, detectKind } from './watchlists.component';

function page() {
  const api = { addWatchlistEntity$: vi.fn(() => of({})), addWatchlistRule$: vi.fn(() => of({})), getWatchlists$: () => of({ watchlists: [] }) };
  return { api, view: new WatchlistsComponent(api as any, { key: 'made-up' } as any, { markForCheck: vi.fn() } as any) };
}

describe('what a person pastes into a watch list', () => {
  it.each([
    ['1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa', 'address'],
    [' ' + 'A'.repeat(64) + ' ', 'txid'],
    ['a'.repeat(64) + ':0', 'outpoint'],
    ['wpkh([d34db33f/84h/0h/0h]xpub/0/*)#checksum', 'descriptor'],
  ])('recognises %s', (text, kind) => expect(detectKind(text)).toBe(kind));

  it.each(['xprv' + 'A'.repeat(107), Array(11).fill('abandon').join(' ') + ' about', 'xpub' + 'A'.repeat(107)])('does not send %s', (text) => {
    const { api, view } = page();
    view.entityRaw['w'] = text;
    expect(view.refusal(text)).toBeTruthy();
    view.addEntity('w');
    expect(api.addWatchlistEntity$).not.toHaveBeenCalled();
  });

  it('does not carry an amount from one alert to the next', () => {
    const { api, view } = page();
    view.ruleCondition['w'] = 'value_transfer';
    view.ruleThreshold['w'] = 5000;
    view.ruleCondition['w'] = 'confirmation';
    view.pick('w');
    view.addRule('w');
    expect(api.addWatchlistRule$).toHaveBeenCalledWith('w', 'confirmation', 'in_app', undefined, undefined);
  });
});
