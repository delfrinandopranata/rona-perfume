// Care handles a request to erase data: it can't be closed by itself, the customer can take it back, and the erasure ends it.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const shot = async (p: any, name: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${name}.png` }) }
const send = (p: any, url: string, input: Row): Promise<Row> => p.evaluate(async ([url, input]: any) => { const r = await fetch('/api/v1/' + url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [url, input])
const view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path)

for (const [market, size] of [['ID', undefined], ['MY', small]] as const) test(`[R099] ${market}: a request to erase data ends with the erasure or with the customer's word`, async () => {
  const care = await x.staff('care', market, '/staff', size), boss = await x.staff('manager', market, '/staff', size); await setLang(care, 2)
  const location = (await view(boss, 'me')).grants[0].location, sku = ((await view(boss, 'catalogue')).items as Row[]).find(k => k.code === 'S01')!.id, secret = 'e'.repeat(47) + (market === 'ID' ? '1' : '2')
  const q = await send(boss, 'shop/quote', { market, location, lines: [{ sku, qty: 1 }], fulfil: 'pickup' }); assert.ok(!q.error, JSON.stringify(q)); const o = await send(boss, 'shop/order', { quote: q.id, secret, total: q.total, lang: 2, name: 'Wulan', contact: 'wulan@example.test', contact_kind: 'email' }); assert.ok(!o.error, JSON.stringify(o))
  const ask = async () => { const r = await send(boss, 'shop/profile', { secret, action: 'erase' }); assert.ok(!r.error, JSON.stringify(r)) }; await ask()
  const c = ((await view(care, 'customers?q=Wulan')).items as Row[])[0], d = care.locator('dialog[open]').last(), wants = care.getByText('This customer asked for their data to be erased')
  await care.goto(x.base + '/staff/customers/' + c.id); await wants.waitFor(); assert.deepEqual(await sound(care, 'the customer'), []); await shot(care, market + '-wants'); await care.getByRole('link', { name: 'Open the request' }).click()
  await d.getByText('Open the profile to erase the data').waitFor(); await d.getByRole('heading', { name: 'History' }).waitFor(); assert.equal(await d.getByRole('button', { name: 'Mark as closed' }).count(), 0); assert.deepEqual(await sound(care, 'the request'), []); await shot(care, market + '-request')
  // Taking it back needs the identity check first.
  const take = async () => { await care.getByRole('button', { name: 'Customer took it back' }).click(); await d.getByLabel('Evidence').fill('Called the store'); await d.locator('button[type=submit]').click() }
  await take(); await d.getByText('Record the identity check first').waitFor(); assert.deepEqual(await sound(care, 'taking it back'), []); await shot(care, market + '-back')
  const v = await send(care, 'staff/do/customer.verify', { id: c.id, evidence: 'Receipt' }); assert.ok(!v.error, JSON.stringify(v)); await d.locator('button[type=submit]').click()
  await care.getByRole('button', { name: 'Customer took it back' }).first().waitFor({ state: 'detached' }); await care.goto(x.base + '/staff/customers/' + c.id); await care.getByRole('heading', { level: 1, name: 'Wulan' }).waitFor(); assert.equal(await wants.count(), 0)
  await ask(); await care.reload(); await wants.waitFor(); await care.getByRole('button', { name: 'Erase personal data' }).click(); await d.getByLabel(/^Basis/).fill('Asked in the shop'); await d.locator('button[type=submit]').click(); await care.waitForURL('**/staff/customers')
  const left = ((await view(care, 'docs?kind=care')).items as Row[]).filter(r => r.data.customer === c.id); assert.deepEqual(left.map(r => r.state), ['closed', 'closed'])
})
