// From an empty company to its first sale: what is there, what is missing, in the order it has to be done.
import type { Row } from './core.ts'
import type { Ctx, Role } from './bus.ts'
import { kinds } from './kinds.ts'
import { marketDay } from './commands/finance.ts'

export interface SetupStep { id: string; /** How many are ready. */ n: number; /** Out of how many. */ of: number; /** Nothing can be sold while this one is at zero. */ needed: boolean; wait?: Wait; /** Tax classes in the range that no agreed rule covers today. */ classes?: string[] }
/** What was sent for a second person to look at, and who may do that. */
export interface Wait { n: number; roles: Role[]; /** Their names. Empty when only the person who asked holds such a role. */ names: string[]; /** Where this reader decides, when the reader may. */ href: string | null }
/** What a company may add once it sells. None of it is needed for a sale. */
export interface Extra { id: string; on: boolean; wait?: Wait }
/** Roles that a sale, a delivery and a review pass through. One person may hold several, but nobody approves their own work. */
const crew = ['manager', 'cashier', 'warehouse', 'buyer', 'finance', 'safety', 'marketing', 'studio']
const asked: Record<string, string> = { 'merchant.save': 'pay', 'price.set': 'price', 'shop.open': 'shop' }, sheets: Record<string, string> = { product: 'goods', opening: 'stock' }
/** Steps that are done on this side and wait for a second person. Nobody counts as the second person for their own request. */
async function waits(c: Ctx): Promise<Record<string, Wait>> {
  const files: Record<string, string> = { lane: 'delivery', digital_value: 'giftvalue', tax_profile: 'papers', tax: 'tax', supplier: 'files', ['dossier.' + c.actor.market]: 'files', lotfile: 'stock', authenticity: 'stock' }
  const [asks, papers, crowd] = await Promise.all([
    c.db.all(`SELECT a.op,a.requester person,json_extract(a.summary,'$.approvers') roles,CASE WHEN a.op='onboard.apply' THEN (SELECT kind FROM onboarding_row WHERE batch=a.object AND entity=a.entity LIMIT 1) END sheet,json_extract(a.input,'$.kind') kind FROM approval a WHERE a.entity=? AND a.state='pending' AND a.expires>? AND a.op IN ('merchant.save','price.set','shop.open','onboard.apply') LIMIT 100`, c.entity, c.now),
    c.db.all("SELECT kind,editor person FROM doc WHERE entity=? AND kind IN (SELECT value FROM json_each(?)) AND state='review' LIMIT 100", c.entity, JSON.stringify(Object.keys(files))),
    c.db.all("SELECT DISTINCT t.person,t.name,g.role FROM staff t JOIN staff_grant g ON g.staff=t.id AND g.location='*' WHERE t.entity=? AND t.state='active' ORDER BY t.name", c.entity)])
  const out: Record<string, Wait> = {}, add = (step: string | undefined, by: string, roles: Role[], href: string) => {
    if (!step) return
    const may = crowd.filter(p => p.person !== by && roles.includes(p.role)), w = out[step] ??= { n: 0, roles: [], names: [], href: null }
    w.n++; w.roles = [...new Set([...w.roles, ...roles])]; w.names = [...new Set([...w.names, ...may.map(p => p.name)])].slice(0, 4); if (may.some(p => p.person === c.actor.person)) w.href ??= href
  }
  for (const a of asks) add(a.op === 'onboard.apply' ? sheets[a.sheet] : asked[a.op], a.person, JSON.parse(a.roles), '/staff/approvals')
  for (const a of asks) if (a.op === 'merchant.save' && a.kind !== 'cash') add('transfer', a.person, JSON.parse(a.roles), '/staff/approvals')
  for (const d of papers) add(files[d.kind], d.person, kinds[d.kind].review, files[d.kind] === 'stock' ? '/staff/lots?state=quarantine' : '/staff/records/' + d.kind)
  return out
}
export async function setup(c: Ctx): Promise<{ steps: SetupStep[]; next: string | null; ready: number; open: boolean; missing: string[]; /** Lots that have come in and wait to be checked and released. */ lots: number; more: Extra[] }> {
  const own = "k.entity=?1 AND k.state='active' AND k.kind IN ('bottle','partner','vial','kit')", filed = `EXISTS(SELECT 1 FROM doc d WHERE d.entity=?1 AND d.kind='dossier.'||?2 AND d.subject=k.id AND d.state='approved' AND d.expires>?3) AND (k.kind<>'partner' OR EXISTS(SELECT 1 FROM doc d JOIN scent z ON z.id=k.scent WHERE d.entity=?1 AND d.kind='supplier' AND d.subject=z.house AND d.state='approved' AND d.expires>?3))`, told = "(SELECT state FROM scent WHERE id=k.scent)='published'"
  const priced = "EXISTS(SELECT 1 FROM price p WHERE p.entity=?1 AND p.sku=k.id AND p.state='approved' AND p.starts<=?3 AND (p.ends IS NULL OR p.ends>?3))", there = "EXISTS(SELECT 1 FROM lot l JOIN stock s ON s.entity=l.entity AND s.lot=l.id JOIN location q ON q.id=s.location AND q.kind='store' WHERE l.entity=?1 AND l.sku=k.id AND l.state='released' AND s.bucket='available' AND s.qty>0)"
  // The till refuses a class without an agreed rule in force, and one with a rule that has begun and is not agreed.
  const ruled = "EXISTS(SELECT 1 FROM doc d WHERE d.entity=?1 AND d.kind='tax' AND json_extract(d.data,'$.tax_class')=k.tax_class AND d.state='approved' AND json_extract(d.data,'$.starts')<=?4) AND NOT EXISTS(SELECT 1 FROM doc d WHERE d.entity=?1 AND d.kind='tax' AND json_extract(d.data,'$.tax_class')=k.tax_class AND d.state NOT IN ('approved','retired','rejected') AND json_extract(d.data,'$.starts')<=?4)"
  const [a, goods, held, wait, x, classes] = await Promise.all([
    c.db.one(`SELECT (SELECT count(DISTINCT person) FROM staff WHERE entity=?1 AND state='active') people,(SELECT count(*) FROM location WHERE entity=?1 AND kind='store' AND state='active') stores,(SELECT count(*) FROM merchant WHERE entity=?1 AND state='active') pay,
      (SELECT count(*) FROM doc WHERE entity=?1 AND kind='tax' AND json_extract(data,'$.tax_class')='cosmetic' AND state='approved' AND json_extract(data,'$.starts')<=?2) tax,(SELECT count(DISTINCT t.location) FROM till t JOIN location l ON l.id=t.location AND l.state='active' WHERE t.entity=?1) tills,(SELECT count(*) FROM lot WHERE entity=?1 AND state='quarantine') lots,(SELECT value FROM setting WHERE entity=?1 AND key='storefront') shop`, c.entity, marketDay(c)),
    c.db.one(`SELECT count(*) n,COALESCE(sum(${told}),0) told,COALESCE(sum(${filed}),0) filed,COALESCE(sum(${priced}),0) priced,COALESCE(sum(${there}),0) there,COALESCE(sum(${told} AND ${filed} AND ${priced} AND ${there} AND ${ruled}),0) ready FROM sku k WHERE ${own}`, c.entity, c.actor.market, c.now, marketDay(c)),
    c.db.all("SELECT DISTINCT g.role FROM staff_grant g JOIN staff t ON t.id=g.staff WHERE t.entity=? AND t.state='active'", c.entity), waits(c),
    c.db.one(`SELECT EXISTS(SELECT 1 FROM merchant WHERE entity=?1 AND kind<>'cash' AND state='active') transfer,EXISTS(SELECT 1 FROM doc WHERE entity=?1 AND kind='lane' AND state='approved' AND expires>?2 AND json_extract(data,'$.direction')='outward' AND json_extract(data,'$.accepted')) delivery,EXISTS(SELECT 1 FROM slot WHERE entity=?1 AND service IN ('consultation','refill') AND state='open' AND starts>?2) visits,
      EXISTS(SELECT 1 FROM setting WHERE entity=?1 AND key='points_unit' AND CAST(value AS INTEGER)>0) points,EXISTS(SELECT 1 FROM doc WHERE entity=?1 AND kind='digital_value' AND state='approved' AND expires>?2) giftvalue,EXISTS(SELECT 1 FROM doc WHERE entity=?1 AND kind='tax_profile' AND state='approved') papers,EXISTS(SELECT 1 FROM connection WHERE entity=?1 AND mode IN ('read','shadow','limited','monitored') AND grant_state='verified' AND grant_expires>?2) channels`, c.entity, c.now),
    c.db.all(`SELECT k.tax_class name,${ruled.replaceAll('?4', '?2')} ok FROM sku k WHERE ${own} GROUP BY k.tax_class ORDER BY k.tax_class`, c.entity, marketDay(c))])
  const has = new Set(held.map((r: Row) => r.role)), missing = crew.filter(r => !has.has(r)), g = goods!, open = a!.shop === '1', step = (id: string, n: number, of: number, needed = true): SetupStep => ({ id, n, of, needed, ...(n < of && wait[id] ? { wait: wait[id] } : {}) })
  const steps = [step('people', a!.people > 1 ? crew.length - missing.length : 0, crew.length), step('place', Math.min(1, a!.stores), 1), step('pay', Math.min(1, a!.pay), 1), { ...(classes.length ? step('tax', classes.filter(k => k.ok).length, classes.length) : step('tax', Math.min(1, a!.tax), 1)), classes: classes.filter(k => !k.ok).map(k => k.name as string) }, step('goods', g.n, Math.max(1, g.n)), step('words', g.told, Math.max(1, g.n)), step('files', g.filed, Math.max(1, g.n)), step('price', g.priced, Math.max(1, g.n)), step('stock', g.there, Math.max(1, g.n)),
    step('till', a!.tills, Math.max(1, a!.stores)), step('shop', open ? 1 : 0, 1, false)]
  return { steps, next: (steps.find(x => x.n === 0) ?? steps.find(x => x.n < x.of))?.id ?? null, ready: g.ready, open, missing, lots: a!.lots, more: ['transfer', 'delivery', 'visits', 'points', 'papers', 'giftvalue', 'channels'].map(id => ({ id, on: !!x![id], ...(!x![id] && wait[id] ? { wait: wait[id] } : {}) })) }
}
