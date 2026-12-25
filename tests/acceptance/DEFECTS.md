# Open defects

25 December 2026, `build/platform` eb86154, synthetic data on a local D1 engine. Every defect was seen in both countries.

| No. | Check | What happens | Expected | Test |
|---|---|---|---|---|
| 43 | R060.2 | One bank line is counted twice when two people in finance handle it at the same moment: one confirms a refund or a consignment settlement with it, the other books it as a bank fee. Both are told that it worked. For a refund, the bank account in the books then falls by twice the amount. `bank.match` does not check inside its own write that the line is still open | The second person is refused | `server/bankbook.test.ts`, "one bank line is used once" |
| 44 | R056.1 | Cash of a till that is still open can be booked as brought to the bank. The cashier can then still move the same money to the safe, and the books show the tills below zero by that amount | Only cash of the safe and of closed tills can be brought to the bank | `server/bankbook.test.ts`, "still in an open till" |
| 45 | R019.1, R109.1 | When a consignment settlement ends in Rona's favour, after a late return, the supplier pays Rona. The settlement already puts that money in the bank account of the books, but its bank line cannot be tied to it (TARGET). Any other use of the line counts the money a second time, and otherwise the line stays open | The line confirms the settlement, as it does for one that Rona pays | `server/bankbook.test.ts`, "the supplier pays to Rona" |
| 46 | R059.1 | Only the 60 newest refunds and settlements that wait for their bank line can be confirmed. An older one is refused as unknown (TARGET) and is not on the list until newer ones are done | Every open refund can be tied to its bank line | `server/bankbook.test.ts`, "an older refund" |
| 47 | R112.1 | A bank line with a mistyped year, such as 2028, is accepted and puts rent in the books of that future month. A manual adjustment with a future day is refused (FUTURE_DAY) | A day that is still to come is refused | `server/bankbook.test.ts`, "a day that is still to come" |
| 48 | R069.2, R119.1 | Minor. After the access of a marketplace shop runs out, First steps still shows marketplaces as on, until the next scheduled run pauses the shop (every 15 minutes) | Not shown as on once the access has run out | `server/additions.test.ts`, "a marketplace shop is on" |

Defects 39 to 42 (name search twice, closed country pages, bank lines with the same reference) are fixed: 22 of 22 tests passed on eb86154.

Passed, in both countries:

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
