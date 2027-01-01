// A product list keeps the tax class that it names, spelled as the tax rules spell it, and says which classes no rule covers.
import { afterEach, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { open } from './rig.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'

let t: Rig; beforeEach(async () => { t = await open() }); afterEach(async () => { await t.close() })
type M = 'ID' | 'MY'
const row = (key: string, more: Row = {}) => ({ key, house: 'Rona', name: 'Sheet ' + key, kind: 'bottle', ml: 30, price: 5000, family: 'fresh', concentration: 'Eau de Parfum', intensity: 2, ...more })
const sheet = async (m: M, rows: Row[]) => (await t.do(m, 'buyer', 'onboard.stage', { kind: 'product', rows })).id as string
const left = async (m: M, id: string) => (await t.view(m, 'buyer', 'onboarding', { batch: id })).left
const make = (m: M, id: string, rows: number) => t.dual(m, 'buyer', 'finance', 'onboard.apply', { id, rows, worth: 0 })
const classes = async (m: M, codes: string[]) => { const all = await t.db.all('SELECT code,tax_class FROM sku WHERE entity=?', t.w[m].entity); return codes.map(c => all.find(x => x.code === c)?.tax_class) }

for (const m of ['ID', 'MY'] as const) test(`R117 R043 ${m}: a product from a list gets the tax class of its row`, async () => {
  const id = await sheet(m, [row('T1', { tax_class: 'Candle' }), row('T2', { tax_class: ' candle  ' }), row('T3', { tax_class: 'COSMETIC' }), row('T4'), row('T5', { tax_class: 'room  spray' }), row('T6', { tax_class: 'x'.repeat(41) })])
  assert.deepEqual((await left(m, id)).taxes, [{ name: 'Candle', n: 2, ok: false }, { name: 'cosmetic', n: 2, ok: true }, { name: 'room spray', n: 1, ok: false }], 'seen before anything is made'); assert.deepEqual(await classes(m, ['T1']), [undefined])
  await make(m, id, 5); assert.deepEqual(await classes(m, ['T1', 'T2', 'T3', 'T4', 'T5', 'T6']), ['Candle', 'Candle', 'cosmetic', 'cosmetic', 'room spray', undefined])
  assert.deepEqual((await t.view(m, 'owner', 'setup')).steps.find((x: Row) => x.id === 'tax').classes, ['Candle', 'room spray'], 'finance is told at once')
  // A later list takes the word that is in use.
  const more = await sheet(m, [row('T7', { tax_class: 'ROOM SPRAY' })]); await make(m, more, 1); assert.deepEqual(await classes(m, ['T7']), ['room spray'])
})
for (const m of ['ID', 'MY'] as const) test(`R117 R043 ${m}: a list without the column takes the spelling of the rule`, async () => {
  await t.db.batch([t.db.q("UPDATE doc SET data=json_set(data,'$.tax_class','Cosmetic') WHERE entity=? AND kind='tax'", t.w[m].entity), t.db.q("UPDATE sku SET tax_class='Cosmetic' WHERE entity=?", t.w[m].entity)])
  const id = await sheet(m, [row('T1')]); await make(m, id, 1); assert.deepEqual(await classes(m, ['T1']), ['Cosmetic']); assert.deepEqual((await t.view(m, 'owner', 'setup')).steps.find((x: Row) => x.id === 'tax').classes, [])
})
test('R117 a list of 200 products with 200 tax classes stays inside the free limit on database calls', async () => {
  const id = await sheet('ID', Array.from({ length: 200 }, (_, i) => row('B' + i, { tax_class: 'class ' + i }))); await make('ID', id, 200); assert.deepEqual(await classes('ID', ['B0', 'B199']), ['class 0', 'class 199'])
})
