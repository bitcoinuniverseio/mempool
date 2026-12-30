const ZORDINALS = 'https://zordinals.run';
const RUNE_ID = /^(0|[1-9][0-9]*):(0|[1-9][0-9]*)$/;
const INSCRIPTION_ID = /^[0-9a-f]{64}i(0|[1-9][0-9]*)$/;

/**
 * The same Zcash asset in Zordinals, where it can be traded or sent.
 *
 * Mainnet only: a test asset must never lead to a real market. A ZRC-20 token
 * read under another ruleset than the one Zordinals reads is another token, so
 * it gets no link.
 */
export function zordinalsLink(protocol: string, reference: string, payload: { network?: unknown; lens?: unknown } | null): string | null {
  if (payload?.network !== 'mainnet') {return null;}
  switch (protocol) {
    case 'zrc20':
      return payload.lens === 'zord' && reference.trim() && reference !== '.' && reference !== '..'
        ? `${ZORDINALS}/tokens/${encodeURIComponent(reference)}` : null;
    case 'zrunes':
      return RUNE_ID.test(reference) ? `${ZORDINALS}/zrunes/${reference}` : null;
    case 'zerdinals':
      return INSCRIPTION_ID.test(reference) ? `${ZORDINALS}/zerdinal/${reference}` : null;
    default:
      return null;
  }
}
