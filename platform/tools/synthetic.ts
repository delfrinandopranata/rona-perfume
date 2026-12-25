// The fictional data of both markets as SQL for an empty database. Deployment and its rehearsal load the same file.
import { open } from '../tests/rig.ts'
import { take } from './recovery.ts'

export const quote = (v: unknown) => v === null || v === undefined ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replaceAll("'", "''")}'`
export async function syntheticSql() {
  const rig = await open(Math.floor(Date.now() / 86400000) * 86400000), copy = await take(rig.env.DB, Date.now()), order = (await rig.db.all("SELECT name FROM sqlite_master WHERE type='table' ORDER BY rowid")).map(r => r.name as string); await rig.close()
  // Triggers rebuild the stock, the running totals and what the bank covered, so those stay out of the file.
  const sql = order.filter(t => copy.tables[t] && !['stock', 'running'].includes(t)).flatMap(t => copy.tables[t].map(r => t === 'tender' ? { ...r, banked: 0 } : r).map(r => `INSERT INTO "${t}"(${Object.keys(r).map(k => `"${k}"`).join(',')}) VALUES(${Object.values(r).map(quote).join(',')});`))
  return [...sql, "UPDATE staff SET state='invited';"]
}
