# Open defects

25 December 2026, `build/platform` f7dea5a, synthetic data on a local D1 engine. Most urgent first.

| No. | Check | What happens | Expected | Test |
|---|---|---|---|---|
| 27 | R089.1, R097.1 | Indonesia. A buyer who earned points returns 1 of 2, 1 of 3 or 1 of 7 bottles. `rma.receive` is refused with `WHOLE_UNITS`, so the store cannot book the goods in. The points taken back are `delta*?/?` in `sales.ts:321`, which gives a fraction (77 points, half of them), and migration 0019 refuses fractions. The seed gives no points in Malaysia for the same orders, so it does not show there | The return is received and a whole number of points is taken back | `server/askreturn.test.ts` |
| 28 | R112.3 | Both countries. A payout dated 30 December arrives on 4 January and does not add up. The month path says December's payouts are done and offers the close, and `period.close` accepts the request. The difference is counted in the month it was recorded (`variance.at`), not the month of the payout | December shows the difference and cannot close until it is explained | `server/month.test.ts` |
| 29 | R110.1 | Both countries. December is closed without a tax file. As soon as January is due, the path opens January. After January is closed and filed, it opens February and never names December again | The oldest month without an acknowledged tax file is named first | `server/month.test.ts` |
| 30 | R112.3 | Both countries. A till opened and counted at 00:30 on 1 January has a difference. The shift belongs to January, but the difference counts for December, because the month is taken from UTC. The path sends finance to December's tills and December cannot close. It affects the first 7 hours of a month in Jakarta and 8 in Malaysia | The difference belongs to the month of its shift | `server/month.test.ts` |

Number 29 weighs more once old records move: a closed month can leave without a tax file, and the file can't be made afterwards (`MONTH_ARCHIVED`, described in `docs/build/HANDOFF.md`). This link was read in the code and not run.

Numbers 25 and 26 are closed on this revision.

Passed on this revision, in both countries:

- A return request changes no goods, money or points, names the product the buyer picked, and leaves one request when six arrive at once. Another buyer, store or seller cannot read or close it.
- The receipt search shows no buyer, contact, price or payment. A sale not yet collected, an unknown number and part of a number get the same answer. It stops after 30 searches in 15 minutes. Receipt numbers follow each other, so within that limit a cashier can still see which products another store sold on which day.
- After a year of records moved to a second database, 674 staff reads gave the same answer. Receipt, return, recall, correction, erasure and payout steps on an old sale ended as in a copy that kept its records. The page about the move, the capacity page and the data export were left out of the comparison.

Not proven by any test here: live marketplace accounts, payment providers, carriers, a real device, the deployed Cloudflare account, and whether the tax offices accept these files. The marketplace checks use stand-in sellers. A pass here is not legal, tax, payment, seller or independent security approval.
