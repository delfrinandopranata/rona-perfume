# Independent acceptance results

Revision 4dd9366, 2026-12-24. Synthetic data on a local D1 engine. No live seller, payment or carrier was contacted.

✅ 288 pass · ❌ 1 fail · ⏳ 0 pending, out of 289 checks

The full run on 4dd9366 gave 289 of 289. It was not repeated on a later version. On 7b63094 (25 December 2026) these were run: `server/opening`, `visits`, `selling`, `scope`, `together`, `start`, `service` and `acts`, and `screens/begin`, `shop`, `staff` and `carriers`. 151 of 153 tests passed. The 2 failures are defect 38, once in each country.

**120 of the 289 checks have a result from 7b63094.** Another 12 were last run on 8b2cf09, and 157 keep the result of an earlier version. A check on these lists may also have tests that were not repeated.

Run on 7b63094: R004.2, R006.1, R006.3, R007.1, R007.3, R008.1, R009.1, R009.2, R010.1, R011.1, R011.2, R011.3, R011.4, R012.1, R014.2, R017.2, R032.1, R045.1, R045.2, R045.3, R046.1, R046.2, R047.1, R047.2, R048.1, R048.2, R048.3, R049.1, R049.2, R050.1, R050.2, R050.3, R051.1, R052.1, R052.2, R053.1, R054.1, R054.2, R055.1, R055.2, R056.1, R056.2, R057.1, R057.2, R058.1, R058.2, R059.1, R059.2, R060.1, R060.2, R061.1, R061.2, R062.1, R062.2, R063.1, R063.2, R064.1, R064.2, R064.3, R088.2, R089.1, R089.2, R090.1, R090.2, R091.1, R091.2, R092.1, R093.1, R093.2, R094.1, R094.2, R095.1, R096.1, R097.1, R097.2, R098.1, R098.2, R099.1, R099.2, R100.1, R101.1, R101.2, R102.1, R102.2, R103.1, R103.2, R104.1, R104.2, R105.1, R106.1, R106.2, R107.1, R107.2, R108.1, R108.2, R109.1, R109.2, R109.3, R110.1, R110.2, R111.1, R111.2, R112.1, R112.2, R112.3, R113.1, R113.2, R114.1, R115.1, R115.2, R116.1, R116.2, R117.1, R117.2, R118.1, R118.2, R119.1, R119.2, R120.1, J13.

Last run on 8b2cf09: R003.1, R007.2, R008.4, R014.1, X01, X02, X03, X04, X05, X07, X08, X09.

| | Check | Expected | Note |
|---|---|---|---|
| ✅ | R001.1 | 16:30 UTC on 24 December is 25 December for a Bali store, 24 December for Jakarta and 25 December for Jayapura and Kuala Lumpur |  |
| ✅ | R001.2 | A Malaysian store is refused stock from an Indonesian warehouse and neither balance moves |  |
| ✅ | R001.3 | A store cannot be created with a currency or time zone that does not fit its market |  |
| ✅ | R002.1 | Withdrawing Malaysian partner listings hides them there and leaves the Indonesian Rona listing visible |  |
| ✅ | R002.2 | A direct order request for the held variant is refused |  |
| ✅ | R002.3 | A hold shows its owner, reason, evidence and next review date |  |
| ✅ | R002.4 | A hold with a later start date begins on that date and not before |  |
| ✅ | R003.1 | Identifiers with leading zeroes come back unchanged |  |
| ✅ | R003.2 | A supplier code used again for another lot opens a review and leaves two lots |  |
| ✅ | R004.1 | A connection with no data reports unknown coverage, not zero |  |
| ✅ | R004.2 | A cashier sees figures for their own outlet only |  |
| ✅ | R005.1 | Recovery ends every earlier session |  |
| ✅ | R005.2 | A recovered account cannot change payment details until a new factor is enrolled |  |
| ✅ | R005.3 | A recovery code and an invitation each work once |  |
| ✅ | R005.4 | An expired session is refused |  |
| ✅ | R006.1 | Finance reads landed cost and a picker gets no cost field at all |  |
| ✅ | R006.2 | Suspending a shop refuses its next API and export request |  |
| ✅ | R006.3 | Every role is refused each action outside its scope |  |
| ✅ | R007.1 | A requester cannot approve their own refund, including from a second login |  |
| ✅ | R007.2 | Changing an amount after approval invalidates the approval |  |
| ✅ | R007.3 | An approval cannot be used twice |  |
| ✅ | R008.1 | When the audit write fails the business change is not saved |  |
| ✅ | R008.2 | A manager can follow a reversal and no token or private field appears |  |
| ✅ | R008.3 | Audit rows cannot be changed or deleted |  |
| ✅ | R008.4 | Every audit row carries a correlation reference, and a data export leaves its own row |  |
| ✅ | R009.1 | Every primary action is reachable at 320 px |  |
| ✅ | R009.2 | Each keyboard shortcut has a labelled touch alternative |  |
| ✅ | R010.1 | English in Indonesia keeps IDR amounts |  |
| ✅ | R010.2 | Publication is refused while mandatory wording is missing in a required language |  |
| ✅ | R010.3 | All three language packs hold the same keys with the same placeholders |  |
| ✅ | R011.1 | A return can be completed by keyboard alone |  |
| ✅ | R011.2 | A checkout works at 200% zoom with named controls |  |
| ✅ | R011.3 | Focus returns to the control that opened a dialog |  |
| ✅ | R011.4 | Basket changes are announced |  |
| ✅ | R012.1 | After sign-out and loss of network no customer, till or account data can be read |  |
| ✅ | R012.2 | API responses are marked no-store |  |
| ✅ | R012.3 | A page from an earlier build says that a new version is ready, and Home Screen setup is offered |  |
| ✅ | R013.1 | A paid binding, a trial or an unclassified host fails the release check |  |
| ✅ | R014.1 | At simulated quota loss checkout stops and a stale stock notice shows |  |
| ✅ | R014.2 | The stop-sale checklist opens without the database |  |
| ✅ | R014.3 | Background work slows before orders stop |  |
| ✅ | R015.1 | A restored copy starts with all sending off |  |
| ✅ | R015.2 | A later refund and deletion replay onto the restored copy and balances agree |  |
| ✅ | R016.1 | The earlier Worker reads the newer schema |  |
| ✅ | R016.2 | Migrations only add. A destructive downgrade does not run by itself |  |
| ✅ | R017.1 | Searching jasmine, melati and melur finds the approved description |  |
| ✅ | R017.2 | A scent note is never presented as an ingredient |  |
| ✅ | R018.1 | Scanning a 2 ml tester cannot sell a 50 ml bottle |  |
| ✅ | R018.2 | A duplicate active barcode blocks both mappings until review |  |
| ✅ | R019.1 | A consigned sale creates a payable to its owner |  |
| ✅ | R019.2 | A reseller role cannot read confidential Rona specifications |  |
| ✅ | R020.1 | Expired imagery leaves search, catalogue and feeds |  |
| ✅ | R020.2 | A safe fallback image is returned while republishing is pending |  |
| ✅ | R020.3 | A picture appears only in the countries and channels its rights cover |  |
| ✅ | R021.1 | Only a reviewed version can be proposed for production |  |
| ✅ | R021.2 | A failed evaluation leaves the earlier version unchanged |  |
| ✅ | R022.1 | Store roles see release status only |  |
| ✅ | R022.2 | A changed supplier dossier opens an impact check in each affected market |  |
| ✅ | R023.1 | A carton substitution opens a packaging review |  |
| ✅ | R023.2 | A cost scenario leaves the historical batch cost unchanged |  |
| ✅ | R024.1 | A missing release document quarantines the lot for POS, online and sample assembly alike |  |
| ✅ | R025.1 | A distributor approved for Indonesia only cannot supply a Malaysian listing |  |
| ✅ | R026.1 | Receiving 8 of 12 leaves 4 outstanding |  |
| ✅ | R026.2 | The same supplier invoice twice creates one review case |  |
| ✅ | R026.3 | A purchase order holds a minimum quantity and a delivery schedule, and a change makes a new version |  |
| ✅ | R027.1 | Suspicious stock stays segregated though its barcode matches |  |
| ✅ | R027.2 | No authenticity claim is published automatically |  |
| ✅ | R028.1 | A return after supplier settlement creates an adjustment linked to its statement and leaves the paid statement unchanged |  |
| ✅ | R028.2 | A consignment supplier has a commission basis and a return window |  |
| ✅ | R029.1 | An expired or unknown review removes the Indonesian offer |  |
| ✅ | R029.2 | Malaysian evidence alone does not release in Indonesia |  |
| ✅ | R030.1 | An amended partner pack stays pending until checked |  |
| ✅ | R030.2 | An unverified halal badge is not shown |  |
| ✅ | R031.1 | A therapeutic claim is refused in all three languages, landing pages and feeds |  |
| ✅ | R031.2 | A duration claim without support is refused |  |
| ✅ | R032.1 | Suspending a document blocks new fulfilment at once |  |
| ✅ | R032.2 | External delisting stays open until verified |  |
| ✅ | R032.3 | Evidence that ends soon is listed before it ends |  |
| ✅ | R033.1 | 12 received with 2 damaged gives 10 awaiting release and 2 quarantined |  |
| ✅ | R034.1 | Sending 12 and receiving 11 opens a transit exception for 1 |  |
| ✅ | R034.2 | The sum of all stock states never changes except by receipt or disposal |  |
| ✅ | R034.3 | Movements cannot be edited or deleted |  |
| ✅ | R035.1 | A nearer but held lot is skipped |  |
| ✅ | R035.2 | Competing picks never take eligible stock below zero |  |
| ✅ | R035.3 | Units inside the expiry buffer are not shown as in stock, promised to a channel or counted as free |  |
| ✅ | R036.1 | An unapproved count variance leaves stock unchanged |  |
| ✅ | R036.2 | Recalled stock and testers are left out of purchase suggestions |  |
| ✅ | R036.3 | Discounted sales do not raise a purchase suggestion |  |
| ✅ | R037.1 | A three-vial kit cannot be built from two vials and consumes nothing |  |
| ✅ | R037.2 | Recalling one component names every affected kit |  |
| ✅ | R038.1 | Sample sales and giveaways use separate movements |  |
| ✅ | R038.2 | Submitting a giveaway twice consumes one vial |  |
| ✅ | R039.1 | Opening a tester removes one sealed unit |  |
| ✅ | R039.2 | The tester is never available online |  |
| ✅ | R040.1 | Two simultaneous redemptions give one success |  |
| ✅ | R040.2 | A partner bottle cannot use the credit |  |
| ✅ | R040.3 | A returned kit cannot produce another benefit |  |
| ✅ | R041.1 | An item with no Malaysian price is absent in Malaysia |  |
| ✅ | R041.2 | A price sent by the browser is ignored or refused |  |
| ✅ | R041.3 | Amounts are integers |  |
| ✅ | R041.4 | A price at or near cost needs a second person |  |
| ✅ | R042.1 | Reversing the order of lines and promotions gives equal totals |  |
| ✅ | R042.2 | A line discount never exceeds its eligible value |  |
| ✅ | R043.1 | An unapproved new tax rate prevents affected sales |  |
| ✅ | R043.2 | An issued receipt keeps its original tax rule |  |
| ✅ | R044.1 | An unknown platform fee is labelled missing or estimated and profit is not shown as settled |  |
| ✅ | R045.1 | Skipping every question still returns the catalogue |  |
| ✅ | R045.2 | A disliked note lowers rank |  |
| ✅ | R045.3 | No allergy assurance appears in any language |  |
| ✅ | R046.1 | A tester is never offered for purchase in a comparison |  |
| ✅ | R046.2 | Removing a saved scent cancels its reminders |  |
| ✅ | R047.1 | A withdrawn scent cannot be bought through an old link |  |
| ✅ | R047.2 | Reviews are separate from claims |  |
| ✅ | R048.1 | Facets, search and sitemap never reveal hidden or restricted variants |  |
| ✅ | R048.2 | An empty search offers removable filters |  |
| ✅ | R048.3 | A misspelling still finds the scent |  |
| ✅ | R049.1 | Changing market keeps the earlier basket apart |  |
| ✅ | R049.2 | A changed price or stock level requires a fresh review |  |
| ✅ | R050.1 | Two buyers of the last bottle give one order |  |
| ✅ | R050.2 | A network retry returns the first result with no second order |  |
| ✅ | R050.3 | The same key with a different body is refused |  |
| ✅ | R051.1 | A basket with a blocked carrier offers pickup or a chosen split, with no silent substitution |  |
| ✅ | R051.2 | A full store takes no further pickup order, and the promise date moves after the cutoff |  |
| ✅ | R052.1 | A late payment for an expired hold enters review, with no second capture and no silent shortage |  |
| ✅ | R052.2 | An unpaid order that expires frees its units |  |
| ✅ | R053.1 | A stale login cannot resume another cashier's shift |  |
| ✅ | R053.2 | A tester scan offers a sample action |  |
| ✅ | R054.1 | A bottle reserved at the counter cannot be sold online |  |
| ✅ | R054.2 | An offline draft has no completed receipt |  |
| ✅ | R055.1 | A reprint changes no tender or stock |  |
| ✅ | R055.2 | One unit cannot be refunded twice |  |
| ✅ | R056.1 | An unresolved cash variance needs a supervisor |  |
| ✅ | R056.2 | A late reconciliation posts a dated adjustment to the sealed shift |  |
| ✅ | R057.1 | A screenshot alone cannot mark an order paid |  |
| ✅ | R057.2 | A cashier records provider confirmation with its reference |  |
| ✅ | R058.1 | Two equal transfers on one day are not matched by amount alone |  |
| ✅ | R058.2 | An unknown payment result blocks another charge |  |
| ✅ | R059.1 | Simultaneous partial refunds never exceed the captured amount |  |
| ✅ | R059.2 | A provider timeout stays pending |  |
| ✅ | R060.1 | A match with a missing fee stays open |  |
| ✅ | R060.2 | Posting the same settlement again changes nothing |  |
| ✅ | R061.1 | An unverified air lane offers no shipping |  |
| ✅ | R061.2 | Pickup still checks product release |  |
| ✅ | R062.1 | A held lot or wrong size blocks the label |  |
| ✅ | R062.2 | A replacement needs a new scan |  |
| ✅ | R062.3 | A delivery parcel is not packed without its shipping documents |  |
| ✅ | R063.1 | A used pickup code cannot release a second order |  |
| ✅ | R063.2 | An uncollected order is not recorded as collected |  |
| ✅ | R064.1 | A created label does not count as dispatched |  |
| ✅ | R064.2 | Return routes are judged separately from outward routes |  |
| ✅ | R064.3 | Tracking shows no customer address |  |
| ✅ | R064.4 | A failed delivery and a carrier claim are recorded and stay open for review |  |
| ✅ | R065.1 | Revoking one shop pauses that shop only |  |
| ✅ | R065.2 | A credential for one store is refused for another |  |
| ✅ | R066.1 | A malformed row reserves nothing for its order |  |
| ✅ | R066.2 | Replaying an accepted file moves no stock |  |
| ✅ | R067.1 | A disconnected shop keeps its exposure reserved |  |
| ✅ | R067.2 | Allocations never exceed free stock less the safety reserve |  |
| ✅ | R067.3 | Reduced units stay held until the reduction is confirmed |  |
| ✅ | R068.1 | A vendor timeout shows unknown and starts a read-back |  |
| ✅ | R068.2 | A stale event cannot reopen a cancelled line |  |
| ✅ | R069.1 | With no verified access the file rehearsal still works |  |
| ✅ | R069.2 | Expired access stops only that shop |  |
| ✅ | R070.1 | A similar name with another size is not mapped automatically |  |
| ✅ | R070.2 | A locked campaign price enters review |  |
| ✅ | R071.1 | An order both polled and notified reserves once |  |
| ✅ | R071.2 | Cancelling 1 of 3 releases 1 |  |
| ✅ | R072.1 | An unknown label result starts a status check and no second label |  |
| ✅ | R072.2 | Platform-funded discount is not counted twice |  |
| ✅ | R073.1 | An Indonesian Lazada credential is refused for a Malaysian store with the same SKU |  |
| ✅ | R074.1 | A partly accepted feed retries only the unconfirmed items |  |
| ✅ | R074.2 | An invalid category leaves other stock alone |  |
| ✅ | R075.1 | Cancelling one of two items keeps the other reservation and parcel history |  |
| ✅ | R076.1 | A charge posted after payout becomes a linked adjustment with its own date |  |
| ✅ | R077.1 | An unresolved origin is held |  |
| ✅ | R077.2 | An Indonesian grant cannot serve a Malaysian account |  |
| ✅ | R078.1 | A legacy row and a unified event for one verified line reserve once |  |
| ✅ | R078.2 | An uncertain alias is never merged |  |
| ✅ | R079.1 | Tokopedia and TikTok totals stay separate |  |
| ✅ | R079.2 | Missing attribution stays unknown |  |
| ✅ | R080.1 | A mirrored listing uses one budget slice |  |
| ✅ | R080.2 | A status conflict stops both writes |  |
| ✅ | R081.1 | An unregistered client cannot use API mode |  |
| ✅ | R081.2 | A Malaysian Blibli mapping is refused |  |
| ✅ | R082.1 | A missing pickup point sends the line to review and moves no stock |  |
| ✅ | R083.1 | A repeated page in another order adds no picks |  |
| ✅ | R083.2 | A line cancelled late cannot be packed |  |
| ✅ | R084.1 | An order paid across two statements closes only after both agree |  |
| ✅ | R085.1 | A restated statement records the difference |  |
| ✅ | R085.2 | Importing either version again adds no payable |  |
| ✅ | R086.1 | A difference of one sen or one rupiah stays visible |  |
| ✅ | R086.2 | An unknown adjustment type is not revenue |  |
| ✅ | R086.3 | The published example bridges to 335,000 rupiah |  |
| ✅ | R087.1 | A cleared order can still show unsettled cash |  |
| ✅ | R087.2 | A reopened dispute links to its original period |  |
| ✅ | R088.1 | IDR and MYR are never added together |  |
| ✅ | R088.2 | A return updates its cohort and leaves the original sale |  |
| ✅ | R089.1 | An opened bottle goes to quarantine |  |
| ✅ | R089.2 | A platform refund does not restock by itself |  |
| ✅ | R090.1 | A marketing user cannot read health notes |  |
| ✅ | R090.2 | Missing identifiers open an investigation and no diagnosis is stored |  |
| ✅ | R091.1 | Recalling a component blocks a built kit, an open pick and a pending transfer |  |
| ✅ | R091.2 | Unreachable recipients are counted |  |
| ✅ | R092.1 | A recall cannot close with unlocated units or undecided actions |  |
| ✅ | R093.1 | Two people sharing a phone number do not see each other's history |  |
| ✅ | R093.2 | Guest checkout needs no account |  |
| ✅ | R094.1 | SMS consent does not allow email |  |
| ✅ | R094.2 | A withdrawn customer is out of the next export and pending sends stop |  |
| ✅ | R094.3 | A campaign prepares nothing before its start date |  |
| ✅ | R095.1 | Changing store access removes the former adviser's access to attachments at once |  |
| ✅ | R096.1 | Deleting a marketing profile keeps the required tax record |  |
| ✅ | R096.2 | A restored copy does not switch consent back on |  |
| ✅ | R096.3 | A customer can read what is held about them and ask for a correction |  |
| ✅ | R097.1 | A return after redemption creates one balancing entry |  |
| ✅ | R097.2 | Changing country never turns points into cash |  |
| ✅ | R098.1 | Two bottles from one kit count as one conversion |  |
| ✅ | R098.2 | Refunding the qualifying purchase reverses the conversion |  |
| ✅ | R099.1 | The recipient sees no payment detail |  |
| ✅ | R099.2 | A sender cannot enrol the recipient in marketing |  |
| ✅ | R099.3 | A digital value product needs its own approval |  |
| ✅ | R100.1 | No reminder is prepared for withdrawn products, opted-out customers or restricted marketplace buyers |  |
| ✅ | R100.2 | No reminder is prepared during quiet hours |  |
| ✅ | R101.1 | Two guests cannot both take the last slot |  |
| ✅ | R101.2 | Cancelling frees exactly one slot |  |
| ✅ | R102.1 | Refill is off by default |  |
| ✅ | R102.2 | A sealed resale bottle or an uncertain identity is refused with a replacement offered |  |
| ✅ | R103.1 | A mismatched source lot prevents collection |  |
| ✅ | R103.2 | A quantity variance opens an investigation |  |
| ✅ | R104.1 | Unsupported characters and unreviewed changes block printing |  |
| ✅ | R104.2 | Mandatory warnings survive personalisation |  |
| ✅ | R105.1 | An expired authorisation blocks a new wholesale order and keeps existing ones |  |
| ✅ | R106.1 | An expired quote needs repricing |  |
| ✅ | R106.2 | Approval of old artwork does not cover a new edition |  |
| ✅ | R106.3 | A quote holds tier prices and shows tax |  |
| ✅ | R107.1 | A late approval visibly moves the promised date |  |
| ✅ | R107.2 | Unlicensed imagery cannot be queued for printing |  |
| ✅ | R108.1 | An invalid address holds that parcel only when partial release is agreed, otherwise the whole order |  |
| ✅ | R108.2 | Expired address lists are deleted |  |
| ✅ | R109.1 | Settlement moves the receivable to bank and fees and records no second sale |  |
| ✅ | R109.2 | Every journal balances per entity and currency |  |
| ✅ | R109.3 | An unbalanced or mixed-currency journal is refused |  |
| ✅ | R110.1 | An export stays pending until acknowledged |  |
| ✅ | R110.2 | A rejected submission keeps its original reference and corrections |  |
| ✅ | R111.1 | Charts open only lines the viewer may see |  |
| ✅ | R111.2 | A zero denominator shows unavailable |  |
| ✅ | R111.3 | Mixed currencies are never summed |  |
| ✅ | R112.1 | A backdated return makes a controlled adjustment |  |
| ✅ | R112.2 | Changing a cost cannot restate a sealed report |  |
| ✅ | R112.3 | A month with an unexplained difference, a pending refund or an open till cannot close |  |
| ✅ | R113.1 | Draft and embargoed items are absent from search and public output |  |
| ✅ | R113.2 | A correction removes the obsolete wording |  |
| ✅ | R114.1 | Expired creative leaves owned channels and enters a takedown queue |  |
| ✅ | R115.1 | A blocked campaign sends nothing |  |
| ✅ | R115.2 | Tracking parameters hold no address or sensitive segment |  |
| ✅ | R115.3 | A campaign shows its margin after returns against its holdout |  |
| ✅ | R116.1 | A new adapter starts disabled |  |
| ✅ | R116.2 | Passing an import test does not enable stock writes or messaging |  |
| ❌ | R117.1 | Accepted, quarantined and excluded rows add up to the source rows | a stock sheet worth more than 10,000,000,000 is accepted but cannot be used (38) |
| ✅ | R117.2 | A repeat import changes nothing |  |
| ✅ | R118.1 | A new cashier completes a mock pickup and escalates a blocked refund with no administrator role |  |
| ✅ | R118.2 | Practice material exists in all three languages |  |
| ✅ | R119.1 | A passing storefront build does not enable a stalled seller route |  |
| ✅ | R119.2 | A failed smoke test stops promotion |  |
| ✅ | R120.1 | Detected drift suspends one channel and the others keep their confirmed allocations |  |
| ✅ | X01 | Staff of one seller learn nothing of another through reads, counts, errors, exports or identifiers |  |
| ✅ | X02 | Every private endpoint refuses a request with no session |  |
| ✅ | X03 | Changes from a foreign origin are refused |  |
| ✅ | X04 | Malformed, oversized and hostile input gives a client error, never a server error or a leak |  |
| ✅ | X05 | Error replies hold no SQL, stack trace or table name |  |
| ✅ | X06 | Session cookies are HttpOnly, Secure and SameSite |  |
| ✅ | X07 | Repeated failed logins are slowed |  |
| ✅ | X08 | No business table lets a unit or amount become fractional |  |
| ✅ | X09 | Each request stays inside the Free plan limits for queries and rows |  |
| ✅ | J01 | Sela in two languages, a market change and a removed price: right seller, separate baskets, no conversion |  |
| ✅ | J02 | A Rona batch and a partner carton with one unverified lot: only the approved lot is sold, and its trace is complete |  |
| ✅ | J03 | Trio assembled, sent and credited, two redemptions at once, then a return: one credit wins and the cohort is corrected |  |
| ✅ | J04 | The last bottle from the till and a phone at once: one reservation, one receipt, no negative balance |  |
| ✅ | J05 | All route files twice, a changed line and an unknown SKU: eight receipts, conflicts held, no extra reservation |  |
| ✅ | J06 | A Tokopedia record replayed after cutover with an uncertain alias: one merge, the rest held, origin kept |  |
| ✅ | J07 | A grant suspended during a sync, a stock timeout and a late order: exposure kept and other shops carry on |  |
| ✅ | J08 | A gift whose carrier evidence is cleared, an air route and a return route: neither offered, pickup checked again |  |
| ✅ | J09 | A screenshot, two equal transfers and an uncertain refund: one refund and one recorded exception |  |
| ✅ | J10 | A vial recall after assembly, dispatch and return: stock and parcels stop and every unit is accounted for |  |
| ✅ | J11 | Each market closed with a subsidy, a late fee and a missing bank receipt: separate money and dated corrections |  |
| ✅ | J12 | A cashier revoked and a permission withdrawn during an export, then a restore: the withdrawal survives |  |
| ✅ | J13 | Language switched in checkout, zoom, keyboard and lost network: no price change, trapped focus or stale success |  |
| ✅ | J14 | Quota exhausted during a stock update, then recovery: no paid fallback, one effect, missed work caught up |  |
| ✅ | J15 | A restricted refill and a consignment return after payout: refused, and corrected against the first statement |  |
| ✅ | J16 | A rollback with a stock message and a refund pending: nothing lost and nobody contacted twice |  |
