// Independent tests of marketplace packing, labels and returns, against a stand-in seller. Nothing leaves the process.
import { after } from 'node:test'
import { assert, check, cookieFor, http, key, load, race, refused } from '../lib/platform.ts'
import type { Rig, Row } from '../lib/platform.ts'
import { pdf, shop } from '../lib/shop.ts'
import { off } from '../lib/vendor.ts'
import { transports, Timeout } from '../../../platform/server/adapters.ts'
import { dispatch, returned } from '../../../platform/server/jobs.ts'
import { DAY } from '../../../platform/server/core.ts'

type M = 'ID' | 'MY'
after(off)
for (const m of ['ID', 'MY'] as M[]) check('R072.1 R075.1', `${m}: a lost packing answer is checked and not repeated, and the label has one door`, async r => {
  const s = await shop(r, m), other = m === 'ID' ? 'MY' : 'ID'; s.v.lost = true; const two = await race([s.send(), s.send()]); assert.equal(two.won.length, 1); await dispatch(r.env, r.now); r.now += 3600000; await dispatch(r.env, r.now); assert.equal(s.v.arranged, 1); assert.equal((await s.at()).tracking, 'TRK-1')
  const cookie = await cookieFor(r, m, 'warehouse'), ask = (k: string, c = cookie) => http(r, 'POST', '/api/v1/staff/do/shipment.label', { cookie: c, body: { parcel: s.parcel }, headers: { 'idempotency-key': k } })
  const k = key(), a = await ask(k); assert.equal(a.status, 200, a.text); assert.equal(a.json.pdf, pdf); assert.match(a.headers.get('cache-control') ?? '', /no-store/); assert.notEqual((await ask(k)).status, 200); assert.notEqual((await ask(key(), await cookieFor(r, m, 'cashier'))).status, 200); assert.notEqual((await ask(key(), await cookieFor(r, other, 'warehouse'))).status, 200); assert.equal(s.v.labels, 1)
  for (const { name } of await r.db.all("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE '\\_%' ESCAPE '\\' AND name NOT LIKE 'sqlite%'") as Row[]) assert(!JSON.stringify(await r.db.all(`SELECT * FROM "${name}"`)).includes(pdf), name + ' holds the label')
})
check('R072.1', 'a marketplace return changes no stock or money by itself and is opened once', async r => {
  const s = await shop(r, 'ID'), stock = () => r.db.all('SELECT * FROM stock ORDER BY lot,location,bucket'), money = async () => (await r.db.one('SELECT count(*) n FROM journal'))!.n
  await s.send(); await dispatch(r.env, r.now); await r.do('ID', 'warehouse', 'parcel.update', { id: s.parcel, to: 'accepted', evidence: 'Courier' }); const was = [await stock(), await money()]
  s.v.returns = [{ ext: 'R1', order: 'L1', status: 'OPEN', ended: false, goods: true, at: r.now, lines: [{ line: '1', item: 'I2', variation: '', units: 1 }] }, { ext: 'R2', order: 'L1', status: 'OPEN', ended: false, goods: true, at: r.now, lines: [{ line: '1', item: 'I2', variation: '', units: 9 }] }]; for (let i = 0; i < 3; i++) { r.now += 1800000; await returned(r.env, r.now) }
  const list = await r.db.all("SELECT * FROM doc WHERE kind='shopreturn'") as Row[]; assert.equal(list.length, 2); assert.deepEqual([await stock(), await money()], was); const at = (e: string) => list.find(x => JSON.parse(x.data).ext === e)!.id, open = (id: string, m: M = 'ID') => r.do(m, 'care', 'shopreturn.open', { id, reason: 'Synthetic' })
  await refused(open(at('R1'), 'MY')); await refused(open(at('R2'))); const two = await race([open(at('R1')), open(at('R1'))]); assert.equal(two.won.length, 1); assert.equal((await r.db.one('SELECT sum(qty) n FROM rma'))!.n, 1); assert.deepEqual(await stock(), was[0]); await r.balanced();
})
