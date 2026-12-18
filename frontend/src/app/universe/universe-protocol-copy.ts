/**
 * Human descriptions for the protocols in the registry.
 *
 * The registry is a machine contract: ids, authorities, release status. It
 * carries no prose, and prose is what a visitor needs to understand what they
 * are looking at. Each entry here is written to be true whether or not the
 * explorer can currently read that protocol, and says what kind of on-chain
 * action it produces rather than what it is worth.
 */

export interface ProtocolCopy {
  /** One or two sentences: what this is, in plain language. */
  readonly summary: string;
  /** The action words this protocol produces on chain. */
  readonly actions: readonly string[];
  /** How to read the evidence for it on a transaction page. */
  readonly howToRead?: string;
}

const FAMILY_COPY: Record<string, ProtocolCopy> = {
  ORDINALS: {
    summary: $localize`:@@universe.copy.family-ordinals:Art, text and files saved directly on Bitcoin.`,
    actions: ['inscribe', 'transfer'],
  },
  RUNES: {
    summary: $localize`:@@universe.copy.family-runes:Tokens that live on Bitcoin and move with regular payments.`,
    actions: ['etch', 'mint', 'transfer'],
  },
  ALKANES: {
    summary: $localize`:@@universe.copy.family-alkanes:Apps and tokens built on top of Bitcoin.`,
    actions: ['deploy', 'call', 'transfer'],
  },
  STAMPS: {
    summary: $localize`:@@universe.copy.family-stamps:Images stored on Bitcoin for good.`,
    actions: ['stamp', 'deploy', 'mint', 'transfer'],
  },
  ATOMICALS: {
    summary: $localize`:@@universe.copy.family-atomicals:Collectibles and names tied to individual bitcoin units.`,
    actions: ['mint', 'transfer', 'claim'],
  },
  'OP DATA': {
    summary: $localize`:@@universe.copy.family-op-data:Tokens written as short notes inside Bitcoin payments.`,
    actions: ['deploy', 'mint', 'transfer'],
  },
  OTHER: {
    summary: $localize`:@@universe.copy.family-other:Extra features people have built on top of Bitcoin.`,
    actions: ['deploy', 'mint', 'transfer'],
  },
};

const PROTOCOL_COPY: Record<string, ProtocolCopy> = {
  names: {
    summary: $localize`:@@universe.copy.names:Names people own on Bitcoin, and who held them before.`,
    actions: ['register', 'transfer'],
  },
  ordinals: {
    summary: $localize`:@@universe.copy.ordinals:Art, text and files saved directly on Bitcoin, each one tied to a single sat.`,
    actions: ['inscribe', 'reveal', 'transfer'],
  },
  rare_sats: {
    summary: $localize`:@@universe.copy.rare-sats:Special sats, like the first one of each block or halving. Rarity comes from Bitcoin's own schedule.`,
    actions: ['transfer'],
  },
  runes: {
    summary: $localize`:@@universe.copy.runes:Tokens that live on Bitcoin. You can send, mint or burn them like regular coins.`,
    actions: ['etch', 'mint', 'transfer', 'burn'],
  },
  brc20: {
    summary: $localize`:@@universe.copy.brc20:The first popular tokens on Bitcoin, created from short text inscriptions.`,
    actions: ['deploy', 'mint', 'transfer'],
  },
  stamps: {
    summary: $localize`:@@universe.copy.stamps:Images stored on Bitcoin in a way that can never be removed.`,
    actions: ['stamp', 'transfer'],
  },
  src20: {
    summary: $localize`:@@universe.copy.src20:Tokens built on Bitcoin Stamps.`,
    actions: ['deploy', 'mint', 'transfer'],
  },
  alkanes: {
    summary: $localize`:@@universe.copy.alkanes:Apps and tokens that run on top of Bitcoin.`,
    actions: ['deploy', 'call', 'transfer'],
  },
  mezcal: {
    summary: $localize`:@@universe.copy.mezcal:A Bitcoin token you can create, mint and send.`,
    actions: ['etch', 'mint', 'transfer'],
  },
  dust20: {
    summary: $localize`:@@universe.copy.dust20:Tokens carried by very small Bitcoin payments.`,
    actions: ['deploy', 'mint', 'transfer'],
  },
  arc20: {
    summary: $localize`:@@universe.copy.arc20:Tokens where every unit is backed by one sat.`,
    actions: ['mint', 'transfer'],
  },
  atomicals_nft: {
    summary: $localize`:@@universe.copy.atomicals-nft:Collectibles tied to individual sats.`,
    actions: ['mint', 'transfer'],
  },
  realms: {
    summary: $localize`:@@universe.copy.realms:Short names on Bitcoin, written with a leading plus sign, like +satoshi.`,
    actions: ['claim', 'transfer'],
  },
  bitmap: {
    summary: $localize`:@@universe.copy.bitmap:Own a Bitcoin block as a numbered piece of a digital map.`,
    actions: ['claim', 'transfer'],
  },
  tap: {
    summary: $localize`:@@universe.copy.tap:Inscription tokens with extra features, like approved transfers.`,
    actions: ['deploy', 'mint', 'transfer'],
  },
  dmt: {
    summary: $localize`:@@universe.copy.dmt:Assets created from patterns found in Bitcoin blocks.`,
    actions: ['deploy', 'mint'],
  },
  op_return: {
    summary: $localize`:@@universe.copy.op-return:Tokens written as short notes inside Bitcoin payments.`,
    actions: ['deploy', 'mint', 'transfer'],
  },
  doginals: {
    summary: $localize`:@@universe.copy.doginals:Art, text and files saved directly on Dogecoin.`,
    actions: ['inscribe', 'transfer'],
  },
  drc20: {
    summary: $localize`:@@universe.copy.drc20:Tokens on Dogecoin, created from short text inscriptions.`,
    actions: ['deploy', 'mint', 'transfer'],
  },
  dunes: {
    summary: $localize`:@@universe.copy.dunes:Tokens that live on Dogecoin and move with regular payments.`,
    actions: ['etch', 'mint', 'transfer'],
  },
  tap_doge: {
    summary: $localize`:@@universe.copy.tap-doge:Inscription tokens on Dogecoin, held by address.`,
    actions: ['deploy', 'mint', 'transfer'],
  },
  zerdinals: {
    summary: $localize`:@@universe.copy.zerdinals:Art, text and files saved directly on Zcash.`,
    actions: ['inscribe', 'transfer'],
  },
  zrunes: {
    summary: $localize`:@@universe.copy.zrunes:Tokens that live on Zcash and move with regular payments.`,
    actions: ['etch', 'mint', 'transfer'],
  },
  zrc20: {
    summary: $localize`:@@universe.copy.zrc20:Tokens on Zcash, held by address.`,
    actions: ['deploy', 'mint', 'transfer'],
  },
};

/** Copy for one protocol, falling back to its family and then to a generic line. */
export function protocolCopy(protocolId: string, family: string): ProtocolCopy {
  const exact = PROTOCOL_COPY[protocolId];
  if (exact) {return exact;}
  const normalized = (family || 'OTHER').toUpperCase().replace(/[_-]+/g, ' ').trim();
  return FAMILY_COPY[normalized] ?? FAMILY_COPY.OTHER;
}
