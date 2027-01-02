// A text that is refused because it is too short comes back with the length it needs, so the person is not left guessing.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { id, list, obj, opt, s } from '../server/core.ts'

const said = (check: any, v: unknown) => { try { check(v, ''); return null } catch (e: any) { assert.equal(e.code, 'INPUT'); return e.detail } }
test('a text that is too short names the length it needs', () => {
  const form = obj({ reference: s(80, 4), note: opt(s(200, 10)), rows: opt(list(obj({ code: s(8, 3) }))) })
  assert.deepEqual(said(form, { reference: 'A1' }), { field: 'reference', least: 4 }); assert.deepEqual(said(form, { reference: '  A1  ' }), { field: 'reference', least: 4 }, 'blanks at the ends do not count')
  assert.deepEqual(said(form, { reference: 'A123', note: 'short' }), { field: 'note', least: 10 }); assert.deepEqual(said(form, { reference: 'A123', rows: [{ code: 'abc' }, { code: 'x' }] }), { field: 'rows.1.code', least: 3 })
  assert.equal(said(form, { reference: 'A123' }), null)
})
test('a code with a space or another sign says that the signs are the matter', () => {
  const form = obj({ code: id }); for (const v of ['S 01', ' S01', 'É01', '-S01']) assert.deepEqual(said(form, { code: v }), { field: 'code', signs: true }, v)
  for (const v of ['', undefined, 5, 'x'.repeat(81)]) assert.deepEqual(said(form, { code: v }), { field: 'code' }); assert.equal(said(form, { code: 'S-01_a.b:c' }), null)
})
test('an empty text, a wrong kind and one that is too long say only which field it is', () => {
  for (const v of ['', '   ', 7, null, 'x'.repeat(81), 'ABCD\u0000']) assert.deepEqual(said(obj({ reference: s(80, 4) }), { reference: v }), { field: 'reference' }, JSON.stringify(v))
  assert.deepEqual(said(obj({ name: s() }), { name: ' ' }), { field: 'name' })
})
