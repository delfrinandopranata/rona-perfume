import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import test from 'node:test'
import { kinds } from '../server/kinds.ts'

const src = import.meta.dirname + '/../web/src/', read = (p: string) => readFileSync(src + p, 'utf8')
// Loaded by address, so the server's type check does not pull in browser code.
const pack = async (area: string) => (await import(`../web/src/staff/${area}/lang.ts`)).words as Record<string, [string, string, string]>
const core = await pack('core'), packs = { parts: await pack('parts'), products: await pack('products'), stock: await pack('stock'), store: await pack('store'), service: await pack('service') }, base = [...read('words.ts').matchAll(/(?:'([^']+)'|\b(\w+)): \[/g)].map(m => m[1] ?? m[2])
// Words are shared by every staff area, so a screen may use one that another area defines.
const shared = Object.keys((await import(src + 'staff/refusals.ts')).refusals); for (const a of readdirSync(src + 'staff')) if (existsSync(`${src}staff/${a}/lang.ts`)) shared.push(...Object.keys(await pack(a)))
const known = new Set([...base, ...shared, ...Object.keys(core), ...Object.values(packs).flatMap(p => Object.keys(p))])
const files = Object.keys(packs).flatMap(a => readdirSync(`${src}staff/${a}`).filter(f => /\.tsx?$/.test(f) && f !== 'lang.ts').map(f => [`${a}/${f}`, read(`staff/${a}/${f}`)] as const))

test('every word has three languages with the same blanks, and one meaning', () => {
  const seen = new Set([...base, ...Object.keys(core)])
  for (const [area, pack] of Object.entries(packs)) for (const [key, w] of Object.entries(pack)) {
    assert.ok(!seen.has(key), `${area}: ${key} is defined twice`); seen.add(key)
    assert.equal(w.length, 3, key); const blanks = w.map(x => (x.match(/\{\w+\}/g) ?? []).sort().join())
    assert.ok(w.every(x => x.trim()) && blanks.every(b => b === blanks[0]), `${key}: ${blanks.join(' | ')}`)
  }
})
test('every word a screen asks for exists', () => {
  const missing = new Set<string>()
  for (const [file, text] of files) {
    // Any quoted key with a known first part counts, wherever it stands in the expression.
    const heads = new Set([...known].filter(k => k.includes('.')).map(k => k.split('.')[0]))
    for (const [, key] of text.matchAll(/'([a-z]+(?:\.[A-Za-z_]+)+)'/g)) if (heads.has(key.split('.')[0]) && !known.has(key) && !/^(dossier|recall|visit)\./.test(key) && !new RegExp(`(op=|run\\(|includes\\()["'{]*${key.replaceAll('.', '\\.')}`).test(text)) missing.add(`${file}: ${key}`)
    for (const [, key] of text.matchAll(/\bt\('([\w.]+)'[,)]/g)) if (!known.has(key)) missing.add(`${file}: ${key}`)
    for (const [, prefix] of text.matchAll(/\bt\('([\w.]+\.)' \+/g)) if (![...known].some(k => k.startsWith(prefix))) missing.add(`${file}: ${prefix}*`)
  }
  assert.deepEqual([...missing], [])
})
test('every field and choice in the records these screens show has a word', () => {
  const missing = new Set<string>(), mine = ['dossier.ID', 'dossier.MY', 'claim', 'media', 'supplier', 'authenticity', 'brief', 'spec', 'bom', 'lotfile', 'tax', 'promotion', 'lane', 'adverse', 'refill', 'refill_job', 'personal']
  for (const kind of mine) { if (!known.has('kind.' + kind)) missing.add('kind.' + kind); for (const field of Object.keys(kinds[kind].fields)) if (!known.has('f.' + field)) missing.add('f.' + field) }
  for (const [, text] of files) for (const m of text.matchAll(/\b([a-z]\w*): (?:text|whole|one|ref|list|dayOf|timeOf)\(/g)) if (!known.has('f.' + m[1])) missing.add('f.' + m[1])
  for (const [, text] of files) for (const m of text.matchAll(/(\w+): one\(\[([^\]]+)\]/g)) for (const v of m[2].matchAll(/'([^']+)'/g)) if (!known.has(`v.${m[1]}.${v[1]}`)) missing.add(`v.${m[1]}.${v[1]}`)
  assert.deepEqual([...missing], [])
})
test('states the database allows have words', () => {
  const sql = ['0001_core', '0002_commerce', '0003_channels_books'].map(f => readFileSync(`${import.meta.dirname}/../migrations/${f}.sql`, 'utf8')).join('\n')
  const states = (table: string, column = 'state') => { const body = sql.slice(sql.indexOf(`CREATE TABLE ${table}(`)), m = new RegExp(`\\b${column} TEXT NOT NULL CHECK\\(${column} IN \\(([^)]+)\\)`).exec(body); assert.ok(m, table); return [...m[1].matchAll(/'([^']+)'/g)].map(x => x[1]) }
  const want = [...states('parcel').map(s => 'parcel.' + s), ...states('rma').map(s => 'rma.' + s), ...states('shift').map(s => 'shift.' + s), ...states('booking').map(s => 'visit.' + s), ...states('recall_item').map(s => 'rcl.s.' + s), ...states('hold').map(s => 'hold.' + s), ...states('lot').map(s => 'state.' + s), ...states('orders').map(s => 'state.' + s), ...states('orders', 'pay').map(s => 'state.' + s), ...states('orders', 'fulfil').map(s => 'fulfil.' + s)]
  assert.deepEqual(want.filter(k => !known.has(k)), [])
})
