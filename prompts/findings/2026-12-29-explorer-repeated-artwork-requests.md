# The gateway keeps asking the API for artwork that does not exist

- **Task:** [prompts/tasks/2026-12-29-explorer-repeated-artwork-requests.md](../tasks/2026-12-29-explorer-repeated-artwork-requests.md)
- **First observed:** 2026-12-29T09:40:00Z
- **Reported by:** UNIVERSE-CODING-FIX
- **Environment:** production gateway, and gateways started by CI on master-universe

## Observed

- In 24 hours the production gateway made 20,829 requests for 658 `/collection-media/assets/<key>/grid` pictures. All failed.
- From 06:58 to 11:20 UTC on 29 December, CI gateways made 9,967 requests for 588 inscription pictures. 5,394 were refused with 503.
- 14 inscriptions with no content caused 3,731 requests. Our own node already shows that they are empty.

## Expected

A picture that does not exist is not asked for again within minutes. CI does not read all artwork from production.

## Impact

Avoidable load on the production API during an outage. Three failed reads in a row make the API refuse all Ordinals reads for 30 seconds.

## Steps

1. Start a gateway without a state folder.
2. Count its requests to the hub: it reads all artwork named in the catalog, and repeats what fails.
