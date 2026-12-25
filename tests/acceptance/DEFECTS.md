# Open defects

25 December 2026, `build/platform` c069633, synthetic data on a local D1 engine.

| No. | Check | What happens | Expected | Test |
|---|---|---|---|---|
| 31 | R050.2 | Both countries. A staff request reaches the server twice at the same moment with the same key, as after a double press or a resend by the browser. The work is done once, but one of the two answers is a refusal. Seen for a payment (`ORDER_CHANGED`), a collection (`PICKUP_USED`), a return (`RETURN`), a cancellation (`PICK_CHANGED`), an approval (`APPROVAL_CLOSED`), a refund (`REFUND`), a till count (`SHIFT`) and a till sale of the last bottle (`STOCK`). A cashier can read that the sale failed although it is booked. `bus.ts:85` looks for the first answer only after `DUPLICATE`, and another guard often stops the second request earlier | Both answers are the first result, as the shop's checkout already does | `server/together.test.ts` |

Small, not counted as a defect: when two approvers close the same month from two requests, the second gets `DUPLICATE`, which has no words of its own, instead of `PERIOD_CLOSED`. The month is sealed once.

Numbers 27 to 30 are closed on this revision, except that the archive side of 29 (a month leaving without a tax file) is still open with the archive thread and was not tested.

Passed on this revision, in both countries. In each pair the first person was stopped just before writing, the second finished, and the first went on:

- Two tills sell the last bottle once, and the till that lost takes no money.
- A return is opened, received, refused or finished once. A bottle is never both thrown away and back on sale.
- Two approvers decide once, also when one accepts and the other refuses. Two requests for one payment give one refund. A refund is confirmed or failed once.
- A month closes with every entry in it or not at all. A payment or payout difference written during the close stops the close. A payment that comes after it is refused for the old month and can be booked in the new one.
- A payment that meets the end of its order is booked, or refused and then kept for review on the second try. No money is lost and no released bottle is paid for. The buyer's own cancellation behaves the same way.
- A bottle is collected or its order is cancelled, never both. A recall during the handover stops the handover.
- A cash sale during a till count is in the count, or one of the two is refused.

Not proven by any test here: live marketplace accounts, payment providers, carriers, a real device, the deployed Cloudflare account and its own timing, and whether the tax offices accept these files. The marketplace checks use stand-in sellers. A pass here is not legal, tax, payment, seller or independent security approval.
