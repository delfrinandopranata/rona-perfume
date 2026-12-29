// R010, R013 and R016 on the production code: wording, the release gate and migrations.
import test from 'node:test'
import assert from 'node:assert/strict'
import {files, read} from '../lib/repo.mjs'
import {checkConfig, checkMigration, checkPlan, checkSource, parse} from '../../../platform/tools/gate.ts'

const web = files('platform/web/src').filter(f => /\.tsx?$/.test(f))
const str = String.raw`'((?:[^'\\]|\\.)*)'`, triple = new RegExp(String.raw`(?:^|[\s{,])(?:'([\w. ]+)'|([\w.]+)): \[${str}, ${str}, ${str}\]`, 'g')
const packs = web.filter(f => /(lang|words|copy|refusals)\.ts$/.test(f)), entries = packs.flatMap(f => [...read(f).matchAll(triple)].map(m => ({f, key: m[1] ?? m[2], text: m.slice(3, 6)})))

test('[R010.3] every platform wording has three languages with the same placeholders', () => {
  assert(entries.length > 300, `only ${entries.length} entries were read`)
  const holes = s => [...s.matchAll(/\{\w+\}/g)].map(m => m[0]).sort().join()
  assert.deepEqual(entries.filter(e => e.text.some(t => !t.trim()) || new Set(e.text.map(holes)).size > 1).map(e => `${e.f}: ${e.key}`), [])
})
test('[R010.3] one staff wording key has one meaning', () => {
  // The shop keeps its own list. Staff areas share one, where a later area would overwrite an earlier one.
  const seen = new Map(), clash = []
  for (const e of entries.filter(e => !e.f.includes('/shop/') && !e.f.endsWith('refusals.ts'))) { const was = seen.get(e.key); if (was && was.text.join() !== e.text.join()) clash.push(`${e.key}: ${was.f} and ${e.f}`); seen.set(e.key, e) }
  assert.deepEqual(clash, [])
})
test('[R010.3] every wording key used on a staff screen exists', () => {
  const known = new Set(entries.flatMap(e => [e.key, 'err.' + e.key])), missing = web.filter(f => !f.includes('/shop/')).flatMap(f => [...read(f).replace(/^\s*(\/\*\*|\/\/).*$/gm, '').matchAll(/\bt\('([\w.]+)'[,)]/g)].filter(m => !known.has(m[1])).map(m => `${f}: ${m[1]}`))
  assert.deepEqual(missing, [])
})
test('[R013.1] a paid binding, a trial or an unknown host stops the release', () => {
  const ok = parse(read('platform/wrangler.example.jsonc')); assert.deepEqual(checkConfig(ok), [])
  for (const extra of [{queues: {producers: []}}, {r2_buckets: []}, {kv_namespaces: []}, {durable_objects: {}}, {ai: {}}, {vectorize: []}, {hyperdrive: []}, {browser: {}}, {containers: []}, {workflows: []}, {placement: {mode: 'smart'}}, {usage_model: 'unbound'}, {limits: {cpu_ms: 30000}}, {logpush: true}, {tail_consumers: []}, {dispatch_namespaces: []}, {something_new: true}]) assert(checkConfig({...ok, ...extra}).length > 0, Object.keys(extra)[0])
  assert(checkSource('x.ts', `const u = 'https://api.stripe.com/v1'`).length > 0); assert(checkSource('x.ts', 'await fetch(where)').length > 0)
  const now = Date.parse('2026-12-24T00:00:00Z'); for (const p of [null, {workers_plan: 'paid', checked_at: '2026-12-23'}, {workers_plan: 'trial', checked_at: '2026-12-23'}, {checked_at: '2026-12-23'}, {workers_plan: 'free'}, {workers_plan: 'free', checked_at: '2026-11-01'}]) assert(checkPlan(p, now).length > 0, JSON.stringify(p))
})
test('[R013.1] the release gate accepts the code as it stands', () => {
  assert.deepEqual(files('platform/server').filter(f => f.endsWith('.ts')).flatMap(f => checkSource(f.replace('platform/', ''), read(f))), [])
})
test('[R016.2] migrations only add, and the gate refuses one that removes', () => {
  for (const f of files('platform/migrations').filter(f => f.endsWith('.sql'))) assert.doesNotMatch(read(f).replace(/--.*/g, ''), /\bDROP\s+(TABLE|COLUMN|INDEX)\b|\bRENAME\b|^\s*DELETE\s+FROM\b|\bALTER\s+TABLE\s+\w+\s+(DROP|RENAME)\b/im, f)
  for (const sql of ['DROP TABLE stock', 'alter table orders drop column gift', 'ALTER TABLE orders RENAME TO old', 'ALTER TABLE orders RENAME COLUMN a TO b', 'DROP  TABLE stock', 'DELETE FROM stock']) assert(checkMigration('x', sql).length > 0, `allowed: ${sql}`)
})
