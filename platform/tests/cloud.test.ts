// Publishing from Cloudflare's build machine: one branch only, and the plan test never reaches the live Worker.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { RELEASE, cloud, refuse, wranglerEnv } from '../tools/cloud.ts'

test('R013 the build machine publishes the release branch and no other', () => {
  assert.equal(refuse({ WORKERS_CI: '1', WORKERS_CI_BRANCH: RELEASE }), null); assert.equal(refuse({}), null, 'a person publishes what they checked out')
  for (const b of ['master', 'build/platform', 'release/round-27', undefined]) assert.match(refuse({ WORKERS_CI: '1', WORKERS_CI_BRANCH: b })!, /Only release\/live/)
  assert(cloud({ WORKERS_CI: '1' }) && !cloud({ CI: 'true' }))
})
test('R013 the name that the build machine forces never reaches Wrangler', () => {
  const env = wranglerEnv({ PATH: '/bin', CLOUDFLARE_API_TOKEN: 'x', WRANGLER_CI_OVERRIDE_NAME: 'rona' }); assert(!('WRANGLER_CI_OVERRIDE_NAME' in env)); assert.equal(env.PATH, '/bin'); assert.equal(env.CLOUDFLARE_API_TOKEN, 'x'); assert.equal(env.CI, '1')
  const code = readFileSync(import.meta.dirname + '/../tools/deploy.ts', 'utf8'); assert.equal(code.match(/'wrangler'/g)?.length, 1, 'one place calls Wrangler'); assert.match(code, /env: wranglerEnv\(process\.env\)/)
})
