// R013: a paid binding, a trial or an unclassified third-party call must block release.
import test from 'node:test'
import assert from 'node:assert/strict'
import {files, json, read} from '../lib/repo.mjs'

const configs = files('wrangler*.jsonc', 'wrangler*.json', '*/wrangler*.jsonc', 'platform/*.jsonc')
const strip = s => s.replace(/("(?:\\.|[^"\\])*")|\/\/.*|\/\*[\s\S]*?\*\//g, (_, q) => q ?? '').replace(/,(\s*[}\]])/g, '$1')
// Anything not listed here is unknown, and unknown billing is refused.
const free = new Set(['$schema', 'name', 'main', 'compatibility_date', 'compatibility_flags', 'workers_dev', 'preview_urls', 'assets', 'd1_databases', 'triggers', 'vars', 'observability', 'env', 'rules', 'no_bundle', 'minify', 'upload_source_maps', 'migrations_dir', 'build'])

test('a deployment configuration exists', () => assert(configs.length > 0))

for (const file of configs) test(`${file} uses Free services only`, () => {
  const c = JSON.parse(strip(read(file)))
  for (const scope of [c, ...Object.values(c.env ?? {})]) {
    assert.deepEqual(Object.keys(scope).filter(k => !free.has(k)), [], 'unknown or paid configuration')
    assert((scope.d1_databases ?? []).length <= 10, 'D1 Free allows 10 databases')
    assert((scope.triggers?.crons ?? []).length <= 5, 'Workers Free allows 5 cron triggers')
    if (scope.observability) assert.notEqual(scope.observability.logpush, true)
  }
  assert.notEqual(c.usage_model, 'unbound')
  assert.equal(c.limits?.cpu_ms ?? undefined, undefined, 'a custom CPU limit needs a paid plan')
  const first = c.assets?.run_worker_first
  assert.notEqual(first, true, 'worker-first for every asset spends a request on each static file')
})

test('spending policy is zero and live calls are off', () => {
  const p = json('specs/cloudflare.json')
  assert.equal(p.spend_ceiling_usd, 0)
  assert.equal(p.workers_plan, 'free')
  assert.equal(p.publish_real_orders, false)
  assert.equal(p.outbound_vendor_calls, false)
})

test('production source calls no unclassified host', () => {
  // Official seller API hosts may appear as adapter definitions. Any other host needs a decision first.
  const approved = [/(^|\.)shopeemobile\.com$/, /(^|\.)shopee\.(com|sg|co\.id|com\.my)$/, /(^|\.)lazada\.(com|co\.id|com\.my)$/, /(^|\.)tiktokshop\.com$/, /(^|\.)tiktokglobalshop\.com$/, /(^|\.)tiktok-shops\.com$/, /(^|\.)blibli\.com$/, /(^|\.)tokopedia\.(com|net)$/, /(^|\.)w3\.org$/, /(^|\.)schema\.org$/, /(^|\.)(example|invalid|test|localhost)(\.com)?$/, /^127\.0\.0\.1$/]
  // Decided: the way to a store is a link that the visitor taps. Rona itself loads nothing from there, and it costs nothing. Only this link, only in this file.
  const links = {'platform/web/src/shop/parts.tsx': 'href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.street)}`} target="_blank" rel="noreferrer"'}
  const unknown = new Set()
  for (const f of files('src', 'web', 'app', 'packages', 'platform/server', 'platform/web').filter(f => /\.(m?[jt]sx?|html|css)$/.test(f) && !/\.test\./.test(f))) {
    for (const [, host] of read(f).replace(links[f] ?? '', '').matchAll(/https?:\/\/([A-Za-z0-9.-]+)/g)) if (!approved.some(re => re.test(host))) unknown.add(`${f}: ${host}`)
  }
  assert.deepEqual([...unknown], [])
})

test('server code sends no raw transaction control to D1', () => {
  // D1 rejects BEGIN and COMMIT. The pilot importer is the documented local-only exception.
  const bad = files('src', 'platform/server').filter(f => f !== 'src/channels.mjs' && /\.(m?[jt]s)$/.test(f) && /(?:exec|prepare)\(\s*[`'"]\s*(BEGIN|COMMIT|ROLLBACK|SAVEPOINT)\b/i.test(read(f)))
  assert.deepEqual(bad, [])
})

test('Worker code imports nothing that exists only in Node', () => {
  const bad = files('src', 'platform/server').filter(f => /\.(m?[jt]s)$/.test(f) && /from\s+['"]node:(fs|child_process|sqlite|http|net|os|worker_threads)/.test(read(f)))
  assert.deepEqual(bad, [])
})
