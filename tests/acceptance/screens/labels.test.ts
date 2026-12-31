// A personal label seen by the people who pack the order, and a purchase order for a brand its supplier may not sell, on a laptop and a phone.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const shot = async (p: any, name: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${name}.png`, fullPage: true }) }
const send = (p: any, url: string, input: Row): Promise<Row> => p.evaluate(async ([url, input]: any) => { const r = await fetch('/api/v1/' + url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [url, input])
const act = async (p: any, op: string, input: Row): Promise<Row> => { const a = await send(p, 'staff/do/' + op, input); assert.ok(!a.error, op + ' ' + JSON.stringify(a.error)); return a }
const view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path)

for (const [market, size] of [['ID', undefined], ['MY', small]] as const) test(`[R104] ${market}: an order says that its personal label is not printed, and an unwanted label is put away`, async () => {
  const boss = await x.staff('manager', market, '/staff', size), helper = await x.staff('adviser', market, '/staff', size), w = await x.staff('warehouse', market, '/staff', size); for (const p of [boss, helper, w]) await setLang(p, 2)
  const location = (await view(boss, 'me')).grants[0].location, sku = ((await view(boss, 'catalogue')).items as Row[]).find(k => k.code === 'S01')!.id
  const q = await send(boss, 'shop/quote', { market, location, lines: [{ sku, qty: 1 }], fulfil: 'pickup' }); assert.ok(!q.error, JSON.stringify(q)); const o = await send(boss, 'shop/order', { quote: q.id, secret: 'a'.repeat(47) + (market === 'ID' ? '1' : '2'), total: q.total, lang: 2 }); assert.ok(!o.error, JSON.stringify(o))
  const { id: order, number } = ((await view(boss, 'dispatch')).orders as Row[])[0], label = async (text: string) => { const d = await act(helper, 'doc.save', { kind: 'personal', subject: order, data: { order, label: text, covers_warning: false, customer_ok: true, reprints: 0, waste: 0 } }); await act(helper, 'doc.move', { id: d.id, rev: 1, to: 'review', reason: 'Ready' }); await act(boss, 'doc.move', { id: d.id, rev: 1, to: 'approved', reason: 'Read' }); return d.id as string }
  const wrong = await label('For Sri'); await label('For Sari')
  await w.goto(x.base + '/staff/dispatch'); await w.getByText('Waits for its personal label').waitFor(); assert.deepEqual(await sound(w, 'the packing list'), []); await shot(w, market + '-dispatch')
  await w.goto(x.base + '/staff/orders/' + order); await w.getByText('The personal label is not printed yet').waitFor(); assert.equal(await w.getByRole('link', { name: 'For Sari' }).count(), 0, 'the warehouse reads it, and has no label page'); assert.deepEqual(await sound(w, 'an order with a label'), []); await shot(w, market + '-order')
  await helper.goto(x.base + '/staff'); await helper.getByRole('link', { name: /Personal labels to finish/ }).first().click(); await helper.getByRole('link', { name: number }).first().waitFor(); assert.deepEqual(await sound(helper, 'the list of labels'), []); await shot(helper, market + '-labels')
  await helper.goto(x.base + '/staff/labels/' + wrong); await helper.getByRole('button', { name: 'No longer needed' }).click(); const ask = helper.locator('dialog[open]').last(); await ask.getByLabel('Reason').fill('Typing error'); await ask.locator('button[type=submit]').click(); await helper.getByText('This label was put away').waitFor(); assert.equal(await helper.getByRole('button', { name: 'Change the text' }).count(), 0); assert.deepEqual(await sound(helper, 'a label that was put away'), []); await shot(helper, market + '-away')
})
for (const [market, size, lang] of [['ID', undefined, 0], ['MY', small, 1], ['ID', small, 2]] as const) test(`[R104] ${market} ${lang}: an order is handed over only after its personal label is printed`, async () => {
  const boss = await x.staff('manager', market, '/staff', size), helper = await x.staff('adviser', market, '/staff', size), w = await x.staff('warehouse', market, '/staff'); await setLang(boss, lang)
  const location = (await view(boss, 'me')).grants[0].location, sku = ((await view(boss, 'catalogue')).items as Row[]).find(k => k.code === 'S01')!.id, q = await send(boss, 'shop/quote', { market, location, lines: [{ sku, qty: 1 }], fulfil: 'pickup' }), had = new Set(((await view(boss, 'dispatch')).orders as Row[]).map(o => o.id)); await send(boss, 'shop/order', { quote: q.id, secret: String(lang + 3).repeat(48), total: q.total, lang })
  const { id: order } = ((await view(boss, 'dispatch')).orders as Row[]).find(o => !had.has(o.id))!; await act(boss, 'tender.record', { order, kind: 'transfer', amount: q.total, evidence: 'provider_confirmed', reference: 'LABEL-' + lang })
  const barcode = ((await view(w, 'sku?id=' + sku)).aliases as Row[]).find(a => a.kind === 'barcode')!.value; await act(w, 'pick.confirm', { order, items: ((await view(w, 'order?id=' + order)).holds as Row[]).map(h => ({ hold: h.id, lot_code: h.lot_code, barcode, seal_ok: true, leak_ok: true })) })
  const d = await act(helper, 'doc.save', { kind: 'personal', subject: order, data: { order, label: 'For Sari', covers_warning: false, customer_ok: true, reprints: 0, waste: 0 } }), to = (p: any, to: string) => act(p, 'doc.move', { id: d.id, rev: 1, to, reason: 'Checked' }), hand = boss.getByRole('button', { name: ['Serahkan', 'Serah', 'Hand over'][lang]!, exact: false }).first()
  await boss.goto(x.base + '/staff/orders/' + order); await boss.getByText(['Label pribadi belum dicetak', 'Label peribadi belum dicetak', 'The personal label is not printed yet'][lang]!).waitFor(); assert.equal(await hand.count(), 0, 'no way to hand it over'); assert.deepEqual(await sound(boss, 'an order that waits for its label'), []); await shot(boss, `${market}${lang}-labelwait`)
  // The draft stands on the start page of whoever can finish it, as late, because everything else of the order is ready.
  await setLang(helper, lang); await helper.goto(x.base + '/staff'); await helper.getByText(['Label pribadi yang perlu diselesaikan', 'Label peribadi yang perlu disiapkan', 'Personal labels to finish'][lang]!).first().waitFor(); assert.deepEqual(await sound(helper, 'the start page'), []); await shot(helper, `${market}${lang}-labeljob`)
  await to(helper, 'review'); await to(boss, 'approved'); await to(helper, 'printed'); await boss.reload(); await hand.waitFor(); assert.deepEqual(await sound(boss, 'an order with its label'), []); await shot(boss, `${market}${lang}-labeldone`)
})
test('[R026] an order for a brand of another supplier is refused and names the product', async () => {
  const p = await x.staff('buyer', 'ID', '/staff', small); await setLang(p, 2); const items = (await view(p, 'catalogue')).items as Row[], s = ((await view(p, 'purchasing')).suppliers as Row[]), of = (c: string) => items.find(k => k.code === c)!, names = s.map(v => v.name)
  assert(names.length > 1); await p.goto(x.base + '/staff/partners'); await p.getByRole('button', { name: 'New purchase order' }).click(); const d = p.locator('dialog[open]').last(), mine = s.find(v => v.house === of('P01').house || v.house === of('P01').house_id) ?? s.find(v => /ember/i.test(v.name))!
  await d.getByLabel('Supplier').selectOption(mine.id); await d.getByLabel('SKU', { exact: true }).selectOption(of('P02').id); await d.getByLabel('Ordered').first().fill('5'); await d.getByLabel(/cost/i).first().fill('1000'); await d.locator('button[type=submit]').click()
  await d.getByText('This supplier is not approved for the brand').waitFor(); await d.getByText('The product: ' + of('P02').name).waitFor(); assert.deepEqual(await sound(p, 'a refused purchase order'), []); await shot(p, 'refused')
})
