// The start page: what needs doing now, for the roles this person holds. Each entry leads to the screen where it is done.
// Only work this person can finish is listed. Counts cover their outlets and leave out what a second person must decide.
import { DAY, dayIn } from './core.ts'
import type { Row } from './core.ts'
import type { Ctx, Role } from './bus.ts'
import { kinds } from './kinds.ts'
import { rests } from './asks.ts'
import { overdue, slow, undone } from './parcels.ts'
import { unpaidGoods } from './arrived.ts'
import { awaits } from './sent.ts'
import { NEXT } from './aside.ts'
import { unasked } from './owing.ts'
import { outOfRange } from './sku-left.ts'
import { canGrow } from './shares.ts'
import { uncollected } from './uncollected.ts'
import { BACK, LONGEST } from './commands/attendance.ts'
import { employed, workplace, works } from './commands/roster.ts'
import { unordered } from './commands/supplies.ts'

export interface Task { id: string; n: number; /** How many of them are past their time. */ late: number; /** When the oldest one began. */ since: number | null; /** When the newest order to pack came in, so a store can be told. */ newest?: number; href: string; kind?: string }
interface Job {
  id: string; href: string
  /** Who can finish it. Never wider than the command or the screen behind the link. */
  who: Role[]
  /** The outlet column. Left out where the work belongs to the whole company. */
  place?: string
  /** SQL after FROM. ?1 company, ?2 now, ?3 person, ?4 staff, ?5 name, ?6 today, ?7 outlets. */
  from: string; late?: string; since?: string
}
const files = ['dossier.ID', 'dossier.MY', 'claim', 'media', 'supplier', 'lane']
/** Papers that a shop, a buyer or a service runs on. They have no page that lists what ends, so each kind is a job of its own. */
const agreements = ['consignment', 'contract', 'digital_value', 'refill', 'trade_account']
/** Nobody holds this care request (d.id), review or routine (d.name): it names no one, or someone who left or no longer works there. */
export const unheld = (kind: 'care' | 'issue' | 'routine', d = 'd') => `NOT EXISTS(SELECT 1 FROM staff w JOIN staff_grant g ON g.staff=w.id WHERE w.entity=${d}.entity AND w.${kind === 'care' ? 'id' : 'name'}=json_extract(${d}.data,'$.owner') AND w.state='active' AND g.role IN (${kinds[kind].write.map(r => `'${r}'`)})${kind === 'care' ? ` AND g.location IN ('*',json_extract(${d}.data,'$.location'))` : ''})`
/** What still has to be finished at one place before it can close. ?1 company, ?2 place, ?3 now. */
const LEFT: [string, string][] = [
  ['stock', "SELECT sum(qty) FROM stock INDEXED BY stock_place WHERE entity=?1 AND location=?2 AND bucket NOT IN ('sold','consumed','disposed','supplier_return') AND qty>0"],
  ['transfer', "SELECT count(*) FROM transfer WHERE entity=?1 AND from_loc=?2 AND state='sent'"],
  ['order', "SELECT count(*) FROM orders INDEXED BY orders_open WHERE entity=?1 AND state IN ('open','held') AND location=?2"],
  ['till', "SELECT count(*) FROM shift WHERE entity=?1 AND location=?2 AND state<>'sealed'"],
  ['refund', "SELECT count(*) FROM refund f JOIN orders o ON o.id=f.order_id WHERE f.entity=?1 AND f.state='pending' AND o.location=?2"],
  ['visit', "SELECT count(*) FROM slot s JOIN booking b ON b.slot=s.id AND b.state='confirmed' WHERE s.entity=?1 AND s.service IN ('consultation','refill') AND s.starts>?3 AND s.location=?2"],
  ['quote', "SELECT count(*) FROM doc WHERE entity=?1 AND kind='trade_quote' AND state='accepted' AND json_extract(data,'$.location')=?2"],
  ['channel', "SELECT count(*) FROM connection WHERE entity=?1 AND location=?2 AND mode<>'disabled'"]
]
export const leftAt = `SELECT ${LEFT.map(([what, sql]) => `COALESCE((${sql}),0) "${what}"`).join(',')}`
export const emptied = LEFT.map(([, sql]) => `COALESCE((${sql}),0)=0`).join(' AND ')
/** Whether somebody who receives visitors in this store (location) has this account (staff). `invited` also counts people who have not signed in yet. */
export const receives = (staff: string, location: string, invited = false) => `EXISTS(SELECT 1 FROM staff w JOIN staff_grant g ON g.staff=w.id WHERE w.id=${staff} AND w.state${invited ? " IN ('active','invited')" : "='active'"} AND g.role IN ('adviser','manager') AND g.location IN ('*',${location}))`
/** The start of a visit time (s) in seconds on the clock of its store. None of the zones changes its clock. */
const local = "(s.starts/1000+CASE (SELECT z.tz FROM location z WHERE z.id=s.location) WHEN 'Asia/Jakarta' THEN 25200 WHEN 'Asia/Pontianak' THEN 25200 WHEN 'Asia/Jayapura' THEN 32400 ELSE 28800 END)"
/** Whether the host of a visit time (s) has that day off. */
export const offThen = `EXISTS(SELECT 1 FROM day_off f INDEXED BY day_off_staff WHERE f.staff=s.operator AND f.state='approved' AND date(${local},'unixepoch') BETWEEN f.first AND f.last)`
/** Whether the store of a visit time (s) is closed all day then. A day with its own hours goes before the usual week, and a store without hours says nothing. */
export const shutThen = `COALESCE((SELECT h.begins IS NULL FROM open_hours h WHERE h.entity=s.entity AND h.location=s.location AND h.day IN (date(${local},'unixepoch'),CAST((strftime('%w',${local},'unixepoch')+6)%7 AS TEXT)) ORDER BY length(h.day) DESC LIMIT 1),0)`
/** Whether a visit time (s) may take place: a refill needs an approval of its store that lasts until then. */
export const fillable = "(s.service<>'refill' OR EXISTS(SELECT 1 FROM doc r INDEXED BY doc_kind WHERE r.entity=s.entity AND r.kind='refill' AND r.state='approved' AND r.expires>s.starts AND json_extract(r.data,'$.location')=s.location))"
/** An open visit (s) stays on the screen this long while nobody said whether the guest came. */
export const unanswered = 7 * DAY
/** An open shift (s) that its cashier will not close by now: it is from an earlier day, or they left or no longer hold a till there. */
export const leftOpen = (today: string) => `(s.day<${today} OR NOT EXISTS(SELECT 1 FROM staff w JOIN staff_grant g ON g.staff=w.id WHERE w.id=s.staff AND w.state='active' AND g.role IN ('cashier','manager') AND g.location IN ('*',s.location)))`
/** Whether this person opened or counted the shift (s), also with another account. */
export const handled = (person: string) => `EXISTS(SELECT 1 FROM staff w WHERE w.id IN (s.staff,s.closer) AND w.person=${person})`
const mine = "json_extract(d.data,'$.owner')", past = "json_extract(d.data,'$.due')<?6"
const scheduled = (by: string) => `po p WHERE p.entity=?1 AND p.state='open' AND EXISTS(SELECT 1 FROM po_line l WHERE l.po=p.id AND l.received<(SELECT sum(json_extract(j.value,'$.units')) FROM json_each(l.schedule) j WHERE json_extract(j.value,'$.day')${by}?6))`
/** An order still waits for a personal label: nothing leaves before it is printed or put away. */
export const unlabelled = (entity: string, order: string) => `EXISTS(SELECT 1 FROM doc y INDEXED BY doc_subject WHERE y.entity=${entity} AND y.subject=${order} AND y.kind='personal' AND y.state NOT IN ('printed','retired'))`
const held = "EXISTS(SELECT 1 FROM hold h WHERE h.order_id=o.id AND h.state='held')"

const waits = "json_extract(d.data,'$.starts')<=date(?6,'+14 days')"
/** The tax classes of the products that no rule covers today, without those whose new rule waits: that is another job. Each class is read once, however many products use it. */
const untaxed = `WITH RECURSIVE c(v) AS (SELECT min(tax_class) FROM sku INDEXED BY sku_tax WHERE entity=?1 UNION ALL SELECT (SELECT min(k.tax_class) FROM sku k INDEXED BY sku_tax WHERE k.entity=?1 AND k.tax_class>c.v) FROM c WHERE c.v IS NOT NULL)
  SELECT v FROM c WHERE v IS NOT NULL AND NOT EXISTS(SELECT 1 FROM doc d WHERE d.entity=?1 AND d.kind='tax' AND json_extract(d.data,'$.tax_class')=v AND (d.state='approved' AND json_extract(d.data,'$.starts')<=?6 OR d.state IN ('draft','review','suspended') AND ${waits}))`

/** The place of a record (x) is open. Nobody can finish anything at one that closed, and it waits again when the place opens again. */
const running = "EXISTS(SELECT 1 FROM location z WHERE z.id=x.location AND z.state='active')"

/** Trade quotes (d) that the buyer accepted and that still have units without a parcel. A line says product|units|price, and returned units can be sent again. */
const owing = `doc d WHERE d.entity=?1 AND d.kind='trade_quote' AND d.state='accepted' AND d.expires>?2 AND (SELECT sum(CAST(substr(l.value,instr(l.value,'|')+1) AS INTEGER)) FROM json_each(d.data,'$.lines') l)>COALESCE((SELECT sum(p.qty-p.back) FROM trade_parcel p WHERE p.quote=d.id AND NOT (p.state='purged' AND p.problem='RELEASED')),0)`
/** Goods leave only after the deposit, less what was given back. */
const covered = `(json_extract(d.data,'$.deposit')<=0 OR json_extract(d.data,'$.deposit')<=COALESCE((SELECT sum(n.amount) FROM tender n WHERE n.entity=d.entity AND substr(n.note,1,6)='trade:' AND n.note='trade:'||d.id AND n.state='confirmed'),0)-COALESCE((SELECT sum(b.amount) FROM trade_refund b WHERE b.entity=d.entity AND b.quote=d.id),0))`

/** Today as the moment that a review day is kept as. */
const midnight = "CAST(strftime('%s',?6) AS INTEGER)*1000"

/** In the order they should be done when nothing is late. */
export const jobs: Job[] = [
  { id: 'recall', href: '/staff/recalls', who: ['safety'], from: "recall r CROSS JOIN recall_item i ON i.recall=r.id AND i.state='open' WHERE r.entity=?1 AND r.state='open'", late: '1', since: 'r.at' },
  { id: 'adverse', href: '/staff/recalls?part=adverse', who: ['safety'], from: "doc d WHERE d.entity=?1 AND d.kind='adverse' AND d.state<>'closed'", late: past },
  { id: 'oversell', href: '/staff/channels?tab=exceptions', who: ['manager', 'channels'], place: 'v.location', from: "oversell v WHERE v.entity=?1 AND v.state='open'", late: '1', since: 'v.at' },
  { id: 'held', href: '/staff/dispatch', who: ['warehouse', 'manager'], place: 'o.location', from: "orders o WHERE o.entity=?1 AND o.state='held'", since: 'o.at' },
  { id: 'pick', href: '/staff/dispatch', who: ['warehouse', 'cashier', 'manager', 'adviser'], place: 'o.location', from: `orders o WHERE o.entity=?1 AND o.state='open' AND o.pay IN ('paid','external') AND ${held}`, late: '(SELECT min(deadline) FROM ext_line x WHERE x.order_id=o.id)<?2 OR o.expires<?2', since: 'o.at' },
  { id: 'pack', href: '/staff/dispatch', who: ['warehouse', 'manager'], place: 'o.location', from: `orders o WHERE o.entity=?1 AND o.state='open' AND o.pay IN ('paid','external') AND o.fulfil IN ('delivery','marketplace') AND NOT ${held} AND EXISTS(SELECT 1 FROM hold h WHERE h.order_id=o.id AND h.state='picked' AND h.parcel IS NULL) AND NOT ${unlabelled('o.entity', 'o.id')}`, late: '(SELECT min(deadline) FROM ext_line x WHERE x.order_id=o.id)<?2', since: 'o.at' },
  { id: 'uncollected', href: '/staff/dispatch?part=collect', who: ['cashier', 'manager'], place: 'o.location', from: `orders o INDEXED BY orders_open WHERE o.entity=?1 AND ${uncollected('?2', '?6')}`, late: `o.ready_at<?2-${14 * DAY}`, since: 'o.ready_at' },
  // A packed parcel has left the list of orders to pack, so one that nobody gives to the courier would wait here unseen.
  { id: 'parcel', href: '/staff/dispatch?part=parcels', who: ['warehouse', 'manager'], place: 'o.location', from: `parcel p JOIN orders o ON o.id=p.order_id WHERE p.entity=?1 AND p.state NOT IN ('cancelled','delivered') AND (p.state IN ('label_unknown','failed','claim') OR ${slow('?2')} OR ${undone}) AND json_extract(p.evidence,'$.lost') IS NULL AND json_extract(p.evidence,'$.back') IS NULL`, late: `${overdue('?2')} OR ${undone}`, since: 'p.moved_at' },
  { id: 'till', href: '/staff/till', who: ['cashier', 'manager'], from: "shift s WHERE s.entity=?1 AND s.state<>'sealed' AND s.state='open' AND s.staff=?4 AND s.day<?6", late: '1', since: 's.opened' },
  { id: 'left', href: '/staff/shifts', who: ['manager'], place: 's.location', from: `shift s WHERE s.entity=?1 AND s.state<>'sealed' AND s.state='open' AND s.staff<>?4 AND ${leftOpen('?6')}`, late: '1', since: 's.opened' },
  { id: 'approval', href: '/staff/approvals', who: [], from: '' },
  { id: 'refused', href: '/staff/approvals', who: [], from: '' },
  // A tax rule that has started without approval stops the sale of its goods, so finance hears of it two weeks ahead.
  { id: 'taxstop', href: '/staff/records/tax', who: ['finance'], from: `doc d WHERE d.entity=?1 AND d.kind='tax' AND d.state IN ('draft','review','suspended') AND ${waits} AND EXISTS(SELECT 1 FROM sku k WHERE k.entity=d.entity AND k.tax_class=json_extract(d.data,'$.tax_class') AND k.state='active')`, late: "json_extract(d.data,'$.starts')<=?6" },
  // Goods with a price that no till can sell, mostly because of a word typed differently.
  { id: 'taxnone', href: '/staff/records/tax', who: ['finance'], from: `sku k INDEXED BY sku_tax WHERE k.entity=?1 AND k.tax_class IN (${untaxed}) AND k.state='active' AND k.kind IN ('bottle','partner','vial','kit') AND EXISTS(SELECT 1 FROM price p WHERE p.entity=k.entity AND p.sku=k.id AND p.state='approved' AND p.starts<=?2 AND (p.ends IS NULL OR p.ends>?2))`, late: '1' },
  { id: 'payment', href: '/staff/payments', who: ['finance'], from: "tender t WHERE t.entity=?1 AND t.state='review' AND t.note<>'returned' AND t.person<>?3 AND NOT EXISTS(SELECT 1 FROM approval a WHERE a.entity=t.entity AND a.op='tender.return' AND a.state='pending' AND a.expires>?2 AND a.object=t.id)", since: 't.at' },
  // The stock of such an order is let go at its time, so the money has to be looked for before.
  { id: 'sent', href: '/staff/payments', who: ['finance', 'manager'], place: 'o.location', from: `orders o INDEXED BY orders_open WHERE o.entity=?1 AND ${awaits('o')} AND json_extract(o.gift,'$.sent.at') IS NOT NULL`, late: `o.expires<?2+${DAY / 6}`, since: "json_extract(o.gift,'$.sent.at')" },
  { id: 'refund', href: '/staff/payments?part=refunds', who: ['finance', 'manager'], place: 'o.location', from: "refund f JOIN orders o ON o.id=f.order_id JOIN tender t ON t.id=f.tender AND t.kind<>'cash' WHERE f.entity=?1 AND f.state='pending'", since: 'f.at' },
  // Money of a cancelled order or a return that nobody has asked a refund for. Without this it shows on that order alone.
  { id: 'unasked', href: '/staff/payments?part=refunds', who: ['finance', 'manager'], place: 'o.location', from: `orders o INDEXED BY orders_owing WHERE o.entity=?1 AND o.owing>0 AND ${unasked('?2')}>0`, since: 'o.owing_at' },
  // Cash leaves a drawer, so only people with a till can pay it out.
  { id: 'payback', href: '/staff/till', who: ['cashier', 'manager'], place: 'o.location', from: "refund f JOIN orders o ON o.id=f.order_id JOIN tender t ON t.id=f.tender AND t.kind='cash' WHERE f.entity=?1 AND f.state='pending'", since: 'f.at' },
  { id: 'visit', href: '/staff/visits', who: ['adviser', 'manager'], place: 's.location', from: `slot s CROSS JOIN booking b ON b.slot=s.id AND b.state='confirmed' WHERE s.entity=?1 AND s.service IN ('consultation','refill') AND s.starts>?2-${unanswered} AND s.starts<=?2+${DAY / 2}`, late: 's.starts<?2-3600000' },
  { id: 'host', href: '/staff/visits', who: ['adviser', 'manager'], place: 's.location', from: `slot s WHERE s.entity=?1 AND s.service IN ('consultation','refill') AND s.state='open' AND s.starts>?2 AND (NOT ${receives('s.operator', 's.location')} OR s.booked>0 AND (${offThen} OR ${shutThen}))`, late: `s.booked>0 AND s.starts<?2+${DAY}` },
  { id: 'unfit', href: '/staff/visits', who: ['adviser', 'manager'], place: 's.location', from: `slot s WHERE s.entity=?1 AND s.service='refill' AND s.state='open' AND s.starts>?2 AND NOT ${fillable}`, late: `s.booked>0 AND s.starts<?2+${DAY}` },
  { id: 'refill', href: '/staff/visits?part=refills', who: ['adviser', 'manager'], /** One without a store belongs to every store. */ place: "COALESCE(json_extract(d.data,'$.location'),'')='' OR json_extract(d.data,'$.location')", from: "doc d WHERE d.entity=?1 AND d.kind='refill_job' AND d.state IN ('open','working')", late: `d.updated<?2-${DAY}`, since: 'd.updated' },
  { id: 'label', href: '/staff/visits?part=labels', who: ['adviser', 'manager'], place: 'o.location', from: "doc d CROSS JOIN orders o ON o.id=d.subject WHERE d.entity=?1 AND d.kind='personal' AND (d.state='approved' AND o.state NOT IN ('cancelled','expired') OR d.state='draft' AND o.state IN ('open','held'))", /** Everything else is ready, so the order waits for this alone. */ late: "o.state='open' AND o.ready_at IS NOT NULL", since: 'd.updated' },
  { id: 'care', href: '/staff/care', who: ['care', 'manager', 'adviser'], place: "json_extract(d.data,'$.location')", from: `doc d WHERE d.entity=?1 AND d.kind='care' AND d.state<>'closed' AND (${mine}=?4 OR ${unheld('care')}) AND NOT (${rests()})`, late: past },
  { id: 'rma', href: '/staff/returns', who: ['cashier', 'manager', 'warehouse'], place: 'o.location', from: "rma r JOIN orders o ON o.id=r.order_id WHERE r.entity=?1 AND r.state IN ('requested','received') AND r.state='requested'", late: 'r.due<?2', since: 'r.at' },
  { id: 'inspect', href: '/staff/returns', who: ['manager', 'safety'], place: "COALESCE((SELECT m.to_loc FROM movement m WHERE m.entity=r.entity AND m.ref=r.id AND m.reason='return' LIMIT 1),o.location)", from: "rma r JOIN orders o ON o.id=r.order_id WHERE r.entity=?1 AND r.state IN ('requested','received') AND r.state='received'", late: 'r.due<?2', since: 'r.at' },
  { id: 'arrive', href: '/staff/receive', who: ['warehouse', 'manager'], from: scheduled('<=') },
  { id: 'overdue', href: '/staff/partners', who: ['buyer'], from: scheduled('<'), late: '1' },
  // Without a day nothing is ever due or late, so the order itself has to come back. The supplier gets three days to name one.
  { id: 'noday', href: '/staff/partners', who: ['buyer'], from: `po p CROSS JOIN po_rev v ON v.po=p.id AND v.rev=p.rev WHERE p.entity=?1 AND p.state='open' AND v.at<?2-${3 * DAY} AND EXISTS(SELECT 1 FROM po_line l WHERE l.po=p.id AND l.received<l.ordered AND l.schedule='[]')`, since: 'v.at' },
  { id: 'bill', href: '/staff/partners?part=bills', who: ['finance'], from: "supplier_invoice b WHERE b.entity=?1 AND b.paid IS NULL AND b.amount>0 AND (b.due IS NULL OR b.due<=date(?6,'+3 days'))", late: 'b.due<?6', since: 'b.at' },
  // A supplier has a week to send its bill. After a month without one somebody has to ask.
  { id: 'unbilled', href: '/staff/partners?part=bills', who: ['finance'], from: `po p INDEXED BY po_unbilled WHERE p.entity=?1 AND p.unbilled IS NOT NULL AND +p.unbilled<?2-${7 * DAY} AND ${unpaidGoods}`, late: `p.unbilled<?2-${30 * DAY}`, since: 'p.unbilled' },
  // Goods of a supplier that have not sold: after the agreed day they can no longer go back.
  { id: 'goback', href: '/staff/partners?part=consignment', who: ['warehouse', 'manager'], place: 'n.id', from: `lot l INDEXED BY lot_return CROSS JOIN location n ON n.entity=l.entity WHERE l.entity=?1 AND l.return_by>?2 AND l.return_by<=?2+${14 * DAY} AND l.state<>'recalled' AND EXISTS(SELECT 1 FROM stock s WHERE s.entity=l.entity AND s.lot=l.id AND s.location=n.id AND s.bucket IN ('available','quarantine','damaged') AND s.qty>0)`, late: `l.return_by<=?2+${3 * DAY}` },
  { id: 'transfer', href: '/staff/transfers', who: ['warehouse', 'manager'], place: 't.to_loc', from: "transfer t WHERE t.entity=?1 AND t.state<>'received' AND t.state='sent'", late: `t.sent_at<=?2-${3 * DAY}`, since: 't.sent_at' },
  // After a week whoever sent the goods hears of it too, unless receiving them is already on their own list.
  { id: 'unarrived', href: '/staff/transfers', who: ['warehouse', 'manager'], place: 't.from_loc', from: `transfer t WHERE t.entity=?1 AND t.state<>'received' AND t.state='sent' AND t.sent_at<=?2-${7 * DAY} AND ?7 IS NOT NULL AND t.to_loc NOT IN (SELECT value FROM json_each(?7))`, since: 't.sent_at' },
  { id: 'lot', href: '/staff/lots', who: ['safety'], from: "lot l WHERE l.entity=?1 AND l.state='quarantine'", since: 'l.received_at' },
  // A lot on hold is off sale in every store, and only safety can let it go or refuse it.
  // What no other job names: broken, rejected, missing or uninspected units, and goods on the shelf in their last 30 days. Goods that ended three months ago stay on the page behind it only, so that lots of years are not read.
  { id: 'setaside', href: '/staff/transfers?part=aside', who: ['warehouse', 'manager'], place: 'q.at', from: `(SELECT s.location at,0 over FROM stock s INDEXED BY stock_aside JOIN lot l ON l.id=s.lot WHERE s.entity=?1 AND s.bucket IN ('damaged','quarantine','exception') AND s.qty>0 AND (s.bucket<>'quarantine' OR l.state IN ('released','rejected')) AND ${NEXT} IN ('away','find','look')
    UNION ALL SELECT s.location,l.expiry<=unixepoch()*1000 FROM lot l INDEXED BY lot_ends CROSS JOIN stock s ON s.entity=l.entity AND s.lot=l.id AND s.bucket='available' AND s.qty>0 WHERE l.entity=?1 AND l.state='released' AND l.expiry BETWEEN unixepoch()*1000-${90 * DAY} AND unixepoch()*1000+${30 * DAY}) q WHERE 1`, late: 'q.over' },
  { id: 'heldlot', href: '/staff/lots?state=held', who: ['safety'], from: `lot l INDEXED BY lot_held WHERE l.entity=?1 AND l.state='held' AND EXISTS(SELECT 1 FROM stock s WHERE s.entity=l.entity AND s.lot=l.id AND s.bucket NOT IN ('sold','consumed','disposed','supplier_return') AND s.qty>0)`, late: `l.held_at<=?2-${7 * DAY}`, since: 'l.held_at' },
  { id: 'count', href: '/staff/transfers?part=counts', who: ['manager', 'finance'], place: 'x.location', from: "stock_count x WHERE x.entity=?1 AND x.state='open' AND x.person<>?3", since: 'x.at' },
  { id: 'tester', href: '/staff/discovery?part=testers', who: ['manager', 'adviser'], place: 'x.location', from: "tester x WHERE x.entity=?1 AND x.state='open' AND (x.check_at<?2 OR (SELECT state FROM lot l WHERE l.id=x.lot)<>'released')", late: '1' },
  // Something broken waits for a manager until its repair is arranged, and again once the agreed day has passed.
  { id: 'fault', href: '/staff/checklist?part=faults', who: ['manager', 'owner'], place: 'x.location', from: `fault x INDEXED BY fault_open WHERE x.entity=?1 AND ${running} AND x.fixed_at IS NULL AND (x.repair IS NULL OR x.ready<?6)`, late: 'x.stops=1 OR x.ready<?6', since: 'x.at' },
  { id: 'swap', href: '/staff/roster', who: ['manager', 'owner'], place: 'x.location', from: `roster x INDEXED BY roster_taken WHERE x.entity=?1 AND ${running} AND +x.day>=?6 AND x.taker IS NOT NULL AND x.taker<>?4 AND x.staff<>?4`, late: "x.day<=date(?6,'+2 days')", since: 'x.taken_at' },
  // Somebody else changed this person's own hours or answered their request for days off. It stays until they say that they have read it. The plus keeps the day out of the index, because a range costs a read even when nothing is there.
  { id: 'hoursnew', href: '/staff/roster', who: ['owner', 'manager', 'cashier', 'adviser', 'warehouse'], from: '(SELECT day,+day last,at FROM roster_news INDEXED BY roster_news_staff WHERE staff=?4 UNION ALL SELECT first,last,answered_at FROM day_off INDEXED BY day_off_told WHERE staff=?4 AND told=0) q WHERE q.last>=?6', late: "q.day<=date(?6,'+1 day')", since: 'q.at' },
  // Somebody forgot to say that they stopped. After the days in which a lead can still correct it, it is no work any more.
  { id: 'unstopped', href: '/staff/roster?part=worked', who: ['manager', 'owner'], place: 'x.location', from: `attendance x INDEXED BY attendance_open WHERE x.entity=?1 AND ${running} AND x.left_at IS NULL AND x.came<=?2-${LONGEST} AND x.came>?2-${BACK * DAY} AND x.staff<>?4`, since: 'x.came' },
  { id: 'dayoff', href: '/staff/roster', who: ['manager', 'owner'], place: workplace('x.staff', '?7'), from: `day_off x INDEXED BY day_off_open WHERE x.entity=?1 AND x.state='pending' AND x.staff<>?4 AND ${employed('x.staff')}`, late: "x.first<=date(?6,'+7 days')", since: 'x.at' },
  { id: 'supplies', href: '/staff/checklist?part=supplies', who: ['manager', 'owner'], place: 'x.location', from: `store_supply x INDEXED BY store_supply_need WHERE x.entity=?1 AND ${running} AND x.level<>'enough' AND ${unordered('x.', '?2')}`, late: "x.level='out' OR x.ordered_at IS NOT NULL", since: 'x.at' },
  // A task for one person is their own work. When they no longer work there, it is everybody's again.
  { id: 'errand', href: '/staff/checklist?part=errands', who: ['manager', 'owner', 'cashier', 'adviser', 'warehouse'], place: 'x.location', from: `errand x INDEXED BY errand_open WHERE x.entity=?1 AND ${running} AND x.done_at IS NULL AND x.due<=?6 AND (x.staff IS NULL OR x.staff=?4 OR NOT ${works('x.staff', 'x.location')})`, late: 'x.due<?6', since: 'x.at' },
  { id: 'putright', href: '/staff/checklist', who: ['manager', 'owner', 'cashier', 'adviser'], place: 'x.location', from: `check_poor x INDEXED BY check_poor_open WHERE x.entity=?1 AND ${running} AND x.righted IS NULL`, late: 'x.times>1', since: 'x.at' },
  { id: 'shift', href: '/staff/shifts', who: ['manager', 'finance'], place: 's.location', from: `shift s WHERE s.entity=?1 AND s.state<>'sealed' AND s.state='variance' AND NOT ${handled('?3')}`, since: 's.closed' },
  { id: 'bank', href: '/staff/payments?part=bank', who: ['finance'], from: "variance v WHERE v.entity=?1 AND v.state='open' AND v.kind<>'till'", late: 'v.due<?2', since: 'v.at' },
  { id: 'match', href: '/staff/payments?part=bank', who: ['finance'], from: "bank_entry b WHERE b.entity=?1 AND b.state='open'" },
  { id: 'shop', href: '/staff/channels?tab=exceptions', who: ['channels'], from: `(SELECT max(last_try,COALESCE(last_ok,0)) at FROM connection WHERE entity=?1 AND (last_error<>'' OR mode='paused')
    UNION ALL SELECT i.at FROM connection n CROSS JOIN inbox i ON i.connection=n.id AND i.state IN ('new','review') WHERE n.entity=?1 AND i.state='review'
    UNION ALL SELECT at FROM outbox INDEXED BY outbox_look WHERE entity=?1 AND state IN ('unknown','blocked','dead','manual') AND receipt<>'superseded'
    UNION ALL SELECT NULL FROM listing WHERE entity=?1 AND state='review') q WHERE 1`, since: 'q.at' },
  // Bottles that were held, lost or broken are for sale again, and a shop still offers fewer than before.
  { id: 'sharesback', href: '/staff/channels?tab=stock', who: ['channels', 'manager'], place: 'a.location', from: `allocation a INDEXED BY allocation_was WHERE a.entity=?1 AND a.was IS NOT NULL AND ${canGrow}`, since: 'a.updated' },
  // A shop stops being read on the day its access ends. Signing in again also waits for a check of the shop before anything is read.
  { id: 'access', href: '/staff/channels', who: ['channels'], from: `connection n WHERE n.entity=?1 AND n.mode IN ('read','shadow','limited','monitored') AND (n.grant_state<>'verified' OR n.grant_expires<?2+${14 * DAY})`, late: `n.grant_state<>'verified' OR n.grant_expires<?2+${3 * DAY}` },
  { id: 'trade', href: '/staff/trade', who: ['warehouse', 'manager'], place: 'p.location', from: "trade_parcel p WHERE p.entity=?1 AND p.state IN ('held','reserved')" },
  // Accepting a quote makes no parcel, so the goods that a buyer waits for would show nowhere.
  { id: 'toprepare', href: '/staff/trade', who: ['warehouse', 'manager'], place: "json_extract(d.data,'$.location')", from: `${owing} AND ${covered}`, late: `d.updated+json_extract(d.data,'$.lead_days')*${DAY}<=?2 OR d.expires<=?2+${3 * DAY}`, since: 'd.updated' },
  { id: 'deposit', href: '/staff/trade', who: ['finance'], place: "json_extract(d.data,'$.location')", from: `${owing} AND NOT ${covered}`, late: `d.updated<=?2-${7 * DAY}`, since: 'd.updated' },
  { id: 'takedown', href: '/staff/publishing?part=takedown', who: ['marketing', 'channels', 'safety'], from: "doc d WHERE d.entity=?1 AND d.kind='takedown' AND d.state<>'closed'", late: past },
  { id: 'renew', href: '/staff/market-files?part=renewals', who: ['safety', 'studio', 'buyer', 'marketing', 'manager'], from: `doc d WHERE d.entity=?1 AND d.kind IN (SELECT value FROM json_each(?8)) AND d.state='approved' AND d.expires<?2+${30 * DAY} AND NOT ${outOfRange('d')}`, late: 'd.expires<?2' },
  // The last word on each hold counts: a hold that was kept with a new day, or opened, leaves its old day behind.
  { id: 'holdreview', href: '/staff/launch', who: ['owner', 'safety'], from: `launch_switch w INDEXED BY switch_review WHERE w.entity=?1 AND w.state='held' AND w.review_at<=${midnight} AND w.seq=(SELECT max(y.seq) FROM launch_switch y WHERE y.entity=w.entity AND y.scope=w.scope AND y.target=w.target AND y.channel=w.channel AND y.starts<=?2)`, late: `w.review_at<${midnight}`, since: 'w.review_at' },
  { id: 'setup', href: '/staff/setup', who: ['owner', 'admin'], from: 'entity e WHERE e.id=?1 AND NOT EXISTS(SELECT 1 FROM orders o WHERE o.entity=e.id)' },
  { id: 'issue', href: '/staff/operations', who: ['manager', 'finance', 'warehouse', 'channels', 'buyer', 'safety', 'owner', 'admin'], from: `doc d WHERE d.entity=?1 AND d.kind='issue' AND d.state<>'closed' AND (${mine}=?5 OR ${unheld('issue')})`, late: past },
  { id: 'routine', href: '/staff/operations?tab=routines', who: ['manager', 'channels', 'finance', 'admin', 'owner'], from: "doc d WHERE d.entity=?1 AND d.kind='routine' AND d.state<>'closed' AND COALESCE(julianday(?6)-julianday(json_extract(d.data,'$.last_done'))>CASE json_extract(d.data,'$.cadence') WHEN 'daily' THEN 1 WHEN 'weekly' THEN 7 ELSE 31 END,1)", late: '1' }
]
/** Kinds written out in the statement. They come from the code, and a list handed over as a value would count one more read for every kind. */
const named = (list: string[]) => list.map(k => `'${k}'`).join(',')
/** `requests` are those this person may decide or made. A no, or no answer in time, is news for a day. */
export async function todo(c: Ctx, requests: Row[]): Promise<Task[]> {
  const today = dayIn(c.actor.market, c.now), open = jobs.filter(j => j.who.length && c.has(...j.who))
  const reviews = Object.entries(kinds).filter(([, k]) => c.has(...k.review) && (!k.wide || c.wide(...k.review)) && k.reviewed.length && k.flow.review).map(([k]) => k), writes = Object.entries(kinds).filter(([, k]) => k.flow.review?.includes('draft') && c.has(...k.write)).map(([k]) => k), renew = JSON.stringify(files.filter(k => c.has(...kinds[k].write)))
  const held = agreements.filter(k => c.has(...kinds[k].write) && (!kinds[k].wide || c.wide(...kinds[k].write))), stores = held.includes('refill') ? c.places(...kinds.refill.write) : null
  const res = await c.db.batch([
    c.db.q(`SELECT kind,count(*) n,min(updated) since FROM doc WHERE entity=?1 AND kind IN (${named(reviews)}) AND state='review' AND editor<>?2 GROUP BY kind`, c.entity, c.actor.person),
    // A draft that came back waits until it is sent again. A no or a stop is news for a week. An empty list of kinds would leave SQLite no way to use the index.
    c.db.q(`SELECT d.kind,count(*) n,min(h.at) since FROM doc d INDEXED BY doc_returned CROSS JOIN doc_rev h ON h.id=d.id AND h.rev=d.rev AND h.state=d.state WHERE d.entity=?1 AND d.kind IN (${named(writes.length ? writes : ['-'])}) AND d.state IN ('draft','rejected','suspended') AND d.editor=?2 AND h.person<>?2 AND h.at=d.updated AND (d.state='draft' OR h.at>?3) GROUP BY d.kind`, c.entity, c.actor.person, c.now - 7 * DAY),
    c.db.q(`SELECT kind,count(*) n,sum(expires<?2) late FROM doc WHERE entity=?1 AND kind IN (${named(held)}) AND state='approved' AND expires<?2+${30 * DAY} AND (kind<>'refill' OR ?3 IS NULL OR json_extract(data,'$.location') IN (SELECT value FROM json_each(?3))) GROUP BY kind`, c.entity, c.now, stores && JSON.stringify(stores)),
    ...open.map(j => { const places = j.place ? c.places(...j.who) : null; return c.db.q(`SELECT count(*) n,COALESCE(sum(${j.late ?? '0'}),0) late,min(${j.since ?? 'NULL'}) since${j.id === 'pick' ? `,max(${j.since}) newest` : ''} FROM ${j.from} AND (?7 IS NULL OR ${j.place ?? "''"} IN (SELECT value FROM json_each(?7))) AND ?8 IS NOT NULL`, c.entity, c.now, c.actor.person, c.actor.staff, c.actor.name, today, places && JSON.stringify(places), renew) })])
  const [papers, returned, ending, ...rows] = res.map(r => r.results as Row[]), found = new Map(open.map((j, i) => [j.id, rows[i][0]]))
  const asked = requests.filter(a => a.can), refused = requests.filter(a => a.mine && ['rejected', 'expired'].includes(a.state)).map(a => a.answer?.at ?? a.expires).filter(at => at > c.now - DAY)
  if (refused.length) found.set('refused', { n: refused.length, late: 0, since: Math.min(...refused) })
  if (asked.length) found.set('approval', { n: asked.length, late: 0, since: Math.min(...asked.map(a => a.created)) })
  const list: Task[] = [...jobs.flatMap(j => { const r = found.get(j.id); return r?.n ? [{ id: j.id, n: r.n, late: r.late, since: r.since, ...(r.newest ? { newest: r.newest } : {}), href: j.href }] : [] }), ...papers.map(r => ({ id: 'review', kind: r.kind, n: r.n, late: 0, since: r.since, href: '/staff/records/' + r.kind })), ...ending.map(r => ({ id: 'ending', kind: r.kind, n: r.n, late: r.late, since: null, href: '/staff/records/' + r.kind }))]
  list.unshift(...returned.map(r => ({ id: 'returned', kind: r.kind, n: r.n, late: 0, since: r.since, href: '/staff/records/' + r.kind })))
  return [...list.filter(x => x.late), ...list.filter(x => !x.late)]
}
