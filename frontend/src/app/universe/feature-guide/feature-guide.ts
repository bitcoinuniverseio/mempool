/**
 * A three-step picture of how a feature works, chosen by route.
 *
 * Every feature page gets the same visual: three icons joined by arrows, a
 * one-line summary and two live places to go next. It reads the same whether
 * the page's own data loaded or not, so a page whose source is quiet still
 * explains itself at a glance instead of showing a single grey line.
 */
export type GuideIcon =
  | 'wallet' | 'coins' | 'send' | 'shield' | 'lock' | 'key' | 'link' | 'bolt' | 'cube'
  | 'pickaxe' | 'globe' | 'node' | 'clock' | 'check' | 'search' | 'file' | 'eye-off'
  | 'users' | 'swap' | 'chart' | 'layers' | 'gauge' | 'sparkle' | 'stamp' | 'server';

export interface GuideStep {
  readonly icon: GuideIcon;
  readonly label: string;
}

export interface GuideLink {
  readonly label: string;
  readonly path: string;
}

export interface FeatureGuide {
  readonly summary: string;
  readonly steps: readonly [GuideStep, GuideStep, GuideStep];
  readonly links: readonly [GuideLink, GuideLink];
}

const s = (icon: GuideIcon, label: string): GuideStep => ({ icon, label });
const BLOCKS: GuideLink = { label: 'Latest blocks', path: '/blocks' };
const WALLET: GuideLink = { label: 'Track a wallet', path: '/portfolio' };
const FEES: GuideLink = { label: 'Fees now', path: '/mempool-block/0' };
const MINING: GuideLink = { label: 'Mining pools', path: '/mining' };
const SIGN_CHECK: GuideLink = { label: 'Check before you sign', path: '/tools/psbt' };
const FOLLOW: GuideLink = { label: 'Follow the money', path: '/intelligence/transaction-graph' };
const PAST: GuideLink = { label: 'Time machine', path: '/intelligence/time-machine' };
const SEND_TEST: GuideLink = { label: 'Test before you send', path: '/tools/package' };

/** Longest whole-segment prefix wins. */
const GUIDES: ReadonlyArray<readonly [string, FeatureGuide]> = [
  ['ark', { summary: 'Fast, cheap payments that settle back to Bitcoin.', steps: [s('coins', 'Join a round'), s('bolt', 'Pay instantly'), s('cube', 'Settle on Bitcoin')], links: [BLOCKS, FEES] }],
  ['rgb', { summary: 'Tokens that live off-chain, anchored to Bitcoin.', steps: [s('file', 'Get a contract file'), s('check', 'Check it here'), s('cube', 'Anchored on Bitcoin')], links: [{ label: 'Tokens and art', path: '/protocols' }, BLOCKS] }],
  ['taproot-assets', { summary: 'Assets on Bitcoin, sent over Lightning.', steps: [s('coins', 'Mint an asset'), s('bolt', 'Send on Lightning'), s('cube', 'Proof on Bitcoin')], links: [{ label: 'Tokens and art', path: '/protocols' }, BLOCKS] }],
  ['payments/payjoin', { summary: 'Both sides add coins, so no one can tell who paid.', steps: [s('wallet', 'Sender proposes'), s('users', 'Receiver adds a coin'), s('eye-off', 'Payment looks normal')], links: [WALLET, FEES] }],
  ['payments/silent', { summary: 'One public address, a fresh one for every payment.', steps: [s('key', 'Share one address'), s('send', 'Sender makes a new one'), s('eye-off', 'Nobody links them')], links: [WALLET, BLOCKS] }],
  ['payments/lnurl', { summary: 'Scan one QR to pay, withdraw or log in.', steps: [s('search', 'Scan a code'), s('bolt', 'Wallet asks the server'), s('check', 'Done in one tap')], links: [WALLET, FEES] }],
  ['payments/lightning-address', { summary: 'An email-style address for Lightning payments.', steps: [s('link', 'name@domain'), s('bolt', 'Wallet finds the node'), s('check', 'Paid')], links: [WALLET, FEES] }],
  ['payments/nwc', { summary: 'Let apps request payments from your wallet, safely.', steps: [s('link', 'Connect an app'), s('lock', 'Set a budget'), s('bolt', 'App pays for you')], links: [WALLET, FEES] }],
  ['payments/zaps', { summary: 'Tip posts on Nostr with Lightning.', steps: [s('sparkle', 'Like a post'), s('bolt', 'Send sats'), s('check', 'Receipt on Nostr')], links: [WALLET, FEES] }],
  ['payments', { summary: 'Ways to pay and get paid with Bitcoin.', steps: [s('wallet', 'Pick a wallet'), s('send', 'Send or request'), s('check', 'Confirmed on-chain')], links: [WALLET, FEES] }],
  ['lightning', { summary: 'Instant payments through a network of channels.', steps: [s('coins', 'Open a channel'), s('bolt', 'Pay through peers'), s('cube', 'Close to Bitcoin')], links: [BLOCKS, FEES] }],
  ['liquid', { summary: 'A Bitcoin sidechain for fast, private transfers.', steps: [s('send', 'Peg in BTC'), s('eye-off', 'Move L-BTC privately'), s('coins', 'Peg out')], links: [BLOCKS, FEES] }],
  ['ecash', { summary: 'Private digital cash backed by bitcoin.', steps: [s('server', 'Pick a mint'), s('coins', 'Get ecash tokens'), s('eye-off', 'Spend privately')], links: [WALLET, FEES] }],
  ['fractal', { summary: 'A Bitcoin-compatible chain with faster blocks.', steps: [s('cube', 'Fractal blocks'), s('coins', 'CAT-20 tokens'), s('link', 'Merged with Bitcoin')], links: [BLOCKS, MINING] }],
  ['protocols/bitcoin-staking', { summary: 'Stake bitcoin to secure other chains, without bridges.', steps: [s('lock', 'Lock BTC'), s('shield', 'Secure a chain'), s('coins', 'Unlock later')], links: [BLOCKS, WALLET] }],
  ['staking', { summary: 'Stake bitcoin to secure other chains, without bridges.', steps: [s('lock', 'Lock BTC'), s('shield', 'Secure a chain'), s('coins', 'Unlock later')], links: [BLOCKS, WALLET] }],
  ['l2', { summary: 'Move bitcoin to other networks and back.', steps: [s('lock', 'Lock on Bitcoin'), s('layers', 'Use on the L2'), s('check', 'Withdraw with proof')], links: [BLOCKS, FEES] }],
  ['mining/stratum-v2', { summary: 'Miners choose the payments in their own blocks.', steps: [s('pickaxe', 'Miner connects'), s('file', 'Builds a template'), s('cube', 'Finds a block')], links: [MINING, BLOCKS] }],
  ['stratum', { summary: 'Miners choose the payments in their own blocks.', steps: [s('pickaxe', 'Miner connects'), s('file', 'Builds a template'), s('cube', 'Finds a block')], links: [MINING, BLOCKS] }],
  ['mining/decentralized', { summary: 'Mining without a single pool in control.', steps: [s('users', 'Many miners'), s('file', 'Own block templates'), s('coins', 'Fair payouts')], links: [MINING, BLOCKS] }],
  ['mining', { summary: 'Who finds blocks and how much they earn.', steps: [s('pickaxe', 'Pools mine'), s('cube', 'A block is found'), s('coins', 'Reward paid')], links: [MINING, BLOCKS] }],
  ['intelligence/timestamps', { summary: 'Prove a file existed at a point in time.', steps: [s('file', 'Hash your file'), s('stamp', 'Stamp it'), s('cube', 'Anchored in a block')], links: [{ label: 'Stamp a file', path: '/tools/timestamp/stamp' }, BLOCKS] }],
  ['tools/timestamp', { summary: 'Prove a file existed at a point in time.', steps: [s('file', 'Hash your file'), s('stamp', 'Stamp it'), s('cube', 'Anchored in a block')], links: [{ label: 'Calendars', path: '/intelligence/timestamps/calendars' }, BLOCKS] }],
  ['intelligence/reserves', { summary: 'Check that a custodian holds what it owes.', steps: [s('server', 'Provider publishes'), s('search', 'We check on-chain'), s('check', 'Covered or not')], links: [BLOCKS, WALLET] }],
  ['reserves', { summary: 'Check that a custodian holds what it owes.', steps: [s('server', 'Provider publishes'), s('search', 'We check on-chain'), s('check', 'Covered or not')], links: [BLOCKS, WALLET] }],
  ['intelligence/quantum', { summary: 'Which coins a future quantum computer could reach.', steps: [s('key', 'Public keys shown'), s('gauge', 'Risk measured'), s('shield', 'Move to safety')], links: [BLOCKS, WALLET] }],
  ['intelligence/utxo-set', { summary: 'Every unspent coin, counted.', steps: [s('coins', 'All coins'), s('chart', 'Grouped by type'), s('check', 'Matches supply')], links: [BLOCKS, { label: 'Charts', path: '/graphs' }] }],
  ['utxo-set', { summary: 'Every unspent coin, counted.', steps: [s('coins', 'All coins'), s('chart', 'Grouped by type'), s('check', 'Matches supply')], links: [BLOCKS, { label: 'Charts', path: '/graphs' }] }],
  ['utreexo', { summary: 'Run a full node with a tiny fraction of the storage.', steps: [s('coins', 'Coin set'), s('layers', 'Compressed to proofs'), s('node', 'Light full node')], links: [BLOCKS, { label: 'Node tools', path: '/node/bootstrap' }] }],
  ['intelligence/incidents', { summary: 'Unusual chain events, as they happen.', steps: [s('search', 'Watch the chain'), s('gauge', 'Spot the unusual'), s('clock', 'Log the time')], links: [BLOCKS, MINING] }],
  ['intelligence/transaction-graph', { summary: 'See where coins came from and where they went.', steps: [s('search', 'Pick a payment'), s('link', 'See what it links to'), s('coins', 'Follow the coins')], links: [WALLET, PAST] }],
  ['intelligence/time-machine', { summary: 'See what was waiting at any saved block.', steps: [s('clock', 'Pick a block'), s('layers', 'See what was waiting'), s('gauge', 'Compare the fees')], links: [FEES, FOLLOW] }],
  ['intelligence', { summary: 'Live insight into blocks, fees and the mempool.', steps: [s('cube', 'Read the chain'), s('chart', 'Measure it'), s('sparkle', 'Show what matters')], links: [FOLLOW, PAST] }],
  ['labs/consensus', { summary: 'Proposed Bitcoin upgrades, tested side by side.', steps: [s('file', 'A proposal'), s('check', 'Tests run'), s('chart', 'Results compared')], links: [BLOCKS, { label: 'Docs', path: '/docs' }] }],
  ['labs', { summary: 'Experiments on live Bitcoin data.', steps: [s('cube', 'Live data'), s('sparkle', 'Try an idea'), s('chart', 'See the result')], links: [BLOCKS, FEES] }],
  ['network/global', { summary: 'Bitcoin nodes around the world.', steps: [s('node', 'Nodes connect'), s('globe', 'Spread worldwide'), s('gauge', 'Health measured')], links: [BLOCKS, { label: 'Check your node', path: '/network/global/self-check' }] }],
  ['network/light-client', { summary: 'Light wallets that keep your addresses private.', steps: [s('server', 'Nodes publish filters'), s('wallet', 'Wallet checks locally'), s('eye-off', 'Nothing revealed')], links: [WALLET, BLOCKS] }],
  ['network', { summary: 'How new blocks spread across the network.', steps: [s('pickaxe', 'Block found'), s('globe', 'Relayed to peers'), s('clock', 'Seconds to everyone')], links: [BLOCKS, MINING] }],
  ['node/bootstrap', { summary: 'Get a node running in hours, not days.', steps: [s('file', 'Download a snapshot'), s('check', 'Verify it'), s('node', 'Node is live')], links: [BLOCKS, { label: 'Security', path: '/node/security/advisories' }] }],
  ['node/security', { summary: 'Known issues and safe versions for your node.', steps: [s('node', 'Your version'), s('shield', 'Known issues'), s('check', 'Safe to run')], links: [BLOCKS, { label: 'Fast setup', path: '/node/bootstrap' }] }],
  ['node', { summary: 'Your own Bitcoin node, at a glance.', steps: [s('node', 'Run a node'), s('check', 'Verify everything'), s('shield', 'Trust no one')], links: [BLOCKS, FEES] }],
  ['offchain/coinswap', { summary: 'Swap coins with a stranger to break the trail.', steps: [s('coins', 'Your coins'), s('swap', 'Swap with a maker'), s('eye-off', 'Trail broken')], links: [FOLLOW, WALLET] }],
  ['offchain/statechains', { summary: 'Hand over a coin without a transaction.', steps: [s('key', 'Share a key'), s('swap', 'Pass ownership'), s('coins', 'Withdraw any time')], links: [WALLET, FEES] }],
  ['offchain', { summary: 'Move bitcoin without waiting for blocks.', steps: [s('lock', 'Lock coins'), s('bolt', 'Move off-chain'), s('cube', 'Settle on Bitcoin')], links: [WALLET, FEES] }],
  ['privacy', { summary: 'Mix coins with others so they are harder to trace.', steps: [s('users', 'Join others'), s('swap', 'Coins mixed'), s('eye-off', 'Hard to follow')], links: [FOLLOW, WALLET] }],
  ['swaps', { summary: 'Swap between Bitcoin, Lightning and Liquid.', steps: [s('coins', 'Send one kind'), s('swap', 'Atomic swap'), s('check', 'Receive the other')], links: [WALLET, FEES] }],
  ['contracts/dlc', { summary: 'Bets and contracts settled by a trusted price feed.', steps: [s('file', 'Agree terms'), s('globe', 'Oracle signs result'), s('coins', 'Winner paid')], links: [BLOCKS, FEES] }],
  ['dlc', { summary: 'Bets and contracts settled by a trusted price feed.', steps: [s('file', 'Agree terms'), s('globe', 'Oracle signs result'), s('coins', 'Winner paid')], links: [BLOCKS, FEES] }],
  ['vaults', { summary: 'Coins that can be clawed back if stolen.', steps: [s('lock', 'Lock in a vault'), s('clock', 'Wait period'), s('shield', 'Cancel if stolen')], links: [WALLET, BLOCKS] }],
  ['mempool/rbf', { summary: 'Payments replaced with a higher fee.', steps: [s('send', 'Payment sent'), s('gauge', 'Fee raised'), s('check', 'New one confirms')], links: [FEES, BLOCKS] }],
  ['rbf', { summary: 'Payments replaced with a higher fee.', steps: [s('send', 'Payment sent'), s('gauge', 'Fee raised'), s('check', 'New one confirms')], links: [FEES, BLOCKS] }],
  ['mempool', { summary: 'Payments waiting for a block.', steps: [s('send', 'Payment sent'), s('clock', 'Waits in line'), s('cube', 'Mined in a block')], links: [FEES, PAST] }],
  ['tools/psbt', { summary: 'See who a payment file pays before you sign it.', steps: [s('file', 'Open the file'), s('search', 'See who is paid'), s('key', 'Sign in your wallet')], links: [SEND_TEST, FEES] }],
  ['tools/package', { summary: 'Find out if a payment would go through.', steps: [s('file', 'Paste it signed'), s('node', 'Our node tests it'), s('send', 'Send when ready')], links: [{ label: 'Send it', path: '/tx/push' }, SIGN_CHECK] }],
  ['tools', { summary: 'Build and check Bitcoin scripts and payments.', steps: [s('file', 'Paste or build'), s('search', 'We check it'), s('check', 'Ready to use')], links: [SIGN_CHECK, SEND_TEST] }],
  ['wildkin', { summary: 'Digital creatures recorded on Bitcoin.', steps: [s('sparkle', 'A creature'), s('users', 'Its family'), s('cube', 'Kept on-chain')], links: [{ label: 'Tokens and art', path: '/protocols' }, BLOCKS] }],
];

/** Pages that open with their own picture of how it works. */
const OWN_PICTURE = new Set(['l2', 'wildkin', 'wildkin/creatures', 'wildkin/bloodlines', 'network/propagation', 'network/policy', 'network/nodes', 'network/templates', 'fractal', 'fractal/cat20', 'taproot-assets', 'lightning/offers', 'ark', 'utxo-set', 'intelligence/utxo-set', 'network/light-client/filters', 'network/light-client/verify', 'network/light-client/privacy', 'network/light-client/providers', 'node/bootstrap/snapshots', 'node/bootstrap/verify', 'node/bootstrap/chainstates', 'tools/timestamp', 'intelligence/timestamps', 'intelligence/timestamps/batches', 'intelligence/timestamps/calendars', 'node/security', 'node/security/artifacts', 'node/security/advisories', 'node/security/releases', 'node/security/configuration', 'node/security/upgrade', 'contracts/dlc', 'contracts/dlc/oracles', 'contracts/dlc/events', 'contracts/dlc/inspect', 'contracts/dlc/simulate', 'ark/vpack', 'ark/vpack/verify', 'ark/vpack/translate', 'ark/exit', 'ark/exit/simulate', 'ark/backups', 'ark/providers', 'network/global', 'network/global/nodes', 'network/global/seeds', 'network/global/snapshots', 'network/global/self-check', 'ecash', 'ecash/inspect', 'ecash/cashu', 'ecash/fedimint', 'protocols/bitcoin-staking', 'protocols/bitcoin-staking/delegations', 'protocols/bitcoin-staking/finality-providers', 'protocols/bitcoin-staking/parameters', 'protocols/bitcoin-staking/evidence', 'protocols/bitcoin-staking/reconciliation', 'mining/decentralized', 'mining/decentralized/datum', 'mining/decentralized/p2pool', 'mining/decentralized/braidpool', 'mining/decentralized/compare', 'intelligence/reserves', 'intelligence/reserves/verify', 'intelligence/reserves/providers', 'tools/timestamp/stamp', 'tools/timestamp/verify', 'node/bootstrap', 'network/light-client', 'offchain/utxo', 'offchain/recovery', 'offchain/coinswap', 'offchain/coinswap/inspect', 'offchain/statechains', 'offchain/statechains/operators', 'offchain/statechains/verify', 'payments/payjoin/playground', 'payments/payjoin/directory', 'payments/nwc', 'payments/zaps', 'payments/lnurl', 'swaps/submarine', 'swaps/reverse', 'swaps/chain']);

export function featureGuideFor(url: string): FeatureGuide | null {
  const path = (url || '').split(/[?#]/)[0].replace(/^\/+|\/+$/g, '')
    .replace(/^(testnet4?|signet|regtest|liquid(testnet)?|dogecoin|zcash)\/(?=.)/, '');
  if (OWN_PICTURE.has(path)) { return null; }
  let best: FeatureGuide | null = null;
  let bestLength = -1;
  for (const [prefix, guide] of GUIDES) {
    if ((path === prefix || path.startsWith(prefix + '/')) && prefix.length > bestLength) {
      best = guide;
      bestLength = prefix.length;
    }
  }
  return best;
}
