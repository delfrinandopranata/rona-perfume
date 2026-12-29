// "What to buy" turns shortages into orders: one for each supplier, with the last cost and minimum, and only from a supplier that may still sell.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const dialog = (p: any) => p.locator('dialog[open]').first(), pause = (ms: number) => new Promise(r => setTimeout(r, ms))
const view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path)
async function act(p: any, op: string, input: Row) { const a = await p.evaluate(async ([op, input]: any) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [op, input]); assert.ok(!a.error && !a.code, op + ' ' + JSON.stringify(a)); return a as Row }
/** The page with these shortages. Orders, suppliers and products are the server's own. */
async function buy(p: any, rows: [Row, string, number][]) {
  await p.route('**/api/v1/staff/reorder**', async (r: any) => r.fulfill({ json: { send: [], basis: '', items: rows.map(([k, location, suggest]) => ({ sku: k.id, code: k.code, volume_ul: k.volume_ul, name: k.name, field: 'house', location, store: location, free: 0, transit: 0, demand: 9, incoming: 0, suggest })) } }))
  await p.goto(x.base + '/staff/transfers?part=reorder'); const list = p.getByRole('table', { name: 'Suggested orders' }); await list.waitFor(); return list
}
const partner = async (p: any) => ((await view(p, 'catalogue')).items as Row[]).filter(k => k.house_kind === 'partner'), /** The suppliers that may sell this product's brand. */
approved = async (p: any, k: Row) => ((await view(p, 'purchasing')).suppliers as Row[]).filter(s => s.state === 'approved' && s.house === k.house_id)

for (const [market, size] of [['ID', undefined], ['MY', small]] as const) {
  const start = async (who = 'buyer') => { const p = await x.staff(who, market, '/staff', size); await setLang(p, 2); await p.reload(); await p.locator('main h1').first().waitFor(); return p }
  test(`[R026.3 R036.2] ${market}: shortages of two stores become one order, sent once, with the last cost and never under the minimum`, async () => {
    const p = await start(), [k] = await partner(p), [s] = await approved(p, k); await act(p, 'po.save', { supplier: s.id, terms: 'Old', lines: [{ sku: k.id, ordered: 9, min_units: 9, unit_cost: 700 }] }); await act(p, 'po.save', { supplier: s.id, terms: '45 days', lines: [{ sku: k.id, ordered: 6, min_units: 6, unit_cost: 800 }] })
    const was = ((await view(p, 'purchasing')).orders as Row[]).length, list = await buy(p, [[k, 'One', 1], [k, 'Two', 2]]); await list.getByText(s.name).waitFor(); assert.match(await list.innerText(), /6 × /); assert.deepEqual(await sound(p, 'what to buy'), []); let sent = 0; p.on('request', (r: any) => { if (r.url().endsWith('/do/po.save')) sent++ })
    await list.getByRole('button', { name: /^Check and order/ }).first().click(); const go = dialog(p).locator('button[type=submit]'); assert.equal(await dialog(p).getByLabel('Ordered').inputValue(), '6'); assert.deepEqual(await sound(p, 'the order'), []); await go.dblclick(); await dialog(p).waitFor({ state: 'detached' }).catch(() => {}); await pause(500)
    const orders = (await view(p, 'purchasing')).orders as Row[]; assert.equal(sent, 1); assert.equal(orders.length, was + 1); assert.equal(orders[0].terms, '45 days'); assert.deepEqual(orders[0].lines.map((l: Row) => [l.sku, l.ordered, l.min_units, l.unit_cost]), [[k.id, 6, 6, 800]])
  })
  test(`[R025.1 R026.3] ${market}: a supplier whose approval stopped gets no order`, async () => {
    const p = await start(), k = (await partner(p)).at(-1)!, s = (await approved(p, k)).at(-1)!; await act(p, 'po.save', { supplier: s.id, lines: [{ sku: k.id, ordered: 5, unit_cost: 900 }] })
    await p.route('**/api/v1/staff/purchasing', async (r: any) => { const a = await r.fetch(), j = await a.json(); await r.fulfill({ response: a, json: { ...j, suppliers: j.suppliers.map((y: Row) => y.id === s.id ? { ...y, expires: j.now - 1 } : y) } }) })
    const list = await buy(p, [[k, 'One', 4]]); await list.getByText('No supplier known yet').waitFor(); assert.ok(!(await list.innerText()).includes(s.name)); await list.getByRole('button', { name: /^Check and order/ }).click(); assert.equal(await dialog(p).locator('option', { hasText: s.name }).count(), 0); assert.ok(await dialog(p).locator('button[type=submit]').isDisabled())
  })
  test(`[R026.3] ${market}: a delivery is late from midnight in its own country`, async () => {
    const p = await start(), [k] = await partner(p), [s] = await approved(p, k); await act(p, 'po.save', { supplier: s.id, lines: [{ sku: k.id, ordered: 5, unit_cost: 900, schedule: [{ day: '2027-03-01', units: 5 }] }] })
    // One in the morning on 2 March, when it is still 1 March in UTC.
    await p.route('**/api/v1/staff/purchasing**', async (r: any) => { const a = await r.fetch(), j = await a.json(); await r.fulfill({ response: a, json: { ...j, now: Date.parse('2027-03-01T18:00:00Z'), today: '2027-03-02', orders: j.orders.slice(0, 1) } }) })
    await p.goto(x.base + '/staff/partners'); await p.locator('main table').first().waitFor(); assert.match(await p.locator('main').innerText(), /(^|\n)Late\s+5\b/)
  })
  test(`[R026.3] ${market}: only a buyer is offered to order`, async () => {
    for (const who of ['manager', 'warehouse']) { const p = await start(who), all = (await view(p, 'catalogue')).items as Row[]; await p.route('**/api/v1/staff/reorder**', async (r: any) => r.fulfill({ json: { send: [], basis: '', items: [{ sku: all[0].id, code: all[0].code, volume_ul: 1, name: 'Example', field: 'house', location: 'One', store: 'One', free: 0, transit: 0, demand: 9, incoming: 0, suggest: 4 }] } })); await p.goto(x.base + '/staff/transfers?part=reorder'); await p.getByRole('table').first().waitFor(); await pause(400); assert.equal(await p.locator('main').getByRole('button', { name: /order/i }).count(), 0, who) }
  })
  test(`[R026.3] ${market}: a product bought long ago keeps its supplier and its last cost`, async () => {
    const p = await start(), ks = await partner(p), k = ks[0], other = ((await view(p, 'catalogue')).items as Row[]).find(y => y.id !== k.id && y.house_kind === 'own')!, s = (await approved(p, k))[0]; await act(p, 'po.save', { supplier: s.id, lines: [{ sku: k.id, ordered: 3, min_units: 3, unit_cost: 650 }] }); for (let i = 0; i < 61; i++) await act(p, 'po.save', { supplier: s.id, lines: [{ sku: other.id, ordered: 1, unit_cost: 1 }] })
    const list = await buy(p, [[k, 'One', 4]]); await list.getByRole('button', { name: /^Check and order/ }).waitFor(); assert.ok((await list.innerText()).includes(s.name), 'after 61 newer orders of other products: ' + (await list.innerText()).replace(/\s+/g, ' '))
  })
}
