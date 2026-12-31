import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import test from 'node:test'
import { registry } from '../server/bus.ts'
import '../server/index.ts'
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
test('whatever a command or a record takes can be told in words, in the audit trail and to the person who approves', () => {
  // These choices keep their words with the screen they come from.
  assert.ok(Object.keys(registry).length > 90); const missing = new Set<string>(), at: Record<string, string[]> = { key: ['st.'], ops: ['ch.may.'], as: ['bu.'], from: ['bucket.'], to: ['bucket.', 'state.'], state: ['state.'] }
  const walk = (k: string, s: any) => {
    if (s?.t === 'one' && !['route', 'channel', 'channels', 'slice'].includes(k)) for (const v of s.of) if (typeof v === 'string' && !['v.' + k + '.', ...at[k] ?? []].some(p => known.has(p + v))) missing.add(`v.${k}.${v}`)
    if (s?.t === 'list') walk(k, s.of); if (s?.t === 'obj') for (const [a, b] of Object.entries(s.of)) field(a, b)
  }
  const field = (k: string, s: any) => { if (!known.has('f.' + k)) missing.add('f.' + k); walk(k, s) }
  for (const c of [...Object.values(registry).map(x => x.input), ...Object.values(kinds).map(x => x.fields)]) for (const [k, check] of Object.entries(c)) field(k, check.shape)
  assert.deepEqual([...missing], [])
})
test('whoever is refused reads why, never a code', () => {
  // A person never meets these: a broken request, a setting only the installer sees, a race inside a scheduled job, or the name of a quota mode. Fields and missing records share a sentence of their own.
  const inside = new Set(['INPUT', 'JSON', 'METHOD', 'ORIGIN', 'CONTENT_TYPE', 'IDEMPOTENCY_KEY', 'APP_KEY_MISSING', 'SEAL', 'REFERENCE', 'LEASE', 'TABLE', 'UNKNOWN_COMMAND', 'UNKNOWN_VIEW', 'PRESERVE', 'BLOCK']), missing = new Set<string>(), root = import.meta.dirname + '/../server/'
  for (const f of readdirSync(root, { recursive: true }).map(String).filter(f => f.endsWith('.ts') && !['public.ts', 'coming.ts', 'sent.ts', 'writeback.ts'].includes(f) && f !== 'usage.ts')) for (const l of readFileSync(root + f, 'utf8').split('\n')) for (const m of l.matchAll(/(new Fail\(|guard\(|, )'([A-Z][A-Z_0-9]{2,})'(?:, (\d+))?/g)) {
    if (m[1] === ', ' && !/need\((?:(?!; ).)*$/.test(l.slice(0, m.index))) continue
    if (m[3] !== '404' && !inside.has(m[2]) && !known.has('err.' + m[2])) missing.add(`${f}: ${m[2]}`)
  }
  assert.deepEqual([...missing], [])
})
