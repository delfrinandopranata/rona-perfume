// The trail is never changed, so words about a customer must not get into it, whatever the field is called.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open } from './rig.ts'
import type { Rig } from './rig.ts'
import { define, registry } from '../server/bus.ts'
import { opt, s } from '../server/core.ts'

let t: Rig; before(async () => { t = await open() }); after(async () => { delete registry['trail.try']; delete registry['trail.open']; await t.close() })
const input = { note: opt(s()), reason: opt(s()) }, run = async () => ({})
test('R008 words that a command keeps quiet stay out of every column of the trail', async () => {
  define({ 'trail.try': { roles: ['owner'], input, quiet: ['note', 'reason'], run }, 'trail.open': { roles: ['owner'], input, run } })
  const last = (op: string) => t.db.all('SELECT reason,detail FROM audit WHERE op=?', op)
  for (const m of ['ID', 'MY'] as const) for (const k of ['note', 'reason']) { await t.do(m, 'owner', 'trail.try', { [k]: 'Ayu is ill' }); await t.do(m, 'owner', 'trail.open', { [k]: 'Box torn' }) }
  const hidden = await last('trail.try'), plain = await last('trail.open'); assert.equal(hidden.length, 4); assert.equal(plain.length, 4)
  assert(!JSON.stringify(hidden).includes('Ayu')); assert(hidden.every(x => x.reason === '[redacted]')); assert(plain.every(x => x.reason === 'Box torn'))
})
