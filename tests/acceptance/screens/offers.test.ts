// A promotion code at the counter, its campaign once it is stopped, and a set with something on hold, on a laptop and a small phone.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path)
const act = async (p: any, op: string, input: Row): Promise<Row> => { const a = await p.evaluate(async ([op, input]: any) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [op, input]); assert.ok(!a.error, op + ' ' + JSON.stringify(a.error)); return a }
const day = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10)

for (const [market, size] of [['ID', undefined], ['MY', small]] as const) test(`[R042.1 R116.1 R037.1] ${market}: a code at the counter, a campaign without its promotion and a set that is stopped`, async () => {
  const start = async (who: string) => { const p = await x.staff(who, market, '/staff', size); await setLang(p, 2); await p.reload(); await p.locator('main h1').first().waitFor(); return p }, shot = async (p: any, name: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${market}-${name}.png`, fullPage: true }) }
  const ads = await start('marketing'), money = await start('finance'), safe = await start('safety'), till = await start('cashier'), items = (await view(ads, 'catalogue')).items as Row[], of = (code: string) => items.find(k => k.code === code)!.id as string
  const agreed = async (kind: string, data: Row) => { const d = await act(ads, 'doc.save', { kind, data }); await act(ads, 'doc.move', { id: d.id, rev: 1, to: 'review', reason: 'Ready' }); await act(money, 'doc.move', { id: d.id, rev: 1, to: 'approved', reason: 'Checked' }); return d.id as string }
  const promotion = await agreed('promotion', { type: 'percent', value: 1000, min_basket: 0, priority: 1, stackable: false, skus: [], exclude: [], channels: ['pos'], funded_by: 'seller', starts: day(-2), expires: day(20), code: 'TOKO10' })
  await agreed('campaign', { audience: 'Members with a code', purpose: 'marketing', channel: 'email', exclusions: 'None', budget: 0, budget_owner: 'Lead', holdout_bp: 0, starts: day(-2), expires: day(10), promotion })

  await till.goto(x.base + '/staff/till'); await till.locator('main h1').first().waitFor(); if (!(await view(till, 'till')).shift) { await till.getByLabel('Cash in the drawer').fill('0'); await till.getByRole('button', { name: 'Open the till' }).click() }
  await till.getByRole('searchbox').fill('Pagi'); await till.getByRole('button', { name: /Pagi.*30/ }).first().click(); const total = till.locator('dd[aria-live]'), full = await (await total.waitFor(), total.textContent())
  const type = async (text: string) => { await till.getByRole('button', { name: 'Promo code', exact: true }).click(); await till.getByRole('textbox', { name: 'Promo code' }).fill(text); await shot(till, 'code'); await till.getByRole('button', { name: 'Apply', exact: true }).click() }
  await type('toko11'); await till.getByText('This promo code does not apply').waitFor(); assert.deepEqual(await sound(till, 'a wrong code'), []); await shot(till, 'wrong')
  await till.getByRole('button', { name: 'Remove promo code' }).click(); await type('toko10'); await till.waitForTimeout(800); assert.notEqual(await total.textContent(), full); assert.deepEqual(await sound(till, 'a code that counts'), []); assert.ok(await till.evaluate(() => { const e = [...document.querySelectorAll('#till-pay')].map(b => { let p = b.parentElement; while (p && getComputedStyle(p).position !== 'sticky') p = p.parentElement; return p })[0]; return !!e && (innerWidth >= 1024 || e.getBoundingClientRect().height <= innerHeight / 3) }), 'what stays in view leaves two thirds of a phone to the products'); await shot(till, 'right')
  await till.locator('#till-pay').click(); await till.locator('dialog[open]').getByRole('button').first().waitFor(); await shot(till, 'pay')

  await act(money, 'doc.move', { id: promotion, rev: 1, to: 'suspended', reason: 'Budget is used' }); await ads.goto(x.base + '/staff/publishing?part=campaign'); await ads.getByText('Its promotion is not running').waitFor(); assert.deepEqual(await sound(ads, 'a campaign'), []); await shot(ads, 'campaign')
  await act(safe, 'switch.set', { scope: 'sku', target: of('V02'), state: 'held', reason: 'Check' }); await safe.goto(x.base + '/staff/variants/' + of('D01')); await safe.getByText('Something inside this set is on hold').waitFor(); assert.deepEqual(await sound(safe, 'a set'), []); await shot(safe, 'set')
})
