# Changelog

What changed for people who use Rona. Version numbers follow [Semantic Versioning](https://semver.org/), and [CONTRIBUTING.md](CONTRIBUTING.md#version-numbers) says how a number is chosen.

## [Unreleased]

### Added

- Store supplies that were ordered but are not in after 14 days show up on the start page again.
- A report of something broken, a note of a found item and the words of a one-time task can be changed while they are open.

## [0.110.0] - 2027-01-02

### Added

- The name of a store supply and the words of a store check point can be changed, without losing what was noted about them.

## [0.109.0] - 2027-01-02

### Added

- The page of a rejected lot says who rejected it, when and why.

## [0.108.0] - 2027-01-02

### Fixed

- Goods that arrive after the last supplier bill of their order are listed as goods without a bill again, and finance is asked for the bill after a week.

## [0.107.0] - 2027-01-02

### Fixed

- A marketplace refund of an order that was called off before it was sent no longer counts as a sales return, and the order no longer stays open on the payout screen.

## [0.106.0] - 2027-01-02

### Added

- Finance can pay a supplier bill in parts. When a payment is smaller than its bill, it is booked as a part and the rest stays open with the same due date.

### Fixed

- The check of a month's tax file in Indonesia also names the orders that a marketplace refunded, so their notes are not forgotten.

## [0.105.0] - 2027-01-02

### Fixed

- A supplier paid before its bill came is listed next to the bills. Finance names the bill once it is there, so nobody pays it a second time.

## [0.104.0] - 2027-01-02

### Fixed

- Finance is told about supplier bills that have no due date, and about goods whose bill never came: they are listed with the bills and come up on the start page a week after they arrived.

## [0.103.0] - 2027-01-02

### Fixed

- Store: when a marketplace cancels goods that are already packed, the start page and the list of parcels say so at once, and the parcel can't be given to the courier until the goods are taken out.

## [0.102.0] - 2027-01-02

### Added

- Channels: a marketplace share that went down with the stock can be given back with one button once the bottles are for sale again, and the start page says when.

## [0.101.0] - 2027-01-02

### Fixed

- Marketplaces no longer offer bottles that are gone. When a hold, a recall, breakage, a count or a large order leaves fewer, the share of each shop goes down at once. On a phone, the close button of a dialog keeps its size beside a long title.

## [0.100.0] - 2027-01-02

### Fixed

- A marketplace order that was sent in part ends when the buyer cancels the rest. Before, it stayed open for good and kept its shop from being switched off.

## [0.99.0] - 2027-01-02

### Fixed

- An unpaid order that a recall put on hold runs out on its last day to pay, like any other order. Before, its good bottles stayed reserved.

## [0.98.0] - 2027-01-02

### Fixed

- An order no longer stays on "payment being checked" after finance removes the last doubtful payment. Before, its goods stayed reserved for good.

## [0.97.0] - 2027-01-02

### Added

- A lot that was rejected by mistake can be put on hold again by product safety. It sells only after a normal release.

## [0.96.0] - 2027-01-02

### Added

- A closed purchase order can be opened again when the goods come after all, so the delivery and the bill stay on it.

## [0.95.0] - 2027-01-02

### Added

- A supply that was marked as ordered by mistake, or never came, can be marked as not ordered. It then counts as needed again.

## [0.94.0] - 2027-01-01

### Added

- Whoever leads a store can remove working hours that nobody worked, with a reason. The person sees what was removed, by whom and why.

## [0.93.0] - 2027-01-01

### Added

- A broken thing that was marked as working, or a found item that was closed, by mistake can go back on its list.

## [0.92.0] - 2027-01-01

### Added

- Planned working hours can be changed where they stand, without removing the person. They are told the old and the new hours.
- Finance can take a payment off an order that it does not belong to. It waits for its own order, and the wrong one asks for payment again.

## [0.91.0] - 2027-01-01

### Added

- Finance can open a payout difference again that was explained wrongly. The payout statement shows who explained which line and where its money went.

## [0.90.0] - 2027-01-01

### Added

- Finance can open a bank line again that was matched or booked wrongly. Its entry is reversed, and the payment or bill behind it waits again.

## [0.89.0] - 2027-01-01

### Added

- Staff can undo a sample that they recorded by mistake, on the same day. The vial goes back into stock and no longer counts for the visitor.
- A manager can change a team note: its words, its last day and whether people confirm it. New words are read again by everybody, and a new last day alone is not.

## [0.88.0] - 2027-01-01

### Added

- A manager can change a task on the daily checklist: its wording, opening or closing, and its days. Its place, its guide and today's tick stay, and earlier days keep the old task.

## [0.87.0] - 2027-01-01

### Added

- A manager or customer care can give a return more time, up to 90 days after it was asked for. The customer sees the new day on the order page.

## [0.86.0] - 2027-01-01

### Added

- The membership page names memberships that one cashier gave three store sales or more in 30 days, so a manager can ask. Managers see their own stores, finance and owners see all.

## [0.85.0] - 2027-01-01

### Added

- A store sale that is already paid can still be added to a membership for 30 days, from the receipt or from the order. It brings its points, and the unused credit of a discovery set.
- The cashier can add a purchase to a customer's membership by the number of an earlier order, so purchases in a store earn points too. The receipt shows the points.

## [0.84.0] - 2027-01-01

### Added

- Everybody who works on an order can leave a short note on it for the team. It stands on top of the order and in the forms for picking and packing, and Prepare orders marks such an order. The customer does not see it, and it goes with the personal data of the order.

## [0.83.0] - 2027-01-01

### Added

- A buyer or a manager can ask for a later last day for an accepted trade order. The prices stay, so finance or the owner agrees first. Once an order has ended, one button opens a new quote for the units that are left, with open prices.

## [0.82.0] - 2027-01-01

### Fixed

- Correcting the text of a fragrance no longer takes it off sale. The change waits beside it, the page shows what differs, and the shop and the till keep the present text until the change is published or discarded.

## [0.81.0] - 2027-01-01

### Added

- A buyer or the owner can discontinue a product and bring it back. It leaves the shop, the till and the choices of staff once nothing is open for it, and the screen names what still is. Sales, files and prices stay.

## [0.80.0] - 2027-01-01

### Added

- Finance can move products that already have stock or sales to another tax class, one from its page or several from the tax rules. A second person agrees first, and past sales keep their tax.
- Whoever decides on a request about several products reads which products they are.

### Fixed

- A product list keeps the tax class of each row. Before, every product from a list went into the class cosmetic. The screen names the classes before anything is made, and says which ones no tax rule covers.

## [0.79.0] - 2027-01-01

### Added

- Damaged, rejected and missing units, units in quarantine that nobody inspected, and goods in their last 30 days on the shelf are on the start page of the warehouse and the store manager until somebody decides. Goods past their last day count as late.
- Trade accounts, consignment terms, refill approvals, the approval of digital gift value and marketplace papers are on the start page of whoever writes them from 30 days before they end. Lists of records and of trade accounts start with the one that ends first.

## [0.78.0] - 2027-01-01

### Added

- Marketplace shops whose access ends within two weeks are on the start page of the channel team, and the page of the shop names the step that keeps it running. Before, such a shop stopped without a warning.
- A trade quote that a buyer accepted is on the start page of the warehouse and the manager until every unit has a parcel. While its deposit is not paid, finance sees it instead. The list of quotes marks both and shows them first.

### Fixed

- A marketplace shop whose access was renewed by itself keeps running. It stopped on the old last day. After signing in again, the page of a shop asks for a check instead of another sign-in.

## [0.77.0] - 2027-01-01

### Added

- Parcels that stand still are on the start page of the store: packed for a day without going to the carrier, or ten days with the carrier without arriving. The list of parcels shows the number of days.
- Lots on hold are on the start page of safety, late after a week. The page of such a lot says who put it on hold, when and why.

## [0.76.0] - 2027-01-01

### Added

- Transfers between places show when they were sent and how long they have been on the road. After three days they count as late for the place that waits for them, and after a week the place that sent them hears of it too.
- A purchase order without a delivery day is marked, and after three days it waits on the buyer's start page. "Add delivery day" sets the day for everything in the order that has none.

## [0.75.0] - 2027-01-01

### Added

- A form that refuses a text says why: how many characters it needs, or which signs a code may have. Before, it only named the field.
- A sales hold comes back on its review day: it is listed under Coming up, waits on the start page of the owner and safety, and can be kept on hold with a new day in one step.

### Fixed

- On the launch page, "Hold sales" and "Open" work again for every channel at once. They were refused unless one channel was chosen.

## [0.74.0] - 2027-01-01

### Added

- People see on their start page whether their request for days off was agreed, until they have read it.
- People see on their start page when somebody else changed their working hours, and the work plan lists what is new, removed or not agreed until they have read it.

## [0.73.0] - 2027-01-01

### Fixed

- Open faults, tasks and requests of a store that closed no longer stay on the work list, where nobody could finish them. They come back when the store opens again. Closing a store also removes the hours planned after that day.
- When somebody leaves or moves to another store, the hours planned for them go on offer to colleagues. Their open request for days off no longer stays on the manager's work list.

## [0.72.0] - 2027-01-01

### Added

- Bottles that arrive broken from another store or the warehouse can be written down as the transfer comes in. They are set aside. Before, they went on sale at once or had to be recorded as missing.

### Fixed

- Copying the week before on the work plan leaves out days on which the store is closed. When a store closes on a day for which people are planned, its details and the work plan say so.

## [0.71.0] - 2027-01-01

### Added

- A bottle that turns out damaged while an order is picked can be set aside and replaced from the page of the order, one unit at a time and also from the same lot. Before, "Swap lot" put it back on sale, and it needed another lot with enough bottles for the whole line.
- A parcel that could not be delivered and comes back can be taken back in, from Prepare orders or the page of its order. Its goods then wait to be checked under Returns, and the buyer can be paid back. Before, such a parcel stayed on the start page for good. The buyer reads that the goods are back in the store, and they are not counted among what customers brought back.

## [0.70.0] - 2027-01-01

### Fixed

- Units for a trade customer can be reserved when no single lot has them all. It used to be refused as out of stock, although the quote said there was enough. The address then gets one parcel for each lot, and each parcel shows its lot. Correcting an address and taking another lot work the same way.
- The shop no longer offers visit times on a day on which the store is closed, and staff can't open times on it. A guest who had booked before is asked on the page of the visit to choose another day. Store details says for each special closed day how many guests and how many customers with an order to collect still count on it, and the schedule and the start page show those visits.
- The shop no longer offers visit times with somebody who has an approved day off. Staff can't open times for that person on that day, and opening hours for several days leaves it out. A visit that was already booked stays, is counted on the start page, and offers “Choose someone else”.

## [0.69.0] - 2027-01-01

### Fixed

- The forms that send stock to another place, and the page of a lot, show how many units may leave when some are kept for a sales channel. One such product used to stop a whole shipment. The list of stores to fill no longer counts those units in a warehouse.
- The trade page, a trade order of many products and the list of requests keep working on Cloudflare's free plan with many buyers, products and requests. They read the database once for each row, and the plan allows 50 reads at a time. Preparing reminders counts every customer. It used to stop at 200.

## [0.68.0] - 2027-01-01

### Added

- Prepare orders lists paid orders that nobody collects: ready for more than three days, or the customer did not come on the day they named. The start page counts them. Staff write down the day the customer names, and the customer sees it on their order page.

### Fixed

- The form for giving samples shows how many of each vial the store has left. A vial that has run out, was recalled or is kept for a marketplace can't be chosen. It used to be refused only after choosing.
- The number of discovery sets that can be made leaves out vials that are kept for a channel or belong to a supplier, and names the part that runs out first. Assembling sets works when a supplier's vials lie beside the store's own. It used to be refused.

## [0.67.0] - 2026-12-31

### Added

- A credit made from points is offered at checkout with one tap, and on the front page of the shop. It also works on a bottle of a partner brand.
- Money that still has to go back to a customer has its own list under Payments, Refunds: paid orders that were cancelled, units taken off and goods brought back. The start page of managers and finance counts them until a refund is requested.

### Fixed

- The refund form of an order with some units cancelled offers the price of those units. It used to offer the whole payment, which was then refused.

## [0.66.0] - 2026-12-31

### Added

- Customers turn their points into a shopping credit themselves, on the membership page of the shop. The page says how many points are missing, and shows the code at once.

### Fixed

- When two customer profiles are joined, the credits move too, so the customer still sees their codes. Joined points keep the day they were earned and end when they would have ended before.
- A product typed with another tax class spelling, such as "Cosmetic", now joins the class that has the tax rule and can be sold. The product form offers only tax classes that have a rule.

## [0.65.0] - 2026-12-31

### Fixed

- A personal label that is still a draft stands on the start page of the store, as late once everything else of the order is ready. Packers are no longer sent to an order that waits for its label.
- An order can't be packed or handed over while its personal label is not printed. It goes on once the label is printed or put away, also when many orders are packed at once.
- A sample keeps the store that gave it away. A store sees only its own samples in the history, whoever looks after several sees which one, and a recall names it.

## [0.64.0] - 2026-12-31

### Added

- Goods for a trade customer have a delivery note to print for each day, with lots, what still has to come and room for two signatures, and without prices.
- Whoever leads a store gives a task for one day to everybody or to one person. It stands on their start page until somebody ticks it off.
- A customer tells the store with one tap that they have sent the money, and how. Payments lists those orders, the first to lose its stock on top, so somebody looks at the bank in time. The order stays unpaid until the money is seen.

### Fixed

- A recall says that units wait for approval to be destroyed, also when they are of another lot, such as a set that holds the recalled one.
- A sample given with an order now belongs to that order: a wrong order number is refused beside its field, a recall of the vial leads to the order, and the margin report counts what the same customer buys later as bought after a sample.
- After the number of days set for personal data, the text on personal labels of finished orders is removed too. The change log no longer records what a label says, or the words and answers of a care request.

## [0.63.0] - 2026-12-31

### Added

- A busy store gives guests a number and calls the next one, without writing down names. Whoever leads the store sees how long guests waited and how many left.
- Goods sent to a store or the warehouse have a delivery note to print, with lots, a space to write what arrived, and room for the driver and two signatures.
- Stock value shows the stock as it stood at the end of each of the last twelve months, by place, beside the books, with a file for the accountant.
- What a store check found stands on the checklist and the start page of the team until somebody has put it right. What comes back at the next check is counted.
- A customer can change the card and wrapping of a gift, or make an order a gift after all, until it is prepared. The order page tells the store when that happened.
- Owners and managers check a store point by point. What needs work is written down and shown again at the next check.
- Transfers and counts shows how long goods travel between stores and the warehouse, which shipments take longer than usual, and which units were missing on arrival.
- After a store visit the adviser notes with one tap whether it ended in a purchase. Performance shows the share for each store. No receipt is linked to the guest.

### Fixed

- Lists of records show what tells two of a kind apart, such as the number on a bottle to refill or a tax rate with its first day. Questions, claims and articles appear in the language of the reader.
- A refill record names the store that has the bottle. Other stores no longer see it or have it on their list of work, and it is finished in that same store.

## [0.62.0] - 2026-12-31

### Added

- Suppliers and partners shows what went back to each supplier in twelve months: units, share of what came, value and reasons. Each time has a note to print that goes with the goods, with lots and room for two signatures.
- A guest can change how many people come to a booked visit, from the page of the visit or by asking the store. The time and the visit key stay the same, and nobody gets more places than are free.
- Whoever leads several stores sees on one list which bags, paper and other supplies they are short of, and marks one order for all of them.
- The checklist shows whoever leads the store which tasks are often left, and a store can take over the list of another.
- A guest can book a store visit for up to four people and then sees only times with enough places. The schedule says how many come, and every person counts as one place.
- Before a month closes, its page names usual or budgeted running costs that are not booked in it, such as rent, and those that look booked twice.
- Whoever leads a store sees which guides each person knows, what they still have to learn, and which jobs only one person or nobody can do.

## [0.61.0] - 2026-12-31

### Added

- Staff: when a scent is sold out, or a guest wants something like it, "Similar scents" shows the closest ones in stock in the store, how they differ and whether a tester is open. The till leads there when there is not enough of a product.
- People say which guides they know. A changed guide asks them again, and whoever leads sees who can do the job and who can't yet.
- Finance and owners set a monthly budget for each running cost, such as rent, salaries or marketing, and see what is spent, what is left and what is over, for the month and the year so far.
- A guest without a booking can take home the scents they smelled. The adviser or cashier chooses them, and the guest scans a code that opens them side by side in the shop, or takes a printed slip with notes and prices. Nothing about the guest is kept.
- A creator agreement can hold the creator's share of the sales. The orders brought in then say what the creator earned each month, at the share that was approved by the end of that month.
- Hours worked in a month for each person in a store, beside the plan, with the days that were not recorded and a file to download. Everybody finds their own.
- Performance shows which scents guests asked for and smelled on store visits, what they asked for and did not smell, and how many bottles of each the tills of those stores sold.
- A guest who finds no visit time that suits can tell the store when they could come. The schedule shows advisers and managers which hours were asked for in the last 28 days.
- The pages of a product, a lot and a recall say which changes to them wait for a second person, who asked and until when. Amounts stay on the page of approvals.
- Staff: a task on the daily checklist can point to a guide, which opens from the task.
- Each supplier has an account: its bills, credit notes and payments for chosen days, with the balance after each, what is overdue and which bills one transfer paid. It prints, and saves as a file to compare with the supplier's own list.

## [0.60.0] - 2026-12-31

### Added

- Staff: guides say how the team does a job, step by step, for one store or for everybody. Owners and managers write them, and everybody can search and print them.
- The list of scents on sale without a tester puts those first that a guest is coming to smell, with the time of the visit, and names what the store has no bottle of.
- An open purchase order can be printed or saved as a PDF for its supplier, with prices, delivery days and the place to deliver to, and without anything internal.
- A guest can say how a store visit was, from one to five, and tick what could be better. Performance shows it for each store once three guests have answered, without names.
- Staff: whoever leads more than one store sees them all as they are right now: open or closed, sales today, who is at work, and what is broken or gone.
- Whoever sent a request for a second person can take it back under Approvals while nobody has answered it. The same thing can't be asked for twice while the first request waits, so nobody can agree to it twice.
- After a store visit the adviser notes which scents the guest smelled. A guest who booked online finds them on the page of their visit, with a way to each scent and a comparison.
- Staff: the start page shows your own working day: when and where you work and with whom, with one button to start and stop.
- An approved trade quote can be printed or saved as a PDF for its buyer, with prices, terms and a place to sign, and without anything internal.

## [0.59.0] - 2026-12-31

### Added

- A guest who books a store visit can name up to three scents they want to smell, also straight from the page of a scent, and change them until the visit begins. The adviser sees them on the schedule, with those that have no tester in that store.
- Profit by month opens one month on one page, to print: its result beside the month before and the same month a year ago, the money and stock at its end, where customers bought, and which products sold most or fell most.
- Staff: each store keeps the numbers it calls for help, such as a technician or the building's guard. The whole team can call them with one tap.
- Staff: whoever writes a team note can ask everybody to confirm that they read it. The writer sees how many have, and who has not.
- Trade says what became of the quotes of twelve months: how many each buyer accepted and how fast, which wait for an answer, which ran out, and how far below the store price they were.
- A buyer can tick in a review when they wear the perfume: at work, on days off, in the evening or on special occasions. The page of the perfume adds it up, and each review shows it.
- Everybody can save their next planned hours to the calendar of their phone, and print the week of the store as a table for the wall.

### Fixed

- A request that needs a second person is tried first. One that can't work, such as more units than there are or a recall with undecided items, is refused at once with the reason, not only after somebody has agreed to it. The request to close a recall also says how many units are still held.

## [0.58.0] - 2026-12-31

### Added

- Managers and owners read one day of a store on one page: sales beside the week before, visitors, hours worked, tills, tasks left undone, what is broken and what customers asked for in vain. It prints on one or two sheets.
- A trade quote says whether there is enough stock for it: what is ready in its place, in other places and on order, and whether goods have to be moved, awaited or bought.
- A customer can say that an answer helped, which finishes the question. An answered question about a perfume leaves the work list, is no longer counted as late, and closes by itself after seven days without a reply.
- A trade quote shows buyers, finance and owners what each line leaves after tax and the cost of the goods, and how far it is below the store price, before it is approved.

## [0.57.0] - 2026-12-31

### Added

- Managers see what an hour of work sells in their store: till sales for each hour worked, by week and by day of the week. Days on which somebody's hours are missing are left out.
- The number of units on hold opens a list: every unit that is here but not for sale, what it waits for, what to do with it and since when.
- What prices leave says what past price changes did: units sold and money left per week before and after each change, the largest fall first.
- A task of the daily checklist can belong to certain days of the week. The store is asked for it only then, and a manager sees the other tasks in a list of their own.
- A customer can write back when an answer from the store did not help, on the same question, request or return, up to three times. It goes back to the open requests of the store, which reads everything said before.
- Store visits say when the person who receives the guest does not work then, by the work plan or because of days off. A request for days off says how many guests have booked with that person.
- Performance says what each way of paying costs: the fees noted beside the bank lines, their share of the money, and how many days it took to arrive.
- The work plan can show when a store usually sells most on each day, from the receipts of eight weeks, and how many people are planned in those two hours.

## [0.56.0] - 2026-12-31

### Added

- People say when they start and stop work, next to the work plan. A manager sees the hours of each person beside the planned ones, writes down what was forgotten and can download the week. A correction shows who made it and keeps the times before it. The start page tells a manager about work that nobody stopped.
- Partners has a sales report for each partner brand, to print or send to its owner: units sold by month and store, brought back and in stock, without costs or prices.
- A customer with a paid order to collect can say which day they will come, from the days on which the store is open. The store reads the day on the order and in its list of orders, and sees who did not come.
- A recall says where its units are now, how many were destroyed or sent back since it began, and warns before it is closed while some are still held.
- What prices leave works out the price each product needs on a marketplace to leave as much as in the own shop.
- Each store has an address, directions and a phone number that its manager writes. A customer reads them, with a link to the map, on the help page, at checkout, with an order to collect and with a store visit, and the calendar entry of a visit names the address.

### Fixed

- A lot that a running recall already covers can't be recalled a second time, which put every customer on two lists.

## [0.55.0] - 2026-12-31

### Added

- The collection and the comparison show what buyers gave each perfume and how many reviewed it, and the collection can be sorted by rating.
- Payments ahead works out what it would cost to buy everything on What to buy, by supplier, and what then stays in the bank.
- Each store has opening hours for the week and for single days, such as a holiday. The shop shows them on its help page and at checkout, and an order is never ready for collection on a day the store is closed. The work plan shows a manager the open hours in which nobody works.
- Performance says why products came back: how many for each reason, for each product as well, and how many were exchanged. A reason that somebody typed is counted and never shown.
- Stock value says what the money in stock earned in 90 days, by brand and by product, and puts what falls furthest behind the average first.
- A customer who asks for a return can say whether they want the money back or another product, and which one. The store reads it in the request. After an exchange the order page names the new order. At the counter the cashier sees it when the goods come back, and the till starts the exchange with that product.

### Fixed

- The first steps count a product as ready only when an approved tax rule covers its tax class, and name the classes that have none. Before, only the class for cosmetics was looked at, and the web shop could open with products the till refuses.

## [0.54.0] - 2026-12-31

### Added

- A reported reaction shows safety where its lot stands: how many units are still on sale, alone or in sets, how many other reports name the same lot, and the way to put it on hold.
- Somebody who can't work their planned hours can offer them to the colleagues of the store. One of them takes the hours, and they change hands once a manager agrees.
- Profit by month says how much a month has to sell before anything is left, at the running costs and margin of the last three full months, and how much this month still needs.
- A customer who asks for a return can say whether they want the money back or another product, and which one. The store reads it in the request. After an exchange the order page names the new order.
- Stores note which scents customers ask for that Rona does not sell, with one tap for each further person. The buyer sees how often and where, and the answer shows in every store.

## [0.53.0] - 2026-12-31

### Added

- The order page shows a customer where a return stands: what the store waits for and until when, what it has, and how much money went back on which day. A refund for a cancelled order shows there too. The front page says once when money was paid back, and when the store answered the customer's review.
- Everybody can ask for days off in the work plan, without a reason, and reads the answer there. A manager of their store says yes or no, sees who is off each day, and can't plan somebody on a day off.
- Buyers, finance and owners can try a price change before anyone makes it: what each price would leave, and how much sales may fall, or have to rise, for the same money. Nothing is saved, and the list downloads as a file.
- A customer can read all reviews of a perfume, and only those with one rating. Before, the page stopped at the newest 20.
- A manager plans who works when in each store, week by week, and can copy the week before. Nobody can be planned twice for the same hours, also not in two stores. Everybody sees the plan of their stores and their own next working days.
- The store can answer a review. The answer stands under the review in the shop once a second person approves it, and goes when the customer changes or removes the review. Ratings by perfume counts the low ones that nobody answered.
- The team says with one tap whether the bags, paper and other supplies of a store are enough, run low or are gone, and a manager marks what is ordered. The start page of managers and owners names the supplies to order and the broken things without a repair.
- Marketplace payouts show what each marketplace keeps of the sales over six months: commission, service, affiliates and shipping, by shop and by month, and whose share went up. The list downloads as a file.
- The team reports what is broken in a store and whether it stops sales. A manager notes who repairs it and by when, and the list shows what is past its date and what was repaired in the last 12 months.

### Fixed

- The shop no longer offers a product that no approved tax rule covers. Before, a customer found out only at checkout, and the whole bag was refused. When tax stops the whole range, the shop says that ordering is paused and keeps the bag.
- At the till on a phone, only the total and the ways to pay stay in view. Before, they covered more than half of a small screen, and with it the products.
- A long product name that takes two lines in a staff list no longer lies over the line below it.
- The page of a product says when no tax rule covers its tax class, or when the rule still waits for approval. Before, it said that the product was cleared for sale while the till refused it. A mistyped tax class can be corrected right there while the product is new.
- A store that a promotion emptied is filled from its warehouse, and a store in the middle of a promotion is no longer asked to give its goods away. Moving goods now counts sales at a discount too. What to buy still counts sales at full price only.

## [0.52.0] - 2026-12-31

### Added

- The team writes down what customers left in a store and where it is kept, finds it when somebody asks, and marks how it ended.
- A customer can take a product out of the bag and keep it for later on their device, and move it back with one press. The list says when the price has changed since, and the front page names a lower price once.
- The search of the collection understands what somebody does not want, as in "floral without jasmine" or "not too strong". It says what it left out, and that this goes by the description, not by the ingredients.
- Each store has a daily checklist for opening and closing. A manager writes the tasks, the team ticks them off, and the manager sees what was left undone in the last two weeks.
- Payments ahead shows the usual running costs, such as rent and salaries, of the last three full months, about what they come to in the next eight weeks, and what is left in the bank after them.
- Care and managers see what visitors ask about each perfume before they buy, how many still wait, the newest questions, and which perfumes have no common question yet.
- The team counts the people who walk into a store with one tap each. Owners and managers see for each day and hour of the last four weeks how many of them bought something.

### Fixed

- The change log names the fields of the daily checklist and the visitor count in words, and the counted hour as a time.
- What to buy shows the units sold at a discount and names what a promotion sold out. Before, it could say that there was enough stock while the shelf was empty. The suggestion still counts sales at full price only.
- The example site shows its times for store visits before its advisers have signed in. A real shop still shows a time only when somebody can receive the visitor.

## [0.51.0] - 2026-12-29

### Added

- The shop has a help page: how an order arrives, with the price and the days of each approved delivery, the stores, orders and returns, and the common questions that belong to every perfume.
- Care and managers write common questions with their answers in three languages. Once a second person approves one, it shows on the page of its perfume, or on every perfume page. An answered question becomes one with a tap, with its words filled in.
- Performance shows what became of the orders of the web shop, by store and by pickup or delivery: how many were paid and how soon, and how many ran out or were cancelled before payment, with the amount.
- Finance sees which products have a price but can't be sold because no tax rule covers their tax class, for example after a typing mistake. The tax rules page names them and says what to do.
- Finance and owners see how many weeks the stock of each product lasts at the present pace, the money in goods beyond three months of sales, and which of those products are still on order.
- Performance shows the stores side by side for the chosen days: sales and their change, the average order, units per order, returns, and for finance and owners what is left after tax and goods. The list downloads as a file.
- Every closed till shift has a slip to print: the money received by kind, what was paid back, cash moved in and out, and how the expected cash adds up beside the count.

## [0.50.0] - 2026-12-29

### Added

- Finance and owners see in an opened promotion what it leaves of each price after tax and cost, and which prices fall under cost, before they approve it.
- Care keeps ready answers in three languages, approved by a second person. In the reply to a customer one tap fills in the text in the language that the customer chose in the shop.
- A visitor can ask a store about a perfume before buying, without a name, a contact or an order, and read or delete the answer on the same page of the same device. The home page says when it is there.
- An owner or manager can leave a short note for the people of a store, or for everyone. It stands on the start page until its last day.
- Buyers, finance and owners see what each price in force leaves after tax and cost, the smallest first, and which prices leave nothing.
- Managers, finance and owners see which goods nobody has counted for 30, 60 or 90 days, and how exact the counts of each store were.

### Fixed

- A product's page takes the tax off before it says what is left per unit. Before, the page said so but showed the tax as profit.
- What to buy also lists refill liquid, counted from what refills used up in the last four weeks. Before, the liquid ran out without a word.

## [0.49.0] - 2026-12-29

### Added

- Performance shows how new scents start: the bottles sold in the first 4, 8 and 12 weeks of each scent that came in during the last 12 months, side by side.
- Performance shows how fast orders are ready after payment, by store and by pickup, delivery or marketplace: the usual time, how many took under 24 or over 48 hours, and how many still wait.
- Samples and testers shows what became of the discovery sets of the last 12 months: how many led to a bottle, how soon, which scents were chosen, and which credits lapsed.
- Finance and owners see the profit of each of the last 12 months from the books: sales, cost of goods, fees, running costs and the result, with the accounts behind them. The page says when rent and salaries are not booked.
- Samples and testers lists the scents a store sells that nobody can smell there, and opens a tester from the list. It says so when that takes the last bottle.
- Buyers, managers, finance and owners see what each trade customer bought in 12 months, the margin, and who bought before but not in the last 90 days. The list downloads as a file.
- Buyers, finance and owners see which products got dearer or cheaper to buy in the last 12 months, what the change has cost since, and how much of the selling price the cost takes now.
- Finance and owners open a statement of account for a trade customer: goods sent, goods back, payments and the balance after each, for chosen days. It prints for the customer and downloads as a file.
- Finance and owners see what has to be paid in the next eight weeks, week by week: supplier bills and ordered goods, against the money in the bank, with a warning when it runs short. Future sales are not guessed.
- Finance, managers and owners see how often the drawer of each till was exact, over or short in the last 30, 60 or 90 days, with the amounts.
- The shop's home page says once when the store has answered, and its link opens the order that is meant, also with several orders on the device.
- Care and managers see how long customers of the web shop wait for a first answer, by store and by question, and how many still wait. The history of a request says when the customer asked and when they took it back.
- Staff can answer a question or a return request, and the customer reads the answer in the shop with their order key. No message is sent.
- Finance sees two weeks ahead that a tax rule without approval will stop sales, and a red notice while they stand still. Editing the rule in force says first that saving stops sales.
- A product page shows how many buyers gave each rating from 1 to 5, and staff see the ratings by perfume, with unread and rejected reviews counted.
- Finance and owners see what is still owed: by trade customers and marketplaces, with the age of each debt, and to suppliers, with what is overdue and what is due within 7 days. The list downloads as a file.
- Performance shows what kind of scent sells: by family, size, intensity and own or partner brand, beside the stock that is ready to sell and how many weeks it lasts.

### Fixed

- The words of closed questions and requests, with the store's answers, now also go after the number of days the owner set for personal data. A report of a skin reaction keeps its words for safety.
- What to buy lists the box of a gift set that sells, next to its vials. Before, the boxes ran out without a word and no set could be put together. Vials and boxes are now named as such in the list and in the suggested order.
- The example site opens new times for a store visit by itself when none are left. Its only one had passed, so nobody could try the booking. A site with real data never does this.

## [0.48.0] - 2026-12-29

### Added

- A customer can take a return request back while the store has not started on it, and ask again later. A request about a skin reaction stays with the store.
- A customer can correct the delivery address of their order with their order key until the parcel is packed. Staff see when an address changed, so an older label is not used.
- Performance shows how store visits went: the places offered, the guests who came, stayed away or cancelled, and the places left empty, by store and by hour.

### Fixed

- The movement list of a lot says in your own language why units moved, with the note that was typed and a link to the order. Before, it showed short English codes.

## [0.47.0] - 2026-12-29

### Added

- A customer can save a reminder of a sample set credit in their calendar, a week before it ends. The code is not in it.
- A suggested order says how many of its units already lie in another store that has too many.
- Staff can take in part of a return: one bottle of two, or bottles of two lots one lot at a time. What did not come keeps waiting. Before, such a return could not be received at all.
- A customer can change the time of a store visit with their visit key. The old time stays theirs until the new one is booked, and the key stays the same.
- "What to buy" names stores that have more of a product than they will sell while another store runs short and the warehouse has none, and prepares the shipment back to the warehouse.

### Fixed

- At the till, a name typed while the last code was still being looked up stays in the field. Before, it vanished when nobody knew that code.

## [0.46.0] - 2026-12-29

### Added

- Buyers, finance, managers, owners and the warehouse see which lots will not sell out before they get too close to their expiry date, with the units and the cost at stake.
- A customer can send their bag as a link. Whoever opens it sees the products at today's prices and stock, and adds them to their own bag with one press.
- Performance shows the discounts given: by promotion, at the till and as discovery kit credit, with the sales they came with, who paid for them, and the share of the full price in each store.

### Fixed

- A visitor who opens the site in the first moments after a release no longer stays on an empty page. A file that is not there yet answers 404 and is never kept, and the page tries again by itself.
- "Order again" in the shop keeps a larger number that is already in the bag, names products that are no longer sold, and can be undone. Before, it lowered the number and left those products out without a word.
- An approved creator agreement stays in force while someone writes a new version, and its page shows both. Before, every edit asked for the creator's content to be taken down.
- Rights to a picture or a creator's content that run out while a new version is being written now open a takedown request. So does a picture that is turned down or given up after an edit. Before, nobody was told.

## [0.45.0] - 2026-12-29

### Added

- Buyers, managers, owners, finance and the warehouse see which units were lost in the last 30, 60 or 90 days and why: never found, damaged, expired, recalled, returned or lost on the way. Units that are missing now stand above them.
- Care can record that a customer took back their request to erase their data, after an identity check. The customer's page says when such a request is open.
- Buyers see how each supplier kept its promised days over the last 12 months: the share on time, how late the rest came, what is overdue and what was damaged on arrival.

### Fixed

- A customer's request to erase their data stays open until the data is gone or the customer takes it back. Before, staff could close it with the data still there.

## [0.44.0] - 2026-12-29

### Added

- A customer can ask the shop to say when a sold-out size is back. The front page names it on the next visit and the scent opens on that size. The wish stays on the customer's own device, and no message is sent.
- Performance shows how customers pay: cash, transfer, QRIS, DuitNow, gift value or at the marketplace, with the share, the orders and the refunds of each, and the same by store.
- Buyers, managers, owners and the warehouse see which goods stand still: ready to sell, but not bought for 30, 60 or 90 days. The list names the store where they do sell, and sends them to the warehouse that supplies it.
- The owner can set how many days personal data is kept. Then addresses, names on old orders, names of guests and unused customer profiles are removed. Nothing is removed until a number is set. Migration 0047.

## [0.43.0] - 2026-12-29

### Added

- Finance and owners see what the stock on hand cost, by place, brand and lot, beside the stock account of the books. It names what is not for sale, what arrived over six months ago and what belongs to suppliers, and downloads as a file.

## [0.42.0] - 2026-12-29

### Added

- Shelf cards can be printed ahead with the prices of a chosen day, and one press chooses only the cards whose price changed.
- Care and managers can correct a customer's name and contact after an identity check, and the address of a delivery until its parcel is packed.

### Fixed

- The till keeps what the cashier types while an earlier search is still being answered. Before, a late answer emptied the field.
- Erasing a customer's data waits for a delivery that is on hold. Before, that delivery lost its address.

## [0.41.0] - 2026-12-29

### Added

- Stores print shelf cards: name, notes, sizes with the till price, and a QR code that opens the scent's page in the shop.
- "Coming up" shows the next 4, 8 or 12 weeks day by day: prices, promotions, campaigns, gift seasons and approvals that start or end, goods due from suppliers, bills to pay, and the last day that a lot can be sold or sent back. Each person sees what their role opens anyway.
- An order and the packing list show the personal label and whether it is printed. The start page says when a label is ready to print, and a label nobody wants any more can be put away.

### Fixed

- A purchase order can no longer ask a supplier for a brand it is not approved for. A company approved for several brands can still sell them in one order.

## [0.40.0] - 2026-12-29

### Added

- Customers can filter the collection by daytime or evening.

## [0.39.0] - 2026-12-29

### Added

- Performance shows which products customers bring back, their share of the units sold, and how many were opened.
- A creator agreement shows the orders that came in with the creator's code, month by month and after returns, with a file to download. A code counts through a promotion with the same code, or when a marketplace names it.

### Fixed

- A takedown request can close without proof once the rights of its content are approved again. Before, a renewed agreement left a request that could only close by saying the content was gone.

## [0.38.0] - 2026-12-29

### Added

- Performance shows which scents customers buy together in the chosen dates, and how often.
- A sheet of suppliers becomes supplier drafts, up to 200 at once, with their house, contact, channels and end date. A buyer completes them and a second person approves each one as before. Until now the sheet was only checked, and every supplier had to be typed in again.
- Performance shows when each store is busiest: till receipts by day of the week and hour, over the last eight weeks.
- The Consignment page lists the supplier's goods that are still here, where they are and the last day to send them back. Store managers and the warehouse see on the start page when that day is less than two weeks away.
- Finance opens a settlement with a supplier, or what is owed now, and sees which bottles it pays for. The list downloads as a file for the supplier and names no customer.
- Goods that arrived before their consignment terms were approved can be given those terms. Units sold until then stay owed as they were booked.

### Fixed

- Receiving returned goods knows the store of the sale, also when the form is opened before the list of places has loaded. Before, the goods could not be booked in until a store was chosen.

## [0.37.0] - 2026-12-29

### Added

- "What to buy" first names the stores that will run short of goods the warehouse still has. One press opens the shipment with the quantities filled in.
- A scent page shows the other scents that the customer opened in this visit. The list stays in that browser tab and goes when it closes.
- A refill record can name the order of the bottle's owner. When the liquid is recalled, the recall shows the bottle, the store and the day, with a link to that order.

### Fixed

- Customers on one Wi-Fi or phone network can all keep their order pages open. Before, they shared one limit and could be turned away. Trying out wrong order keys is still stopped.
- The shop opens in a browser that blocks saved data, and a customer can order there. Before, the page stayed empty. Such a browser is not offered to remember an order. The order page asks the customer to keep the key.
- A finished refill record can't be rewritten. Records that are closed for good no longer offer Edit.
- A recall names samples by their visit and day, and trade parcels by the buyer, in place of an internal code.

## [0.36.0] - 2026-12-29

### Added

- When a product runs short at the till, the line names the other stores that hold the rest, so the cashier can send the customer there.
- A customer can share their saved scents as a link. Whoever opens it sees those scents side by side, and their own saved list changes only when they choose to save them. The link names the scents and nothing about the sender.
- Managers see who has not finished practice for the role they hold, with those people first.

### Changed

- Practice results are personal. Everyone records only their own, a cashier reads only their own, and a manager reads those of the people in their stores.
- A release gate needs evidence before it is approved. A gate or refill approval is made for the company's own country only.

### Fixed

- An operating routine can't be marked as done on a day that has not come. Before, that kept it off the late list.
- Both notes of a practice shift are kept whole. Before, long ones were cut.
- The short message after copying a link or keeping a key no longer offers the way to the bag. Only a message about the bag does.

## [0.35.0] - 2026-12-29

### Added

- An owner or manager can set a sales target for each store and month. Performance shows how far the store is and what each remaining day has to bring.
- When a customer wants more than the store has, the cashier can note it with one press at the till. "What to buy" shows how many units were asked for in vain in the last 28 days. Nothing about the customer is kept.

## [0.34.0] - 2026-12-29

### Added

- While a new version of a development brief or a components list is written, the approved version can be read beside it.
- Care staff can hand a customer's reaction to the safety team from the request itself. Safety reads what happened and the lot, not who the customer is.
- An approved gift season shows in the shop: on the front page, with the scents it is about and at checkout. Customers read the last order day, the promised day and the note, also when a late approval moved the promise.

### Changed

- When the words of a published article change, its correction has to be written, in all three languages. Readers see it in their own. An article with one correction keeps showing it.
- A batch file with a failed result, or an authenticity record whose packaging does not match, stops its lot at once. The lot can't be released while that paper stands.
- A specification needs safety evidence before it is approved.
- Approving a components list replaces the earlier one of the same product.
- The promise note of a gift season is written in all three languages, and the shop shows the reader's own. A season with one note keeps showing it.
- An adverse report closes only once its qualified reviewer is named.

### Fixed

- An article that was approved ahead of time carries the date of its first public day, and stands in that place in the journal. Before, it carried the day it was approved.
- A refused claim in the correction of an article stops its approval.
- Turning down a new version of a brief or a components list no longer ends the approved version before it.
- A brief, specification, components list, batch file or authenticity record can't be saved without saying what it is about.
- A gift season whose name or note makes a refused claim is stopped at review. Before, it was approved and then left out of the shop.
- A request from a customer who has not ordered yet can be taken on. Before, saving it was refused because it had no store.
- A care request can't name a customer, order or colleague that doesn't exist.
- The outcome or proof that closed a case can't be emptied afterwards.
- Stopping a picture that marketplaces or partners may use opens a takedown. Content that was approved again and then ran out gets a new one, and there is one open takedown for each piece of content.
- The takedown list names the content instead of showing an internal code, and the task on the start page opens that list.
- A supplier bill can't be made smaller than the credit notes of its order.
- A payment to a consignment supplier can't be dated in the future or in a closed month. Before, the request was only stopped after a second person had agreed, or not at all.
- Goods past their expiry date can only be received as damaged.
- A gift set can no longer be ordered from a supplier or received as goods. It is packed here from its parts.
- A gift season is refused when its order cutoff is after the promised date or the event, or when gifts are promised after the event without saying that the date was moved.
- A promise moved after a late approval has to be a day that is still ahead.
- The picture of a gift season needs rights for that country until the event. A season whose picture no longer has them is marked.
- A gift season can't name a product that doesn't exist.
- Counting the audience of a campaign says so when only the first 2,000 people were counted.

## [0.33.0] - 2026-12-29

### Added

- An owner or admin can close a store or warehouse once nothing is left open there, and open it again. The screen lists what still has to be finished.
- The link between a store and a warehouse can be ended.
- Units typed by mistake on receipt can be taken out again before the lot is released, once a second person agrees. The purchase order waits for them again, and the debt to the supplier goes down.
- A set that waits says which of its parts is not released.
- The start page and the visit schedule show refill times whose approval has ended or was stopped.
- The till takes a promo code, and says so when the code does not apply to the basket.
- Publishing marks a campaign whose promotion is not running, and it can't be prepared for sending.
- The start page reminds managers of delivery services whose approval is about to end.

### Fixed

- The shop says that remaining points end too before a customer asks for erasure. A credit that was turned back into points no longer reads as cancelled after a return.
- A refill time without a valid approval can no longer be booked, and the shop no longer offers a time whose adviser has left.
- A tester can only be opened from a released lot within its date. Testers of stopped lots stand first in the list.
- A refill no longer takes liquid that is past its date, and says when its lot can't be used. The list of liquids now has every usable lot, not only those among the newest 100 lots.
- A guest who has already arrived is no longer told that the visit was cancelled when they cancel it.
- When the store that a customer chose closes, the shop changes to an open one and says which. Before, it changed without a word, or the checkout kept offering the closed one until the page was reloaded.
- A guest who picks a time that was withdrawn meanwhile reads that it is no longer available. Before, the shop said that it had passed.
- A set can no longer be sold while one of the products in it is held, and its page gives that reason.
- A price can't end before today or name an unknown sales channel, and ending a price early no longer lengthens one that was already over.
- A promotion, campaign, creator agreement or article can't start after its last day. A discount above 100% and products that don't exist are refused.
- Two articles can't share one web address, and a picture for the shop must be one the shop can load. The picture approved last is the one shown.
- A product with two supplier papers, each for its own sales channel, no longer reads as blocked.
- Publishing a fragrance also checks its name, perfumer, occasions and search words for claims that need proof.
- A partner lot stops selling when its authenticity record is stopped. Before, only Rona's own lots did.
- Holding a lot of vials also stops the sets made with it, and such a set can only be released once all its parts are.
- When the date of a vial lot is put right to an earlier day, the sets made with it end on that day too.
- Goods of Rona's own brand that came on a purchase order can go back to the maker, which lowers what is owed.
- A closed store or warehouse no longer appears in the choices of staff, and orders of a closed store can still be refunded.
- A trade quote is refused when its customer, products or location don't exist or can't be used, or when its deposit is higher than its total.
- A trade quote can only be accepted with the buyer's proof.
- A trade customer whose account ended keeps its name and its open debt on the screen, and old quotes still open when there are many newer ones.
- A store with a running trade quote can't close. Trade goods that come back after their store closed can go to another place.
- Nobody can get a new role at a closed store.
- The last valid day of quotes, trade accounts, market files and other records was shown one day late.

## [0.32.0] - 2026-12-29

### Added

- Trade units that came back or got lost on the way can be recorded. Their price leaves the invoice, the report and the tax, and sealed units wait in quarantine. Before, the customer kept owing them.
- A trade customer who paid more than they took can get the rest back. A second person agrees, and the bank line settles it.
- A credit made from points by mistake can be turned back into points while nobody has used it. Its code stops working at once.
- A customer's profile lists the profiles merged into it and shows what was asked under them.
- The membership page shows how much of the unused gift value is past its date.

### Fixed

- A reserved trade parcel whose lot was stopped says so, and one press takes the units from another lot. Before, it could only be released and reserved again. A lot past its date no longer leaves with a trade parcel.
- The parcels of a trade quote read well on a phone.
- The points of a person whose data was erased end with the profile. Before, they stayed in what Rona owes, and a later order or return still changed them. Their erasure request now closes by itself, and so do their questions that name no order. A report of a skin reaction stays open.
- A merge also moves points that the customer still owed back, and private notes where the other profile allows them.
- A gift value can be paid back when everything bought with it was returned. Before, one purchase blocked this for good.
- When points of more than 500 customers end on one day, all of them end that day.

## [0.31.0] - 2026-12-28

### Added

- An order and a customer's profile show what the customer asked, with its date and a link to the request.
- A manager can count and close a till that someone else left open: one from an earlier day, or one of a cashier who left or changed stores. It shows on the manager's start page. Someone who neither opened nor counted the till approves a difference. Before, such a till stayed blocked and its month could not be closed.
- An owner or administrator can make a new sign-in link for a person whose invitation or recovery link ran out or got lost. The earlier link stops working at once.
- A booked guest can be moved to another free time. The booking and the guest's key stay the same.
- A guest who did not come can be marked with one press, which frees the place. It can be taken back while the place is free.
- A visit page that is open shows the new time when the store moves the visit, and says so. The calendar entry says where to check the time.
- Refills that nobody finished show on the start page of advisers and managers.
- When a size sells out, the bag and the checkout name it and offer the other sizes of that scent with their price, fewer pieces, another store, or taking it out. Nothing is ordered until the customer presses the order button again.
- Assembled sets can be taken apart again on the page of their lot. The vials go back into stock under the lots they came from, and the books follow.
- A supplier's credit note can be recorded. It lowers the next payment to that supplier, or a bank line shows that the supplier paid it back. Goods that went back after their bill was paid are listed until their credit note is here.

### Fixed

- A page that was reloaded while an order had no answer no longer sends a second order. It waits until the shop has said whether the first one arrived.
- A bag no longer shows a product as in stock after the checkout has refused it for want of stock.
- A manager can mark a claimed parcel as lost by the carrier. The buyer can then be paid back although nothing comes back, and the claim leaves the start page. A claimed parcel that turns up after all can be marked as delivered. Before, neither was possible.
- A care request or a review goes back to everyone's start page when the person who took it has left or changed jobs. Before, nobody saw it any more.
- Care requests and reviews start with the one due first, and the figures above the list count all of them. Before, a list of more than 100 left out the oldest.
- What a customer asks in the shop reads in the language of the staff, with its reason and the state of the goods.
- A review that opens at night is due two days later in its country. Before, it was due a day early. The same goes for the removal of expired content.
- The last active owner for all stores can no longer lose that role or be revoked, so nobody is locked out of the company.
- A request of someone who has left or lost the access says so and can only be rejected. Before, approving it was refused without telling what to do. A request that nobody else can answer names the roles that a second person needs.
- Whoever asked for something always hears that it was rejected or ran out, also when many others asked since.
- A routine whose owner left is marked as nobody's and can be taken on with one press. Overdue routines come first.
- A visit time whose adviser left or changed stores says so, shows on the start page, and gets someone else with one press. Before, guests kept booking it and nobody was told.
- Only someone who receives visitors in that store can be put on a visit time, and only once for each hour.
- A visit without an answer stays on the start page and in the schedule for a week. Before, it vanished after a day.
- A tester whose lot is on hold or recalled stands first in the list, says to take it off the shelf, and shows on the start page. Before, it stayed out until its check date.
- A tester is checked no later than its lot expires.
- Units of a lot on hold can no longer be counted back into stock for sale. An earlier count of such a lot can only be rejected.
- A transfer that is received at the moment its lot is recalled no longer puts the units back on sale.
- Beside a supplier's bill stands what the goods cost when they came, what went back, and nothing on consignment. Before, goods sent back still counted as owed, and a later price change also changed what had already arrived.
- The cost of a lot from a purchase order can be put right while all its units are still here, for example when the order had an old price.
- An open order says when the approval of its supplier has ended. It can then be made smaller or closed, but not bigger.
- A time that has just begun can still be withdrawn from the screen. A refill without a passed inspection says what is missing instead of offering a button that is refused.
- On a phone, a title of two lines no longer runs into the line below it.

## [0.30.0] - 2026-12-28

### Fixed

- "Ready to sell" leaves out lots that expire within 30 days, because no till sells them. The lot says "Too close to expiry", "Fill up a store" no longer sends it, and "What to buy" no longer counts it as supply.
- "What to buy" counts the vials in the sets that a store sold, so a store does not run out of parts for its sets.
- The start page shows the same stock figures as the stock screen. Cash refunds go to people with a till, a payment that already waits for a second person is left out, and finance sees bank lines that still need a match.
- Finance can record a payment on a trade quote that is already closed. The quote keeps showing what is still to be paid.
- The total of a trade quote counts parcels at the price they were sent for, also when later parcels reach a lower price. A quote that is closed or out of date comes to what the buyer took.
- A supplier's delivery counts as late from midnight in its country. Before, that was at 07:00 or 08:00.
- A refund counts in the month it is paid, in Performance, Margin and the tax file, as it does in the books. Before, a refund asked for on the last day of a month and paid on the first counted in the month before.
- The tax file of a month names the parcels sent to trade customers that have no tax invoice of their own yet. A new tax document no longer offers parcels that were released and never sent.
- The books say "Owed by Lazada" instead of "receivable lazada", and the list of months shows "closed" in full.
- A payout paper below zero can be matched with the bank, together with the later payout that the marketplace took it off. The same goes for a paper that was lowered after its money came in. Before, such a paper stayed open for good.
- A marketplace's correction of a payout paper from a closed month is booked today and names that month. Before, it was refused.

## [0.29.0] - 2026-12-28

### Changed

- The till suggests the sums that customers really hand over. For Rp 429.000 that is 430.000, 450.000 and 500.000.

### Fixed

- On a laptop the big scent name on the first page no longer covers the choice of scent.
- Shop pages stay readable when a person widens letters, words and lines: the menu, the set of three and long titles keep to the screen.
- A name, a note or a question that a customer sends while staff erase or merge their profile is refused, so it does not come back into the records.
- A marketplace shop that is paused while it is answering takes in no order. The order comes in when the shop runs again.
- A journal piece comes out at midnight in its country. Before, it came out at 07:00 or 08:00. A return or a question sent at night is no longer due a day early.
- Performance, Margin and the price list show what a partner is really owed for consigned goods. When a partner is paid a share of the sale, they showed the unit cost typed on arrival, so the margin did not match the books.
- A payment that somebody asked to send back says that it waits for approval, and its order is named by its number.
- Marketplace payouts: "Still owed by marketplaces" no longer counts what trade customers owe. Money that a marketplace paid before the parcel left is called "Paid ahead by marketplaces" instead of a negative debt.
- Margin and Performance count a marketplace fee of an unknown kind once finance has said which fee it is.

## [0.28.0] - 2026-12-28

### Added

- Every command line tool answers `--help` and `--version`. The gate, the budget and the standards check answer as JSON with `--json`.
- A public roadmap, a changelog, contribution rules, a code of conduct, draft company policies and an index of all docs.
- `npm run roadmap` and `npm run standards`.
- A visit, a return and a review that are sent with something missing list what is missing above the form, and each line leads to its field.

### Changed

- Every link and button in the shop is large enough for a finger, 44 by 44. On a phone the same holds for the staff area, such as the names in a list.
- The health address shows the version number with the revision, such as `0.28.0+a1b2cda`.
- The tools refuse an unknown flag or a wrong call with exit code 2 and say what is missing. Before, most ignored it, and `owner.ts` and `begin.ts` ended with 1.
- A staff form that is sent with gaps lists every missing answer above, and each one leads to its field.

### Fixed

- Staff screens for people who use a screen reader or high contrast colours: lists stay tables on a phone, a mistake in a tick box or a group is read out with it, and the chosen page or tab stands out.
- Example text in empty fields is dark enough to read, and the link to a shipping label says that it opens a new tab.
- A marketplace order in which two lines of one product are both short keeps both cases. Before, cancelling one line closed the other's case too, so the order could be sent with bottles missing, and bottles found later all went to the first line.
- An order file that is rejected while it is being applied takes in no more orders.
- Two people who set the same hours of one adviser, or answer the same doubled barcode, at the same moment no longer overrule each other unseen.

## [0.27.0] - 2026-12-28

The first numbered version. It is round 27. Rounds 1 to 26 were published on the test site under a commit id only, and the version field said 0.1.0 all that time.

### Added

- Cloudflare's own build machine can publish a release, from one branch only. It is not connected yet.
- The shop's search understands a price limit, and a search without a match shows what is near.

### Fixed

- An erased customer stays erased when two people act at the same moment, and papers and refills count once.
- Two people who save the contents of one set at once no longer mix their lists.
- A corrected marketplace payout keeps the money that came in.
- A shop link typed in capitals, without its language or with a full stop opens the page it means.
