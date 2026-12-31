// A customer's points from the first order on, on a laptop and a phone: turned into a credit, taken back, joined with another profile.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const dialog = (p: any) => p.locator('dialog[open]').first(), view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path)
const post = async (p: any, path: string, input: Row): Promise<Row> => { const a = await p.evaluate(async ([path, input]: any) => { const r = await fetch('/api/v1/' + path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [path, input]); assert.ok(!a.error, path + ' ' + JSON.stringify(a.error)); return a }
const act = (p: any, op: string, input: Row) => post(p, 'staff/do/' + op, input)

for (const [market, size] of [['ID', undefined], ['MY', small]] as const) test(`[R051.2 R093.1] ${market}: a credit goes back into points, and a joined profile brings its points and requests`, async () => {
  const start = async (who: string) => { const p = await x.staff(who, market, '/staff', size); await setLang(p, 2); await p.reload(); await p.locator('main h1').first().waitFor(); return p }, shot = async (p: any, name: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${market}-${name}.png`, fullPage: true }) }
  const till = await start('cashier'), care = await start('care'), boss = await start('manager'), lanes = await view(till, 'till'), sh = (await act(till, 'shift.open', { till: lanes.tills[0].id, float: 1000000 })).id, at = lanes.tills[0].location
  const shop: Row = await till.evaluate(async (m: string) => (await fetch('/api/v1/shop/catalogue?market=' + m)).json(), market), k = (shop.items as Row[]).find(k => k.own && k.kind === 'bottle' && k.stock.some((s: Row) => s.store === at && s.level === 'ready'))!, secrets: string[] = []
  for (const name of ['Sari Lama', 'Sari Baru']) {
    const q = await post(till, 'shop/quote', { market, location: at, lines: [{ sku: k.id, qty: 1 }], fulfil: 'pickup' }), secret = String(secrets.length + 1).repeat(24) + (market === 'ID' ? 'a' : 'b').repeat(24); secrets.push(secret)
    await post(till, 'shop/order', { quote: q.id, secret, total: q.total, lang: 2, name, contact: name.replace(' ', '.') + '@example.test', contact_kind: 'email' })
  }
  const people = (await view(care, 'customers')).items as Row[], old = people.find(c => c.name === 'Sari Lama')!, kept = people.find(c => c.name === 'Sari Baru')!; await post(till, 'shop/profile', { secret: secrets[0], action: 'ask', topic: 'product', note: 'Which one is lighter?' })
  const lines = [{ sku: k.id, qty: 2 }], price = (await view(till, 'price?lines=' + encodeURIComponent(JSON.stringify(lines)))).total; await act(till, 'pos.sale', { shift: sh, lines, expect: price, customer: old.id, tenders: [{ kind: 'cash', amount: price }] })
  const page = (id: string) => care.goto(x.base + '/staff/customers/' + id), points = async (id: string) => (await view(care, 'customer?id=' + id)).balance as number, had = await points(old.id); assert.ok(had >= 50, 'enough points: ' + had)
  await act(care, 'points.redeem', { customer: old.id }); assert.equal(await points(old.id), had - 50); await page(old.id); const undo = care.getByRole('button', { name: 'Turn back into points' }); await undo.waitFor(); assert.deepEqual(await sound(care, 'the credit'), []); await shot(care, 'credit')
  await undo.click(); await dialog(care).getByLabel(/Reason/).fill('Wrong customer'); assert.deepEqual(await sound(care, 'taking it back'), []); await dialog(care).locator('button[type=submit]').click(); await dialog(care).getByText('50 points given back').waitFor(); await shot(care, 'back'); await dialog(care).getByRole('button', { name: 'Close' }).last().click(); await undo.waitFor({ state: 'detached' }); assert.equal(await points(old.id), had)
  await act(care, 'points.redeem', { customer: old.id }); const code = (await post(till, 'shop/profile', { secret: secrets[0], action: 'view' })).credits.find((c: Row) => c.state === 'granted').code
  for (const c of [old, kept]) await act(care, 'customer.verify', { id: c.id, evidence: 'Receipt' }); await act(care, 'customer.merge', { from: old.id, into: kept.id, evidence: 'Same person' }); const ask = ((await view(boss, 'approvals')).items as Row[]).find(a => a.op === 'customer.merge')!; await act(boss, 'approval.decide', { id: ask.id, accept: true, reason: 'Checked' })
  await page(kept.id); await care.getByText('Merged into this one:').waitFor(); await care.getByText('Which one is lighter?').waitFor(); assert.equal(await points(kept.id), had - 50); await undo.waitFor(); assert.equal((await post(till, 'shop/profile', { secret: secrets[1], action: 'view' })).credits[0].code, code, 'the customer still sees the code'); assert.deepEqual(await sound(care, 'the joined profile'), []); await shot(care, 'joined'); await care.getByRole('link', { name: 'Sari Lama' }).click(); await care.getByText('Merged into another profile.').waitFor()
  await page(kept.id); await care.getByRole('button', { name: 'Erase personal data' }).click(); await dialog(care).getByText('The points end.', { exact: false }).waitFor(); assert.deepEqual(await sound(care, 'the erasure'), []); await shot(care, 'erase')
})
