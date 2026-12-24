// The way back from a marketplace's sign-in page, and one notification address per marketplace app.
import { routes, transport, transports } from './adapters.ts'
import type { At } from './adapters.ts'
import { Db, Fail, need, newId, sha } from './core.ts'
import type { Market } from './core.ts'
import { keep } from './vendors/shared.ts'

export const callback = (at: At, provider: string) => { need(at.env.ORIGIN, 'TRANSPORT_UNAVAILABLE', 409, { provider, missing: 'ORIGIN' }); return `${at.env.ORIGIN}/api/v1/oauth/${provider}` }
/** The state is random, works once and for ten minutes, and names the one connection it was issued for. Nothing is kept unless the vendor confirms that exact shop. */
export async function returned(at: At, provider: string, params: URLSearchParams): Promise<string> {
  const db = new Db(at.env.DB), s = await db.one('UPDATE oauth_state SET used=1 WHERE hash=? AND used=0 AND expires>? RETURNING *', await sha(params.get('state') ?? ''), at.now); if (!s) return 'GRANT_STATE'
  const c = await db.one("SELECT c.* FROM connection c JOIN staff f ON f.id=? AND f.entity=c.entity AND f.state='active' WHERE c.id=?", s.staff, s.connection)
  const note = (op: string, code: string) => db.batch([db.q('INSERT INTO audit(id,at,entity,person,op,object,detail) SELECT ?,?,f.entity,f.person,?,?,? FROM staff f WHERE f.id=?', newId('a'), at.now, op, s.connection, JSON.stringify({ code }), s.staff)])
  try {
    need(c && c.provider === provider, 'GRANT_STATE'); need(params.get('code'), 'GRANT_REFUSED')
    const t = transport(provider, at, routes[c.route].market); need(t.exchange, 'NO_SIGN_IN'); const g = await t.exchange(c.id, params, at)
    // A new grant has to pass the connection test before anything can use it.
    await db.batch([await keep(at, c, g), db.q("UPDATE connection SET grant_state='none',tested=NULL,version=version+1,last_error='' WHERE id=?", c.id)]); await note('connection.granted', 'OK'); return 'OK'
  } catch (e) { const code = e instanceof Fail ? e.code : 'VENDOR_UNKNOWN'; await note('connection.grant_failed', code); return code }
}
/** A vendor sends every shop's notifications to one address. The signature is checked with each market's own app before the shop is looked up. */
export async function pushed(at: At, provider: string, raw: string, headers: Headers) {
  const t = transports[provider], markets: Market[] = []; need(t?.authentic && t.verifyEvent, 'NOT_FOUND', 404)
  for (const m of ['ID', 'MY'] as Market[]) if (!t.missing?.(at, m).length && await t.authentic(m, raw, headers, at)) markets.push(m)
  need(markets.length, 'NOT_FOUND', 404); let stored = 0
  for (const c of await new Db(at.env.DB).all("SELECT * FROM connection WHERE provider=? AND grant_state='verified' AND mode<>'disabled' LIMIT 20", provider)) if (markets.includes(routes[c.route].market)) stored += await store(at, c.id, raw, headers) ? 1 : 0
  return stored
}
/** Stored first and answered at once. The sweep then reads the order itself; a notification alone changes nothing. */
export async function store(at: At, id: string, raw: string, headers: Headers) {
  const db = new Db(at.env.DB), c = await db.one('SELECT provider,route FROM connection WHERE id=?', id), t = c && transports[c.provider]; if (!t?.verifyEvent || t.missing?.(at, routes[c!.route].market).length) return null
  const e = await t.verifyEvent(id, raw, headers, at); if (!e) return null
  if (e.kind === 'revoked') await db.batch([db.q("UPDATE connection SET grant_state='revoked',mode=CASE WHEN mode='disabled' THEN mode ELSE 'paused' END,ops='[]',version=version+1,last_error='revoked by seller' WHERE id=?", id)])
  await db.batch([db.q('INSERT INTO inbox(connection,event,kind,ref,revision,state,at) VALUES(?,?,?,?,?,?,?) ON CONFLICT DO NOTHING', id, e.event, e.kind, e.ext, e.revision, e.kind === 'order' ? 'new' : 'done', at.now)]); return e
}
