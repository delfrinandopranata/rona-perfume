// From an empty company to its first sale: what is there, what is missing, in the order it has to be done.
import type { Row } from './core.ts'
import type { Ctx } from './bus.ts'
import { marketDay } from './commands/finance.ts'

export interface SetupStep { id: string; /** How many are ready. */ n: number; /** Out of how many. */ of: number; /** Nothing can be sold while this one is at zero. */ needed: boolean }
/** Roles that a sale, a delivery and a review pass through. One person may hold several, but nobody approves their own work. */
const crew = ['manager', 'cashier', 'warehouse', 'buyer', 'finance', 'safety', 'marketing', 'studio']
export async function setup(c: Ctx): Promise<{ steps: SetupStep[]; next: string | null; ready: number; open: boolean; missing: string[]; /** Lots that have come in and wait to be checked and released. */ lots: number }> {
  const own = "k.entity=?1 AND k.state='active' AND k.kind IN ('bottle','partner','vial','kit')", filed = `EXISTS(SELECT 1 FROM doc d WHERE d.entity=?1 AND d.kind='dossier.'||?2 AND d.subject=k.id AND d.state='approved' AND d.expires>?3) AND (k.kind<>'partner' OR EXISTS(SELECT 1 FROM doc d JOIN scent z ON z.id=k.scent WHERE d.entity=?1 AND d.kind='supplier' AND d.subject=z.house AND d.state='approved' AND d.expires>?3))`, told = "(SELECT state FROM scent WHERE id=k.scent)='published'"
  const priced = "EXISTS(SELECT 1 FROM price p WHERE p.entity=?1 AND p.sku=k.id AND p.state='approved' AND p.starts<=?3 AND (p.ends IS NULL OR p.ends>?3))", there = "EXISTS(SELECT 1 FROM lot l JOIN stock s ON s.entity=l.entity AND s.lot=l.id JOIN location q ON q.id=s.location AND q.kind='store' WHERE l.entity=?1 AND l.sku=k.id AND l.state='released' AND s.bucket='available' AND s.qty>0)"
  const [a, goods, held] = await Promise.all([
    c.db.one(`SELECT (SELECT count(DISTINCT person) FROM staff WHERE entity=?1 AND state='active') people,(SELECT count(*) FROM location WHERE entity=?1 AND kind='store' AND state='active') stores,(SELECT count(*) FROM merchant WHERE entity=?1 AND state='active') pay,
      (SELECT count(*) FROM doc WHERE entity=?1 AND kind='tax' AND json_extract(data,'$.tax_class')='cosmetic' AND state='approved' AND json_extract(data,'$.starts')<=?2) tax,(SELECT count(DISTINCT t.location) FROM till t JOIN location l ON l.id=t.location AND l.state='active' WHERE t.entity=?1) tills,(SELECT count(*) FROM lot WHERE entity=?1 AND state='quarantine') lots,(SELECT value FROM setting WHERE entity=?1 AND key='storefront') shop`, c.entity, marketDay(c)),
    c.db.one(`SELECT count(*) n,COALESCE(sum(${told}),0) told,COALESCE(sum(${filed}),0) filed,COALESCE(sum(${priced}),0) priced,COALESCE(sum(${there}),0) there,COALESCE(sum(${told} AND ${filed} AND ${priced} AND ${there}),0) ready FROM sku k WHERE ${own}`, c.entity, c.actor.market, c.now),
    c.db.all("SELECT DISTINCT g.role FROM staff_grant g JOIN staff t ON t.id=g.staff WHERE t.entity=? AND t.state='active'", c.entity)])
  const has = new Set(held.map((r: Row) => r.role)), missing = crew.filter(r => !has.has(r)), g = goods!, open = a!.shop === '1', step = (id: string, n: number, of: number, needed = true): SetupStep => ({ id, n, of, needed })
  const steps = [step('people', a!.people > 1 ? crew.length - missing.length : 0, crew.length), step('place', Math.min(1, a!.stores), 1), step('pay', Math.min(1, a!.pay), 1), step('tax', Math.min(1, a!.tax), 1), step('goods', g.n, Math.max(1, g.n)), step('words', g.told, Math.max(1, g.n)), step('files', g.filed, Math.max(1, g.n)), step('price', g.priced, Math.max(1, g.n)), step('stock', g.there, Math.max(1, g.n)),
    step('till', a!.tills, Math.max(1, a!.stores)), step('shop', open ? 1 : 0, 1, false)]
  return { steps, next: (steps.find(x => x.n === 0) ?? steps.find(x => x.n < x.of))?.id ?? null, ready: g.ready, open, missing, lots: a!.lots }
}
