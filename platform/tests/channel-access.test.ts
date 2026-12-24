// Seller sign-in, sealed grants and notifications through the real Shopee client. Requirements R069, R071 and R073.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { T0, refuses } from './rig.ts'
import { conn, fresh, live, t } from './channel-rig.ts'
import { handle } from '../server/index.ts'
import { hear, pull } from '../server/jobs.ts'
import { hmac, net } from '../server/vendors/shared.ts'
import type { Row } from '../server/core.ts'

// Sign-in and notifications through the real Shopee client, with a made-up network.
const secrets = { SHOPEE_PARTNER_ID: '1001', SHOPEE_PARTNER_KEY: 'test-partner-key', ORIGIN: 'https://rona.test' }
async function shopeeShop() {
  await fresh(); Object.assign(t.env, secrets); const shop = '727720655', c = t.w.ID.conn['shopee-id']; await t.db.batch([t.db.q('UPDATE connection SET shop=? WHERE id=?', shop, c)])
  const s = { region: 'ID', status: 'READY_TO_SHIP', at: 100, renewals: 0, refuse: false }
  net.fetch = async url => { const u = new URL(url), a = (b: unknown, st = 200) => new Response(JSON.stringify(b), { status: st })
    if (u.pathname.endsWith('/auth/token/get')) return a({ access_token: 'acc-1', refresh_token: 'ref-1', expire_in: 14400 })
    if (u.pathname.endsWith('/auth/access_token/get')) { s.renewals++; return s.refuse ? a({ error: 'error_auth' }) : a({ access_token: 'acc-2', refresh_token: 'ref-2', expire_in: 14400 }) }
    if (u.pathname.endsWith('/get_shop_info')) return a({ region: s.region, status: 'NORMAL', expire_time: Math.floor(T0 / 1000) + 300 * 86400 })
    if (u.pathname.endsWith('/get_order_detail')) return a({ response: { order_list: [{ order_sn: 'SP1', region: 'ID', currency: 'IDR', order_status: s.status, update_time: s.at, item_list: [{ item_id: 11, model_id: 0, order_item_id: 7, model_quantity_purchased: 1, model_discounted_price: 389000 }] }] } })
    if (u.pathname.endsWith('/get_order_list')) return a({ response: { more: false, order_list: [{ order_sn: 'SP1' }] } }); throw new Error('unexpected ' + u.pathname) }
  await t.do('ID', 'channels', 'listing.save', { connection: c, item: '11', title: 'Pagi 30 ml', sku: t.w.ID.sku.S01, volume_ul: 30000 }); return { c, shop, s }
}
const signIn = async (c: string, q: string) => { const { url } = await t.do('ID', 'channels', 'connection.authorise', { id: c }); const state = new URL(url).searchParams.get('state')!; const go = () => handle(new Request(`https://rona.test/api/v1/oauth/shopee?state=${state}&${q}`), t.env, t.now); return { url, state, go } }
const push = async (body: Row, key = secrets.SHOPEE_PARTNER_KEY) => { const url = 'https://rona.test/api/v1/push/shopee', raw = JSON.stringify(body); return handle(new Request(url, { method: 'POST', body: raw, headers: { authorization: await hmac(key, url + '|' + raw) } }), t.env, t.now).then(r => r.status, e => e.status) }

test('R069 and R073 sign-in state works once, the wrong shop stores nothing, and tokens are sealed', async () => {
  const { c, shop } = await shopeeShop(), bad = await signIn(c, 'code=x&shop_id=999')
  assert.equal((await bad.go()).headers.get('location'), '/staff/channels?grant=SHOP_MISMATCH'); assert.equal((await t.db.one('SELECT count(*) n FROM channel_grant'))!.n, 0); assert.equal((await bad.go()).headers.get('location'), '/staff/channels?grant=GRANT_STATE')
  const ok = await signIn(c, `code=x&shop_id=${shop}`); assert.match(ok.url, /^https:\/\/open\.shopee\.com\/auth\?/); assert.equal((await t.db.one('SELECT count(*) n FROM oauth_state WHERE hash=?', ok.state))!.n, 0)
  assert.equal((await ok.go()).headers.get('location'), '/staff/channels?grant=OK'); const g = (await t.db.one('SELECT * FROM channel_grant'))!; assert(!g.sealed.includes('acc-1')); const all = JSON.stringify([await t.db.all('SELECT * FROM audit'), await t.view('ID', 'channels', 'channels')]); assert(!/acc-1|ref-1|test-partner-key/.test(all)); assert(!all.includes(g.sealed))
  assert.equal((await conn('ID', 'shopee-id')).grant_state, 'none')
})
test('R073 a grant for the other country fails the connection test', async () => {
  const { c, shop, s } = await shopeeShop(); await (await signIn(c, `code=x&shop_id=${shop}`)).go(); s.region = 'MY'; await refuses(t.do('ID', 'channels', 'connection.test', { id: c }), 'MARKET_MISMATCH'); assert.equal((await conn('ID', 'shopee-id')).grant_state, 'none')
})
test('R071 an order polled and notified reserves once; a forged notification stores nothing', async () => {
  const { c, shop, s } = await shopeeShop(); await (await signIn(c, `code=x&shop_id=${shop}`)).go(); await live('ID', 'shopee-id')
  const note = (status: string, at: number) => ({ code: 3, shop_id: Number(shop), timestamp: at, data: { ordersn: 'SP1', status, update_time: at } })
  assert.equal(await push(note('READY_TO_SHIP', 100), 'wrong-key'), 404); assert.equal((await t.db.one('SELECT count(*) n FROM inbox'))!.n, 0)
  assert.equal(await push(note('READY_TO_SHIP', 100)), 200); assert.equal(await push(note('READY_TO_SHIP', 100)), 200); assert.equal((await t.db.one('SELECT count(*) n FROM inbox'))!.n, 1); assert.equal(await t.qty(t.w.ID.lot.S01, 'reserved'), 0)
  await hear(t.env, t.now); await pull(t.env, t.now); assert.equal(await t.qty(t.w.ID.lot.S01, 'reserved'), 1)
  s.status = 'CANCELLED'; s.at = 200; await push(note('CANCELLED', 200)); await hear(t.env, t.now); assert.equal(await t.qty(t.w.ID.lot.S01, 'reserved'), 0); await t.balanced()
  assert.equal(await push({ code: 2, shop_id: Number(shop), timestamp: 300, data: {} }), 200); const x = await conn('ID', 'shopee-id'); assert.deepEqual([x.mode, x.grant_state], ['paused', 'revoked'])
})
test('R069 a token is renewed once before it ends; a refused renewal pauses the shop', async () => {
  const { c, shop, s } = await shopeeShop(); await (await signIn(c, `code=x&shop_id=${shop}`)).go(); await live('ID', 'shopee-id'); t.now += 4 * 3600000 - 300000
  await Promise.all([pull(t.env, t.now), pull(t.env, t.now)]); assert.equal(s.renewals, 1); assert.equal((await t.db.one('SELECT version FROM channel_grant'))!.version, 2)
  s.refuse = true; t.now += 5 * 3600000; await pull(t.env, t.now); const x = await conn('ID', 'shopee-id'); assert.deepEqual([x.mode, x.grant_state], ['paused', 'expired']); assert.equal((await conn('ID', 'lazada-id')).mode, 'fixture')
})
