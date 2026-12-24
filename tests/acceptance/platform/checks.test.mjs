import test from 'node:test'
import assert from 'node:assert/strict'
import {checks} from '../checks.mjs'
import {json} from '../lib/repo.mjs'

test('every requirement has at least one independent check', () => {
  assert.deepEqual(Object.keys(checks).sort(), json('specs/requirements.json').map(r => r.id).sort())
  assert(Object.values(checks).every(list => list.length))
})
