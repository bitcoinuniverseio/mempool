# The Explorer often says a coin was spent, but not by which transaction

- **Date:** 30 December 2026, 01:32 to 01:35 UTC, https://explorer.bitcoinuniverse.io (production)
- **Who is affected:** Anyone who follows a coin or an item from one transaction to the next, in the Explorer and in apps that read from it. Inscribe on dev shows whether a finished mint was sold and could not say so while this lasted.
- **Steps:** Ask seven times, about 30 seconds apart, for `/api/tx/aa2ad1702638ee05b32656bdfa8b71eec89c77a6df6351532a424e100fdf730c/outspends`. Its only output was spent in block 982,167 by input 2 of `50c1148851392eb0fb8aedada953077cc8a128c282827fbbd8f38b710381c41e`.
- **Expected:** Every answer names that transaction. It has been in a block for a day, so the answer no longer changes.
- **Actual:** 2 of 7 answers named it (after 1.2 and 17.8 seconds). The other 5 said only `[{"spent":true}]`, four of them within 1.7 seconds. Four more tries around 00:40 UTC also named nothing.
- **Likely cause, from reading the code:** `backend/src/api/bitcoin/outspend-source.ts` asks the owned index first. One request without an answer sets `httpRetryAt` to 60 seconds later (`HTTP_RETRY_AFTER_MS`), and until then every request for every transaction skips that source. The second source needs the spender index of Bitcoin Core. While both are out, the answer falls back to the spent flag. A spender that was already found is not kept, so a later answer can say less than an earlier one.
- **Task:** [prompts/tasks/2026-12-30-explorer-forgets-who-spent-a-coin.md](../tasks/2026-12-30-explorer-forgets-who-spent-a-coin.md)
