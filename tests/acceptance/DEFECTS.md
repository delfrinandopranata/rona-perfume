# Open defects

24 December 2026, `build/platform` 538a04d, synthetic data on a local D1 engine.

| Check | Market | What happens | Expected | Test |
|---|---|---|---|---|
| R110.1 | ID | A receipt with two products can stop the whole `coretax_retail` file with `TAX_MISMATCH`. Tax is rounded per product, so Rp 389,000 + Rp 429,000 carries Rp 81,064 tax against Rp 81,062.96 worked out on the total. The allowance is Rp 1 per receipt | Rounding per product does not block the file. The allowance grows with the products on a receipt | `server/parts.test.ts` |
| R110.1 | ID, MY | After a month file is approved, a single document for a sale in it shows no warning. The code shows no check for a second file for the same month either | Finance is told that the sale is already declared | `server/parts.test.ts` |

The defects of the second round are closed on this revision.

Not proven by any test here: live marketplace accounts, payment providers, carriers, a real device, the deployed Cloudflare account, and whether the tax offices accept these files. The marketplace checks use stand-in sellers. A pass here is not legal, tax, payment, seller or independent security approval.
