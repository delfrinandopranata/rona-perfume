# Open defects

25 December 2026, `build/platform` 8b2cf09, synthetic data on a local D1 engine. Every defect was seen in both countries.

| No. | Check | What happens | Expected | Test |
|---|---|---|---|---|
| 33 | R117.2 | Two opening stock sheets name the same product and lot under different row keys. When both are approved at the same moment, both go through: the lot exists twice, and its stock and worth are in the books twice | One goes through. The other is refused or leaves its row with a reason, as it does when they are approved one after the other | `server/opening.test.ts`, "two sheets approved at the same moment" |
| 34 | R117.1 | An opening row with 1,000,000 units at a cost of 10,000,000,000 is accepted. After that its sheet cannot be opened: the page gets the error UNBALANCED | The row is set aside with a reason, and the sheet opens | `server/opening.test.ts`, "a row that looks odd" |
| 35 | R117.1 | The owner closes the web shop. A buyer who already had a price can still order. The page tells the owner that the shop closes to buyers at once | No order after the shop is closed | `server/opening.test.ts`, "a shop opens only when" |
| 36 | R117.1 | The web shop opens although no product is ready for sale: one product has a price, the others have the files. The start page itself says that 0 products are ready. This follows the rule on the page, that every step has to be started | The shop opens when at least one product can be bought | `server/opening.test.ts`, "a shop opens only when" |
| 37 | R006.1, R006.3 | Finance staff of one store see company-wide requests in their approvals, such as opening stock of another store with its worth, and are offered to decide. The server then refuses the decision with COMPANY_ONLY. Also, someone who writes the internal key of another store's order as the reason of their own request reads its order number there. They would have to know the key first | People who work for one store see only requests they may decide or made, and a name is shown only for a record they may see | `server/visits.test.ts`, "approvals show a person" |

Closed on this revision: 32. A download whose records move meanwhile is told to begin again, and then holds every line once. The changed helper in `server/oldmonth.test.ts` was checked: it starts again only on EXPORT_MOVED, at most three times, and the test still compares every line.

Passed on this revision, in both countries:

- Opening data asked for twice, approved twice at once or sent again makes everything once.
- A request whose sheet changed meanwhile is refused, as are a wrong number of rows, a wrong worth, a missing place, and a store or sheet of the other seller.
- Nobody approves their own request, also not with a second account.
- Opening stock is in the books at quantity times cost against the opening balance. It waits for a check, is not on sale and is owed to nobody. Rows with a repeated lot or a past expiry date are left out with a reason.
- The shop does not open without a way to pay, product texts, prices, product files or a tax rule, and only the owner can ask for it.
- Two people, or one person and the web, cannot both take the last place of a visit. Taking back an arrival keeps its place, also when two people do it at once. A cancellation frees one place. Staff of another store or seller cannot book, mark or take back a visit.

Not proven by any test here: live marketplace accounts, payment providers, carriers, a real device, the deployed Cloudflare account and its own timing, and whether the tax offices accept these files. The marketplace checks use stand-in sellers. A pass here is not legal, tax, payment, seller or independent security approval.
