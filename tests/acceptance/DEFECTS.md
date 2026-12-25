# Open defects

25 December 2026, `build/platform` af5e8cb, synthetic data on a local D1 engine.

No open defect is known on this revision. The full set passed: 456 of 456 tests, 289 of 289 checks. 38 is closed: a large opening sheet that is shown as ready can be used.

Also tried since 7b63094, and passed again here, in both countries:

- Opening data asked for twice, approved twice at once or sent again makes everything once.
- A request whose sheet changed meanwhile is refused, as are a wrong number of rows, a wrong worth, a missing place, and a store or sheet of the other seller.
- Nobody approves their own request, also not with a second account.
- Opening stock is in the books at quantity times cost against the opening balance. It waits for a check, is not on sale and is owed to nobody. Rows with a repeated lot or a past expiry date are left out with a reason.
- A closed shop refuses an order on an earlier price, also when it closes while the order is being placed. No order is made and no stock is held.
- The shop does not open without a product that is ready for sale, or without a way to pay, product texts, prices, product files or a tax rule, and only the owner can ask for it.
- Two people, or one person and the web, cannot both take the last place of a visit. Taking back an arrival keeps its place, also when two people do it at once. A cancellation frees one place. Staff of another store or seller cannot book, mark or take back a visit.

Not proven by any test here: live marketplace accounts, payment providers, carriers, a real device, the deployed Cloudflare account and its own timing, and whether the tax offices accept these files. The marketplace checks use stand-in sellers. A pass here is not legal, tax, payment, seller or independent security approval.
