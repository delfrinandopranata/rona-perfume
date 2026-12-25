# Open defects

25 December 2026, `build/platform` 64565a8, synthetic data on a local D1 engine.

None are open. Defects 43 to 48 are fixed: the 12 tests that failed on eb86154 pass on 64565a8, and so do the 12 other tests of bank lines. In short, they were:

- 43: one bank line counted twice when two people handled it at once.
- 44: cash of an open till booked as brought to the bank.
- 45: money that a supplier pays back could not be tied to its settlement.
- 46: only the 60 newest open refunds could be tied to their bank line.
- 47: a bank line with a future day was accepted.
- 48: marketplaces shown as on for up to 15 minutes after the access ran out.

Defects 39 to 42 were fixed before, on eb86154.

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
