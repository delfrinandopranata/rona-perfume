# Open defects

25 December 2026, `build/platform` c2a01ae, synthetic data on a local D1 engine.

| No. | Check | What happens | Expected | Test |
|---|---|---|---|---|
| 49 | R006.3 | Finance of one store can change or withdraw any supplier bill of the company (`po.invoice_fix`). Paying that same bill needs finance of the whole company | The same limit as for paying a bill | `server/bills.test.ts`, "only finance of the whole company" |
| 50 | R036.2 | "What to buy" suggests units again as soon as they arrive. They no longer count as on order, and they do not count as stock until safety releases them. Three were short, three were ordered and three arrived: the list asks for three more. An order is now one press away, so this buys twice | Units that wait for their check are taken off the suggestion | `server/bills.test.ts`, "not suggested a second time" |
| 51 | R026.3 | "What to buy" knows only the 60 newest purchase orders. After 61 newer orders of other products it says "No supplier known yet", and the last cost and the minimum are lost | The last supplier, cost and minimum of a product are found however old the order is | `screens/buying.test.ts`, "bought long ago" |
| 52 | R026.2 | Minor. The same invoice typed with other capitals or spaces ("TWICE-1", "twice-1", "TWICE - 1") becomes a second bill with no review case, and can be paid twice | Capitals and spaces make no difference to the number of an invoice | `server/bills.test.ts`, "the same invoice twice" |

Every defect was seen in both countries. Defects 1 to 48 are fixed.

Passed, in both countries:

- A supplier bill adds nothing to the books when it is written down. One bank line clears what is owed, for one bill or several of one supplier, and the books balance.
- Another amount, money that came in, two suppliers, an unknown or paid bill and a bill of the other seller are refused, and nothing changes.
- Two people at the same moment pay a bill once, and at the amount that was on it. A bill of a closed month is paid today and the closed report stays as it was.
- Finance sees bills that are due on its start page, by the date of its own country, also at the turn of the year.
- "What to buy" adds up the shortages of all stores, sends one order also on a double press, keeps the last cost and the minimum, and offers no supplier whose approval stopped. Only a buyer can order.
- The refreshed product list equals a list read in full after a sale, an order, its end, a return, a recall, a hold, a new price, a price that starts and ends, an approval that runs out, a batch near its date, and a sale at the moment of reading.
- Every use of a bank line balances, lands on its own account and keeps its reason. The wrong side, a missing reason and an unknown target are refused.
- Only finance of the whole company books a line, and never one of the other seller. A refund of the other seller is refused.
- A refund or a settlement is confirmed by one line, for the exact amount, also when two people do it at the same moment.
- A deposit is never more than the cash in the books, also when two are booked at the same moment.
- A line of a closed month is booked today and names its month. The closed report does not change.
- First steps shows delivery, visits, points, payments and gift value as on only while they work. Drafts, requests that wait, past visits and approvals that ran out are not on. It names who has to look, and never offers the decision to the person who asked.
- A store finds only the customers it served. Warehouse, finance, buyers and the other seller find nobody.
- A renamed customer is found under the new name only. An erased customer is found under no name or code, also when two profiles had been joined, and no part of the name is left in the search data.
- Quotes, backslashes, percent signs, Chinese names and very long questions are safe and find the right customer.
- A product that is a draft, withdrawn, on hold, or without a price or product file has no preview and no line in the site map, in any language. The other country keeps its own.
- A preview uses no picture whose rights ended, and shows no journal piece before its day or in the wrong country. Odd addresses are answered as unknown pages.
- Only finance of the whole company books a bank charge, with a reason and the exact amount. Money that came in cannot be booked as a charge. The reason and the person are kept.
- A charge is counted once when it is loaded again, sent twice, or booked by two people at the same moment.

Not proven by any test here: live marketplace accounts, payment providers, carriers, a real device, the deployed Cloudflare account and its own timing, and whether the tax offices accept these files. The marketplace checks use stand-in sellers. A pass here is not legal, tax, payment, seller or independent security approval.
