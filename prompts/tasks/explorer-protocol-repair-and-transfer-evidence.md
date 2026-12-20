# Explorer | Repair every authority and prove what arrived

STATUS: pending
OWNER: none
UPDATED: 2026-12-20T12:33:12Z
DONE: Codex independently checked served revisions, partial receipts, provider lag, recovery inputs, branch controls and cross-app issues. See §11.
NEXT: Continue the existing repair in A-2. Prove every transfer and dependency through recovery. Codex retains external and release verification.
BLOCKER: Silent partial results, relay pressure, projection gaps, missing production replay inputs, restore and alert proof, required checks and Wallet decision.
REF: https://github.com/bitcoinuniverseio/mempool/tree/develop/prompts/tasks

## 0. Responsibility and binding inputs

Keep the whole case open until a recipient can distinguish a transfer from incomplete evidence. One accountable implementer follows failures into the actual writer, bridge, storage, contracts, backend, Core and consumer repos through release. No green banner, catalog deletion, audit, demo, skipped fixture or merged PR closes a failure. No financial advice or automatic release of goods.

Read current [AGENTS](https://github.com/bitcoinuniverseio/prompts/blob/main/AGENTS.md#mandatory-task-lifecycle--github-handoff), [CLAUDE](https://github.com/bitcoinuniverseio/prompts/blob/main/CLAUDE.md), [GOOGLE](https://github.com/bitcoinuniverseio/prompts/blob/main/GOOGLE.md), [INDEXERS](https://github.com/bitcoinuniverseio/prompts/blob/main/INDEXERS.md) and [QA rules](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/README.md). Universe only. These supersede older platform, provider, deployment and template instructions. Work locally for preparation. No live mutation in this pass. At launch and before closure list the fresh default branch recursively, diff every header and append, claim only eligible work via fresh SHA and verified unique owner, merge protected changes through review, fence prior owner before reclaim after 24h, checkpoint and release in place. End prompts-only subjects with `[skip ci]`. Preserve sources, IDs, history and completed state. Append new dependencies here before proceeding. No active Explorer task at baseline. Two pending before this addition.

- E https://github.com/bitcoinuniverseio/mempool/blob/develop/prompts/tasks/explorer-bitcoinuniverse-io-product-evolution.md | all 1,601 lines through handoff 18. E1–5 and 11–18 feed gates 0–2 and 6, E6–10 feed gates 3–7. Revalidate prior deliveries including the 81/104 snapshot. Keep the fourteen authority cases HP001/004/013 and WEB002/003/004/014/019/021/029/032/039/045/046 open until proven. Revisit extension and PWA dispositions below. GitHub findings supersede historical Drive sync.
- Q https://github.com/bitcoinuniverseio/mempool/blob/develop/prompts/tasks/qa-explorer-bitcoinuniverse-2026-12-17.md | all 892 lines. Replay lines 11–285 and 297–594 including prior cases and partial fixes, apply 286–296 and 595–605 in gate 6. Lines 606–822 override old conclusions for P0, 823–892 drive gates 3 and 6. Use the exact steps, expected results, cuts and negative cases throughout both sources as binding tests.
- X https://github.com/bitcoinuniverseio/mempool/blob/develop/prompts/tasks/2026-12-18-xloop-pulse-502-protocols-dogecoin-hangs.md | completed 17:20 UTC Dec 18 on 8bcdbb90a. Keep completed. Repeat Pulse live ≥6 checks within 25s, batch 200 within historical ~5s then tighten below, sources ~2s, 28 BTC catalog entries, DOGE live tip, mining reward/block/tx values recomputed and visible. Never freeze old prices, heights or counts as truth.

## 1. Stop contradictory evidence first

2026-12-19 UTC, https://explorer.bitcoinuniverse.io with [chains](https://explorer.bitcoinuniverse.io/api/v1/chains), [manifest](https://explorer.bitcoinuniverse.io/api/v1/universe/protocols), [sources](https://explorer.bitcoinuniverse.io/api/v1/universe/sources), [backend](https://explorer.bitcoinuniverse.io/api/v1/backend-info) and [frontend](https://explorer.bitcoinuniverse.io/resources/config.js). Baseline develop 5f8884f562698c9d81c0398254d22723ae2601f6, frontend ed268abf2, backend 8dc62cecd, registry 1.1.0 source 4f34111c5. Do not transfer proof between builds.

Reported 15:01–05 desktop 1360 and mobile 390 showed Synced with only Mezcal, OP_DROP, DROPS and ChainBloom readable. BTC 980810 and DOGE 6505130 not ready despite sync, ZEC 3693572 ready. BTC sources 4/24 then 3 as the shared Drops feed slipped. Independent public reads 15:07–15:15 saw Drops back, mempool-backend 980810→980811 with chain reads at 980811, DOGE 6505136→6505142 still incomplete, ZEC 3693582 incomplete then 3693603 ready. Separate node, history, address, protocol and operation evidence even on ready chains.

Reproduce [transaction](https://explorer.bitcoinuniverse.io/api/v1/universe/transactions/6fb976ab49dcec017f1e201e84395983204ae1a7c2abf7ced0a85d692e442799) at 15:16:25–38. Inscription i0 answered ok in 8.76s, outpoint 0 not-indexed with unknown attachments in 1.68s at 980341, epochs hash vs 0. Flow answered confirmed with empty inputs/outputs in 7.41s stamped at Atomicals 969052 with a45140afb7f4c1f0fd02df7440a9b52cd9ffb4a5345f6c6ecf8abac240a846a7. [Block at that height](https://explorer.bitcoinuniverse.io/api/block-height/969052) returned 00000000000000000000632115260a94b9abeb62780dae79f4b6261dcb533578. Investigate digest field confusion and aggregator attribution before assuming corruption. This is a contradiction fixture, insufficient to prove current ownership. Ord stayed at [980341](https://explorer.bitcoinuniverse.io/api/block-height/980341) with matching 00000000000000000001f7a566d16e8e3f301253678628ce9a29213e0e3fca7a but ready true and stale by 470. DMT stayed at 919030 with Dec 16 observation. Stamps activity limit=1 returned 502 null checkpoint. Ordinals, Runes, Doginals and Zerdinals returned 404 for that operation. Probe their declared routes instead.

### Manifest join

Each row expands once per listed network and operation. Add registry to every row. Apply route table below, then service and store register and chain rules. Snapshot shows BTC sources at 15:15 UTC and reported heights only. A dash means no matching sample. Resolve all unknowns before acceptance. Each upstream feeds backend-apis through the Explorer gateway to mempool UI, Core and read tools. Objects and activity feed protocol pages, lists/details/holders/events feed chain catalogs, outpoints and flows feed receipts and Pulse, holdings feed address and portfolio, block and individual asset reads feed linked detail. Test all additional real consumers discovered by route search.

Chain/network | Protocol | Live authority | Reads | State / height | Contract / #281 target
---|---|---|---|---|---
bitcoin mainnet | ordinals | ord | outpoint, outpoints-batch, transaction-flow, transactions-batch, address-holdings, inscription, block-inscriptions | stale 980341 | ord
bitcoin mainnet | rare_sats | ord | outpoint, outpoints-batch, transaction-flow, transactions-batch, address-holdings, sat | stale 980341 | ord
bitcoin mainnet | names | index-names | objects | degraded – | index-names
bitcoin mainnet | bitmap | index-bitmap | objects | degraded – | index-bitmap
bitcoin mainnet | unat | index-unat | objects | unconfigured – | index-unat
bitcoin mainnet | runes | ord | outpoint, outpoints-batch, transaction-flow, transactions-batch, address-holdings, rune | stale 980341 | ord
bitcoin mainnet | alkanes | index-alkanes | activity | degraded – | index-alkanes
bitcoin mainnet | mezcal | index-mezcal | activity | ready 980811 | index-mezcal
bitcoin mainnet | stamps | index-stamps | activity | degraded – | index-stamps
bitcoin mainnet | src20 | index-stamps | activity | degraded – | index-stamps
bitcoin mainnet | src101 | index-stamps | activity | degraded – | index-stamps
bitcoin mainnet | atomicals_nft | index-atomicals-nfts-and-realms | activity, outpoint, outpoints-batch, transaction-flow, transactions-batch, address-holdings | degraded 969052 | index-atomicals-nfts-and-realms
bitcoin mainnet | realms | index-atomicals-nfts-and-realms | activity, outpoint, outpoints-batch, transaction-flow, transactions-batch, address-holdings | degraded 969052 | index-atomicals-nfts-and-realms
bitcoin mainnet | subrealms | index-atomicals-nfts-and-realms | outpoint, outpoints-batch, transaction-flow, transactions-batch, address-holdings | degraded 969052 | index-atomicals-nfts-and-realms
bitcoin mainnet | arc20 | index-atomicals | activity | degraded – | index-atomicals
bitcoin mainnet | op_return | index-op20 | activity | unreachable – | index-op20
bitcoin mainnet | op_names | index-op20 | activity | unreachable – | index-op20-op-names
bitcoin mainnet | op_inscriptions | index-opinscriptions | objects | unreachable – | index-opinscriptions
bitcoin mainnet | op_drop | index-drops-and-opdrop | activity | ready 980806 | index-drops-and-opdrop
bitcoin mainnet | drops | index-drops-and-opdrop | activity | ready 980806 | index-drops-and-opdrop
bitcoin mainnet | brc20 | index-brc20 | activity | unconfigured – | index-brc20
bitcoin mainnet | tap | index-tap | activity | degraded – | index-tap
bitcoin mainnet | dmt | index-dmt | activity | degraded 919030 | index-dmt
bitcoin mainnet | dust20 | index-dust20 | activity | degraded – | index-dust20
bitcoin mainnet | block20 | index-block20 | activity | degraded – | index-block20
bitcoin mainnet | chainbloom | index-chainbloom | objects | ready 980806 | index-chainbloom
bitcoin mainnet | patina | index-patina | objects | unconfigured – | retire
bitcoin mainnet | witness_circles | index-witness-circles | objects | unconfigured – | index-witness-circles
bitcoin mainnet | tandem | index-tandem | objects | unconfigured – | retire
fractal mainnet,testnet | cat20 | index-cat20 | activity | – – | index-cat20
bitcoin mainnet | ordex | index-ordinals | registry only | unconfigured – | ordex-journal + objects
bitcoin mainnet | anima | index-anima | status, transitions, transition, items, item, item-history | unconfigured – | retire
dogecoin mainnet | doginals | ord-dogecoin | chain-list, chain-detail | – – | ord-dogecoin
dogecoin mainnet | drc20 | ord-dogecoin | chain-list, chain-detail, holders | – – | ord-dogecoin
dogecoin mainnet | tap_doge | index-doge-tap | activity, chain-list, chain-detail, holders, events | – – | index-doge-tap
dogecoin mainnet | dunes | ord-dogecoin | chain-list, chain-detail | – – | ord-dogecoin
zcash mainnet | zerdinals | index-zcash-metaprotocols | chain-list, chain-detail | – – | index-zcash-metaprotocols
zcash mainnet | zrunes | index-zcash-metaprotocols | chain-list, chain-detail | – – | index-zcash-metaprotocols
zcash mainnet | zrc20 | index-zcash-metaprotocols | chain-list, chain-detail | – – | index-zcash-metaprotocols

Operation | Gateway | Upstream | Authority family
---|---|---|---
activity | GET `/api/v1/universe/protocols/alkanes/activity` | `/token-explorer/alkanes` | index-alkanes
activity | GET `/api/v1/universe/protocols/arc20/activity` | `/token-explorer/arc20` | index-atomicals
activity | GET `/api/v1/universe/protocols/atomicals_nft/activity` | `/token-explorer/atomicals` | index-atomicals-nfts-and-realms
activity | GET `/api/v1/universe/protocols/block20/activity` | `/token-explorer/block20` | index-block20
activity | GET `/api/v1/universe/protocols/brc20/activity` | `/token-explorer/brc20` | index-brc20
activity | GET `/api/v1/universe/protocols/cat20/activity` | `/token-explorer/cat20` | index-cat20
activity | GET `/api/v1/universe/protocols/dmt/activity` | `/token-explorer/dmt` | index-dmt
activity | GET `/api/v1/universe/protocols/drops/activity` | `/drops/token-explorer` | index-drops-and-opdrop
activity | GET `/api/v1/universe/protocols/dust20/activity` | `/token-explorer/dust20` | index-dust20
activity | GET `/api/v1/universe/protocols/mezcal/activity` | `/token-explorer/mezcal` | index-mezcal
activity | GET `/api/v1/universe/protocols/op_drop/activity` | `/op-drop/token-explorer` | index-drops-and-opdrop
activity | GET `/api/v1/universe/protocols/op_names/activity` | `/token-explorer/op20` | index-op20
activity | GET `/api/v1/universe/protocols/op_return/activity` | `/token-explorer/op20` | index-op20
activity | GET `/api/v1/universe/protocols/realms/activity` | `/token-explorer/realms` | index-atomicals-nfts-and-realms
activity | GET `/api/v1/universe/protocols/src101/activity` | `/token-explorer/src101` | index-stamps
activity | GET `/api/v1/universe/protocols/src20/activity` | `/token-explorer/src20` | index-stamps
activity | GET `/api/v1/universe/protocols/stamps/activity` | `/token-explorer/stamps` | index-stamps
activity | GET `/api/v1/universe/protocols/tap/activity` | `/token-explorer/tap` | index-tap
activity | GET `/api/v1/universe/protocols/tap_doge/activity` | `/token-explorer/doge-tap` | index-doge-tap
address-holdings | GET `/api/v1/universe/addresses/:address/holdings` | `/output/:outpoint` | ord
address-holdings | GET `/api/v1/universe/addresses/:address/holdings` | `/v1/atomicals/utxos/:txid/:vout` | index-atomicals-nfts-and-realms
block-inscriptions | GET `/api/v1/universe/blocks/:height/inscriptions` | `/inscriptions/block/:height/:page` | ord
chain-detail | GET `/api/v1/dogecoin/protocols/doge-tap/:ref` | `/token-explorer/doge-tap/assets/:ref` | index-doge-tap
chain-detail | GET `/api/v1/dogecoin/protocols/doginals/:id` | `/inscription/:id` | ord-dogecoin
chain-detail | GET `/api/v1/dogecoin/protocols/drc20/:ticker` | `/api/v1/drc20/tokens/:ticker` | ord-dogecoin
chain-detail | GET `/api/v1/dogecoin/protocols/dunes/:dune` | `/api/v1/dunes/tokens/:dune` | ord-dogecoin
chain-detail | GET `/api/v1/zcash/protocols/zerdinals/:id` | `/zcash-metaprotocols/inscriptions/:id` | index-zcash-metaprotocols
chain-detail | GET `/api/v1/zcash/protocols/zrc20/:tick` | `/zcash-metaprotocols/tokens/:tick` | index-zcash-metaprotocols
chain-detail | GET `/api/v1/zcash/protocols/zrunes/:id` | `/zcash-metaprotocols/zrunes/:id` | index-zcash-metaprotocols
chain-list | GET `/api/v1/dogecoin/protocols/doge-tap` | `/token-explorer/doge-tap/assets` | index-doge-tap
chain-list | GET `/api/v1/dogecoin/protocols/doginals` | `/api/v1/inscriptions` | ord-dogecoin
chain-list | GET `/api/v1/dogecoin/protocols/drc20` | `/api/v1/drc20/tokens` | ord-dogecoin
chain-list | GET `/api/v1/dogecoin/protocols/dunes` | `/api/v1/dunes/tokens` | ord-dogecoin
chain-list | GET `/api/v1/zcash/protocols/zerdinals` | `/zcash-metaprotocols/inscriptions` | index-zcash-metaprotocols
chain-list | GET `/api/v1/zcash/protocols/zrc20` | `/zcash-metaprotocols/tokens` | index-zcash-metaprotocols
chain-list | GET `/api/v1/zcash/protocols/zrunes` | `/zcash-metaprotocols/zrunes` | index-zcash-metaprotocols
events | GET `/api/v1/dogecoin/protocols/doge-tap/:ref/events` | `/token-explorer/doge-tap/assets/:ref/events` | index-doge-tap
holders | GET `/api/v1/dogecoin/protocols/doge-tap/:ref/holders` | `/token-explorer/doge-tap/assets/:ref/holders` | index-doge-tap
holders | GET `/api/v1/dogecoin/protocols/drc20/:ticker/holders` | `/api/v1/drc20/tokens/:ticker/holders` | ord-dogecoin
inscription | GET `/api/v1/universe/inscriptions/:reference` | `/inscription/:reference` | ord
item | GET `/api/v1/anima/organisms/:organismId` | `/anima/organism/:organismId` | index-anima
item-history | GET `/api/v1/anima/organisms/:organismId/history` | `/anima/lineage/:organismId` | index-anima
items | GET `/api/v1/anima/organisms` | `/anima/organisms` | index-anima
objects | GET `/api/v1/universe/protocols/bitmap/objects` | `/v1/marketplace/protocols/bitmap/assets` | index-bitmap
objects | GET `/api/v1/universe/protocols/chainbloom/objects` | `/v1/chainbloom/worlds` | index-chainbloom
objects | GET `/api/v1/universe/protocols/names/objects` | `/v1/marketplace/protocols/names/assets` | index-names
objects | GET `/api/v1/universe/protocols/op_inscriptions/objects` | `/api/op-inscriptions/inscriptions` | index-opinscriptions
objects | GET `/api/v1/universe/protocols/patina/objects` | `/patina/artifacts` | index-patina
objects | GET `/api/v1/universe/protocols/tandem/objects` | `/tandem/verified/objects` | index-tandem
objects | GET `/api/v1/universe/protocols/unat/objects` | `/v1/marketplace/protocols/unat/assets` | index-unat
objects | GET `/api/v1/universe/protocols/witness_circles/objects` | `/v1/witness/circles` | index-witness-circles
outpoint | GET `/api/v1/universe/outpoints/:txid/:vout` | `/output/:outpoint` | ord
outpoint | GET `/api/v1/universe/outpoints/:txid/:vout` | `/v1/atomicals/utxos/:txid/:vout` | index-atomicals-nfts-and-realms
outpoints-batch | POST `/api/v1/universe/outpoints/batch` | `/output/:outpoint` | ord
outpoints-batch | POST `/api/v1/universe/outpoints/batch` | `/v1/atomicals/utxos/:txid/:vout` | index-atomicals-nfts-and-realms
registry | GET `/api/v1/universe/protocols` | `local` | registry
rune | GET `/api/v1/universe/runes/:reference` | `/rune/:reference` | ord
sat | GET `/api/v1/universe/sats/:reference` | `/sat/:reference` | ord
status | GET `/api/v1/anima/status` | `/anima/status` | index-anima
transaction-flow | GET `/api/v1/universe/transactions/:txid` | `/output/:outpoint` | ord
transaction-flow | GET `/api/v1/universe/transactions/:txid` | `/v1/atomicals/utxos/:txid/:vout` | index-atomicals-nfts-and-realms
transactions-batch | POST `/api/v1/universe/transactions/batch` | `/output/:outpoint` | ord
transactions-batch | POST `/api/v1/universe/transactions/batch` | `/v1/atomicals/utxos/:txid/:vout` | index-atomicals-nfts-and-realms
transition | GET `/api/v1/anima/events/:eventId` | `/anima/events` | index-anima
transitions | GET `/api/v1/anima/events` | `/anima/events` | index-anima

### Reconcile beyond the live catalog

Compare [contracts](https://github.com/bitcoinuniverseio/ecosystem-contracts), [gateway contract](https://github.com/bitcoinuniverseio/backend-apis/blob/main/contracts/universe-explorer-protocols.json), [capability v2](https://github.com/bitcoinuniverseio/backend-apis/blob/main/packages/ecosystem-contracts/generated/capability-protocols.v2.json), [Wallet](https://github.com/bitcoinuniverseio/wallet/blob/main/docs/PUBLIC-CAPABILITY-SUMMARY.json), deploy units, UI, docs and node flags. 31 BTC less three retired gives 28, plus four DOGE, three ZEC and one Fractal gives 36. [Removal decision](https://github.com/bitcoinuniverseio/prompts/blob/8ccda8c/AGENTS.md#L46), [frontend removal](https://github.com/bitcoinuniverseio/mempool/commit/ced8a7556) and [guard](https://github.com/bitcoinuniverseio/backend-apis/pull/281) agree. Each of [ANIMA](https://github.com/bitcoinuniverseio/index-anima), [PATINA](https://github.com/bitcoinuniverseio/index-patina) and [TANDEM](https://github.com/bitcoinuniverseio/index-tandem) has an archived repo and is absent from the 36 and proposed guard manifest. Verify rejection individually for mixed case, aliases, object directories, readers, modules, discovery, caches and old links. Remove stale Wallet PATINA claim through its owner. Preserve historical evidence. No resurrection.

V2 expansion by network, including conflicts. Contract capability is a candidate, never live proof.

ID | Network | Aliases
---|---|---
bitcoin | bitcoin-mainnet, bitcoin-testnet4, bitcoin-signet, bitcoin-regtest | btc
stamps | bitcoin-mainnet, bitcoin-testnet4, bitcoin-signet, bitcoin-regtest | stamp, btc-stamps
src20 | bitcoin-mainnet, bitcoin-testnet4, bitcoin-signet, bitcoin-regtest | src-20
src101 | bitcoin-mainnet, bitcoin-testnet4, bitcoin-signet, bitcoin-regtest | src-101
ordinals | bitcoin-mainnet, bitcoin-testnet4, bitcoin-signet, bitcoin-regtest | ordinal, inscriptions, inscription
runes | bitcoin-mainnet, bitcoin-testnet4, bitcoin-signet, bitcoin-regtest | rune
runes_native | bitcoin-mainnet, bitcoin-testnet4, bitcoin-signet, bitcoin-regtest | runes-native, native-runes, runes-(native)
brc20 | bitcoin-mainnet, bitcoin-testnet4, bitcoin-signet, bitcoin-regtest | brc-20
atomicals | bitcoin-mainnet, bitcoin-testnet4, bitcoin-signet, bitcoin-regtest | atomical
arc20 | bitcoin-mainnet, bitcoin-testnet4, bitcoin-signet, bitcoin-regtest | arc-20
atomicals_nft | bitcoin-mainnet, bitcoin-testnet4, bitcoin-signet, bitcoin-regtest | atomicals-nft, atomicals_nfts
realms | bitcoin-mainnet, bitcoin-testnet4, bitcoin-signet, bitcoin-regtest | realm, atomicals-realms
subrealms | bitcoin-mainnet, bitcoin-testnet4, bitcoin-signet, bitcoin-regtest | subrealm, atomicals-subrealms
avm | bitcoin-mainnet, bitcoin-testnet4, bitcoin-signet, bitcoin-regtest | avm-assets, atomicals-avm
alkanes | bitcoin-mainnet, bitcoin-testnet4, bitcoin-signet, bitcoin-regtest | alkane
mezcal | bitcoin-mainnet, bitcoin-testnet4, bitcoin-signet, bitcoin-regtest | –
tap | bitcoin-mainnet, bitcoin-testnet4, bitcoin-signet, bitcoin-regtest | tap-protocol
dmt | bitcoin-mainnet, bitcoin-testnet4, bitcoin-signet, bitcoin-regtest | tap-dmt, tap_dmt
tap_doge | dogecoin-mainnet, dogecoin-testnet, dogecoin-regtest | tap-on-doge, doge-tap, tap-doge
block20 | bitcoin-mainnet, bitcoin-testnet4, bitcoin-signet, bitcoin-regtest | block-20
dust20 | bitcoin-mainnet, bitcoin-testnet4, bitcoin-signet, bitcoin-regtest | dust-20
op_return | bitcoin-mainnet, bitcoin-testnet4, bitcoin-signet, bitcoin-regtest | op-return, op20, op-20
op_names | bitcoin-mainnet, bitcoin-testnet4, bitcoin-signet, bitcoin-regtest | op-names, opnames
op_inscriptions | bitcoin-mainnet, bitcoin-testnet4, bitcoin-signet, bitcoin-regtest | op-inscriptions, opinscriptions
op_drop | bitcoin-mainnet, bitcoin-testnet4, bitcoin-signet, bitcoin-regtest | op-drop, opdrop
drops | bitcoin-mainnet, bitcoin-testnet4, bitcoin-signet, bitcoin-regtest | drops-protocol
cat20 | fractal-mainnet, fractal-testnet | cat, cat-20
cat721 | fractal-mainnet, fractal-testnet | cat-721
bitmap | bitcoin-mainnet, bitcoin-testnet4, bitcoin-signet, bitcoin-regtest | bitmaps
unat | bitcoin-mainnet, bitcoin-testnet4, bitcoin-signet, bitcoin-regtest | tap-unat, tap_unat
names | bitcoin-mainnet, bitcoin-testnet4, bitcoin-signet, bitcoin-regtest | bitcoin-names, domains
doginals | dogecoin-mainnet, dogecoin-testnet, dogecoin-regtest | doginal
drc20 | dogecoin-mainnet, dogecoin-testnet, dogecoin-regtest | drc-20
zerdinals | zcash-mainnet, zcash-testnet | universe-zerdinals
zrunes | zcash-mainnet, zcash-testnet | –
rare_sats | bitcoin-mainnet, bitcoin-testnet4, bitcoin-signet, bitcoin-regtest | rare-sats, raresats
ordex | bitcoin-mainnet, bitcoin-testnet4, bitcoin-signet, bitcoin-regtest | openordex
chainbloom | bitcoin-mainnet, bitcoin-testnet4, bitcoin-signet, bitcoin-regtest | chain-bloom
brc20_programmable | bitcoin-mainnet, bitcoin-testnet4, bitcoin-signet, bitcoin-regtest | brc20-prog, brc-20-programmable
op20 | bitcoin-mainnet, bitcoin-testnet4, bitcoin-signet, bitcoin-regtest | op-20
src721 | bitcoin-mainnet, bitcoin-testnet4, bitcoin-signet, bitcoin-regtest | src-721
dmint | bitcoin-mainnet, bitcoin-testnet4, bitcoin-signet, bitcoin-regtest | dmint-collection, atomicals-dmint
dogemap | dogecoin-mainnet, dogecoin-testnet, dogecoin-regtest | doge-bitmap
doge_names | dogecoin-mainnet, dogecoin-testnet, dogecoin-regtest | dns-doge, doge-name
fractal_ordinals | fractal-mainnet, fractal-testnet | fractal-inscriptions
fractal_brc20 | fractal-mainnet, fractal-testnet | fb-brc20
witness_circles | bitcoin-mainnet, bitcoin-testnet4, bitcoin-signet, bitcoin-regtest | circle, witness-circle

Wallet intent inventory including spelling variants | alkanes, arc-20, atomicals, babylon, bitcoin, bitmap, block-20, blockdrop, brc-110, brc-20, cat-20, cat-721, chainbloom, dmt, doge-tap, dogecoin, dogecoin-marketplace, doginals, drc-20, drops, dust-20, fractal, mezcal, op_inscriptions, op_names, op_return, op-20, op-drop, ordinals, patina, rpow, runes, src-101, src-20, stamps, tap, unat, witness-circles, zcash, zerdinals, zrc-20-zecscriptions, zrc-20-zord, zrunes.

Build a versioned crosswalk with chain, genesis, network, protocol, ruleset, alias, operation, activation range, owner, release and proof. Resolve OP20 vs OP_RETURN vs OP Names by distinct payloads despite a shared route. Split both ZRC20 dialects. Preserve Dunes and ZRC20 despite v2 omissions. Verify Ordex journal objects through the ordex owner before retiring the incorrect index-ordinals binding. Do not conflate Runes native with full Ord, ARC20 with NFT/Realms, DMT with DMINT, Doge names with Bitcoin names or Fractal with BTC. Trace programmable BRC20, AVM, CAT721, SRC721, Dogemap, Babylon, marketplace, Blockdrop, BRC110, RPOW, Wildkin lineage, CRC20/21, Simplicity and ZKMap preparation to actual writers and consumers. For every difference attach a release-backed supported row or a specific alias, research-only, retired or unsupported decision with governing source, owner and negative test. No exclusion by omission. Add missing supported adapters and routes through the same gates. Block unknown differences.

### Repository inspection register

Source snapshots and storage search leads only. Identify the actual process, database and reader independently. Distinguish upstream libraries from running forks and verify deployed revisions.

Repo | Revision | Store clues
---|---|---
[alkanes](https://github.com/bitcoinuniverseio/alkanes) | d404b862 | verify runtime
[atomicals-and-arc-20](https://github.com/bitcoinuniverseio/atomicals-and-arc-20) | 14817f0e | verify runtime
[bitcoin-indexer](https://github.com/bitcoinuniverseio/bitcoin-indexer) | f6bc5a68 | postgres,postgresql,rocksdb
[brc-20](https://github.com/bitcoinuniverseio/brc-20) | 07584160 | verify runtime
[btc_stamps](https://github.com/bitcoinuniverseio/btc_stamps) | 97b328a1 | mysql
[dogemap-indexer](https://github.com/bitcoinuniverseio/dogemap-indexer) | f9b73fd0 | mysql,sqlite
[electrs](https://github.com/bitcoinuniverseio/electrs) | a21b6ee4 | rocksdb
[index-alkanes](https://github.com/bitcoinuniverseio/index-alkanes) | e006d04b | postgres,postgresql,rocksdb,sqlite
[index-atomicals](https://github.com/bitcoinuniverseio/index-atomicals) | 2e41fd57 | verify runtime
[index-atomicals-nfts-and-realms](https://github.com/bitcoinuniverseio/index-atomicals-nfts-and-realms) | 46065d4e | sqlite
[index-bitmap](https://github.com/bitcoinuniverseio/index-bitmap) | 32e876f8 | sqlite
[index-block20](https://github.com/bitcoinuniverseio/index-block20) | 60ef1a32 | postgresql,sqlite
[index-brc20](https://github.com/bitcoinuniverseio/index-brc20) | 9f74e6fb | postgres,postgresql,sqlite
[index-cat20](https://github.com/bitcoinuniverseio/index-cat20) | bfd35830 | postgres,postgresql,sqlite
[index-chainbloom](https://github.com/bitcoinuniverseio/index-chainbloom) | 03c370e7 | mysql
[index-crc20](https://github.com/bitcoinuniverseio/index-crc20) | bab73c28 | verify runtime
[index-dmt](https://github.com/bitcoinuniverseio/index-dmt) | 674c734f | sqlite
[index-doge-tap](https://github.com/bitcoinuniverseio/index-doge-tap) | 452cd85e | sqlite
[index-drops-and-opdrop](https://github.com/bitcoinuniverseio/index-drops-and-opdrop) | 2cc4277f | mysql,redis
[index-dust20](https://github.com/bitcoinuniverseio/index-dust20) | 48a1bbb9 | sqlite
[index-mezcal](https://github.com/bitcoinuniverseio/index-mezcal) | 019cccfa | postgres,postgresql,sqlite
[index-names](https://github.com/bitcoinuniverseio/index-names) | ade1663c | sqlite
[index-op20](https://github.com/bitcoinuniverseio/index-op20) | d1802532 | mysql,sqlite
[index-opinscriptions](https://github.com/bitcoinuniverseio/index-opinscriptions) | 642a946b | verify runtime
[index-ordinals](https://github.com/bitcoinuniverseio/index-ordinals) | 835ca6ca | redb,sqlite
[index-rpow](https://github.com/bitcoinuniverseio/index-rpow) | 27257916 | mysql
[index-runes](https://github.com/bitcoinuniverseio/index-runes) | 4d6d9a9b | sqlite
[index-stamps](https://github.com/bitcoinuniverseio/index-stamps) | c780e552 | sqlite
[index-tap](https://github.com/bitcoinuniverseio/index-tap) | 36f0883a | redb,sqlite
[index-unat](https://github.com/bitcoinuniverseio/index-unat) | ecf14820 | mysql,sqlite
[index-wildkin](https://github.com/bitcoinuniverseio/index-wildkin) | 3942a948 | mysql
[index-witness-circles](https://github.com/bitcoinuniverseio/index-witness-circles) | 44129c0c | mysql
[index-zcash-metaprotocols](https://github.com/bitcoinuniverseio/index-zcash-metaprotocols) | 62804712 | mysql
[index-zkmap](https://github.com/bitcoinuniverseio/index-zkmap) | 03f17ac1 | verify runtime
[ord](https://github.com/bitcoinuniverseio/ord) | 6305dc0f | verify runtime
[ord-dogecoin](https://github.com/bitcoinuniverseio/ord-dogecoin) | 94d0cc8d | redb
[ordex](https://github.com/bitcoinuniverseio/ordex) | fc59cc39 | verify runtime
[tap-on-doge](https://github.com/bitcoinuniverseio/tap-on-doge) | f3a1bbf2 | verify runtime
[zerdinals-and-zrunes](https://github.com/bitcoinuniverseio/zerdinals-and-zrunes) | ef7f9c40 | verify runtime

## 2. Repair in dependency order

1. Freeze a read-only baseline. For every row record UTC, binary and config revision, actual unit, sole writer lease, database engine/schema/index and volume identity, tip height/hash from owned RPC, durable height/hash and history start/gaps, reorg epoch, last write, queue and sanitized log event. Sample three times and over advancing blocks. Validate network/genesis and getblockhash at each checkpoint independently. A response timestamp is no evidence of a commit. Compare direct storage → producer API → private bridge → overlay → gateway → public edge cold/warm → rendered page and tool at the same block. Identify the first divergence. Growing lag with advancing writes needs throughput analysis, flat writes need lock/disk/RPC/parser diagnosis, current DB with failed direct read needs schema/query repair, direct-only success needs routing, edge-only drift needs cache isolation, correct JSON with bad rendering needs consumer repair. Save one failing and one healthy trace per dependency.
2. Restore base history first. A and B refer only to current destinations in INDEXERS. Trace A Bitcoin Core to B electrs (RocksDB), Explorer backend and MariaDB, overlay and gateway through existing Hostinger ingress. Compare raw block/tx with Electrum scripthash history, unspent, mempool and confirmed pages. Validate txindex, pruning boundary, first and latest funded scripts, spent-only and active addresses. Fix capabilities to probe the actual route. Supply /api/address/:addr/txs/mempool and bounded indexed cursors for UTXOs and holdings including >500. Distinguish historical output contents from current unspent state. Reject unsupported chain selectors instead of BTC fallback.
3. On B compare dogecoind txindex, tip bridge and raw pending transactions with Doge ElectrumX confirmed history. Verify protocol/version and convert addresses to correct scripthashes. Prefer a tested adapter to existing ElectrumX over assuming Blockbook exists. Only if insufficient, scope a first-party Blockbook behind capacity and restore gates. Keep Doginals redb catch-up uninterrupted. Separately check ord-dogecoin inscriptions, DRC20 holder totals and Dunes, then TAP replay → index-doge-tap SQLite → events, including ticker escaping. For ZEC verify Zebra RPC and transparent history independently of replayed index-zcash-metaprotocols MySQL, its active mainnet endpoint vs testnet, all three list/detail families, and flapping readiness. Shielded internals stay unknown. For both Fractal networks require distinct genesis and node, index-cat20 DB and token route. Never substitute BTC. Verify every other configured network separately.
4. On A compare full Ord 0.29 redb and verified-status with rune-only process. Confirm sat, rune, inscription and address flags independently, match exact output offsets and block pages. Restore downstream B index-ordinals, names, bitmap, UNAT and witness circles only after proving the correct parent feed and activation scan. Check SQLite cursors, namespace collisions, bitmap heights, object ID normalization and witness history. Establish missing bindings from actual service inventory before starting anything. Compare Ord-TAP sole writer to TAP SQLite and B DMT writer and read replica independently. Locate last common committed event, repair feed or replica path before replaying the missing range. No writer duplication.
5. Compare A Atomicals ElectrumX block header to unified reader and B token reader. Trace the historical 13015→3014 binding against current pinned routes. If direct service hangs inspect its dependency, queue and DB version before changing tunnels. If direct succeeds repair only the broken hop. Reject non-block digests. Validate ARC20 decimals, split NFT ownership, nested names, parent links and subrealm UTXOs independently. Never stamp base transaction evidence with the lowest foreign checkpoint.
6. For OP20 confirm owned RPC and Fulcrum, listener and distinct name/return parsing. For OP inscriptions verify object API and media. Test historical 38323/38324 mappings against current topology before use. For BRC20 verify universe_brc20 schema, transfer lifecycle and balance deltas. For each missing unit build the responsible repo at reviewed SHA in isolation, attach correct existing store read-only first, verify ownership then enable one writer only if absent and authorized. Repair bindings separately from deployments. Inspect Stamps source ingestion and index-stamps reader by block sequence, MIME and SRC20/101 parser versions. Check Alkanes execution state, DB and token explorer against known deployment/mint/transfer. Check Block20 and Dust20 WAL snapshots independently against block events. Inspect shared OP_DROP/DROPS SQL commits vs cache expiry and separate paths for oscillation. Verify Mezcal and ChainBloom SQL heights, object and activity truth even when ready. Route base OP data only from mempool-backend where explicitly covered. For every expansion row repeat steps 1–6 with its identified owner.
7. Recovery control for each writer. Establish a verified engine-consistent backup and isolated restore with counts and block hashes, including WAL and undo journal. Begin with one worker, one chain at a time, chunks ≤100 blocks, bounded RPC concurrency 2, preserve existing stricter limits and ≥20% disk free including projected growth, backup and temporary copies. Never shrink running sync resources. Pause new backfill for SMART/RAID alarms, memory pressure, thermal throttling, swap growth, sustained RPC errors or >10% p95 foreground regression over two windows. Record slope and ETA before scaling. Use transactional upsert by network, protocol, block hash, txid, event index and output, persist deltas, undo and checkpoint atomically. Interrupt mid-chunk, restart at last durable boundary, replay twice and compare digests and totals. On fork locate last common ancestor, undo orphan effects in reverse, bump epoch, invalidate dependent pages/receipts and replay forward. If outside undo range quarantine, seek approved snapshot recovery, never wipe. Use additive schema changes, side-by-side readers, verified shadow comparisons and reversible routing. Roll back reader, config and release together on discrepancy, fence only new writers and preserve newer commits. Never roll the public view silently to stale evidence.
8. Fix aggregation. Key caches and cursors by network, operation, filters, snapshot hash, epoch, registry and authority. Bound positive TTL by freshness budget. Never cache errors as empty. Evict on reorg or capability change. Return per-source evidence, supported scope, last success, lag, covered interval, missing ranges, retry and typed failure with every aggregate. Require all relevant inputs, outputs, pagination and history through requested block plus matching hashes and stable epoch before negativeCompleteness. Distinguish unsupported, unconfigured, unreachable, invalid, stale, partial, pending, empty and proven. Unknown attachments or out-of-coverage prevent a negative. Use per-authority deadlines, cancellation and bounded parallelism, deduplicate output lookups, cap fanout and prevent one failed reader blocking others. Profile SQLite plans cold/warm with and without active-index hint. Target p95 ≤2s first useful response, <3s bounded 25-tx batch including explicit partials, no 502 or silent omissions. Track full completion latency and timeout ratio separately to prevent gaming. Keep Pulse live through partial failure.

### Required proof for each tuple

Use a real publicly verifiable transfer with independently decoded expected movements from owned history plus matched truly empty control within indexed range. Save safe public fixture references, block ID, txid, vout, protocol ID, atomic string, scale, script classification, start/end cursor and expected digest. Keep address linkage out of public logs. Test activation ±1, mint/transfer/burn/change, spent history, mixed assets, duplicate symbols, huge integers, reordered pages, concurrent block, stale and null checkpoint, hash mismatch, unavailable reader, restart, shallow/deep fork, replacement and recovery. Compare block, transaction, outpoint, address, holdings, objects, activity, stats and batch/single agreement wherever meaningful. For each nonapplicable combination attach the actual contract and a negative test. No fabricated feeds. Use fixed snapshot pagination with no gaps/duplicates and reconcile balances with event sums and totals.

Proposed minimum for each release is 24h and at least six new blocks per affected network, both required. Poll at 60s with jitter and shared requests. Require no unresolved gaps, exact hash agreement and catch-up within two polls after each block for current reads. Document protocol-specific finality separately. Any delayed source stays partial until proven. Reset observation after any breach. Record before and after UTC, releases across all layers, heights, hashes, lag series, log fingerprint, fixture IDs, responses, p50/p95, recovery time, screenshots and reviewer by gate. Repeat on desktop and mobile against released bytes. Leave failures open with named repo and next repair.

## 3. Receipt and repeat use

1. One paste from home or transaction view, no wallet or account. Resolve network ambiguity explicitly. Show inclusion, confirmations and per-output movements, exact asset ID and quantity, destination script, attribution, unresolved assets, checkpoint and a plain reason to wait. Distinguish issuance, transfer, burn, return, fees and unknown ownership. Never guess recipient or change. Add optional expected invoice comparison locally by network, script, asset ID, amount and confirmations. Flag wrong same-ticker asset, short/split or duplicate payment and replacement. Prevent double credit across replacements by tracking spending lineage in the local case. Do not settle payments.
2. Serve GET /api/v1/universe/outpoints/:txid/:vout/verdict and /receipt/:txid with versioned JSON. HOLD_CONFIRMED_ASSET follows a positive. HOLD_PENDING_STRUCTURAL_ENVELOPE flags possible Taproot inscriptions, Runestone 6a5d, bare multisig, dust and Doginals without asserting ownership. UNVERIFIED_LAG_GAP covers every incomplete result. Retain SAFE_BTC_SPEND only as a scoped compatibility value if contract requires and every applicable negative is proven. Display “No indexed assets found” with scope and time. Never promise safety. Handle pending false positives by rechecking after confirmation. Locally inspect unsigned PSBT or replacement without uploading, signing or broadcasting. Recompute sat offsets, fee leakage, rune pointers and recipient amounts across output reorder, added input, RBF and CPFP. Block confident comparison on missing prevouts.
3. Snapshot normalized evidence, rule versions, inclusion branch and header where available, per-source digest, revision and epoch. Use approved signing service only after key custody and rotation verification. Separate proof of transaction inclusion from issuer attestations about decoded assets. Verify signature, expiry, tamper, stale and revoked cases independently. Keep prior revision immutable. On manual recheck request only changed or failed dependencies plus tip validation, invalidate descendants on fork and show old → new with cause and timestamp. A no-change replay must yield identical facts. A replaced transaction links to successor, revokes old conclusion and recomputes affected outputs. Default local, explicit redaction preview and voluntary share only. Never include private notes, xpub, PSBT or saved address lists in URLs, telemetry or exports.
4. Blinded, randomized crossover with ≥10 traders plus recipients and support across at least two wallet workflows. Use identical public cases for tools, replay controlled outage states locally. Include a known empty, stale positive, unsupported operation, wrong-network decoy, partial payment, RBF, deliberate outage and recovered fork. Independent scorer checks outcome, unresolved scope and reason, time to explain, steps, repeated queries, disclosure and escalation. Repeat after recovery. Require one lookup, useful first state ≤2s, p95 explanation <30s and zero false complete or safe answers. Beat best measured baseline on correct completion time and repeat work without higher errors. Publish failures and denominators. Evaluate 30 days with consent, ≥15% interaction, weekly repeat and ≥2 voluntary viewers per shared case in study. Below 5% simplify optional distribution. Never weaken correctness.

## 4. Detect silent failure

Derive rotating non-user positive/empty pairs from gate 2 for every authority, test recent advancement and fixed history with low-rate coalesced probes, including node-green/feed-broken, cache-only drift and broken WS. Compare tip, direct digest, edge and consumer every window, stagger heavy reads within resource budget. Immediately suppress unsafe conclusions. Open one incident by chain, shared root dependency and epoch by second consecutive divergent poll. Attach impacted children, first bad hop, last good height, owner, bounded retry and rollback link. Suppress duplicates and flap repeats, close after two good polls and revalidated transfer. Test 20 correlated failures yield one page, independent roots distinct, transient one-window event no page, fresh recurrence reopens. Use existing authorized channels only after Codex verifies routing. Measure detection from injection, median/p95 isolation and recovery, missed faults, pages/root and false alerts per healthy day. Require all injected sustained faults detected within two windows, p95 isolation ≤5 min, zero duplicate pages and no false pages in 24h soak. Rehearse on-call isolate → freeze affected claims → compare layer probes → apply bounded recovery → replay receipts → verify sustained clearance. No customer identifiers in alerts.

## 5. Competitive decisions and experiments

Research checked Dec 19, 2026. Sources describe capabilities, not measured superiority. Pricing is a snapshot. No external service becomes a product dependency. Recheck offers, reviews and production behavior before claims.

Alternative | Job and evidence | Matched task and decision
---|---|---
[mempool](https://github.com/mempool/mempool) and [Esplora](https://github.com/Blockstream/esplora) | Self-hostable confirmation/fee views and transaction, block, UTXO reads require infrastructure | Time a replacement and locate its outputs. Reuse base evidence, require separate asset confirmation.
[ord](https://docs.ordinals.com/guides/api.html) | Precise sat, inscription and Rune queries, address indexing and storage/sync burden | Trace a spent inscription and compare address history when address indexing is absent.
[Ordiscan](https://ordiscan.com/docs/api) | Ordinals API including rare sats, Runes and per-request payment. Free 1K, $59 for 1M, $199 for 5M requests per month | Compare one asset lookup, cost per repeated case and stale result interpretation. Keep evidence free.
[UniSat](https://docs.unisat.io/developer-support/plans) | Specialized API plans including keyless and custom access | Compare token and output detail with identical mixed transfer. Record current quota and throttling, avoid unsupported price claims.
[Xverse](https://docs.xverse.app/sats-connect/guides/creating-bitcoin-psbts) and [Sparrow](https://sparrowwallet.com/docs/faq.html) | Wallet-context PSBT and coin control, fee replacement and child spends. [Independent user reviews](https://www.trustpilot.com/review/xverse.app) give anecdotal feedback on asset support, subject to selection bias | Test decisions at signing time vs a wallet-free recipient. Wallet-native inspection could displace visits. Offer portable verification and recovery replay.
[Blockchair status](https://status.blockchair.com/) | Chain-level availability including DOGE and ZEC | Inject green node and dead reader. Compare time to pinpoint the failed operation.
[BTCPay Server](https://docs.btcpayserver.org/Development/ecommerce-integration-guide/) | Invoice lifecycle and webhook automation | Match underpaid, duplicate and reorged transfers against exact expected asset. Preserve evidence without requiring checkout integration.
[Chainhook](https://github.com/hirosystems/chainhook) and [Bitquery](https://docs.bitquery.io/docs/blockchain/Bitcoin/) | Event predicates and rollback handling or programmable cross-chain queries | Compare effort to reconstruct a dispute and detect revoked evidence. A hosted query provider could add receipts, so test independent replay.
[Lightspark UMA](https://docs.lightspark.com/uma-sdk/introduction) | Payment infrastructure adjacent to sender/recipient workflows | Potential embedded entrant. Benchmark handoff without shared provider accounts.
Manual workaround | Open tracker, asset specialist, wallet and ticket, paste IDs and reconcile screenshots | Q estimates 8–12 steps and 5–15 minutes. Validate from scratch against one paste, one link and <3s scoped verdict. Count privacy exposures and repeat checks.

Run the gate 3 blinded study before making comparative claims. Record alternative version, dataset, step definitions, setup and subscription costs, hardware, cold/warm p50/p95, wrong decisions, unsupported tasks, repeat checks and confidence intervals. No upload of private cases. Treat unavailable competitor experiments as unknown. Re-run after wallet embedding, explorer health or new programmable API launches. Measure resolved disputes without escalation and correct recovery deltas even if lookup visits decline.

Priority after gates 1–4 | Failure frequency evidence / time saved hypothesis | Privacy, load and return test | Delivery and cutoff
---|---|---|---
1 Evidence at time of decision and invoice mismatch | Reproduced inconsistent evidence, merchant prevalence unknown. Avoid a second reconstruction | Local case, low load, repeated disputes | Gate 3 plus replay as of prior epoch. All seeded underpayment, ticker collision and duplicate cases identified, no false credits.
2 Local recheck and redacted case transfer | Observed oscillation, repeated manual lookup | Sensitive local history, low load, weekly revisits | Opt in per case, bounded schedule while available, visible last run, expiry, pause, delete and OS consent. Export selected facts with field preview. Test offline, storage eviction, revocation, no request after stop, no hidden identifiers and correct import.
3 Read-only agent and Wallet verification | Repeated tool transcription and Wallet QA, reach unknown | Explicit origin and permission, bounded calls, repeat integration | Gate 6. Require two approved integration trials including Wallet with schema parity, fewer manual steps and no extra scopes. If blocked, keep open.
4 Local merchant bulk matching | Duplicate ticket work plausible, volume unmeasured | High sensitivity and RPC load | Trial only after repeated requests. Parse capped CSV locally, sanitize formula cells, deduplicate, queue within batch limits, cancel and resume by row digest. Match 100-case fixture exactly against singles including partial failures and forks. Require ≥50% lower handling time.
5 Team diagnostics | Alert investigation repeats are measurable after gate 4 | Tenant leakage risk and highest operations cost | Meter aggregate requests and compute in a private dry run. Require isolation, quota and deletion tests plus repeat teams and willingness-to-pay evidence before separate approval. No billing or paid tiers now.

Re-rank monthly from opt-in study counts of failures, minutes saved, repeat use, disclosure risk and measured compute per correct result. Missing demand is unknown. Reject generic chat, engagement games, speculative advice, automatic address tracking and paywalled correctness.

## 6. Integrated product, QA and contract work

Run blocking correctness and routing fixes with gate 2 before shipping dependent surfaces. Each group inherits gate 7. Replay every linked finding including historic fixed cases. For each append ID, expected vs actual, owner, root cause, change, negative control and release evidence. A disposition needs reproducible proof or an explicit superseding decision.

### R. Gateway, discovery and agents

Serve the actual release build locally with production-shaped config and isolated fixtures. No retired dev hosts, DNS or new staging. Mark nonproduction visibly and noindex. Keep all links, head metadata, social cards, sitemaps, legal, docs, API and agent examples within environment. Test dedicated and integrated routes including /explorer, /index/*, /coverage, /portfolio, /agents, /developers and /legal/*. Route /signet, /testnet, /testnet4, /dogecoin, /litecoin, /zcash and /liquid before SPA fallback. For unsupported networks return explicit machine-readable rejection. Test /api and Core proxy parity for GET, HEAD, allowed POST, 204 OPTIONS, exact CORS origins/methods, RateLimit headers, 429 and retry, JSON 400/404/405/501/503, invalid paths, negative counts, oversized bodies, malformed encoding and bounded cursors. Enforce CSP including frame policy, HSTS, nosniff, frame protection, referrer and permissions policies, remove stack/version leaks. Verify /api/v1/ws upgrade 101, subscription, heartbeat, reconnect with jitter, deduplicated resume and bounded polling fallback.

Publish accurate /AGENTS.md, /llms.txt, /openapi.json (3.1.1), /manifest.webmanifest, supported shared /.well-known/agent-card.json, REST, FAQ, valid CommonJS and docs at https://docs.bitcoinuniverse.io. Use “Agents – Start here!” and existing directory for approved A2A only. Align [Data Studio](https://github.com/bitcoinuniverseio/mempool/blob/develop/docs/product/DATA-STUDIO.md), /agents, /data and /developers. Implement deterministic intent → typed plan → permitted read → evidence check → next step. POST /api/v1/data/mcp/rpc with 2025-03-26 Streamable HTTP JSON-RPC 2.0 IDs, exact origin, no GET or SSE. Validate initialize, tools/list and tools/call for search, coverage, receipt and revision comparison from independent client and approved openclaw-universe. Match UI Run, copied JSON and curl. Return schema, time, provenance, cursors, supported scope, limits and typed errors. Reject arbitrary URL, raw RPC, write/signing tools and secrets. Show progress, cancel, retry failed items and scrubbed logs. No embedded inference. Keep operations in existing authorized /admin with least privilege, audited access, redacted health, QA, content, aggregate analytics and job controls. Test unauthorized denial. No public admin creation.

### C. Core, navigation, assets and media

Share deterministic Cmd+K parsing and deep links. Cover height 0, negatives, huge heights, hashes vs txids, Alkane 2:0, inscription suffixes, outpoints, Rune names, addresses and chain ambiguity. Preserve chain, network, identifier, encoded query, pagination and filters through refresh, copy, back and forward. Redirect /explorer/<address> losslessly to query form. Never silently route Bitmap to OP_RETURN or Mint to home. Fix Alkanes Mint/Trade and Runes/Names destinations, offer labels, blank previews, duplicate close buttons, Ordinals, DRC20, Doginals, OP20, Mezcal, Dust20, BRC20, TAP and TAP-DOGE loads. Exercise SOPHON and StamPunks holders, exact SRC20 supply, ARC20 media and every live detail. No data URI in query, raw remote TAP requests or oversized URLs. Resolve stable IDs through Core media to shared B2, exact originals and dependencies, SHA-256 deduplication, sandbox untrusted content, validate MIME/size, safe derivatives, immutable cache, recovery check and fallback on failure. Verify official artwork for each chain, pool, collection, token and protocol. Never invent logos. Missing artwork stays visibly neutral. One retry for failed sources only. Show known subtotals with scope. No static coverage counts, false zero, endless spinners, irrelevant chain pills or raw infrastructure messages. Indexing lag must never block unrelated app actions.

### W. Portfolio, tools and chain journeys

Unify watchlist across Explorer and portfolio, validate mixed BTC/DOGE/transparent ZEC lists and Testnet defaults item by item. Opt-in add after search only. Test watch-only address, descriptor and extended public key flows using isolated fixtures, manual positions, zero/large precision, locks, manage/settings, overview links, UTXO limits, activity, performance, historical views, saved filters, search and local persistence. Verify encrypted backup, restore, wrong password, tamper, migration, redacted CSV/report and existing share roundtrips without logging secrets. Distinguish estimated fiat from authoritative units. If no approved first-party price exists display unavailable, never sentinel values.

Test genesis, direct blocks, projected blocks, coinbase, script-path, RBF graph and API, confirmations, mempool histograms, charts by period, pool detail and address-to-outpoint journeys across chains. Correct precision and units, fee labels, loading and empty states. Reproduce disabled Lightning deep links with explicit supported destination or honest unavailable state. Test calculator rounding, script stack, Miniscript weight units, Taproot and PSBT parsing, fee estimator, test and broadcast error paths on local fixtures only. No live broadcast. Preserve safe read-only boundaries and prevent leaked raw errors. Test offline deep links, reconnect and stale service worker invalidation.

### F. Fee calibration after accounting repair

Validate reward-stats count ≥1 and accurate ranges beyond 91k or bounded 400, no fabricated start block, audit similarity and package consistency. Preserve decimal fees and distinguish 699 sats / 217.25 weight-derived vB from /218 rounded billed vB. Align precise/recommended rounding explicitly. Verify TRUC v3, P2A, ancestors, descendants, CPFP and RBF package examples without double counting. Use owned candidate snapshots before each block for /api/v1/mining/pool-fee-policies, rolling 144 blocks and 24h/7d context by attributed pool, 0.1/0.2/0.5/1+ sat/vB tiers. Exclude unknown pools and arrivals <30s before discovery from attribution, show excluded share, sample sizes and confidence intervals. Compare eligible included and skipped sets controlling for capacity, dependencies and propagation. No inference of policy, censorship or guarantee from inclusion. Suppress thin estimates.

Show calibrated next-three-block likelihood, uncertainty and read-only wait vs replacement vs child scenarios on pending detail and Speed up, rechecking gate 3 asset changes. Forward-test 30 days against aggregate baseline with frozen predictions. Require ±10 percentage points calibration and Brier ≤0.12, ≥40% fewer unnecessary bumps in matched ≥60% estimated eligible share cases with no worse confirmation outcomes, ≥20% panel engagement. Track voluntary shares and API use. Reject below 5% engagement or spread <0.1 across >90% estimated hash share for 60 consecutive days. Never auto-bump.

### V. Accessible web and Wallet

Preserve #205 ownership and premium work. After integration use existing pink tokens, authentic assets, one clear primary lookup, brief localized labels, automatic and manual language, working switcher, footer, status, legal, saved and agent navigation. Preserve chain hero, full Lens width and legend, meaningful size or protocol encoding on flat fee bands, accurate colors, 69 pool assets, Tags, 44px controls and mining h1. Lazy load hero and heavy modules, measure against 1.52 MB baseline. Target cold p75 LCP ≤2.5s, INP ≤200ms, CLS ≤0.1. Verify no blank hydration, zoom, clipping, orphan characters or covered controls. Test narrow filter sheet below 768, scrollable tabs/code, safe-area consent, dialogs and keyboard focus return, landmarks, single h1, live regions, screen reader, contrast, reduced motion, QR scanning and persistent themes.

Native iOS/Android requests map to Safari and Android Chrome with valid installable PWA, viewport, icon, offline shell and update checks. Wallet MV3 only. After maintainer authorization test opt-in deep link, Discover, popup, omnibox/context inspection, side panel, voluntary fee badge and pending reminders under minimum permissions. No broad injection, always-on hover scanning or retired origins. Validate sender, top frame, origin, schema, nonce, timeout, structured 4100 denial, locked/unlocked, missing provider, disconnect and revocation. Consolidate globals compatibly. Never auto-connect, send wallet data silently or expose signing. Verify install/update, storage migration, service worker restart, CSP, denied permissions, browser back and web fallback on actual approved package.

### Finding ledger

Each link incorporates its full reproduction, severity, expected behavior and acceptance test. Gate numbers and letters assign the work above. Triage by the higher of recorded severity and actual harm, with false confidence first. Run every affected test before and after at gate 7. Legacy host and native requests use R and V equivalents. Include EXT-009 Discover iframe refusal, optimized tools 404s and hung approval queue. Use safe top-level navigation where framing is blocked, align the tool route and release the queue on every error.

Finding | Gate
---|---
[EXP-HP-001](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/homepage.md#L7) | 2 R
[EXP-HP-002](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/homepage.md#L29) | V
[EXP-HP-003](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/homepage.md#L50) | 2 R
[EXP-HP-004](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/homepage.md#L73) | 2 R
[EXP-HP-005](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/homepage.md#L94) | R C
[EXP-HP-006](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/homepage.md#L120) | V
[EXP-HP-007](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/homepage.md#L141) | V
[EXP-HP-008](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/homepage.md#L164) | R C
[EXP-HP-009](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/homepage.md#L186) | V
[EXP-HP-010](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/homepage.md#L211) | V
[EXP-HP-011](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/homepage.md#L232) | V
[EXP-HP-012](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/homepage.md#L253) | R C
[EXP-HP-013](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/homepage.md#L274) | 2 R
[EXP-HP-014](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/homepage.md#L295) | V
[EXP-HP-015](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/homepage.md#L319) | V
[EXP-HP-016](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/homepage.md#L347) | V
[EXP-HP-017](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/homepage.md#L370) | 2 R
[EXP-HP-018](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/homepage.md#L392) | V
[EXP-HP-019](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/homepage.md#L416) | 2 R
[EXP-HP-020](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/homepage.md#L437) | V
[EXP-HP-021](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/homepage.md#L467) | 2 R
[EXP-HP-022](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/homepage.md#L493) | 2 R
[EXP-HP-023](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/homepage.md#L516) | V
[EXP-HP-024](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/homepage.md#L538) | 2 R
[EXP-HP-025](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/homepage.md#L560) | R C
[EXP-HP-026](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/homepage.md#L588) | V
[EXP-HP-027](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/homepage.md#L620) | V
[EXP-WEB-001](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L7) | 2 3 C W
[EXP-WEB-002](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L34) | 2 3 C W
[EXP-WEB-003](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L64) | 2 3 C W
[EXP-WEB-004](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L89) | 2 3 C W
[EXP-WEB-005](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L112) | W
[EXP-WEB-006](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L135) | C W
[EXP-WEB-007](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L161) | 2 3 C W
[EXP-WEB-008](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L182) | F W
[EXP-WEB-009](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L203) | 2 3 C W
[EXP-WEB-010](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L227) | 2 3 C W
[EXP-WEB-011](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L252) | 2 3 C W
[EXP-WEB-012](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L279) | W
[EXP-WEB-013](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L301) | R W
[EXP-WEB-014](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L326) | 2 3 C W
[EXP-WEB-015](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L350) | F W
[EXP-WEB-016](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L373) | 2 3 C W
[EXP-WEB-017](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L395) | R W
[EXP-WEB-018](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L416) | 2 3 C W
[EXP-WEB-019](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L438) | 2 3 C W
[EXP-WEB-020](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L463) | 2 3 C W
[EXP-WEB-021](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L490) | 2 3 C W
[EXP-WEB-022](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L512) | W
[EXP-WEB-023](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L537) | W
[EXP-WEB-024](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L561) | W
[EXP-WEB-025](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L588) | 2 3 C W
[EXP-WEB-026](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L612) | R W
[EXP-WEB-027](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L634) | W
[EXP-WEB-028](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L657) | F W
[EXP-WEB-029](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L684) | 2 3 C W
[EXP-WEB-030](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L709) | W
[EXP-WEB-031](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L736) | R W
[EXP-WEB-032](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L766) | 2 3 C W
[EXP-WEB-033](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L787) | W
[EXP-WEB-034](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L812) | W
[EXP-WEB-035](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L834) | C W
[EXP-WEB-036](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L859) | F W
[EXP-WEB-037](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L880) | W
[EXP-WEB-038](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L905) | V W
[EXP-WEB-039](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L929) | 2 3 C W
[EXP-WEB-040](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L953) | C W
[EXP-WEB-041](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L980) | V W
[EXP-WEB-042](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L1006) | 2 3 C W
[EXP-WEB-043](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L1033) | W
[EXP-WEB-044](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L1060) | 2 3 C W
[EXP-WEB-045](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L1086) | 2 3 C W
[EXP-WEB-046](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L1112) | 2 3 C W
[EXP-WEB-047](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L1136) | W
[EXP-WEB-048](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L1166) | V W
[EXP-WEB-049](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L1193) | W
[EXP-WEB-050](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L1221) | V W
[EXP-IOS-001](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L1249) | V
[EXP-IOS-002](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L1273) | V
[EXP-IOS-003](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L1297) | V
[EXP-IOS-004](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L1318) | V
[EXP-IOS-005](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L1344) | V
[EXP-IOS-006](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L1364) | V
[EXP-IOS-007](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L1388) | V
[EXP-IOS-008](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L1413) | V
[EXP-WEB-051](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L1436) | W
[EXP-WEB-052](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L1461) | F W
[EXP-WEB-053](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L1486) | W
[EXP-WEB-054](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L1512) | F W
[EXP-WEB-055](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L1536) | F W
[EXP-WEB-056](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L1563) | W
[EXP-WEB-057](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L1596) | F W
[EXP-WEB-058](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L1623) | W
[EXP-WEB-059](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L1650) | W
[EXP-WEB-060](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L1679) | R W
[EXP-WEB-061](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L1704) | V W
[EXP-WEB-062](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L1726) | W
[EXP-WEB-063](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L1758) | W
[EXP-WEB-064](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L1785) | 2 3 C W
[EXP-WEB-065](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L1815) | 2 3 C W
[EXP-WEB-066](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L1842) | W
[EXP-WEB-067](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L1867) | W
[EXP-WEB-068](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L1898) | W
[EXP-WEB-069](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L1927) | W
[EXP-WEB-070](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L1953) | W
[EXP-WEB-071](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L1978) | F W
[EXP-WEB-072](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L2004) | W
[EXP-WEB-073](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L2032) | 2 3 C W
[EXP-WEB-074](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L2063) | W
[EXP-WEB-075](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L2090) | W
[EXP-WEB-076](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L2121) | 2 3 C W
[EXP-WEB-077](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L2151) | C W
[EXP-WEB-078](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L2182) | R W
[EXP-WEB-079](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L2210) | R W
[EXP-WEB-080](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L2235) | F W
[EXP-WEB-081](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L2259) | V W
[EXP-WEB-082](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L2285) | 2 3 C W
[EXP-WEB-083](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L2312) | V W
[EXP-WEB-084](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L2342) | W
[EXP-WEB-085](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L2371) | C W
[EXP-WEB-086](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L2404) | R W
[EXP-WEB-087](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L2437) | W
[EXP-WEB-088](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L2464) | 2 3 C W
[EXP-WEB-089](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L2489) | V W
[EXP-WEB-090](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L2511) | F W
[EXP-WEB-091](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L2539) | 2 3 C W
[EXP-WEB-092](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L2565) | 2 3 C W
[EXP-WEB-093](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L2590) | 2 3 C W
[EXP-WEB-094](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L2617) | 2 3 C W
[EXP-WEB-095](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/web.md#L2642) | R W
[EXP-EXT-001](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/chrome-extension.md#L8) | V
[EXP-EXT-002](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/chrome-extension.md#L33) | V
[EXP-EXT-003](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/chrome-extension.md#L56) | V
[EXP-EXT-004](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/chrome-extension.md#L80) | V
[EXP-EXT-005](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/chrome-extension.md#L105) | V
[EXP-EXT-006](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/chrome-extension.md#L126) | V
[EXP-EXT-007](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/chrome-extension.md#L148) | V
[EXP-EXT-008](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/chrome-extension.md#L177) | V
[EXP-EXT-009](https://github.com/bitcoinuniverseio/prompts/blob/main/findings/explorer.bitcoinuniverse.io/chrome-extension.md#L205) | V
[QA-EXP-WEB-20261217-03](https://github.com/bitcoinuniverseio/mempool/blob/5f8884f562698c9d81c0398254d22723ae2601f6/prompts/tasks/qa-explorer-bitcoinuniverse-2026-12-17.md#L6) | 2 R C W V
[BU-WEB-002](https://github.com/bitcoinuniverseio/mempool/blob/5f8884f562698c9d81c0398254d22723ae2601f6/prompts/tasks/qa-explorer-bitcoinuniverse-2026-12-17.md#L49) | 2 R C W V
[BU-WEB-006](https://github.com/bitcoinuniverseio/mempool/blob/5f8884f562698c9d81c0398254d22723ae2601f6/prompts/tasks/qa-explorer-bitcoinuniverse-2026-12-17.md#L49) | 2 R C W V
[QA-EXP-HP-20261215-01](https://github.com/bitcoinuniverseio/mempool/blob/5f8884f562698c9d81c0398254d22723ae2601f6/prompts/tasks/qa-explorer-bitcoinuniverse-2026-12-17.md#L50) | 2 R C W V
[QA-EXP-WEB-20261215-02](https://github.com/bitcoinuniverseio/mempool/blob/5f8884f562698c9d81c0398254d22723ae2601f6/prompts/tasks/qa-explorer-bitcoinuniverse-2026-12-17.md#L51) | 2 R C W V
[QA-EXP-WEB-20261215-03](https://github.com/bitcoinuniverseio/mempool/blob/5f8884f562698c9d81c0398254d22723ae2601f6/prompts/tasks/qa-explorer-bitcoinuniverse-2026-12-17.md#L52) | 2 R C W V
[QA-EXP-WEB-20261215-04](https://github.com/bitcoinuniverseio/mempool/blob/5f8884f562698c9d81c0398254d22723ae2601f6/prompts/tasks/qa-explorer-bitcoinuniverse-2026-12-17.md#L53) | 2 R C W V
[QA-EXP-WEB-20261215-05](https://github.com/bitcoinuniverseio/mempool/blob/5f8884f562698c9d81c0398254d22723ae2601f6/prompts/tasks/qa-explorer-bitcoinuniverse-2026-12-17.md#L54) | 2 R C W V
[QA-EXP-WEB-20261215-06](https://github.com/bitcoinuniverseio/mempool/blob/5f8884f562698c9d81c0398254d22723ae2601f6/prompts/tasks/qa-explorer-bitcoinuniverse-2026-12-17.md#L55) | 2 R C W V
[QA-EXP-WEB-20261215-07](https://github.com/bitcoinuniverseio/mempool/blob/5f8884f562698c9d81c0398254d22723ae2601f6/prompts/tasks/qa-explorer-bitcoinuniverse-2026-12-17.md#L56) | 2 R C W V
[QA-EXP-IOS-20261215-08](https://github.com/bitcoinuniverseio/mempool/blob/5f8884f562698c9d81c0398254d22723ae2601f6/prompts/tasks/qa-explorer-bitcoinuniverse-2026-12-17.md#L57) | 2 R C W V
[QA-EXP-WEB-20261215-09](https://github.com/bitcoinuniverseio/mempool/blob/5f8884f562698c9d81c0398254d22723ae2601f6/prompts/tasks/qa-explorer-bitcoinuniverse-2026-12-17.md#L58) | 2 R C W V
[QA-EXP-WEB-20261215-10](https://github.com/bitcoinuniverseio/mempool/blob/5f8884f562698c9d81c0398254d22723ae2601f6/prompts/tasks/qa-explorer-bitcoinuniverse-2026-12-17.md#L59) | 2 R C W V
[QA-EXP-WEB-20261215-11](https://github.com/bitcoinuniverseio/mempool/blob/5f8884f562698c9d81c0398254d22723ae2601f6/prompts/tasks/qa-explorer-bitcoinuniverse-2026-12-17.md#L60) | 2 R C W V
[QA-EXP-EXT-20261215-12](https://github.com/bitcoinuniverseio/mempool/blob/5f8884f562698c9d81c0398254d22723ae2601f6/prompts/tasks/qa-explorer-bitcoinuniverse-2026-12-17.md#L61) | 2 R C W V
[QA-EXP-HP-20261217-01](https://github.com/bitcoinuniverseio/mempool/blob/5f8884f562698c9d81c0398254d22723ae2601f6/prompts/tasks/qa-explorer-bitcoinuniverse-2026-12-17.md#L65) | 2 R C W V
[QA-EXP-WEB-20261217-02](https://github.com/bitcoinuniverseio/mempool/blob/5f8884f562698c9d81c0398254d22723ae2601f6/prompts/tasks/qa-explorer-bitcoinuniverse-2026-12-17.md#L92) | 2 R C W V
[QA-EXP-WEB-20261217-04](https://github.com/bitcoinuniverseio/mempool/blob/5f8884f562698c9d81c0398254d22723ae2601f6/prompts/tasks/qa-explorer-bitcoinuniverse-2026-12-17.md#L134) | 2 R C W V
[QA-EXP-WEB-20261217-05](https://github.com/bitcoinuniverseio/mempool/blob/5f8884f562698c9d81c0398254d22723ae2601f6/prompts/tasks/qa-explorer-bitcoinuniverse-2026-12-17.md#L155) | 2 R C W V
[QA-EXP-WEB-20261217-06](https://github.com/bitcoinuniverseio/mempool/blob/5f8884f562698c9d81c0398254d22723ae2601f6/prompts/tasks/qa-explorer-bitcoinuniverse-2026-12-17.md#L176) | 2 R C W V
[QA-EXP-WEB-20261217-07](https://github.com/bitcoinuniverseio/mempool/blob/5f8884f562698c9d81c0398254d22723ae2601f6/prompts/tasks/qa-explorer-bitcoinuniverse-2026-12-17.md#L195) | 2 R C W V
[QA-EXP-AND-20261217-08](https://github.com/bitcoinuniverseio/mempool/blob/5f8884f562698c9d81c0398254d22723ae2601f6/prompts/tasks/qa-explorer-bitcoinuniverse-2026-12-17.md#L218) | 2 R C W V
[QA-EXP-IOS-20261217-09](https://github.com/bitcoinuniverseio/mempool/blob/5f8884f562698c9d81c0398254d22723ae2601f6/prompts/tasks/qa-explorer-bitcoinuniverse-2026-12-17.md#L241) | 2 R C W V
[QA-EXP-WEB-20261217-10](https://github.com/bitcoinuniverseio/mempool/blob/5f8884f562698c9d81c0398254d22723ae2601f6/prompts/tasks/qa-explorer-bitcoinuniverse-2026-12-17.md#L263) | 2 R C W V
[QA-EXP-WEB-20261218-06](https://github.com/bitcoinuniverseio/mempool/blob/5f8884f562698c9d81c0398254d22723ae2601f6/prompts/tasks/qa-explorer-bitcoinuniverse-2026-12-17.md#L335) | 2 R C W V
[QA-EXP-HP-20261218-07](https://github.com/bitcoinuniverseio/mempool/blob/5f8884f562698c9d81c0398254d22723ae2601f6/prompts/tasks/qa-explorer-bitcoinuniverse-2026-12-17.md#L337) | 2 R C W V
[QA-EXP-WEB-20261218-04](https://github.com/bitcoinuniverseio/mempool/blob/5f8884f562698c9d81c0398254d22723ae2601f6/prompts/tasks/qa-explorer-bitcoinuniverse-2026-12-17.md#L338) | 2 R C W V
[QA-EXP-WEB-20261218-01](https://github.com/bitcoinuniverseio/mempool/blob/5f8884f562698c9d81c0398254d22723ae2601f6/prompts/tasks/qa-explorer-bitcoinuniverse-2026-12-17.md#L348) | 2 R C W V
[QA-EXP-WEB-20261218-02](https://github.com/bitcoinuniverseio/mempool/blob/5f8884f562698c9d81c0398254d22723ae2601f6/prompts/tasks/qa-explorer-bitcoinuniverse-2026-12-17.md#L367) | 2 R C W V
[QA-EXP-WEB-20261218-03](https://github.com/bitcoinuniverseio/mempool/blob/5f8884f562698c9d81c0398254d22723ae2601f6/prompts/tasks/qa-explorer-bitcoinuniverse-2026-12-17.md#L390) | 2 R C W V
[QA-EXP-WEB-20261218-05](https://github.com/bitcoinuniverseio/mempool/blob/5f8884f562698c9d81c0398254d22723ae2601f6/prompts/tasks/qa-explorer-bitcoinuniverse-2026-12-17.md#L435) | 2 R C W V
[QA-EXP-WEB-20261218-08](https://github.com/bitcoinuniverseio/mempool/blob/5f8884f562698c9d81c0398254d22723ae2601f6/prompts/tasks/qa-explorer-bitcoinuniverse-2026-12-17.md#L502) | 2 R C W V
[QA-EXP-WEB-20261218-09](https://github.com/bitcoinuniverseio/mempool/blob/5f8884f562698c9d81c0398254d22723ae2601f6/prompts/tasks/qa-explorer-bitcoinuniverse-2026-12-17.md#L526) | 2 R C W V
[QA-EXP-WEB-20261218-10](https://github.com/bitcoinuniverseio/mempool/blob/5f8884f562698c9d81c0398254d22723ae2601f6/prompts/tasks/qa-explorer-bitcoinuniverse-2026-12-17.md#L547) | 2 R C W V
[QA-EXP-WEB-20261218-11](https://github.com/bitcoinuniverseio/mempool/blob/5f8884f562698c9d81c0398254d22723ae2601f6/prompts/tasks/qa-explorer-bitcoinuniverse-2026-12-17.md#L571) | 2 R C W V
[QA-EXP-WEB-20261219-02](https://github.com/bitcoinuniverseio/mempool/blob/5f8884f562698c9d81c0398254d22723ae2601f6/prompts/tasks/qa-explorer-bitcoinuniverse-2026-12-17.md#L689) | 2 W
[QA-EXP-WEB-20261219-01](https://github.com/bitcoinuniverseio/mempool/blob/5f8884f562698c9d81c0398254d22723ae2601f6/prompts/tasks/qa-explorer-bitcoinuniverse-2026-12-17.md#L701) | 2 3
[QA-EXP-WEB-20261219-03](https://github.com/bitcoinuniverseio/mempool/blob/5f8884f562698c9d81c0398254d22723ae2601f6/prompts/tasks/qa-explorer-bitcoinuniverse-2026-12-17.md#L752) | F
[QA-EXP-WEB-20261219-04](https://github.com/bitcoinuniverseio/mempool/blob/5f8884f562698c9d81c0398254d22723ae2601f6/prompts/tasks/qa-explorer-bitcoinuniverse-2026-12-17.md#L779) | 2 R
[QA-EXP-WEB-20261219-05](https://github.com/bitcoinuniverseio/mempool/blob/5f8884f562698c9d81c0398254d22723ae2601f6/prompts/tasks/qa-explorer-bitcoinuniverse-2026-12-17.md#L803) | 1 R

Also reconcile cross-references EXP-WEB-109, EXP-WEB-113, EXP-WEB-115, EXP-WEB-120, EXP-WEB-122 with the finding owner. Test one-year mining chart stalls, Miniscript WU, traversal rejection on local fixtures, Lightning deep links and sanitized error handling (W/R).

## 7. Merge order and release proof

2026-12-19 15:24 UTC PR refresh. All unmerged changes are candidates. Review patch ancestry and actual checks again before integration.

- [#205](https://github.com/bitcoinuniverseio/mempool/pull/205) active redesign moved from f60d31864 (failed rollup) to 426b76ab2 at 15:25 UTC with [checks](https://github.com/bitcoinuniverseio/mempool/actions/runs/50504607757) [running](https://github.com/bitcoinuniverseio/mempool/actions/runs/50504607801). Leave owner, checks and branches alone. Coordinate premium branch 8bf5597f1 by patch comparison after landing. Never double apply. The old fork-disabled diagnosis is obsolete.
- [#197](https://github.com/bitcoinuniverseio/mempool/pull/197) conflicting and [#198](https://github.com/bitcoinuniverseio/mempool/pull/198) Espresso specification open. [#203](https://github.com/bitcoinuniverseio/mempool/pull/203) merged into the feature branch only. Resolve conflicting [#199](https://github.com/bitcoinuniverseio/mempool/pull/199) d4cb77f31 against refreshed develop after overlapping ownership clears. Preserve Pulse and the active design, diff against production and retest both. Integrate only verified unique work.
- Espresso read-only PQSB-SegWit. On owned unpruned Core replay from 978243. Verify documented recognition for p2wsh-first, p2wsh-nopins-90, p2wsh-nopins-121, p2wsh-pins and p2wsh-pins-88 against funding outputs and witness fixtures. No copied unlicensed implementation or security assurances. Reconcile reported 364 matches through 979038 and four extras individually. Keep 978653 unknown, 978560 legacy and ordinary multisig negative. Check restart, reorg, unique event keys, totals and cursor 25→50, six-pin filter 979034, feed and /feed alias, /tx/:txid and /health under /api/v1/intelligence/quantum/pqsb independently of UTXO exposure availability. Verify lazy Quantum page, experimental label, vin and funding vout links, bare mobile tracker and details roundtrip.
- [#200](https://github.com/bitcoinuniverseio/mempool/pull/200) and [#202](https://github.com/bitcoinuniverseio/mempool/pull/202) conflicting, [#201](https://github.com/bitcoinuniverseio/mempool/pull/201) open. Compare legacy migrations line by line and preserve unique findings in flat records without duplicating tasks. [#204](https://github.com/bitcoinuniverseio/mempool/pull/204) open with failed rollup, #281 reference retained here. No blanket merge or closure.
- backend-apis main bdc111d8e. Open failed rollups on [#281](https://github.com/bitcoinuniverseio/backend-apis/pull/281), [#280](https://github.com/bitcoinuniverseio/backend-apis/pull/280), [#279](https://github.com/bitcoinuniverseio/backend-apis/pull/279). First resolve missing imports and contract guards preserving Alkanes, v2 and Ordex. Validate generated artifacts against ecosystem-contracts and boot with matching DB. Next verify active SQLite plan, then bounded ordered batches under timeouts and cancellation. Rebase each independently, clear affected checks and review. Prewarm overlay page cache before changing traffic.
- Core dependencies include [Explorer](https://github.com/bitcoinuniverseio/core/blob/main/prompts/tasks/2026-12-06-universe-explorer-evidence-first-agent-native-product-evolution.md), [QA](https://github.com/bitcoinuniverseio/core/blob/main/prompts/tasks/qa-explorer-bitcoinuniverse-2026-12-15.md), [portfolio](https://github.com/bitcoinuniverseio/core/blob/main/prompts/tasks/2026-12-05-bitcoinuniverse-portfolio-workflows-integrations-and-web-chrome-evolution.md), [#816](https://github.com/bitcoinuniverseio/core/pull/816), [#763](https://github.com/bitcoinuniverseio/core/pull/763) and [#181](https://github.com/bitcoinuniverseio/core/issues/181). Track #816 market figures, PSBT review safeguards and Studio, #763 Realm portfolio cursor and #181 unimplemented Ordex engine separately from fee work. Adapt existing hourly check-explorer-reads probes. Respect Core QA, social and ABSP owners and Wallet owners. Re-read their live records before touching shared routes. Do not infer consent from age.

Operate within one shared persistent Core pool, reserve 20–30% critical RPC capacity and cap each protocol at 25%, batch/cache repeated block reads, prioritize hot over warm then cold. Coalesce synthetic reads with existing polls, use cheap watermark checks each window and rotate deep checks by tier. Keep private services isolated behind gateway, use /<indexer-name>/<endpoint-name> without index- prefix for upstream conventions. Never interrupt valid reorg or ingestion.

Use [deployment](https://github.com/bitcoinuniverseio/mempool/blob/develop/docs/operations/DEPLOYMENT.md), [release](https://github.com/bitcoinuniverseio/mempool/blob/develop/docs/operations/RELEASING.md) and [upstream](https://github.com/bitcoinuniverseio/mempool/blob/develop/docs/operations/UPSTREAM-SYNC.md). Affected checks only. Run scoped backend and frontend specs/lint, gateway.test.mjs, protocol-contract.mjs --check and affected check-text, colors, palettes, fills, branding and origins scripts under scripts/universe. Reuse verified artifacts on authorized self-hosted runners. Bound parallel jobs by memory, temperature, foreground performance and free capacity. No full suites or broad rebuild. Follow develop → main → production where present and reviewed main flow for main-only repos. No bypass, downtime, new spend, credential edits, legacy infrastructure or third-party data.

Use affected visual-qa routes and real desktop/mobile evidence at 1440, 1360, 1280, 768×1024, 430, 390×844, 320×667 and 844×390 landscape. Repeat Chromium, Firefox, WebKit, actual Safari and Android Chrome as applicable in light, dark and forced contrast. Compare cold/warm, refresh, back, keyboard, screen reader, zoom, invalid input, error, empty, stale, offline, reconnect and restored state. Cover every E and Q flow, all affected chain prefixes and the 17-route baseline. Verify package identity on devices.

After authorization canary only warmed, proven revisions alongside current service. Verify absolute environment file resolution and actual running release root privately to prevent Dec 18 fallback. Compare config.js, main chunk digest, backend-info, overlay, manifest, cache MISS/HIT and WS before/after switch. Roll back immediately on wrong root, data discrepancy, blank page, saturation or latency breach. Re-run gate 2 proof and X after every release. Record URL, UTC, SHA, change, affected tests, screenshots, before/after controls, incident and restore evidence, remaining gaps and next action per tuple and finding. Update docs and same task records. Independent released verification and final default-branch and owner reconciliation required before completion.

## 8. Codex owner record and stop conditions

All observations below are 2026-12-19 UTC. This record covers preparation only. Codex retains console and release actions. No agent browser dependencies. Keep implementation handoff blocked until every pre-code dependency has independent readback.

|UTC|Scope and safe identifier|Action, readback and next dependency|
|---|---|---|
|15:05–15:27|E Q X and gates 0–7, bitcoinuniverseio/mempool|Read governing files and both complete tasks, inspected local checkout, GitHub tasks and PRs and repeated remote HEAD and status scan. develop 5f8884f562698c9d81c0398254d22723ae2601f6, two pending unowned, X completed, no active file. GitHub write identity available. PR #206 reported BLOCKED on readback with no checks reported. Branch protection enables review rules with zero required approvals and requires Documentation gates, Backend build and test, Frontend build, Mobile and adaptive layout, and WebKit and Firefox. The mandatory prompts-only skip marker suppresses workflow runs. Codex to recheck on an authorized check result or compliant documentation merge path. No forced runs or policy edits. Use a separate task PR, no bypass. Reconcile #205 again before any implementation. No competing flat active record found in inspected backend/indexer inventories. Core and Wallet retain their existing owners.|
|15:07–15:27|P0, X and E, public production|HTTPS routing and reads repeated. [Frontend configuration](https://explorer.bitcoinuniverse.io/resources/config.js) ed268abf2 and backend-info 8dc62cecd differ from a PR description claiming 8bf5597f1 live. Resolve release roots before promotion. At 15:25 chains returned BTC 980811 and DOGE 6505153 unready, ZEC 3693625 ready. Still 39 protocols. Drops and ChainBloom ready at 980806, Mezcal and backend at 980811, Ord still stale at 980341 and Atomicals NFT/Realms degraded at 969052. Public DNS/TLS sufficient for reads. No new domain, email, OAuth, billing, paid API, push provider or external data connection required.|
|15:05–15:27|P0 and P2, local Mac48 and pinned inventory|Confirmed local machine and restricted environment file mode 0600. Remote Desktop Commander inventory showed Hostinger ingress and universe-indexers-1 and universe-indexers-2 online. Mac48 absent in that search. Inventory cannot verify service readiness. Local-only scope prevents host execution. No change to tunnels, nodes, runners or syncs. Retain approved OVH inference-and-runners-universe for eligible affected work only.|
|15:05–15:27|E Q and EXP-EXT, distribution|Explorer web scope has no separate native or extension release target under current rules. No Explorer Apple identifier, TestFlight, Play, signing, demo login or store submission required by this inventory. Preserve retired staging evidence and run isolated local equivalents and authorized public production reads. Reopen applicability only on explicit governance change.|
|15:14–15:26|Wallet integration, [public listing](https://chromewebstore.google.com/detail/fjalkkkbjffhgdoheannkodafhemfdba)|Public 2.0.22 matched Wallet main 9238efdfa [capabilities](https://github.com/bitcoinuniverseio/wallet/blob/main/docs/PUBLIC-CAPABILITY-SUMMARY.json). Re-read [#399](https://github.com/bitcoinuniverseio/wallet/issues/399) open, last update Dec 6. No explicit E §12 approval found in reviewed discussion. Intended capabilities require runtime proof. No matching installed item found in checked standard paths. Console navigation disallowed and existing tab refused gallery scripting. Publisher submissions, review messages and saved permissions remain unknown. No installation, duplicate submission or [upload workflow](https://github.com/bitcoinuniverseio/wallet/blob/main/.github/workflows/chrome-web-store-upload.yml) dispatch.|

### Codex retries and milestone ownership

1. Before handoff, when approved pinned read access is available within scope or the local-only restriction is lifted, Codex must verify each private process and release path in gates 1–2. Match actual RPC identity, storage roots, checkpoints, logs, capacity, backup and tested restore evidence, tunnel endpoints, service ownership, runner and rollback access. Re-read scoped B2 media bindings and recovery rights before icon migration, existing on-call destination and deduplication route before alerts, and any required receipt signing identity and rotation policy before attestation. Use only existing approved vault references. Never publish credentials, private hosts, customer queries or correspondence. If a binding is absent record a specific dependency and obtain the applicable authorization before provisioning. No signing claim from a checksum.
2. Before Wallet work, Codex rechecks maintainer authorization in #399 or a linked decision. If absent require an explicit scope decision. No unsolicited outreach. When the signed-in publisher surface is accessible, verify the same extension ID, role, live versus submitted package, review state, replies, permission differences, privacy notices, localizations, evidence and release track. Record only safe receipt and UTC. Reuse any pending submission. Missing access is unresolved. Never infer approval from the public listing.
3. At the first candidate build Codex verifies actual package digest and matching capabilities, isolated signed-out and connected cases, screenshots and recordings, accessibility and store declarations against the build. Only then complete authorized applicable reviewer replies or distribution actions, independently reread receipts and follow external decisions through published version and device retest. At release authorization Codex verifies canary, rollback, advancing checkpoints, alerts, production paths and evidence retention per gate 7. These observations require new binaries or advancing live state.
4. At each retry reread all task headers, appended evidence, ownership, provider receipts, open reviews and the authoritative spec. Record safe identifiers, UTC, result, independent confirmation, remaining dependency and next trigger in this file. Require protected merge and identical content on the default branch before counting this record. Never close on pending review.

## 9. Codex verification update, 2026-12-19 UTC

This supersedes the earlier access and handoff assumptions in §8. Mac48 is the workspace. Read-only checks on pinned Universe infrastructure are authorized. Continue the existing repair in A-2. No second implementation, worktree changes by Codex, #205 actions, remote writes, sync interruption, publisher mutations or changes to access. Keep E, Q and X intact. The goal is a continuation reference only. Independent local work may proceed. Dependent releases remain blocked.

### Readback and required repair

- 15:41–15:47. Re-read [Universe pins and recovery history](https://github.com/bitcoinuniverseio/prompts/blob/main/INDEXERS.md). Local numbered environment references point at retired hosts. Excluded them. Verified the approved execution host against its configured trust record, both production host fingerprints against the current pins and the live machine identities. Verified Hostinger Explorer ingress and Atomicals pool units active. B shared and application tunnels active. No inference from unit state alone. Capacity timers active and successful. A telemetry 15:38:37 free 56.61%, B 15:45:01 free 63.89%, both above 20%. Recheck under catch-up load.
- 15:43–15:46. Confirmed primary mainnet genesis hashes for BTC, DOGE and ZEC by owned node reads. A Bitcoin Core 31, B electrs and public tip agreed at 980812, hash 000000000000000000006a8c1d7571a7823e0bc3508f284110e55c8036ff67cf. B Dogecoin Core 1.14.9 and public tip agreed at 6505167, c967da1eb4b3e24cd517228ad756239fac669da116966dfadd6cdf18855da4ba. B Zebra advanced to 3693677 and independently matched public 3693676 at 0000000000b55a6720b270953d8d879d73976a8984a511c1ea17b592976de134. These are node controls only. B Doge ElectrumX, Doginals reindex and replay units active. Doginals height probe timed out. TAP-DOGE replay returned mainnet 5626925 on repeated reads, 878242 behind the sampled tip, address index true and DRC20 flag false. Establish separate DRC20 authority. Preserve ongoing replay, quantify committed rate and history continuity before exposing readiness.
- A full Ord and Runes-only use distinct open redb files. At 15:43–15:47 full Ord served 980441 via A, B and public source, hash 000000000000000000017c35e5030fa7601f1ec29081b929a7f6fd4509ffb64d matched Core and electrs. Advanced 100 from §1 but still 371 behind. Logs mentioned later blocks without served advancement. Runes-only served 980812 twice. Test actual operation parity before any routing change. B index-ordinals be6acc92e is enabled and active with SQLite despite unconfigured public source. Inspect binding, schema and writer progress separately. B DMT 72ead21fc has open SQLite and repeated failure log entries. Correlate input cursor, failed batches and last commit before retry. No forced restarts.
- At 15:46:31 A Atomicals Unified df6f0afdc with open SQLite and B tunneled health returned the same observation after earlier timeouts. Provider and chain both 980812, projection and indexed height 969052. At 15:46:56 stale control state reported lag 11689 while arithmetic gives 11760. Public source at 15:47:28 showed 11760. Core and electrs independently confirmed the §1 authoritative hash. Health gave provider hash and source fingerprint, insufficient to identify the projection block hash. Trace durable row, freshness timestamp, height basis, schema conversion, cached checkpoint and API serializer. Require authoritative same-height match and consistent lag at the same observation. Do not substitute provider tip or digest. Do not replace a working tunnel on this evidence.
- Additional CRC20 dependency at B. Between 15:43:52 and 15:47:14 service restart counter increased 10047 → 10110, exit 101. Narrow logs show Sled open panic, resource temporarily unavailable. Two container definitions share the same data mount. The running process held the exclusive file lock while the second definition was created with no running PID at 15:47:33. Running instance separately logged RPC transport errors mentioning block 980812. This does not establish committed height or identify the failed launcher conclusively. Trace the [writer](https://github.com/bitcoinuniverseio/index-crc20/blob/main/tusm-indexer/src/state_db.rs#L155), unit command, mount identity, scheduler and consumer. Prove chain and governance scope. Preserve lock holder, identify competing starts and verify upstream RPC. Only after recovery approval fence duplicate supervision, never delete locks. Verify one persistent writer, stable restart counts, matching checkpoints and positive and empty controls through advancing blocks. Restore prior supervision only with exclusive ownership.
- B live gateway directory ed268abf2, backend 8dc62cecd and active overlay with open chain history and multichain SQLite confirmed. Gateway depends on overlay, which is disabled as a standalone unit. Verify dependency boot ordering without rebooting. Existing prior release directories and migration restore evidence in INDEXERS do not establish current recoverability. Limited timer, unit and backup inventory did not verify current per-store snapshots or a recent isolated restore. Codex must obtain existing dated backup catalog, consistency receipts, RPO/RTO, single-writer lease and tested restore plus authorized rollback target before any write, cutover or reindex. If unavailable require separately authorized recovery rehearsal on isolated storage. Never test restore against live data. No raw logs, customer data or private paths in this record.

### Owner gates and retries

- Wallet [#399](https://github.com/bitcoinuniverseio/wallet/issues/399) open, unchanged Dec 6, 26 comments checked again. No specific EXP-EXT grant found. At 15:44:55 [status-only publisher run](https://github.com/bitcoinuniverseio/wallet/actions/runs/50506591438) on 9238efdfa returned the existing item fjalkkkbjffhgdoheannkodafhemfdba PUBLISHED 2.0.22 at 100%, no submitted revision returned. Job completed successfully and status fields were independently reread against the listing baseline. No upload, submission, cancellation or release. Published version does not confer approval. Codex retries on explicit maintainer decision or linked authorization. Keep Wallet changes with its maintainer. Recheck console-only correspondence, metadata, permissions and pending versions when authorized publisher UI is available. No messages. Retain §8 candidate and release triggers.
- Rechecked authoritative develop 5f8884f562698c9d81c0398254d22723ae2601f6. E 3dfbfa4991b5 and Q 6d7227fea7e9 pending, unowned. X 45a3829bc519 completed, no active file, only README files in legacy folders. Two authoritative pending tasks, three only if this proposal lands with no intervening changes. Reconcile fresh headers before counting or claiming.
- [#206](https://github.com/bitcoinuniverseio/mempool/pull/206) blocked. Verified branch protection requires all five GitHub Actions contexts in §8. Review count zero. Prior head 27c8c538e had zero workflow runs to retry. Checked all 12 workflow definitions. [Universe CI](https://github.com/bitcoinuniverseio/mempool/blob/5f8884f562698c9d81c0398254d22723ae2601f6/.github/workflows/universe-ci.yml) accepts manual dispatch without job selection. It unconditionally runs unrelated backend integration, frontend suites and visual matrix. This conflicts with the [affected-only rule](https://github.com/bitcoinuniverseio/prompts/blob/main/AGENTS.md) even though manual dispatch could avoid skip suppression. No compliant selective producer found. No dispatch, substitute status, bypass, dummy edit or protection change. Codex retries on a compliant selective workflow or genuine required results for the exact current head. Recheck contexts, issuer, base, review and mergeability. Merge normally only when green with prompts-only skip subject and verify authoritative file and count.
- Private access is verified for the sampled checks only. Codex retains unresolved recovery, B2 binding, alert destination, any required signing, deployment and release evidence from §8. Retry on available scoped binding or receipt, explicit authority or candidate as applicable. Preserve all gates and no new access, spending or data fallback. No task closure on this update.
- 15:49–15:50 UTC. Hostinger media worker active with five B2-related configuration names present, zero service restarts. Bounded journal sample included B2 references and timeout errors. No attribution to a bucket, object or provider from these counts. No values retained. Core runtime monitor and disk alert last runs succeeded, which does not establish an Explorer alert destination. Codex to verify existing media read and recovery receipts and narrowly scoped write entitlement before E icon migration. Require a known original and derivative with matching digest through the authorized delivery path. Correlate timeout class before retry. Verify approved on-call routing and deduplication with a non-delivering fixture before P2 activation. No test writes, messages or secret changes.

## 10. Phase 1 owner verification, 2026-12-20 UTC

Use these observations over conflicting snapshots in §§0–9 and the [cutover record](https://github.com/bitcoinuniverseio/mempool/blob/909f72b1a24902018aa7f77f7c6aadf5a9a5828a/docs/operations/release-provenance-and-cutover.md). Preserve every acceptance test. No release approval. Universe prompts main 3a5068a008b32a878f110461b1db9df683211244. At 07:57 develop bf8ea222d2b541c484d6f4459236970fcd58efc8 has four pending tasks, no active file, plus this pending PR task. Count it once after merge. Keep X completed with regression proof. Reconcile the entire tree at launch and closure.

### Ordered additions to §§1–8

1. Take E through its last append, including lines 1019–1561, and Q through 892. Preserve every EXP test, platform disposition, timing, fee calibration hypothesis, integration and release gate. Recheck overlapping open #196–202 and #204 for unique changes before taking any work. Preserve merged #205. Resolve P0 below before accepting receipts, then monitoring and the ranked experiments. Run independent regression repairs alongside P0.
2. https://github.com/bitcoinuniverseio/mempool/blob/develop/prompts/tasks/2026-12-19-xloop-hashrate-chart-squished-pulse-blank-and-protocols-skeleton.md including the Dec 20 01:18 addendum. On served a31ab6cc9 at 1440 and 390 the ten-second checks found shell-only Pulse and push, headings on DOGE/ZEC and loading on Protocols. Trace route activation, chunk and data failures on direct load and client navigation. Isolate slow readers with bounded states, retry and working official icons. Size the 90×90 hashrate chart from its visible parent after mount, data, resize and orientation. Require useful content on /pulse, /tx/push, /dogecoin, /zcash, /protocols and /graphs/mining/hashrate-difficulty at 390, 1360 and 1440 under warm, cold, slow and failed loads. Verify responsive plot geometry, series, controls, accessible errors and recovery with timed captures and network proof on the served build. Never broadcast. A clean console alone fails.
3. https://github.com/bitcoinuniverseio/mempool/blob/develop/prompts/tasks/pending/2026-12-07-explorer-pqsb-segwit.md remains pending despite past delivery notes. The PQSB API answered 200. Revalidate Espresso detection against actual mainnet witness inputs and funding outpoints, link spend and funding evidence, test near misses and unrelated SegWit, reconcile live and paginated history with explicit gaps, exact counts, deduplication, restart and reorg reversal. Verify read-only discovery, detail links, mobile and agent parity against independent node evidence on release. No wallet action or unsupported security claim.
4. Extend §5 with [Sandshrew metashrew-ord](https://docs.sandshrew.io/metashrew-open-source-repositories/metashrew-ord), an open-source indexing alternative for BTC and DOGE. Treat a derived receipt service as a potential entrant only. After P0–2 test merchant disputes alongside redacted export. Locally compare an expected output, asset ID and exact units with the receipt, isolate wrong vout, short payment and unresolved coverage, then diff after reorg. Blind the same mixed cases across manual tabs, wallet, explorer and agent workflows. Require zero false matches, explanation under 30 seconds, fewer repeat checks and escalations, no tracking or third-party product data. Retain §5 pricing, reviews, paid API and adoption checks before claims or expansion.

### Runtime evidence and dependency order

Between 07:52 and 07:58 checked private service identity, releases, public reads and browser results. The [source feed](https://explorer.bitcoinuniverse.io/api/v1/universe/sources) returned 0/22 ready at 07:53:02, 4/22 at 07:53:40 and 07:55:40, then only mempool-backend at 07:57:41. BTC stayed 980900, DOGE 6506086 to 6506088, both incomplete. ZEC 3696018 to 3696028 flipped false, true, false. Trace shared latency, queueing and freshness timestamps before assigning individual outages. Separate every missing source from an unsupported operation. Retest over advancing blocks.

- [Receipt control](https://explorer.bitcoinuniverse.io/api/v1/universe/receipt/6fb976ab49dcec017f1e201e84395983204ae1a7c2abf7ced0a85d692e442799) returned 502 after 30.76 s, then 200 after 31.10 s with confirmed inclusion, complete false and stale Ord. Transactions took 20.51 s with four unknown attachments at checkpoint 980441. At 1360/390 receipt navigation fell back home. Simulated loss left base confirmation at 767430 without a clear unresolved warning. Empty-body 200 is a malformed-response test. Require a separately proven true empty. Bound shared fan-out and expose per-output unknowns before timeout. Prove recovery diff on both widths.
- Full Ord 38387 twice at 980441, 459 behind, matching block 000000000000000000017c35e5030fa7601f1ec29081b929a7f6fd4509ffb64d. Runes-only 980900 cannot attest all Ord reads. Ordinals 38218 at 979261 reported lag or fork. Bitmap #40 b8d3c5665 to 94b687fb0 with SQLite open at 980441. Compare same-height hashes before replay. Names returned 503 ord_media_type. Alkanes 38398 reported upstream below 923326. Validate response type and upstream lineage first. Dest A IO pressure some avg10 exceeded 79%. Coordinate with Inscribe, preserve the five-second allocator feed, reserve 20–30% shared RPC capacity, cap each at 25%, shed cold work first. No competing scan.
- Unified #105 df6f0afdc to e8b7c3c9e still stale at 969052. Atomicals #98 da5cab2dd to 786f4e74e merged with green gates but get_holders timed out. Trace bounded reader latency before projection recovery. DMT #35 72ead21fc to d340a403e at 919430. Prove durable scanning progress. Overlay #282 df6e5bee0 to #283 3078e153a confirmed by process and public manifest. Retained rollback marker 50e20af91 requires compatibility verification.
- TAP reader A3012 via 38320 ready, unauthenticated 401 expected. Overlay B3012 identifies ChainBloom for both bindings. B3045 identifies DMT for Stamps. Keep wrong-provider rejection. Verify approved authenticated TAP path and locate an independent Stamps reader before rebinding. Doge TAP B3013 DNS failed and TLS verification returned 18, 38317 disconnected, 38393 stayed 5626925 with drc20 disabled. Verify pinned DNS, certificate chain and service identity before any change. Never disable TLS checks or rotate credentials as a workaround.
- CRC20 #3 06001b5fc green and merged. Two inspections through 07:57:31 found old ee7bbca06001 image sha256:64816f83799199f10bf221c69dd7f5018c67cddbb44210d8ecf730b7dbabee0f, PID 615618 sole Sled write lock, 980900 lag zero. Native inactive and disabled. Second created container shares the mount. Leave it stopped. Require approved immutable target digest tied to source, binary and sidecar, fenced restart paths, consistent snapshot and isolated restore proof before authorized stop, verify zero locks, start one writer, verify one lock, same hash then advancing reads. On mismatch stop candidate before restoring compatible prior image and state. Never open live Sled for a second writer.
- [Token media](https://api.bitcoinuniverse.io/token-media/v1/alkanes/2:0/content?w=96) with raw and encoded colon returned identical 2680-byte WebP SHA256 c71411b60cfac4e37dbc30c8ca52a620e1efe21919a8d1bf478c61127df1ac7b. Trace original B2 object digest, transform and cache invalidation separately. Worker active and monitor checks successful. Require isolated restore with measured recovery and approved alert delivery, deduplication and clear receipts. Release directories alone prove neither.

### All 47 surfaces

[Crosswalk](https://github.com/bitcoinuniverseio/mempool/blob/909f72b1a24902018aa7f77f7c6aadf5a9a5828a/docs/operations/protocol-crosswalk.json) joined to the [live registry](https://explorer.bitcoinuniverse.io/api/v1/universe/protocols). All 36 active IDs matched. [Governance #281](https://github.com/bitcoinuniverseio/backend-apis/pull/281) at 56c0fd8881479c0d3625738b984d68b5d10eaf56 accounts for three absent IDs. Verify each negative route, contract and consumer before closing. Eight further surfaces need independent proof. Source columns compare 07:55:40 and 07:57:41. Activity sampled from 07:53:42 with limit 1 and 14 s bound. Missing feed means no declared operation. Unlisted means absent from this source response. For each listed operation execute §§1–2 across owner, storage, RPC, gateway and consumer before acceptance.

Surface | Chain | Responsible repo or disposition | Reader | Source samples | Activity or separate control | Declared operations
---|---|---|---|---|---|---
ordinals | bitcoin | index-ordinals | ord | stale 980441 to stale 980441 | no feed | registry, outpoint, outpoints-batch, transaction-flow, transactions-batch, address-holdings, inscription, block-inscriptions
rare_sats | bitcoin | index-ordinals | ord | stale 980441 to stale 980441 | no feed | registry, outpoint, outpoints-batch, transaction-flow, transactions-batch, address-holdings, sat
names | bitcoin | index-ordinals | index-names | degraded to degraded | no feed | registry, objects
bitmap | bitcoin | index-ordinals | index-bitmap | degraded to degraded | no feed | registry, objects
unat | bitcoin | index-dmt | index-unat | unconfigured to unconfigured | no feed | registry, objects
runes | bitcoin | ord | ord | stale 980441 to stale 980441 | no feed | registry, outpoint, outpoints-batch, transaction-flow, transactions-batch, address-holdings, rune
alkanes | bitcoin | index-alkanes | index-alkanes | degraded to degraded | timeout | registry, activity
mezcal | bitcoin | index-mezcal | index-mezcal | ready 980900 to stale 980900 | timeout | registry, activity
stamps | bitcoin | index-stamps | index-stamps | degraded to degraded | timeout | registry, activity
src20 | bitcoin | index-stamps | index-stamps | degraded to degraded | timeout | registry, activity
src101 | bitcoin | index-stamps | index-stamps | degraded to degraded | timeout | registry, activity
atomicals_nft | bitcoin | index-atomicals-nfts-and-realms | index-atomicals-nfts-and-realms | degraded to degraded | timeout | registry, activity, outpoint, outpoints-batch, transaction-flow, transactions-batch, address-holdings
realms | bitcoin | index-atomicals-nfts-and-realms | index-atomicals-nfts-and-realms | degraded to degraded | timeout | registry, activity, outpoint, outpoints-batch, transaction-flow, transactions-batch, address-holdings
subrealms | bitcoin | index-atomicals-nfts-and-realms | index-atomicals-nfts-and-realms | degraded to degraded | no feed | registry, outpoint, outpoints-batch, transaction-flow, transactions-batch, address-holdings
arc20 | bitcoin | index-atomicals | index-atomicals | degraded to degraded | timeout | registry, activity
op_return | bitcoin | index-op-return | index-op20 | unreachable to unreachable | 502 | registry, activity
op_names | bitcoin | index-op-names | index-op20-op-names | unconfigured to unconfigured | 200 unconfigured | registry, activity
op_inscriptions | bitcoin | index-op-inscriptions | index-opinscriptions | unreachable to unreachable | no feed | registry, objects
op_drop | bitcoin | index-op-drop | index-drops-and-opdrop | ready 980895 to degraded 980895 | 200 zero events, unproven | registry, activity
drops | bitcoin | index-drops | index-drops-and-opdrop | ready 980895 to degraded 980895 | 200 zero events, unproven | registry, activity
brc20 | bitcoin | index-brc20 | index-brc20 | unconfigured to unconfigured | timeout | registry, activity
tap | bitcoin | index-tap | index-tap | degraded to degraded | timeout | registry, activity
dmt | bitcoin | index-dmt | index-dmt | degraded 919430 to degraded 919430 | 502 | registry, activity
dust20 | bitcoin | index-dust20 | index-dust20 | unreachable to unreachable | timeout | registry, activity
block20 | bitcoin | index-block20 | index-block20 | degraded to degraded | 502 | registry, activity
chainbloom | bitcoin | index-chainbloom | index-chainbloom | ready 980895 to degraded 980895 | no feed | registry, objects
patina | bitcoin | governance-retired | n/a | unlisted | retired | see §1
witness_circles | bitcoin | index-witness-circles | index-witness-circles | unconfigured to unconfigured | no feed | registry, objects
tandem | bitcoin | governance-retired | n/a | unlisted | retired | see §1
cat20 | fractal | index-cat20 | index-cat20 | unlisted | 200 unconfigured | registry, activity
ordex | bitcoin | index-ordex | ordex-journal | unconfigured to unconfigured | no feed | registry, objects
anima | bitcoin | governance-retired | n/a | unlisted | retired | see §1
doginals | dogecoin | ord-dogecoin | ord-dogecoin | unlisted | no feed | registry, chain-list, chain-detail
drc20 | dogecoin | index-doge-drc20 | ord-dogecoin | unlisted | no feed | registry, chain-list, chain-detail, holders
tap_doge | dogecoin | index-doge-tap | index-doge-tap | unlisted | 200 unconfigured | registry, activity, chain-list, chain-detail, holders, events
dunes | dogecoin | ord-dogecoin | ord-dogecoin | unlisted | no feed | registry, chain-list, chain-detail
zerdinals | zcash | index-zcash-metaprotocols | index-zcash-metaprotocols | unlisted | list 200 | registry, chain-list, chain-detail
zrunes | zcash | index-zcash-metaprotocols | index-zcash-metaprotocols | unlisted | list 200 | registry, chain-list, chain-detail
zrc20 | zcash | index-zcash-metaprotocols | index-zcash-metaprotocols | unlisted | list 200 | registry, chain-list, chain-detail
crc20 | bitcoin | index-crc20 | n/a | unlisted | old writer | see §1
op20 | bitcoin | index-op20 | n/a | unlisted | verify distinct listener | see §1
wildkin | bitcoin | index-wildkin | n/a | unlisted | prove deployment and scope | see §1
ark | bitcoin | mempool | n/a | unlisted | batches and operators 503 | see §1
liquid | liquid | mempool | n/a | unlisted | liquidv1 503 missing Elements and parent pair | see §1
bitcoin_staking | bitcoin | mempool | n/a | unlisted | overview 503 | see §1
stratum_v2 | bitcoin | mempool | n/a | unlisted | templates 503 | see §1
utreexo | bitcoin | mempool | n/a | unlisted | roots 503 | see §1

### Publication and owner triggers

- [#206](https://github.com/bitcoinuniverseio/mempool/pull/206) at 6d29f14ec had no checks. Both protected branches require Documentation gates, Backend build and test, Frontend build, Mobile and adaptive layout, WebKit and Firefox. Preserve prompts-only [skip ci]. No verified selective producer exists. Require an approved workflow change through normal review producing genuine required results for the exact revision, or a substantive related implementation with the specification reviewed together under normal CI if policy permits. Never fake results, add filler, bypass protection or dispatch full suites.
- [#207](https://github.com/bitcoinuniverseio/mempool/pull/207) at 909f72b1a24902018aa7f77f7c6aadf5a9a5828a one behind. [Frontend job](https://github.com/bitcoinuniverseio/mempool/actions/runs/50553545885/job/155987769518) hit Actions artifact storage quota on both uploads including the sealed downstream build. Documentation and backend passed, visual, mobile and browsers skipped. Repository artifact inventory zero. Organization runner API 403. Host showed 24 listeners, six workers and 224G available. Local disk cannot establish hosted quota. Retry affected jobs only after verified headroom and unchanged head, otherwise implement approved immutable transfer on Universe with hash, revision, retention and every downstream verification preserved. No deletions or spend. Reconcile develop, repeat required gates, review and merge normally. Production config and backend a31ab6cc9. Historical dev marker faa98f9c1 gives no deployment authorization. Use approved local equivalents then develop to main to production per current rules.
- [Wallet #399](https://github.com/bitcoinuniverseio/wallet/issues/399) open with 26 comments, no verified scope approval. [Publisher run](https://github.com/bitcoinuniverseio/wallet/actions/runs/50506591438) status-only 2.0.22 publication evidence does not authorize new work. Codex rechecks explicit decision and publisher state before any Wallet release. No separate Explorer store app established. Codex retains provider, capacity, restore, routing and release actions when the evidence above exists. No submissions, secrets, infrastructure or live sync changes in this pass.
## 11. Phase 1 continuation and owner record, Dec 20 2026 UTC

This section supersedes conflicting snapshots and handoffs above. **No runtime limit, timed stop, restart requirement, dispatch or scheduled tasks.** Keep performance budgets, health windows, cancellation and resource ceilings. Continue only in the existing Mac48 repair checkout after verifying branch, head, clean state and exclusive ownership. Protect Pulse and every other owner's work. Follow current [feature brief](https://github.com/bitcoinuniverseio/prompts/blob/main/feature_universe.md) and §0 rules, checked at 3a5068a008b32a878f110461b1db9df683211244. Never use master-execute or revive staging. Use local equivalents, then protected develop to main and separately authorized release.

### Launch and closure contract

- Reconcile [develop](https://github.com/bitcoinuniverseio/mempool/tree/54cecf760d5a85ea911486f103e1b2bb94bcf424/prompts/tasks) recursively. Four pending plus this unmerged specification make five distinct missions. Preserve each full source in §§0 and 10 including appendices, recovery steps, acceptance and completed regression X. Read E through line 1601 including handoff 18. Keep QA through 892 and every EXP case. Recheck every task, issue, reopen event, new report, comment, review, head and live owner in the dependency inventory on launch, before release and at closure. Record deltas here. Preserve ownership and do not edit or close other teams' work.
- Reconcile #191–204 including conflicting #198 and #199 by comparing actual trees, plus merged #205 and #210–218. Never merge stale deployment instructions. Preserve Collections, Tokens, art, FAQ and navigation. Test /hub allowlist, no redirects, single flight, fresh 60 s and bounded stale 15 min, no cached failures. Recheck block and transaction cache identity, invalidation, latest fee stalls and 42 s failure path. Keep #216 empty-panel behavior only for proved empty. Maintain a visible independent partial warning even without a single resolved asset. Exercise live-payload cases again including 31 of 31 gaps.
- Preserve §§1–10 in full including Espresso, all discovery and contract surfaces, design, latency, integration, safety, commercial experiments, delegated platform dispositions and targeted verification. Compare [implementation checkpoint](https://github.com/bitcoinuniverseio/mempool/blob/22ba1abeee241b3505622069d228a2dc8fbe93a1/docs/operations/release-provenance-and-cutover.md) with process evidence below. Fix conflicting claims at source in implementation documentation. No provider approval, release or extension submission follows from a merge.

### Independent receipts, 12:19–12:30

1. Live frontend f31048bff matches open [#219](https://github.com/bitcoinuniverseio/mempool/pull/219), backend a31ab6cc9 matches #205, overlay process 79c26e49b400b01662ceb10db8bf96016cdc2716 matches merged green [#284](https://github.com/bitcoinuniverseio/backend-apis/pull/284) after #282 and #283. Keep prior 3078e153a and b1aca1398 directories. Reconcile older 50e20af91 marker against active unit and artifact hashes. Directory presence cannot certify rollback. No #207 deployment established.
2. [Base transaction](https://explorer.bitcoinuniverse.io/api/tx/6fb976ab49dcec017f1e201e84395983204ae1a7c2abf7ced0a85d692e442799), [flow](https://explorer.bitcoinuniverse.io/api/v1/universe/transactions/6fb976ab49dcec017f1e201e84395983204ae1a7c2abf7ced0a85d692e442799) and [receipt](https://explorer.bitcoinuniverse.io/api/v1/universe/receipt/6fb976ab49dcec017f1e201e84395983204ae1a7c2abf7ced0a85d692e442799) agreed twice on inclusion at 767430 and base accounting, 10000 in, 9678 out and 322 sats fee. Receipt 200 in 1.321/0.797 s and 3.018/0.680 s after historical 502. Still HOLD_PENDING_STRUCTURAL_ENVELOPE, four unresolved entries involving Ord and unified Atomicals. Both flow asset arrays empty, six unanswered protocols, unknownAttachmentCount zero, complete false. Preserve each side's unresolved provenance. Require verified asset IDs, ranges and amounts on both sides before closing. Transport recovery alone leaves evidence recovery unmeasured.
3. Headless Chrome at 1360 and 390 showed base values and inscription label, silently hid the incomplete asset panel on successful partial reads, showed asset failure on intercepted network loss, and returned to silent partial on fresh navigation. Injected mismatched transaction response shapes are malformed controls only. /receipt/:txid landed at home. Both widths showed 4/28 after 16 s on /protocols following earlier loading. Phone Pulse showed zero checked at six seconds and phone Dogecoin had no text then. Repeat through settled states, assert chart geometry and every route in X and Dec 19 follow-up, agent card and Universe manifest (both 404 here, verify intended contracts), push without sending. No verified empty-history or outage pass. Require paired true-empty and hidden-positive case through cache loss, page gap, malformed 200, wrong provider, reconnect and fork with zero false negatives, zero false complete and recorded first honest result and recovery p50/p95.
4. Registry matched all 36 active IDs of 39 plus eight additional surfaces in §10. Preserve governance evidence for all three retired entries. 12:20:50 and 12:29:25 sources 4/22, BTC 980923 unchanged, DOGE 6506341 to 6506350 both chains unready, ZEC 3696636 to 3696660 ready with three list probes 200. PQSB reported complete at 980923 matching tip hash. Require moving BTC blocks and independent projection proofs. Of 19 declared activity operations, eleven 502 including TAP and Stamps, dust20 timed out twice, four unconfigured 200 and three served zero events as listed in §10. Do not credit 26 verified feeds without operation-level proof. Ark, staking, Liquid liquidv1, Stratum V2 and Utreexo returned 503. Require Elements and parent pairing. No Wildkin qualification or OP20 listener proof.

### Repair sequence and Codex retry conditions

1. Shared capacity first. Relay A restart count rose from reported 28 to 33. Recent journal had two OOM matches, current group zero kills. Memory 1583149056 to 1848811520 of 2147483648 bytes by 12:26:37. A free 56.46%, B roughly 4.7 T available, gateway host 52 G. Sampled IO pressure elevated. Capacity timer success cannot establish alert delivery. Coordinate one diagnostic owner with Inscribe, Core and Wallet. Measure per-consumer queue, saturation, retry fanout and memory across advancing tips. Bound concurrency, jitter and coalesce calls, shed cold work first. Preserve §2 budgets, five-second CPU allocator, 25% consumer ceiling, 20% disk floor and reserve. No restart, competing worker or backfill. Require approved capacity and isolated restore with manifest, digest, native open, counts, last durable hash, replay, measured RPO/RTO and rollback drill per affected store. Historical INDEXERS snapshots f6388485 and b2a492ee and SQL checks do not establish current recoverability. Obtain approved synthetic alert receipt and recovery acknowledgment before promotion.
2. Running working directories match merged green unified #105 e8b7c3c9e, Atomicals #98 786f4e74e, DMT #35 d340a403e and Bitmap #40 94b687fb0. Verify binary digests before cutover. Full Ord :38387 stayed 980541, 382 behind despite separate 980923 reader. Bitmap at 980541 and Ordinals :38218 at 979261 matched block-height reference hashes. Check Dest B failed log context and Ord observation age, then resume bounded contiguous indexing. Names authenticated readiness 503 ord_media_type. Alkanes 923326, DMT 919430, Atomicals RPC timeout. Preserve rockshrew and Doge reindex. Unified provider advanced 980840 to 980917 but projection remained 969052 with stale health and checkpoint 503. Inspect lease, observation and commit failures before any replay. Require same-height hash, clean lag trajectory and durable projection for each.
3. TAP A reader flipped 503 to 200. :38320 ready 200, protected query without bearer 401. B local :3012 belongs to ChainBloom. Keep wrong-provider rejection, prove approved dedicated tunnel and bound credential by authenticated identity, negative control and transfer. Stamps :3045 exposed DMT shape. Bind genuine Stamps only after attestation. B :38323 and :38324 refused. Validate listeners and contracts before routing. For missing repo aliases including ecosystem-contracts resolve actual owner and governed path first. Check combined Drops, OP20, OP inscriptions, ord-dogecoin, tap-on-doge and Ordex repos against live bindings. No invented services.
4. Doge writer PID 227302 uses lookahead binary. Both runtime-selected paths in revision directory 9246c7c absent. Epoch panic recorded Dec 12, :38393 stuck 5626925, DRC20 disabled. Independently recovered and checked local inputs from [pinned tree](https://github.com/bitcoinuniverseio/ord-dogecoin/tree/9246c7c0b4d92bd9006b7b40a64f2fb166ccfba5). Both Git objects match, 145006 entries each. SHA256 starting_sats.json fef6828a14362f71b7af4492c835e63be06e5690c1d7d61916e64d409fc070ed and subsidies.json 0c43e3ac28a582fe290c898d93235aa59b6a88c2d85473e60fbc91eca084f0a9. After compatibility, backup, ownership and explicit write approval, Codex stages exact files atomically at configured paths, verifies service-user reads and isolated 5626925 through 5626927 replay before controlled single-writer recovery. Restore prior configuration and fenced snapshot on mismatch. Separately diagnose #24 distributed reader length timeout, :38317 disconnect, missing private name and TLS verify code 18, :8391 refused versus :18392 at 4743722. Validate trust chain and channel without disabling TLS or changing secrets.
5. CRC20 still §10 image ee7bbca06001, sole write lock PID 615618, native disabled, second container created on same mount. Latest logs included RPC transport errors despite earlier matching 980923 hash. Require immutable #3 06001b5fc image and sidecar provenance, compatible Sled restore, exclusive lock and explicit maintenance approval before fenced stop then start. Never activate both. Token media raw and encoded colon again matched §10 WebP bytes and digest. Require original B2 object and cache purge evidence separately.
6. [Zcash scanner](https://github.com/bitcoinuniverseio/index-zcash-metaprotocols/blob/351669ad1efdb9fbd13a0bc3394033d0e7c58e36/src/chain/scanner.mjs#L392-L419) isolated branch test with mocked IO and bound 200 reproduced matching overlap 3492483 to 3492324 entering revert, mismatch entering fork handling, unavailable hash throwing. No database mutation. Matching lag must wait without writes. On proved fork find bounded common ancestor and atomically align checkpoint, root and every qualified segment tail. If only 3492323 survives, replay 3492324 first. Prove restart, idempotency, deep-fork latch and unchanged balances on lag.
7. ElectrumX lookup timed out at seven seconds then returned ATOM number 0 circulating 19087279 at 980917 with longer bound. Historical #398 numbers are fixtures only. Recheck issued supply and burns at same hash and verify #396 with consented fixture before parity claims. [Wallet publisher evidence](https://github.com/bitcoinuniverseio/wallet/actions/runs/50614348471) showed 2.0.22 published and 2.0.23 pending review. No new submission or verified #399 decision. Codex rechecks at explicit approval, review change or verified candidate. No new store app, access change or communication.

### Product experiment beyond §5

[The Graph](https://thegraph.com/docs/en/subgraphs/querying/graphql-api/) exposes block metadata, indexing errors and change filters. Benchmark its workflow concept using local equivalent fixtures. A future wallet or query provider could add checkpoint comparisons. Test whether an interoperable explanation saves a second support lookup. No external data or superiority claim.

1. Highest priority after integrity. Add versioned per-asset receipts shared by Explorer, Wallet, Inscribe and Core. Key by chain, network, txid, side, position, asset, operation and rules revision. Include base and indexed height/hash, coverage bounds and holes, observation time, authority, exact amount, confidence reason, missing proof, safe next read and minimum checkpoint. Use confirmed evidence only at matching ancestry with complete applicable coverage. Distinguish provisional, stale, unavailable, unsupported, conflicting and verified absent. No opaque score. Reject replay across networks, regressions and mixed tips.
2. Add local comparison against a user-selected prior receipt. Revalidate block ancestry first, invalidate fork descendants and fetch changed scopes only. Explain quantity and evidence deltas separately. Provide redacted deterministic case export and permission-limited read-only agent contract with schema tests across all four consumers. No automatic tracking. Compare blinded manual, wallet and receipt cases under §3, under 30 seconds to explain, zero unsafe or false-empty results, time to requalify after recovery, repeated checks and voluntary sharing.
3. Next test a merchant exception queue that groups unresolved outputs by dependency and earliest eligible recheck. Bound local retention and batch size, support cancellation and erasure. Measure repeated work avoided, false alerts, calls per case and support escalations against individual lookups. Promote only with repeat demand and acceptable load. Keep §4 two-window correlated detection, defer paid diagnostics and preserve free correctness.

### Protected delivery and ownership at 12:32 UTC

- [#207](https://github.com/bitcoinuniverseio/mempool/pull/207) 22ba1abeee blocked, backend and docs passed, [frontend](https://github.com/bitcoinuniverseio/mempool/actions/runs/50616227128) still in phone and desktop route checks. Inspect timing and route evidence before changing code. Upload and three downloads now reference universe-build-store at 49c5ceb7e97bd33b567513b3135e0eb5525d89e5. Verify actual storage headroom, artifact digest and same-run downstream retrieval before clearing quota risk. Recheck branding and punctuation on full diff. [#219](https://github.com/bitcoinuniverseio/mempool/pull/219) f31048bff7 blocked with [backend and frontend pending](https://github.com/bitcoinuniverseio/mempool/actions/runs/50620179951). Preserve ux/pulse-fast-lane. Diff both against develop and main 80ceb3087b before integration.
- [#206](https://github.com/bitcoinuniverseio/mempool/pull/206) incoming 7f9b6d11b blocked with two empty queued suites and zero check runs. Both develop and main retain all five contexts in §10. Keep mandatory prompts-only [skip ci]. universe-ci.yml has manual dispatch without targeted selection. No dispatch here. Require an authorized compliant producer of genuine results on this exact revision or a reviewed governance resolution before normal merge. No fake statuses, dummy commits, bypasses or waived gates.
- [Inscribe delivery](https://github.com/bitcoinuniverseio/inscribe/blob/4adcaeef63/prompts/tasks/2026-12-19-inscribe-safe-delivery.md) newly active at 12:31:41. Reserve shared diagnostics with that owner before intervention. Compare [Wallet #526](https://github.com/bitcoinuniverseio/wallet/pull/526) watch-only coverage and cancellation with receipt fixtures before integration. Keep separate from publisher approval.

### Open dependency reports

Every row retains its existing owner. For each, record issue and comment revision, repro fixture, expected and actual values, before and after build and checkpoint, targeted test result, recovery evidence and release receipt or blocking decision. Revalidate on any update. No closing or reassigning dependency reports.

Report | Impact, required action and verification
---|---
[atomicals-and-arc-20#8](https://github.com/bitcoinuniverseio/atomicals-and-arc-20/issues/8) | A moved pin could change balances. Resolve exact upstream object and owner intent independently of missing access. Compare old and candidate parsers on identical transfers and record blob IDs and output diff before any reviewed repin.
[core#181](https://github.com/bitcoinuniverseio/core/issues/181) | Fee evidence can mislead. Keep unimplemented 1.5% per side unavailable. Compare two-sided integer examples, rounding and exclusions to actual outputs in fixtures. Require Core reconciliation before claims.
[core#267](https://github.com/bitcoinuniverseio/core/issues/267) | Shared routing can overwrite Core. Preserve its worktree and serialize Wallet delivery. Record both served revisions and deep-link and rollback probes before integration.
[docs-platform#1](https://github.com/bitcoinuniverseio/docs-platform/issues/1) | Prevent mismatched tool discovery. Separate federated manifests and deployment ownership from portal listings. Check witness-circles #9 dependency, schema, origin, scopes and version parity with actual consumers.
[docs-zerdinals-and-zrunes#36](https://github.com/bitcoinuniverseio/docs-zerdinals-and-zrunes/issues/36) | Pages artifact refusal blocks reliable guides. Verify quota and approved immutable transport. Require passing publish run and matching served content digest.
[index-doge-tap#24](https://github.com/bitcoinuniverseio/index-doge-tap/issues/24) | Unreadable TAP. Follow Doge sequence below. Verify distributed channel and reader checkpoints before TLS, scheme, binding and negative auth tests. Capture direct and gateway transfer plus reset recovery.
[index-zcash-metaprotocols#131](https://github.com/bitcoinuniverseio/index-zcash-metaprotocols/issues/131) | Lag can disqualify all projections. Apply overlap and tail tests below against isolated MySQL. Require continuous qualified heights and roots for every protocol.
[inscribe#113](https://github.com/bitcoinuniverseio/inscribe/issues/113) | A fresh request can report an obsolete Ord tip. Identify full versus compact instance, compare network, tip hash and inscription at two heights, require consumer readiness parity.
[inscribe#126](https://github.com/bitcoinuniverseio/inscribe/issues/126) | Drops and Dust20 outage blocked promotion. Requalify current candidate and both dependencies using known transfers, outage and recovery. Keep historical bundle fenced.
[inscribe#136](https://github.com/bitcoinuniverseio/inscribe/issues/136) | Stale smoke runner can approve wrong release. Match runner, host, command and manifest to approved target. Prove wrong-build rejection and fresh smoke before promotion.
[inscribe#202](https://github.com/bitcoinuniverseio/inscribe/issues/202) | Spark native handoff may be lost. Replay cancellation and resume on isolated fixtures. Require one outcome and verified native evidence from owner.
[inscribe#296](https://github.com/bitcoinuniverseio/inscribe/issues/296) | Shared RPC pressure masks real faults. Apply relay gates below, compare queue, error rate, Ord and OP_DROP across two advancing windows and require recovery on Inscribe too.
[inscribe#334](https://github.com/bitcoinuniverseio/inscribe/issues/334) | Funding race can double-count inputs. Require exact outpoint reservation before admission. Simulate competing claims and cancellation. Verify one reservation and release without spending.
[inscribe#396](https://github.com/bitcoinuniverseio/inscribe/issues/396) | Missing holdings. Filter kind before page size 24. Traverse all pages and compare unique totals against ElectrumX at same hash. Historical fixture 38 Realms and six ARC-20. On outage retain explicit unknown.
[inscribe#397](https://github.com/bitcoinuniverseio/inscribe/issues/397) | Unpayable .sats. Trace name availability, quote and admission expiry with fixtures. Require deterministic refusal or resumable dry run and preserved status.
[inscribe#398](https://github.com/bitcoinuniverseio/inscribe/issues/398) | Incorrect supply. Historical ATOM fixture 21000000 minted less 19088292 circulating gives 1911708 burned. Label units and use circulating denominator. Reconcile fresh independent counts before display.
[inscribe#399](https://github.com/bitcoinuniverseio/inscribe/issues/399) | Missing ARC-20 art. Reconcile media ID, MIME, digest and transform. Test positive, genuinely absent and timed-out media with retry and accessible fallback.
[inscribe#400](https://github.com/bitcoinuniverseio/inscribe/issues/400) | Grouped major upgrades and concurrency block fixes. Separate compatibility work through existing owner. Verify affected build and queue progress on exact candidate.
[stampdex#121](https://github.com/bitcoinuniverseio/stampdex/issues/121) | Unsafe detach may duplicate events. Verify isolated native detach and reconnect with same outpoint set and no duplicates.
[stampdex#177](https://github.com/bitcoinuniverseio/stampdex/issues/177) | Trading and explorer release dependencies overlap. Require owner-approved build and navigation, data parity and rollback evidence across the following cases.
[stampdex#178](https://github.com/bitcoinuniverseio/stampdex/issues/178) | 503 across stamps, collections and trades. Trace actual Stamps checkpoint and mempool dependencies. Replay all three at matching tip and on outage.
[stampdex#179](https://github.com/bitcoinuniverseio/stampdex/issues/179) | Mispriced market. Recompute floor, open count and scaled capitalization from executable asks only. Compare exact integer fixtures including stale and spent orders.
[stampdex#180](https://github.com/bitcoinuniverseio/stampdex/issues/180) | Runner and target drift. Validate eligible labels and pinned paths, negative wrong-target fixture and approved build receipt. Preserve retired infrastructure.
[stampdex#181](https://github.com/bitcoinuniverseio/stampdex/issues/181) | Account and billing restriction. Require responsible owner evidence of restored authorized access and successful existing build. No account changes or spend.
[stampdex#182](https://github.com/bitcoinuniverseio/stampdex/issues/182) | Broken trade link. Test legacy STAMP redirect to /trade/src20/STAMP once with query preserved and working back navigation.
[stampdex#183](https://github.com/bitcoinuniverseio/stampdex/issues/183) | Missing SRC-20 logos. Verify normalized ticker to approved object, response type and fallback on missing and corrupt media.
[stampdex#184](https://github.com/bitcoinuniverseio/stampdex/issues/184) | Detached status can hide risk. Verify stacked warnings at phone and desktop widths and zoom with keyboard traversal.
[stampdex#185](https://github.com/bitcoinuniverseio/stampdex/issues/185) | Unknown block and empty markets. Compare both atomic and auction feeds at one height with positive and outage controls. Never substitute zero.
[stampdex#186](https://github.com/bitcoinuniverseio/stampdex/issues/186) | All filter hides mintable tokens. Reconcile eligibility and complete pagination against market inventory. Prove true empty separately.
[wallet#35](https://github.com/bitcoinuniverseio/wallet/issues/35) | Production qualification remains gated. Obtain explicit evidence per unresolved release item including companion, restore and rollback. Do not infer clearance from CI.
[wallet#399](https://github.com/bitcoinuniverseio/wallet/issues/399) | Shared extension and web delivery require explicit scope decision. Verify existing publisher, permissions, privacy, parity and approved reviewer evidence before any authorized release.
[wallet#525](https://github.com/bitcoinuniverseio/wallet/issues/525) | At 78b5e082d379 ChainBloom, extension validation and Zcash companion were cancelled. Trace supersession and require affirmative exact-head outcomes for each.
[zerdinals-and-zrunes#405](https://github.com/bitcoinuniverseio/zerdinals-and-zrunes/issues/405) | Invoice purchasing lacks qualification. Require owner-run isolated walletless campaign with expiry, rejection and deduplication receipts. No real payment.
[zerdinals-and-zrunes#512](https://github.com/bitcoinuniverseio/zerdinals-and-zrunes/issues/512) | Disconnected lineage and missing portfolio RPC. Verify deployed ancestry and node binding, positive portfolio, timeout and alert recovery independently of invoice tests.

### Dependency inventory and recheck boundary

45 accessible repositories, 226 issue records including closed history. All 34 open reports and their comment bodies matched the supplied evidence after whitespace normalization. Zero open issues in mempool and backend-apis. Review thread and change-request counts cannot establish approval. Task counts are discovery aids from default prompts/tasks trees through three levels using status headers and pending paths. They do not transfer ownership. Refresh recursively and check deeper paths, inaccessible aliases, new commits and reopened reports before relying on any snapshot. Four Explorer source paths plus this specification govern implementation.

Dependency | Default tip | Task tree files | Pending or active candidates | Issue history | Open PRs | Unresolved threads or requested changes by PR
---|---|---|---|---|---|---
[atomicals-and-arc-20](https://github.com/bitcoinuniverseio/atomicals-and-arc-20/tree/main/prompts/tasks) | 14817f0eba | 1 | 0 | 1 | 2 | none
[backend-apis](https://github.com/bitcoinuniverseio/backend-apis/tree/main/prompts/tasks) | 79c26e49b4 | 1 | 0 | 1 | 15 | none
[core](https://github.com/bitcoinuniverseio/core/tree/main/prompts/tasks) | 4f07b6680c | 168 | 165 | 7 | 60 | none
[docs-platform](https://github.com/bitcoinuniverseio/docs-platform/tree/main/prompts/tasks) | 476995d259 | 2 | 0 | 1 | 6 | none
[docs-zerdinals-and-zrunes](https://github.com/bitcoinuniverseio/docs-zerdinals-and-zrunes/tree/develop/prompts/tasks) | c50f5c30e1 | 1 | 0 | 1 | 8 | none
[dogemap-indexer](https://github.com/bitcoinuniverseio/dogemap-indexer/tree/develop/prompts/tasks) | f9b73fd035 | 1 | 0 | 0 | 0 | none
[index-alkanes](https://github.com/bitcoinuniverseio/index-alkanes/tree/main/prompts/tasks) | 95a4951bb6 | 1 | 0 | 0 | 0 | none
[index-anima](https://github.com/bitcoinuniverseio/index-anima/tree/develop/prompts/tasks) | cda01ad988 | 1 | 0 | 0 | 1 | none
[index-atomicals](https://github.com/bitcoinuniverseio/index-atomicals/tree/main/prompts/tasks) | 786f4e74e6 | 2 | 1 | 0 | 1 | none
[index-atomicals-nfts-and-realms](https://github.com/bitcoinuniverseio/index-atomicals-nfts-and-realms/tree/main/prompts/tasks) | e8b7c3c9e7 | 1 | 0 | 0 | 1 | none
[index-bitmap](https://github.com/bitcoinuniverseio/index-bitmap/tree/develop/prompts/tasks) | 32e876f8a7 | 1 | 0 | 0 | 0 | none
[index-block20](https://github.com/bitcoinuniverseio/index-block20/tree/main/prompts/tasks) | 60ef1a32ff | 1 | 0 | 0 | 2 | none
[index-brc20](https://github.com/bitcoinuniverseio/index-brc20/tree/main/prompts/tasks) | 9f74e6fb4d | 1 | 0 | 0 | 1 | none
[index-cat20](https://github.com/bitcoinuniverseio/index-cat20/tree/main/prompts/tasks) | bfd358309e | 1 | 0 | 0 | 0 | none
[index-chainbloom](https://github.com/bitcoinuniverseio/index-chainbloom/tree/main/prompts/tasks) | 03c370e72d | 1 | 0 | 0 | 1 | none
[index-crc20](https://github.com/bitcoinuniverseio/index-crc20/tree/main/prompts/tasks) | 06001b5fc8 | 1 | 0 | 0 | 0 | none
[index-dmt](https://github.com/bitcoinuniverseio/index-dmt/tree/main/prompts/tasks) | d340a403e0 | 1 | 0 | 0 | 0 | none
[index-doge-tap](https://github.com/bitcoinuniverseio/index-doge-tap/tree/main/prompts/tasks) | 452cd85e5b | 1 | 0 | 1 | 0 | none
[index-drops-and-opdrop](https://github.com/bitcoinuniverseio/index-drops-and-opdrop/tree/main/prompts/tasks) | 2cc4277fb1 | 1 | 0 | 0 | 4 | none
[index-dust20](https://github.com/bitcoinuniverseio/index-dust20/tree/main/prompts/tasks) | 48a1bbb9a9 | 1 | 0 | 0 | 0 | none
[index-mezcal](https://github.com/bitcoinuniverseio/index-mezcal/tree/main/prompts/tasks) | 019cccfa4a | 1 | 0 | 0 | 0 | none
[index-names](https://github.com/bitcoinuniverseio/index-names/tree/develop/prompts/tasks) | ade1663c11 | 1 | 0 | 0 | 2 | none
[index-op20](https://github.com/bitcoinuniverseio/index-op20/tree/main/prompts/tasks) | d180253216 | 1 | 0 | 0 | 3 | none
[index-opinscriptions](https://github.com/bitcoinuniverseio/index-opinscriptions/tree/main/prompts/tasks) | 642a946b12 | 1 | 0 | 0 | 1 | none
[index-ordinals](https://github.com/bitcoinuniverseio/index-ordinals/tree/main/prompts/tasks) | 835ca6ca05 | 1 | 0 | 0 | 2 | none
[index-patina](https://github.com/bitcoinuniverseio/index-patina/tree/main/prompts/tasks) | 13b1d1ddad | 1 | 0 | 0 | 3 | none
[index-rpow](https://github.com/bitcoinuniverseio/index-rpow/tree/develop/prompts/tasks) | 272579167b | 1 | 0 | 0 | 1 | none
[index-runes](https://github.com/bitcoinuniverseio/index-runes/tree/main/prompts/tasks) | 4d6d9a9be2 | 1 | 0 | 0 | 0 | none
[index-stamps](https://github.com/bitcoinuniverseio/index-stamps/tree/main/prompts/tasks) | c780e5529d | 1 | 0 | 0 | 0 | none
[index-tandem](https://github.com/bitcoinuniverseio/index-tandem/tree/main/prompts/tasks) | e326a269e7 | 1 | 0 | 0 | 5 | none
[index-tap](https://github.com/bitcoinuniverseio/index-tap/tree/main/prompts/tasks) | 36f0883a83 | 1 | 0 | 0 | 2 | none
[index-unat](https://github.com/bitcoinuniverseio/index-unat/tree/develop/prompts/tasks) | ecf148204e | 1 | 0 | 1 | 1 | none
[index-wildkin](https://github.com/bitcoinuniverseio/index-wildkin/tree/develop/prompts/tasks) | 3942a9485c | 1 | 0 | 0 | 0 | none
[index-witness-circles](https://github.com/bitcoinuniverseio/index-witness-circles/tree/main/prompts/tasks) | 44129c0c45 | 1 | 0 | 0 | 3 | none
[index-zcash-metaprotocols](https://github.com/bitcoinuniverseio/index-zcash-metaprotocols/tree/develop/prompts/tasks) | 351669ad1e | 1 | 0 | 2 | 5 | none
[index-zkmap](https://github.com/bitcoinuniverseio/index-zkmap/tree/develop/prompts/tasks) | 03f17ac127 | 1 | 0 | 0 | 0 | none
[inscribe](https://github.com/bitcoinuniverseio/inscribe/tree/main/prompts/tasks) | 4adcaeef63 | 108 | 107 | 11 | 128 | none
[mempool](https://github.com/bitcoinuniverseio/mempool/tree/develop/prompts/tasks) | 54cecf760d | 8 | 4 | 0 | 14 | none
[ord](https://github.com/bitcoinuniverseio/ord/tree/develop/prompts/tasks) | 6305dc0fad | 1 | 0 | 0 | 1 | none
[ord-dogecoin](https://github.com/bitcoinuniverseio/ord-dogecoin/tree/develop/prompts/tasks) | 94d0cc8d9a | 1 | 0 | 0 | 3 | none
[ordex](https://github.com/bitcoinuniverseio/ordex/tree/main/prompts/tasks) | fc59cc393b | 1 | 0 | 0 | 10 | none
[stampdex](https://github.com/bitcoinuniverseio/stampdex/tree/main/prompts/tasks) | 08bccc07a9 | 158 | 27 | 11 | 35 | none
[tap-on-doge](https://github.com/bitcoinuniverseio/tap-on-doge/tree/main/prompts/tasks) | f3a1bbf2cb | 1 | 0 | 0 | 2 | none
[wallet](https://github.com/bitcoinuniverseio/wallet/tree/main/prompts/tasks) | 280e22ef79 | 109 | 106 | 187 | 28 | none
[zerdinals-and-zrunes](https://github.com/bitcoinuniverseio/zerdinals-and-zrunes/tree/develop/prompts/tasks) | 082e6cdb84 | 119 | 114 | 2 | 17 | none
