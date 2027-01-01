// Finance moves products to another tax class, from the product and from the tax rules, and a second person reads what changes.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
const words = [['Ganti kelas pajak', 'Produk per kelas pajak', 'Kelas pajak', 'Alasan', /Kelas pajak produk diganti/, 'Kelas pajak sekarang'], ['Tukar kelas cukai', 'Produk mengikut kelas cukai', 'Kelas cukai', 'Sebab', /Kelas cukai produk ditukar/, 'Kelas cukai sekarang'], ['Change tax class', 'Products by tax class', 'Tax class', 'Reason', /Tax class of products changed/, 'Current tax class']] as const
const send = (p: any, op: string, body: object) => p.evaluate(async ([op, body]: any) => (await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(body) })).json(), [op, body])

for (const [market, size, lang] of [['ID', undefined, 0], ['MY', small, 1], ['MY', small, 2]] as const) test(`[R043] ${market} ${lang}: products move to another tax class`, async () => {
  const w = words[lang], f = await x.staff('finance', market, '/staff', size), o = await x.staff('owner', market, '/staff', size), cls = 'candle' + lang; for (const p of [f, o]) await setLang(p, lang)
  const d = await send(f, 'doc.save', { kind: 'tax', subject: cls, data: { tax_class: cls, label: 'Example', rate_bp: 500, inclusive: true, starts: '2026-01-01', invoice: 'Example', evidence: ['Example'] } }); await send(f, 'doc.move', { id: d.id, rev: 1, to: 'review', reason: 'Ready' }); const done = await send(o, 'doc.move', { id: d.id, rev: 1, to: 'approved', reason: 'Checked' }); assert(!done.error, JSON.stringify(done))
  await f.goto(x.base + '/staff/prices?part=tax'); const s = f.locator('section').filter({ has: f.getByRole('heading', { name: w[1], exact: true }) }); await s.getByRole('button', { name: w[0] }).first().waitFor(); assert.deepEqual(await sound(f, 'tax classes'), []); if (process.env.SHOTS) await s.screenshot({ path: `${process.env.SHOTS}skutax-${lang}-a.png` })
  const row = s.getByRole('row').filter({ hasText: 'cosmetic' }); await ((await row.count()) ? row : s.locator('li,tr').filter({ hasText: 'cosmetic' })).first().getByRole('button', { name: w[0] }).click()
  const g = f.locator('dialog[open]').last(); await g.getByRole('checkbox').nth(0).check(); await g.getByRole('checkbox').nth(1).check(); await g.getByLabel(w[2], { exact: true }).selectOption(cls); await g.getByLabel(w[3]).fill('Checked with the adviser'); assert.deepEqual(await sound(f, 'the form'), []); if (process.env.SHOTS) await f.screenshot({ path: `${process.env.SHOTS}skutax-${lang}-b.png` })
  const sent = f.waitForResponse((r: any) => r.url().includes('sku.tax')); await g.locator('button[type=submit]').click(); const ap = await (await sent).json(); assert(ap.pending, JSON.stringify(ap))
  await o.goto(x.base + '/staff/approvals'); await o.getByRole('button', { name: w[4] }).first().click(); const q = o.locator('dialog[open]').last(); await q.getByText(w[5]).waitFor(); const said = await q.innerText(); assert.match(said, new RegExp(cls)); assert.match(said, /cosmetic/); assert(!/…|sk_/.test(said), said); assert.deepEqual(await sound(o, 'the request'), []); if (process.env.SHOTS) await o.screenshot({ path: `${process.env.SHOTS}skutax-${lang}-c.png` })
  await q.locator('textarea').fill('Checked'); const yes = o.waitForResponse((r: any) => r.url().includes('approval.decide')); await q.getByRole('button', { name: /^(Setujui|Luluskan|Approve)$/ }).click(); const r = await (await yes).json(); assert.equal(r.result?.moved, 2, JSON.stringify(r))
  // One product, from its own page. It has stock, so its other facts stay fixed.
  const id = await f.evaluate(async c => (await (await fetch('/api/v1/staff/catalogue')).json()).items.find((k: any) => k.tax_class === c).id, cls); await f.goto(x.base + '/staff/variants/' + id); await f.getByRole('button', { name: w[0] }).click(); await f.locator('dialog[open]').last().getByLabel(w[2], { exact: true }).selectOption('cosmetic'); assert.deepEqual(await sound(f, 'one product'), [])
  if (process.env.SHOTS) await f.screenshot({ path: `${process.env.SHOTS}skutax-${lang}-d.png` })
})
