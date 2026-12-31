// A tax class is one word for products and rules. Capitals and spaces don't make another class, and only classes with a rule are offered for a product.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open } from './rig.ts'
import type { Rig } from './rig.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
for (const m of ['ID', 'MY'] as const) test(`[R043] ${m}: a class typed another way joins the class that is there`, async () => {
  const w = t.w[m], scent = (await t.db.one('SELECT scent FROM sku WHERE id=?', w.sku.S01!))!.scent as string, kindOf = async (id: string) => (await t.db.one('SELECT tax_class v FROM sku WHERE id=?', id))!.v, make = async (code: string, tax_class: string, id?: string) => kindOf((await t.do(m, 'studio', 'sku.save', { ...(id ? { id } : {}), scent, code, kind: 'bottle', volume_ul: 50000, tax_class })).id)
  const rule = async (tax_class: string, more: object = {}) => { const d = await t.do(m, 'finance', 'doc.save', { kind: 'tax', subject: '', data: { tax_class, label: 'Example', rate_bp: 1000, inclusive: true, starts: '2030-01-01', invoice: 'Example', evidence: ['Example'] }, ...more }); return { id: d.id as string, v: (await t.db.one("SELECT json_extract(data,'$.tax_class') v FROM doc WHERE id=?", d.id))!.v } }
  assert.equal(await make('NEW-1', ' COSMETIC '), 'cosmetic'); assert.equal(await make('NEW-2', 'Cosmetic'), 'cosmetic'); assert.equal((await rule('CosMetic')).v, 'cosmetic')
  // A new class keeps the spelling it first gets, from the product or from the rule.
  assert.equal(await make('NEW-3', 'Room  Spray'), 'Room Spray'); const own = await rule('room spray'); assert.equal(own.v, 'Room Spray'); assert.equal(await make('NEW-4', 'ROOM SPRAY'), 'Room Spray'); assert.equal((await rule('Candle')).v, 'Candle'); assert.equal(await make('NEW-5', 'candle'), 'Candle')
  // A typing mistake in the capitals of a rule that nothing else uses can still be corrected.
  const odd = await rule('sOAP'); assert.equal((await rule('Soap', { id: odd.id, rev: 1 })).v, 'Soap')
  // A product from before this check: its own spelling can still get a rule, and a new product goes to the word that has one.
  await t.db.batch([t.db.q("UPDATE sku SET tax_class='COSMETIC' WHERE entity=? AND code='NEW-1'", w.entity)]); assert.equal(await make('NEW-7', 'COSMETIC'), 'cosmetic'); const old = await rule('COSMETIC'); assert.equal(old.v, 'COSMETIC')
  await t.db.batch([t.db.q("UPDATE sku SET tax_class='cosmetic' WHERE entity=? AND code='NEW-1'", w.entity), t.db.q("UPDATE doc SET state='retired' WHERE id=?", old.id)])
  const x = await t.view(m, 'studio', 'catalogue'); await make('NEW-6', 'cosmetix'); assert.deepEqual(x.taxed, ['Candle', 'Room Spray', 'Soap', 'cosmetic']); assert.deepEqual((await t.view(m, 'studio', 'catalogue')).taxed, x.taxed, 'a mistyped class is not offered for the next product')
})
