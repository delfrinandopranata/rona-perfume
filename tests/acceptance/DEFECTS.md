# Open defects

25 December 2026, `build/platform` 62c80f3, synthetic data on a local D1 engine.

None known on this revision.

Number 31 is closed: a staff request sent twice at once now gets the first answer both times, whether the second copy is stopped early or at the write. A request with changed content, or from another person, does not get that answer. A second close of the same month answers `PERIOD_CLOSED`.

Not tested yet: the archive side of number 29, where a closed month can leave the main database without a tax file. The archive thread has it.

Passed on this revision, in both countries, on 28 tests. In each pair the first person was stopped just before writing, the second finished, and the first went on:

- Two tills sell the last bottle once, and the till that lost takes no money.
- A return is opened, received, refused or finished once. A bottle is never both thrown away and back on sale.
- Two approvers decide once, also when one accepts and the other refuses. Two requests for one payment give one refund. A refund is confirmed or failed once.
- A month closes with every entry in it or not at all. A payment or payout difference written during the close stops the close. A payment that comes after it is refused for the old month and can be booked in the new one.
- A payment that meets the end of its order is booked, or refused and then kept for review on the second try. No money is lost and no released bottle is paid for. The buyer's own cancellation behaves the same way.
- A bottle is collected or its order is cancelled, never both. A recall during the handover stops the handover.
- A cash sale during a till count is in the count, or one of the two is refused.

Not proven by any test here: live marketplace accounts, payment providers, carriers, a real device, the deployed Cloudflare account and its own timing, and whether the tax offices accept these files. The marketplace checks use stand-in sellers. A pass here is not legal, tax, payment, seller or independent security approval.
