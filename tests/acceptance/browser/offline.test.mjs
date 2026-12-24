// R012: no private or changing information may survive in the browser after sign-out and flight mode.
import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {files, read} from '../lib/repo.mjs'

const workers = files('app', 'public', 'web').filter(f => /(^|\/)(sw|service-worker)\.(m?[jt]s)$/.test(f))
test('a service worker exists', () => assert(workers.length > 0))

for (const file of workers.filter(f => /\.m?js$/.test(f))) test(`${file} never stores or answers changing data`, async () => {
  const handlers = {}, stored = []
  const cache = {addAll: async l => { stored.push(...l) }, put: async r => { stored.push(new URL(r.url ?? r, 'https://rona.test').pathname) }, add: async u => { stored.push(u) }, match: async () => undefined}
  const context = {
    self: {addEventListener: (n, f) => { handlers[n] = f }, skipWaiting() {}, clients: {claim() {}}, location: {origin: 'https://rona.test'}},
    location: {origin: 'https://rona.test'}, caches: {open: async () => cache, keys: async () => [], delete: async () => true, match: async () => undefined},
    URL, Response, Request, Promise, console, fetch: async () => new Response('private')
  }
  context.addEventListener = context.self.addEventListener
  vm.runInNewContext(read(file), context)
  const waits = []
  handlers.install?.({waitUntil: p => waits.push(p)}); await Promise.all(waits)
  const before = stored.length
  for (const [method, path] of [['GET', '/api/demo?market=ID'], ['GET', '/api/v1/orders'], ['GET', '/v1/orders/1'], ['GET', '/api/session'], ['POST', '/'], ['GET', '/?order=1']]) {
    let answer
    handlers.fetch?.({request: {method, url: 'https://rona.test' + path, mode: 'cors', headers: new Headers()}, respondWith: p => { answer = p }, waitUntil: p => waits.push(p)})
    if (answer) await answer
    await Promise.all(waits)
    if (path.includes('/v1/') || path.includes('/api/')) assert.equal(answer, undefined, `${method} ${path} was intercepted`)
  }
  assert.equal(stored.length, before, 'a runtime response was cached')
  assert.deepEqual(stored.filter(p => /\/(api|v1)\//.test(p)), [])
})
