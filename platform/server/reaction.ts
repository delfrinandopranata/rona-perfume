// What a reported reaction says about its lot: whether it is still on sale, alone or in sets, and whether other reports name it. Nobody is named, and nothing here is a judgement.
import { ground } from './core.ts'
import type { Row } from './core.ts'
import type { Ctx } from './bus.ts'

export async function reaction(c: Ctx, p: Record<string, string>) {
  const doc = await c.db.must('DOC', "SELECT data FROM doc WHERE id=? AND entity=? AND kind='adverse'", p.id, c.entity), code = String((JSON.parse(doc.data) as Row).lot ?? '').trim(), known = !['', '-', 'unknown'].includes(code.toLowerCase())
  if (!known) return { known, code, lots: [], others: 0, open: 0 }
  // The code is copied from a box by hand, so capitals and spaces around it don't count.
  const [lots, told] = await Promise.all([
    c.db.all(`SELECT l.id,l.code,l.state,k.kind,k.volume_ul,z.name,${ground('z')},CASE WHEN l.state='released' THEN COALESCE((SELECT sum(qty) FROM stock WHERE entity=l.entity AND lot=l.id AND bucket='available'),0) ELSE 0 END units,
      COALESCE((SELECT sum(s.qty) FROM lot_component x JOIN lot y ON y.id=x.parent AND y.state='released' JOIN stock s ON s.entity=y.entity AND s.lot=y.id AND s.bucket='available' WHERE x.child=l.id),0) sets
      FROM lot l JOIN sku k ON k.id=l.sku JOIN scent z ON z.id=k.scent WHERE l.entity=?1 AND l.code IN (?2,upper(?2),lower(?2)) ORDER BY l.received_at DESC LIMIT 10`, c.entity, code),
    c.db.one("SELECT count(*) n,COALESCE(sum(state<>'closed'),0) open FROM doc WHERE entity=?1 AND kind='adverse' AND id<>?2 AND lower(trim(json_extract(data,'$.lot')))=lower(?3)", c.entity, p.id, code)])
  return { known, code, lots, others: told!.n as number, open: told!.open as number }
}
