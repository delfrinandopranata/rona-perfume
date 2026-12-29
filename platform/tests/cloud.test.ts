// Publishing from Cloudflare's build machine: one branch only, and the plan test never reaches the live Worker.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { RELEASE, cloud, probeEnv, refuse, release, wranglerEnv } from '../tools/cloud.ts'

test('R013 the build machine publishes the release branch and no other', () => {
  assert.equal(refuse({ WORKERS_CI: '1', WORKERS_CI_BRANCH: RELEASE }), null); assert.equal(refuse({}), null, 'a person publishes what they checked out')
  for (const b of ['master', 'build/platform', 'release/round-27', undefined]) assert.match(refuse({ WORKERS_CI: '1', WORKERS_CI_BRANCH: b })!, /Only release\/live/)
  assert(cloud({ WORKERS_CI: '1' }) && !cloud({ CI: 'true' }))
})
test('R013 the name that the build machine forces never reaches Wrangler', () => {
  const env = wranglerEnv({ PATH: '/bin', CLOUDFLARE_API_TOKEN: 'x', WRANGLER_CI_OVERRIDE_NAME: 'rona' }); assert(!('WRANGLER_CI_OVERRIDE_NAME' in env)); assert.equal(env.PATH, '/bin'); assert.equal(env.CLOUDFLARE_API_TOKEN, 'x'); assert.equal(env.CI, '1')
  const code = readFileSync(import.meta.dirname + '/../tools/deploy.ts', 'utf8'); assert.equal(code.match(/'wrangler'/g)?.length, 1, 'one place calls Wrangler'); assert.match(code, /env = wranglerEnv\(process\.env\)/)
})
test('R013 only the test of the plan leaves out the check that Wrangler deploys to the connected Worker', () => {
  const env = { PATH: '/bin', WRANGLER_CI_MATCH_TAG: 'tag', WRANGLER_CI_OVERRIDE_NAME: 'rona' }; assert.equal(wranglerEnv(env).WRANGLER_CI_MATCH_TAG, 'tag'); const p = probeEnv(env); assert(!('WRANGLER_CI_MATCH_TAG' in p) && !('WRANGLER_CI_OVERRIDE_NAME' in p)); assert.equal(p.PATH, '/bin')
  assert.deepEqual(readFileSync(import.meta.dirname + '/../tools/deploy.ts', 'utf8').match(/.*probeEnv\(process.*/g)?.map(l => l.includes("['deploy', '-c', probe]")), [true])
})
test('R013 a release carries the number of package.json and its revision', () => {
  assert.equal(release('0.2.0', '8053b97'), '0.2.0+8053b97'); assert.equal(release('1.0.0-rc.1', 'local'), '1.0.0-rc.1+local'); for (const bad of ['1.0', 'v1.0.0', '']) assert.throws(() => release(bad, 'abc'), /SemVer/)
  assert.doesNotThrow(() => release(JSON.parse(readFileSync(import.meta.dirname + '/../../package.json', 'utf8')).version, 'abc'))
})
