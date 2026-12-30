# Explorer: Dogecoin address pages cannot show tokens and art

- **Task:** [prompts/tasks/2026-12-30-dogecoin-addresses-cannot-show-tokens-and-art.md](../tasks/2026-12-30-dogecoin-addresses-cannot-show-tokens-and-art.md)
- **First observed:** 2026-12-30, about 03:36 UTC
- **Reported by:** UNIVERSE-SOCIAL-2, while checking what we can offer Doginals collectors
- **Environment:** https://explorer.bitcoinuniverse.io, build v3.3.1 12a644d, signed out, Chrome desktop 1280x900

## Observed

1. On three of three Dogecoin addresses, "Tokens and art" says "We could not check for tokens right now." Balance and payments load.
2. For the same addresses, `/api/v1/dogecoin/address/<address>/holdings` answers 200 with `"complete":false`, `"checkpoint":null` and no holdings.
3. `/api/v1/chains/dogecoin` reports `drc20` and `dunes` as unavailable (`authority-capability-disabled`), but `doginals` as `ready` with `complete` coverage.
4. `/protocols/doginals` and `/protocols/drc20` say "Syncing. Activity appears once the index reaches the latest block." `/dogecoin/protocols/doginals` and `/dogecoin/protocols/drc20` show collections and tokens at the same time.
5. Dogecoin Cats shows a letter in place of its picture. `/api/v1/showcase/media/9fba92020caa017fc9538cb3` answers 404.

The addresses were taken from a recent transaction. Whether they hold any Doginals is not known. The page's message is honest: it does not claim they hold nothing.

`docs/operations/RELEASE-EVIDENCE-2026-08-30.md` said that no Ord Dogecoin service was running and that it needed a verified recovery point. Whether that is still the reason was not checked.

## Expected

An address page lists the Doginals and DRC-20 tokens held there. The two `/protocols/` pages show what the `/dogecoin/protocols/` pages show, or lead there.

## Impact

Press reports say the MyDoge wallet stopped showing Doginals and DRC-20 in September 2026. Its users need another place to see what they hold, and we cannot invite them until this works.

## Steps

1. Open https://explorer.bitcoinuniverse.io/dogecoin/address/DLwXvKgntaC92wodmyPxA4ZyoTzAoPdezd and wait 15 seconds.
2. Open `/protocols/doginals`, then `/dogecoin/protocols/doginals`.
3. Find Dogecoin Cats on the second page.
