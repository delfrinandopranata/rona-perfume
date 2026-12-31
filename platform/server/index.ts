import './commands/supplies.ts'
import './commands/wishes.ts'
import './commands/supply.ts'
import './commands/roster.ts'
import './commands/helpers.ts'
import './commands/guides.ts'
import './commands/inspect.ts'
import './commands/queue.ts'
import './commands/errands.ts'
import './commands/attendance.ts'
import './commands/hours.ts'
import { come } from './coming.ts'
import { sent } from './sent.ts'
import { helped, writeBack } from './writeback.ts'
import './commands/sales.ts'
import './commands/channels.ts'
import './commands/care.ts'
import './commands/value.ts'
import './commands/trade.ts'
import './commands/counter.ts'
import './commands/chores.ts'
import './commands/footfall.ts'
import './commands/faults.ts'
import './commands/found.ts'
import './commands/finance.ts'
import './commands/launch.ts'
import './usage.ts'
import './push.ts'
import './vendors/index.ts'
import { Db, Fail, need, translate } from './core.ts'
import type { Env, Row } from './core.ts'
import { Ctx, run, settle } from './bus.ts'
import * as auth from './auth.ts'
import * as pub from './public.ts'
import { view } from './views.ts'
import { applyImport, connection } from './commands/channels.ts'
import { label } from './commands/actions.ts'
import { dispatch, sweep } from './jobs.ts'
import { currentMode, flush } from './usage.ts'
import { page } from './head.ts'
import { tell } from './push.ts'
import { pushed, returned, store } from './grants.ts'

const headers = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'content-security-policy': "default-src 'none'; frame-ancestors 'none'" }
const reply = (body: any, status = 200, extra: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { ...headers, ...extra } })
const cookieName = '__Host-rona'
const cookie = (req: Request) => /(?:^|;\s*)__Host-rona=([a-f0-9]{64})/.exec(req.headers.get('cookie') ?? '')?.[1] ?? null
const setCookie = (v: string, age: number) => `${cookieName}=${v}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${age}`

async function body(req: Request) {
  need((req.headers.get('content-type') ?? '').startsWith('application/json'), 'CONTENT_TYPE', 415)
  need(Number(req.headers.get('content-length') ?? 0) <= 150000, 'TOO_LARGE', 413); const t = await req.text(); need(t.length <= 150000, 'TOO_LARGE', 413)
  try { const v = JSON.parse(t); need(v && typeof v === 'object' && !Array.isArray(v), 'JSON', 400); return v as Row } catch (e) { if (e instanceof Fail) throw e; throw new Fail('JSON', 400) }
}
/** The shop's product list is the most visited read and by far the largest, so one copy serves everybody for ten minutes. A stock level can be that late here, never in a quote or an order. After that only the products that moved are read again, and all of them once an hour. */
async function shopPage(env: Env, m: string, now: number) {
  const db = new Db(env.DB), kept = await db.one("SELECT entity,body,at,built FROM shop_page WHERE market=? AND body<>'' AND at BETWEEN ? AND ?", m, now - 3600000, now)
  const say = (body: string, open: boolean) => `{"checkout":${open},` + body.slice(1)
  const open = async (entity: string) => !['PRESERVE', 'BLOCK'].includes(await currentMode(env, now, entity))
  const was = kept?.built ? JSON.parse(kept.built) as pub.Built : null; if (kept && kept.at >= now - 600000) return say(kept.body, !was?.paused && await open(kept.entity))
  const shut = await pub.closed(env, m, now); if (shut) return JSON.stringify(shut)
  // An older version of the Worker keeps a list without saying how it was made. Its time then does not match.
  const next = was?.at === kept?.at && was ? await pub.restock(env, kept!.entity, kept!.body, was, now) : null
  const made = next ? { ...next, entity: kept!.entity as string } : await pub.build(env, m, now), { checkout, ...page } = made.page, body = JSON.stringify(page)
  // A change made while this was being read has marked the copy with a later time, and then this one is not kept.
  if (new TextEncoder().encode(body).length < 1900000) await db.batch([db.q('INSERT INTO shop_page(market,entity,at,body,built) VALUES(?,?,?,?,?) ON CONFLICT(market) DO UPDATE SET entity=excluded.entity,at=excluded.at,body=excluded.body,built=excluded.built WHERE excluded.at>shop_page.at', m, made.entity, now, body, JSON.stringify(made.built))])
  return say(body, checkout ?? (!made.built.paused && await open(made.entity)))
}
/** Commands that change what the shop lists. After one of them the next visitor gets a new copy. */
const relists = /^(price|doc|sku|scent|house|recipe|switch|recall|lot|location|setting|allocation|approval|entity|shop|onboard)\./
/** `later` runs work that the answer does not wait for. */
export async function handle(req: Request, env: Env, now = Date.now(), later: (p: Promise<unknown>) => void = () => {}): Promise<Response> {
  const began = Date.now()
  const url = new URL(req.url), path = url.pathname, ip = req.headers.get('cf-connecting-ip') ?? 'local', get = req.method === 'GET'
  need(get || req.method === 'POST', 'METHOD', 405)
  const event = /^\/api\/v1\/events\/([\w]+)$/.exec(path)
  const back = /^\/api\/v1\/oauth\/([a-z]+)$/.exec(path), push = /^\/api\/v1\/push\/([a-z]+)$/.exec(path)
  // Vendors sign the address they were given, which is our public one.
  const at = { env, now, url: (env.ORIGIN ?? url.origin) + path }
  if ((event || push) && !get) {
    // Vendor notifications: verified against the raw bytes, stored and acknowledged. The sweep confirms them from the order source.
    need(Number(req.headers.get('content-length') ?? 0) <= 150000, 'TOO_LARGE', 413); const raw = await req.text(); need(raw.length <= 150000, 'TOO_LARGE', 413)
    if (push) await pushed(at, push[1], raw, req.headers); else need(await store(at, event![1], raw, req.headers), 'NOT_FOUND', 404)
    return new Response(null, { status: 200, headers: { 'cache-control': 'no-store' } })
  }
  if (back && get) {
    await auth.throttle(new Db(env.DB), 'oauth:' + ip, 20, 600000, now); const code = await returned(at, back[1], url.searchParams)
    return new Response(null, { status: 303, headers: { location: '/staff/channels?grant=' + code, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } })
  }
  if (!get) { const o = req.headers.get('origin'); need(o === url.origin && req.headers.get('x-rona') === '1', 'ORIGIN', 403) }
  // For the smoke test and an uptime check: names the build that is answering and shows that it reaches its database.
  if (path === '/api/v1/health' && get) { const r = await new Db(env.DB).one('SELECT version,at FROM release ORDER BY id DESC LIMIT 1'); return reply({ ok: true, version: env.VERSION ?? 'local', recorded: r?.version ?? null, since: r?.at ?? null }) }
  if (path.startsWith('/api/v1/shop/')) {
    const act = path.slice(13), m = url.searchParams.get('market') ?? ''
    if (get) {
      if (act === 'catalogue') return new Response(await shopPage(env, m, now), { headers })
      if (act === 'journal') return reply(await pub.journal(env, m, now))
      if (act === 'reviews') return reply(url.searchParams.has('from') ? await pub.moreReviews(env, m, Object.fromEntries(url.searchParams)) : await pub.reviews(env, m, url.searchParams.get('slug') ?? ''))
      if (act === 'help') return reply(await pub.help(env, m))
      if (act === 'slots') return reply(await pub.slots(env, m, now))
      throw new Fail('NOT_FOUND', 404)
    }
    const b = await body(req)
    if (act === 'quote') return reply(await pub.quote(env, b, ip, now)); if (act === 'order') { const out = await pub.submit(env, b, ip, now); later(tell(env, now, out.id)); return reply(out) } if (act === 'lookup') return reply(await pub.lookup(env, b, ip, now)); if (act === 'cancel') return reply(await pub.cancel(env, b, now)); if (act === 'sent') return reply(await sent(env, b, ip, now)); if (act === 'come') return reply(await come(env, b, ip, now)); if (act === 'again') return reply(await writeBack(env, b, ip, now)); if (act === 'helped') return reply(await helped(env, b, ip, now)); if (act === 'readdress') return reply(await pub.readdress(env, b, ip, now))
    if (act === 'gift') { await auth.throttle(new Db(env.DB), 'gift:' + ip, 20, 600000, now); return reply(await pub.giftView(env, b, now)) }
    if (act === 'review') return reply(await pub.review(env, b, ip, now))
    if (act === 'ask') return reply(await pub.ask(env, b, ip, now)); if (act === 'asked') return reply(await pub.answers(env, b, ip, now)); if (act === 'unask') return reply(await pub.unask(env, b, ip, now))
    if (act === 'return') return reply(await pub.askReturn(env, b, ip, now)); if (act === 'unreturn') return reply(await pub.unaskReturn(env, b, ip, now))
    if (act === 'book') return reply(await pub.book(env, b, ip, now)); if (act === 'rebook') return reply(await pub.rebook(env, b, ip, now)); if (act === 'party') return reply(await pub.party(env, b, ip, now)); if (act === 'card') return reply(await pub.card(env, b, ip, now)); if (act === 'slotwish') return reply(await pub.slotWish(env, b, ip, now)); if (act === 'felt') return reply(await pub.felt(env, b, ip, now)); if (act === 'smell') return reply(await pub.smell(env, b, ip, now)); if (act === 'unbook') return reply(await pub.unbook(env, b)); if (act === 'profile') { await auth.throttle(new Db(env.DB), 'profile:' + ip, 60, 600000, now); return reply(await pub.profile(env, b, now)) }
    throw new Fail('NOT_FOUND', 404)
  }
  if (path === '/api/v1/enrol' && !get) { await auth.throttle(new Db(env.DB), 'enrol:' + ip, 20, 3600000, now); return reply(await auth.enrol(env, await body(req), now)) }
  if (path === '/api/v1/recover' && !get) return reply(await auth.recover(env, await body(req), ip, now))
  if (path === '/api/v1/login' && !get) return reply({ ok: true }, 200, { 'set-cookie': setCookie(await auth.login(env, await body(req), ip, now), 36000) })
  if (!path.startsWith('/api/v1/staff/')) throw new Fail('NOT_FOUND', 404)
  const actor = await auth.session(env, cookie(req), now); need(actor, 'SIGN_IN', 401); const act = path.slice(14)
  // A page says whose it is. When another person has signed in on the device since, nothing is shown to it or done in their name.
  const whose = req.headers.get('x-rona-staff'); need(!whose || whose === actor.staff, 'SIGN_IN', 401)
  if (get) return reply(await view(new Ctx(env, actor, now), act, Object.fromEntries(url.searchParams)))
  if (act === 'logout') { await auth.logout(env, actor); return reply({ ok: true }, 200, { 'set-cookie': setCookie('', 0), 'clear-site-data': '"cache", "storage"' }) }
  const b = await body(req)
  if (act === 'step-up') return reply(await auth.stepUp(env, actor, b.code, now))
  if (act === 'import-apply') { need(!['PAUSE_BULK', 'PRESERVE', 'BLOCK'].includes(await currentMode(env, now, actor.entity)), 'BULK_PAUSED', 503); return reply(await applyImport(env, actor, String(b.id), now)) }
  if (act === 'settle') return reply(await settle(env, actor, b.op, b.key, now))
  if (act.startsWith('do/')) {
    const op = act.slice(3), out = await run(env, actor, op, b, req.headers.get('idempotency-key') ?? '', now)
    if (relists.test(op) && !out.replay) { // Marked also when there is no copy, and with the time after the change, so a visitor who read the old list meanwhile can't store it.
      const db = new Db(env.DB); await db.batch([db.q("INSERT INTO shop_page(market,entity,at,body) VALUES(?,?,?,'') ON CONFLICT(market) DO UPDATE SET at=max(at,excluded.at),body=''", actor.market, actor.entity, now + Date.now() - began)]) }
    // Paid in full now, perhaps. Whoever packs it hears of it at once.
    if (['tender.record', 'tender.match'].includes(op) && b.order && !out.replay) later(tell(env, now, String(b.order)))
    if (op === 'staff.invite' || op === 'staff.link') { const made = out.link ?? out.id, invite = auth.once.get(made); auth.once.delete(made); return reply(invite ? { ...out, invite } : out) }
    // Each look at an address is its own request with its own audit entry, so a used key opens nothing.
    if (['trade.address', 'order.address', 'shipment.label'].includes(op) && out.replay) throw new Fail('ASK_AGAIN', 409)
    if (op === 'trade.address') { const { unseal } = await import('./core.ts'), p = await new Db(env.DB).must('PARCEL', 'SELECT recipient_enc FROM trade_parcel WHERE id=? AND entity=?', b.parcel, actor.entity); return reply({ address: p.recipient_enc ? await unseal(env, 'address', p.recipient_enc) : null }) }
    if (op === 'shipment.label') return reply(await label(new Ctx(env, actor, now), b.parcel))
    // Someone waits at the packing table, so this one step goes out now. A silent shop leaves it to the sweep.
    if (op === 'shipment.send' && !out.replay) { if (['NORMAL', 'REVIEW'].includes(await currentMode(env, now))) await dispatch(env, now, out.id); return reply({ ...out, ...await new Db(env.DB).one('SELECT state,receipt FROM outbox WHERE id=?', out.id) }) }
    if (op === 'order.address') return reply(await pub.deliveryAddress(env, actor.entity, b.order))
    return reply(out)
  }
  throw new Fail('NOT_FOUND', 404)
}
export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext) {
    const now = Date.now(); let res: Response
    try { res = await page(req, env, now, m => shopPage(env, m, now)) ?? await handle(req, env, now, p => ctx.waitUntil(p.catch(() => {}))) } catch (e) {
      const f = translate(e)
      if (f instanceof Fail) res = reply({ code: f.code, detail: f.detail }, f.status)
      else { const ref = crypto.randomUUID().slice(0, 8); console.error(JSON.stringify({ ref, at: now, path: new URL(req.url).pathname.split('/').slice(0, 5).join('/'), type: f.name, message: f.message.replace(/'[^']*'/g, "'…'").slice(0, 200) })); res = reply({ code: 'UNAVAILABLE', ref }, 503) }
    }
    ctx.waitUntil(flush(env, now).catch(() => {}))
    return res
  },
  async scheduled(_e: ScheduledController, env: Env, ctx: ExecutionContext) { const now = Date.now(); ctx.waitUntil((async () => { await sweep(env, now, await currentMode(env, now)); await tell(env, now).catch(() => {}); await flush(env, now, true) })()) }
} satisfies ExportedHandler<Env>
export { connection }
