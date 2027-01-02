# Tax exports

Finance downloads a file and uploads it by hand. RONA sends nothing to a tax office. Compared with the published material on 24 December 2026.

| Layout | Compared version | Used for | Source |
|---|---|---|---|
| `coretax` XML | Sample Faktur PK Template 1.6.1 | One buyer who needs a tax invoice | [DJP, step by step XML](https://www.pajak.go.id/), read together with public converters of the same template |
| `coretax_retail` CSV | Retail (Digunggung 1.A5, 1.A9, 1.B) | Sales to consumers in a month | The same. The columns are confirmed, the XML tag names are not |
| `myinvois` XML | Invoice 1.0 | One buyer who asks for an e-Invoice, or a sale above RM10,000 | [LHDN SDK, Invoice v1.0](https://sdk.myinvois.hasil.gov.my/documents/invoice-v1-0/) |
| `myinvois_month` XML | Invoice 1.0, consolidated | Consumer sales of a month, due within seven days after it ends | LHDN e-Invoice Specific Guideline 4.10, 16 December 2026 |

## What changed after the comparison

- The packet was free text in JSON. The official files now have the published elements, order, code lists and formats.
- Buyer and seller details are separate fields. A missing one is named and holds the official file back.
- The seller identity is a record of its own that a second person approves.
- One month, one sale and one trade parcel can each be approved in one document only. A rejected document gives way only to its correction. A sale that stands in a month file is refused as a single document. The database checks this again at the moment of approval, so two people cannot both succeed.
- The month check allows Rp 1 of rounding for each product line of a receipt, and one more for a line that was handed over in parts.
- A month file takes every handover once from the books. It leaves out orders with their own document and, in Malaysia, marketplace orders.
- The content is frozen when the document is marked as filed.

## Finance confirms before the first filing

1. Coretax: DJP's own template page could not be opened from the build environment. Compare one file with a freshly downloaded template and import it in Coretax.
2. Coretax: codes 01 and 04, the unit code `UM.0021` and the general goods code `000000`.
3. Coretax retail: DJP's converter turns the CSV rows into the XML for upload.
4. Delivery fees in Indonesia are not in the file. The file is held back until their tax is settled.
5. MyInvois: whether Rona is above the RM3 million yearly turnover that makes e-Invoices compulsory.
6. MyInvois: that each marketplace issues the e-Invoice for sales on it.
7. MyInvois: classifications 004 and 022, the tax type, and any digital signature. Layout 1.0 has none.
8. Refund, credit and debit notes are filed separately. RONA counts the refunds of the month but writes no note file. A refund counts on the day it is paid. In Indonesia the check also names the orders that a marketplace refunded, by the day of its payout. The month file also names the trade parcels sent in the month that have no invoice of their own yet.
9. Marketplace refunds: a refund that Rona pays lowers the tax owed in the books by its share. A refund that a marketplace takes off a payout is booked as a sales return in full, and the tax owed stays as it was. Money back for goods that never left was no sale, so it is no return either: it undoes the price on the payout. Finance and a tax adviser decide whether it should go down too.
