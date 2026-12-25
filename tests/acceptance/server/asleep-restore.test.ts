// A real restore into an empty database, from a company that had messages to sleeping devices on.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { blank, open, statements } from '../../../platform/tests/rig.ts'
import { carry, later, reconcile, restore, schemaFiles, take } from '../../../platform/tools/recovery.ts'
test('[R120.1 R005.1] a full restore starts with messages off, with no key and no device', async () => {
  const t = await open(), target = await blank()
  try {
    (t.env as any).ORIGIN = 'https://rona.test'; await t.do('ID', 'owner', 'push.allow', { on: true, reason: 'Night orders' }); await t.do('ID', 'warehouse', 'push.join', { address: 'https://fcm.googleapis.com/fcm/send/one' })
    const copy = await take(t.env.DB, t.now); await restore(target.env.DB, copy, schemaFiles().flatMap(statements)); assert.deepEqual(await reconcile(target.env.DB, copy.totals), [])
    await carry(target.env.DB, await later(t.env.DB, copy))
    for (const s of ["setting WHERE key='push'", 'push_key', 'push_device']) assert.equal((await target.env.DB.prepare(`SELECT count(*) n FROM ${s}`).first<any>()).n, 0, s)
    // The source itself keeps what it had.
    assert.equal((await t.db.one("SELECT value FROM setting WHERE key='push'"))!.value, '1'); assert.equal((await t.db.one('SELECT count(*) n FROM push_device'))!.n, 1)
  } finally { await t.close(); await target.close() }
})
