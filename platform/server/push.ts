// Tells a sleeping phone or tablet of the staff that an order waits to be packed. Off for a company until its owner or a manager turns it on, and then only for a person who asks on their own device.
import { Db, need, s, seal, sha, unseal, bool } from './core.ts'
import type { Env, Row } from './core.ts'
import { define } from './bus.ts'
import type { Ctx, Role } from './bus.ts'
import { currentMode } from './usage.ts'
import { jobs } from './today.ts'
import { pass, pushAddress, pushKey, wake } from './vendors/push.ts'

/** The people whose work list shows orders to prepare. */
const who = jobs.find(j => j.id === 'pick')!.who as Role[], roleList = who.map(r => `'${r}'`).join()
const HOUR = 3600000, EACH = 5
/** With the sweep's own marketplace calls this stays below the 50 outgoing calls that the free plan allows in one run. */
const BATCH = 20
const open = "EXISTS(SELECT 1 FROM setting x WHERE x.entity=d.entity AND x.key='push' AND x.value='1')"
/** A device counts only while its own session holds and its person may still prepare orders. A session that merely rests keeps it, since that is what a sleeping tablet does. */
const alive = `${open} AND EXISTS(SELECT 1 FROM session s JOIN staff t ON t.id=s.staff JOIN entity e ON e.id=t.entity WHERE s.hash=d.session AND s.staff=d.staff AND s.revoked=0 AND s.expires>?1 AND t.state='active' AND e.state='active')
  AND EXISTS(SELECT 1 FROM staff_grant g WHERE g.staff=d.staff AND g.role IN (${roleList}))`
/** An order this person could prepare now. */
const theirs = `o.entity=d.entity AND o.state='open' AND EXISTS(SELECT 1 FROM hold h WHERE h.order_id=o.id AND h.state='held') AND EXISTS(SELECT 1 FROM staff_grant g WHERE g.staff=d.staff AND g.role IN (${roleList}) AND g.location IN ('*',o.location))`
const newest = "COALESCE((SELECT max(o.at) FROM orders o INDEXED BY orders_external WHERE o.entity=d.entity AND o.pay='external'),0)"

define({
  'push.allow': {
    roles: ['owner', 'manager'], wide: true, step: true, input: { on: bool, reason: s() },
    async run(c, i) {
      need(!i.on || c.env.ORIGIN, 'TRANSPORT_UNAVAILABLE', 409, { missing: 'ORIGIN' }); c.object = 'push'
      c.add("INSERT INTO setting(entity,key,value) VALUES(?,'push',?) ON CONFLICT(entity,key) DO UPDATE SET value=excluded.value", c.entity, i.on ? '1' : '0')
      if (!i.on) c.add('DELETE FROM push_device WHERE entity=?', c.entity)
      else if (!await c.db.one('SELECT 1 FROM push_key')) { const k = await pushKey(); c.add('INSERT INTO push_key(id,public,private_enc,at) VALUES(1,?,?,?) ON CONFLICT DO NOTHING', k.public, await seal(c.env, 'push', k.private), c.now) }
    }
  },
  'push.join': {
    roles: who, input: { address: s(1000) },
    async run(c, i) {
      const to = pushAddress(i.address); need(to, 'PUSH_HOST', 400); const id = await sha(to.href); c.object = 'push'
      c.guard('PUSH_OFF', "EXISTS(SELECT 1 FROM setting WHERE entity=? AND key='push' AND value='1')", c.entity)
      c.add('DELETE FROM push_device WHERE id IN (SELECT id FROM push_device WHERE staff=? AND id<>? ORDER BY at DESC LIMIT -1 OFFSET ?)', c.actor.staff, id, EACH - 1)
      c.add(`INSERT INTO push_device(id,entity,staff,session,address_enc,told,at) VALUES(?1,?2,?3,?4,?5,COALESCE((SELECT max(at) FROM orders WHERE entity=?2 AND pay='external'),0),?6)
        ON CONFLICT(id) DO UPDATE SET entity=excluded.entity,staff=excluded.staff,session=excluded.session,address_enc=excluded.address_enc,told=excluded.told,due=0,fails=0,at=excluded.at`, id, c.entity, c.actor.staff, c.actor.session, await seal(c.env, 'push', to.href), c.now)
      return { id }
    }
  },
  'push.leave': { roles: who, input: { address: s(1000) }, async run(c, i) { c.object = 'push'; c.add('DELETE FROM push_device WHERE id=? AND staff=?', await sha(i.address), c.actor.staff) } }
})
/** What the page needs to ask the browser: the public half of the key, and the devices that this session already registered. Null while the company has it off. */
export async function pushState(c: Ctx) {
  if (!c.has(...who)) return null
  const r = await c.db.one("SELECT k.public,(SELECT json_group_array(d.id) FROM push_device d WHERE d.staff=?2 AND d.session=?3) ids FROM setting x JOIN push_key k ON k.id=1 WHERE x.entity=?1 AND x.key='push' AND x.value='1'", c.entity, c.actor.staff, c.actor.session)
  return r && { key: r.public as string, devices: JSON.parse(r.ids) as string[] }
}
/** After a change to one order, or without one in the sweep, which looks for marketplace orders and tries again what failed. Costs one read while no device asked. */
export async function tell(env: Env, now: number, order?: string) {
  const db = new Db(env.DB); if (!env.ORIGIN || !await db.one('SELECT 1 FROM push_device LIMIT 1') || !['NORMAL', 'REVIEW'].includes(await currentMode(env, now))) return 0
  await db.batch([
    db.q(`DELETE FROM push_device AS d WHERE NOT (${alive}) OR fails>=8`, now),
    order ? db.q(`UPDATE push_device AS d SET due=?1 WHERE due=0 AND EXISTS(SELECT 1 FROM orders o WHERE o.id=?2 AND o.pay='paid' AND o.fulfil IN ('pickup','delivery') AND ${theirs})`, now, order)
      : db.q(`UPDATE push_device AS d SET told=${newest},due=CASE WHEN due=0 AND EXISTS(SELECT 1 FROM orders o INDEXED BY orders_external WHERE o.pay='external' AND o.at>d.told AND ${theirs}) THEN ?1 ELSE due END WHERE told<${newest}`, now)])
  // Taken before sending, so two runs at once never tell a device twice. A failure puts it back for the next sweep.
  const rows = await db.all('UPDATE push_device SET due=0 WHERE id IN (SELECT id FROM push_device WHERE due>0 ORDER BY due LIMIT ?) RETURNING id,address_enc', BATCH); if (!rows.length) return 0
  const key = await db.must('PUSH_KEY', 'SELECT * FROM push_key'), passes: Record<string, { t: string; until: number }> = key.passes_enc ? JSON.parse(await unseal(env, 'push', key.passes_enc)) : {}
  const to = await Promise.all(rows.map(async r => ({ id: r.id as string, address: await unseal(env, 'push', r.address_enc) }))); let made = false, secret = ''
  // Apple asks for a pass to be used for at least an hour, so each one serves half a day.
  for (const x of to) { const host = pushAddress(x.address)?.origin; if (host && !(passes[host]?.until > now + HOUR)) { secret ||= await unseal(env, 'push', key.private_enc); passes[host] = { t: await pass(secret, host, env.ORIGIN, now + 12 * HOUR), until: now + 12 * HOUR }; made = true } }
  const done = await Promise.all(to.map(async x => ({ id: x.id, end: await wake(x.address, passes[pushAddress(x.address)?.origin ?? '']?.t, key.public) }))), after: Row[] = done.filter(x => x.end !== 'sent')
  const stmts = [
    ...(made ? [db.q('UPDATE push_key SET passes_enc=?', await seal(env, 'push', JSON.stringify(Object.fromEntries(Object.entries(passes).filter(([, p]) => p.until > now + HOUR)))))] : []),
    ...after.map(x => x.end === 'gone' ? db.q('DELETE FROM push_device WHERE id=?', x.id) : db.q('UPDATE push_device SET due=?,fails=fails+1 WHERE id=?', now, x.id)),
    ...(done.length > after.length ? [db.q('UPDATE push_device SET fails=0 WHERE fails>0 AND id IN (SELECT value FROM json_each(?))', JSON.stringify(done.filter(x => x.end === 'sent').map(x => x.id)))] : [])]
  if (stmts.length) await db.batch(stmts)
  return done.length - after.length
}
