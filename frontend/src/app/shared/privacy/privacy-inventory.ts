/**
 * What this app stores and whom it contacts. The privacy page is drawn from
 * these lists, and privacy-inventory.spec.ts fails when the source stores a key
 * or opens an outside connection that is not named here.
 *
 * Rules it follows: ePrivacy Directive 2002/58/EC Article 5(3) (what a visitor
 * did not ask for needs consent before it is stored) and GDPR Article 13 (what
 * must be said). Something that needs consent must not be added to these lists: it
 * needs a banner with an equal way to refuse first.
 */

/** Change it together with FINGERPRINT in the spec whenever a list or a page text changes. */
export const LEGAL_UPDATED = '2026-12-26';
export const LEGAL_OPERATOR = 'Bitcoin Universe';
export const LEGAL_CONTACT = 'legal@bitcoinuniverse.io';
/**
 * How long a log line with a visitor's address can exist, archives and backups
 * included. Null until every place was checked on the machines themselves; the
 * spec keeps the page from being released before that.
 */
export const LOGS_DELETED_WITHIN: string | null = null;
/** The same for the visit statistics the web server makes from its log. They hold addresses too. */
export const STATISTICS_DELETED_WITHIN: string | null = null;

export interface StoredItem {
  id: string;
  /** Exact keys, or a beginning with a star. */
  keys: readonly string[];
  place: 'cookie' | 'browser' | 'visit' | 'database' | 'cache';
  what: string;
  when: string;
  until: string;
}

const UNTIL_CLEARED = $localize`:@@privacy.until-cleared:Until you clear it`;
const ON_CHANGE = $localize`:@@privacy.when-changed:When you change it`;
const ON_SAVE = $localize`:@@privacy.when-saved:When you save something`;

export const STORED_ITEMS: readonly StoredItem[] = [
  { id: 'language', keys: ['lang'], place: 'cookie', what: $localize`:@@privacy.store-language:Language`, when: $localize`:@@privacy.when-language:When you pick a language`, until: $localize`:@@privacy.until-year:One year` },
  { id: 'display', place: 'browser', what: $localize`:@@privacy.store-display:Theme, units, currency and time format`, when: ON_CHANGE, until: UNTIL_CLEARED,
    keys: ['theme-preference', 'rate-unit-preference', 'fiat-preference', 'view-amount-mode', 'timezone-preference', 'time-preference-ltr', 'block-display-mode-preference'] },
  { id: 'charts', place: 'browser', what: $localize`:@@privacy.store-charts:Chart ranges and hidden lines`, when: ON_CHANGE, until: UNTIL_CLEARED,
    keys: ['graphWindowPreference', 'miningWindowPreference', 'lightningWindowPreference', 'inverted-graph', 'cap-outliers', 'fee_rates_legend', 'fees_subsidy_legend',
      'hashrate_difficulty_legend', 'nodes_networks_legend', 'sizes_ln_legend', 'sizes_weights_legend'] },
  { id: 'views', place: 'browser', what: $localize`:@@privacy.store-views:Hidden and opened page parts`, when: ON_CHANGE, until: UNTIL_CLEARED,
    keys: ['audit-preference', 'flow-preference', 'hideWarning', 'universe.block-tx-view', 'universe.pwa.install-dismissed'] },
  { id: 'recent', place: 'browser', what: $localize`:@@privacy.store-recent:Pages and searches you opened lately`, when: $localize`:@@privacy.when-remember:Only if you turn it on`, until: UNTIL_CLEARED,
    keys: ['universe.recent.v1', 'universe.recent.v2', 'universe.command.recent.v1', 'universe.recent.on'] },
  { id: 'saved', place: 'browser', what: $localize`:@@privacy.store-saved:Saved pages, searches and settings`, when: ON_SAVE, until: UNTIL_CLEARED,
    keys: ['universe.bookmarks.v1', 'universe.bookmarks.v2', 'universe.command.saved.v1', 'universe.preferences.v1', 'universe.preferences.v2'] },
  { id: 'watchlist', place: 'browser', what: $localize`:@@privacy.store-watchlist:Watched addresses and alert settings`, when: ON_SAVE, until: UNTIL_CLEARED,
    keys: ['universe.portfolio.watchlist.v1', 'universe.portfolio.alert-rule.v1', 'universe.portfolio.alerts-seen.v1', 'universe.portfolio.alert-baseline.v1'] },
  { id: 'vault', place: 'database', what: $localize`:@@privacy.store-vault:Your portfolio, encrypted with your passphrase`, when: ON_SAVE, until: UNTIL_CLEARED, keys: ['universe-portfolio-vault'] },
  { id: 'access-key', place: 'browser', what: $localize`:@@privacy.store-key:Your API key`, when: $localize`:@@privacy.when-key:When you create or enter one`, until: UNTIL_CLEARED,
    keys: ['universe.intelligence.owner-key*'] },
  { id: 'offline', place: 'cache', what: $localize`:@@privacy.store-offline:Copies of pages for use without a connection`, when: $localize`:@@privacy.when-visit:When you visit`, until: $localize`:@@privacy.until-replaced:Until a newer copy replaces it`,
    keys: ['universe.shell.v1', 'universe.static.v2', 'universe.api.v2'] },
];

/** Keys of functions this site does not offer. They are read or removed, or written only on a site that has them. */
export const NOT_OFFERED_KEYS: readonly string[] = ['auth', 'authenticatorStatus', 'accel-cta-type', 'hide-accelerator-pref'];

export interface OutsideParty {
  id: string;
  who: string;
  when: string;
  gets: string;
  /** Files of the server that open this connection. */
  files: readonly string[];
}

/** Outside parties, always contacted by our server. The browser contacts nobody but us. */
export const OUTSIDE_PARTIES: readonly OutsideParty[] = [
  { id: 'network', who: $localize`:@@privacy.who-network:The public Bitcoin network`, when: $localize`:@@privacy.on-send:You send a transaction`, gets: $localize`:@@privacy.gets-tx:The transaction. It is public for good`, files: ['rpc-api/jsonrpc.ts'] },
  { id: 'private-relay', who: $localize`:@@privacy.who-relay:A relay we run or chose`, when: $localize`:@@privacy.on-private-send:You send a transaction privately`, gets: $localize`:@@privacy.gets-raw:The transaction`, files: ['api/intelligence/private-submission/private-relay.transport.ts'] },
  { id: 'market', who: 'Satflow, idclub', when: $localize`:@@privacy.on-market:A page shows market prices or token pictures`, gets: $localize`:@@privacy.gets-nothing:Nothing about you`, files: [] },
  { id: 'calendars', who: 'OpenTimestamps', when: $localize`:@@privacy.on-stamp:You create or check a timestamp`, gets: $localize`:@@privacy.gets-digest:A fingerprint of your file, not the file`, files: ['api/intelligence/opentimestamps/ots-calendar-client.ts'] },
  { id: 'payment-target', who: $localize`:@@privacy.who-entered:The service you enter`, when: $localize`:@@privacy.on-check:You check a payment address, mint, node or Payjoin service`, gets: $localize`:@@privacy.gets-entered:What you entered`,
    files: ['api/intelligence/payment-connectivity/payment-connectivity.service.ts', 'api/intelligence/ecash/ecash.service.ts', 'api/intelligence/global-network/global-network.service.ts', 'api/intelligence/payjoin/payjoin.service.ts'] },
  { id: 'webhook', who: $localize`:@@privacy.who-webhook:The webhook address you save`, when: $localize`:@@privacy.on-webhook:An event you asked for happens`, gets: $localize`:@@privacy.gets-event:That event`, files: ['api/intelligence/identity/developer-identity.ts'] },
];
