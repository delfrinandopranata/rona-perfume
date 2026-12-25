# Open defects

25 December 2026, `build/platform` 717404b, synthetic data on a local D1 engine.

| No. | Check | What happens | Expected | Test |
|---|---|---|---|---|
| 53 | R041.3 | A rupiah amount changed in the middle stops getting its points after a digit that leaves them in the right place. In 1.200.000, typing 3, 4, 5 after the first digit gives 1345.200.000, which the form calls unclear and will not send. Pressing Delete at the start of 1.234.567 four times leaves .567. In `ui/form.tsx`, `ours` is not renewed when the grouped text equals what was typed | The points follow every digit that is typed or removed | `screens/amounts.test.ts`, "typed and edited in the middle" |
| 54 | R041.3 | An unclear amount pasted over a selected one can be taken as rupiah: "12.50" over 50.000 becomes 1.250, and "1.50" over 5.000 becomes 150. The same text in an empty field is refused. A paste that is one character shorter or longer counts as one key press | "12.50" stays unclear whatever it replaces | `screens/amounts.test.ts`, "pasted rupiah is read as written" |
| 55 | R041.3 | Minor. Letters are dropped from a pasted amount, so "1e6", as a spreadsheet may write a million, becomes Rp 16 | Text that is no amount stays unclear | `screens/amounts.test.ts`, "pasted rupiah is read as written" |

All three are in the amount field for rupiah, on a computer and on a phone. Nothing wrong was sent unseen: the field and the total show what was understood. Defects 1 to 52 are fixed.

Passed, in both countries:

- A product names the supplier, cost and minimum of its last order. A supplier whose approval ran out or was suspended is passed over for the one before. Nobody reads what the other seller bought.
- Free units in a warehouse, units on their way to a store and units that wait for their check are taken off the suggestion, once each. Held units are not.
- Ringgit keeps its sen, typed or pasted, and the rupiah amount that is shown is the one that is sent.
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
