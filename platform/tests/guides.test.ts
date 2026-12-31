// How the team does a job, step by step.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { open, refuses } from './rig.ts'
import { staff } from '../tools/seed.ts'
import type { Rig } from './rig.ts'
import type { Row } from '../server/core.ts'

let t: Rig
before(async () => { t = await open() }); after(async () => { await t.close() })
const titles = async (m: 'ID' | 'MY', who: string, q = '') => ((await t.view(m, who, 'guides', { q })).items as Row[]).map(g => g.title)
for (const m of ['ID', 'MY'] as const) test(`${m}: a lead writes how a job is done and the people there read it`, async () => {
  const w = t.w[m], o = m === 'ID' ? 'MY' : 'ID', add = (title: string, steps: string, who = 'owner', location?: string) => t.do(m, who, 'guide.add', { title, steps, ...(location ? { location } : {}) })
  const wrap = await add('Wrap a gift', '  Fold the paper \n\n\nTie the RIBBON\n'), close = await add('close the store', 'Lock', 'manager', w.store)
  assert.deepEqual(await titles(m, 'cashier'), ['close the store', 'Wrap a gift']); assert.deepEqual(await titles(m, 'finance'), await titles(m, 'owner')); assert.deepEqual(await titles(m, 'cashier', 'ribbon fold'), ['Wrap a gift']); assert.deepEqual(await titles(m, 'cashier', 'ribbon lock'), [])
  let g = await t.view(m, 'cashier', 'guide', { id: wrap.id }); assert.deepEqual([g.steps, g.store, g.mine, g.rev], ['Fold the paper\nTie the RIBBON', null, false, 1]); assert.equal((await t.view(m, 'owner', 'guides')).items.find((x: Row) => x.id === wrap.id).n, 2)
  // Two people who had the same version open: the second one hears about it and nothing is lost.
  const edit = (rev: number, steps: string, who = 'owner', id = wrap.id) => t.do(m, who, 'guide.edit', { id, rev, title: 'Wrap a gift', steps }); await edit(1, 'Fold'); await refuses(edit(1, 'Other'), 'GUIDE_CHANGED'); g = await t.view(m, 'owner', 'guide', { id: wrap.id }); assert.deepEqual([g.steps, g.rev, g.mine], ['Fold', 2, true]); await edit(2, 'Fold twice')
  for (const bad of [' ', '\n \n', 'x'.repeat(3001)]) await refuses(add('x', bad), 'INPUT'); await refuses(add('x', 'x', 'cashier', w.store), 'FORBIDDEN'); await refuses(add('x', 'x', 'owner', t.w[o].store), 'LOCATION')
  await refuses(t.view(o, 'owner', 'guide', { id: wrap.id }), 'GUIDE_GONE'); await refuses(t.do(o, 'owner', 'guide.drop', { id: wrap.id }), 'GUIDE_GONE')
  await t.do(m, 'manager', 'guide.drop', { id: close.id }); await refuses(t.do(m, 'manager', 'guide.drop', { id: close.id }), 'GUIDE_GONE'); await refuses(t.view(m, 'owner', 'guide', { id: close.id }), 'GUIDE_GONE'); assert.deepEqual(await titles(m, 'owner'), ['Wrap a gift'])
  for (let n = 1; n < 100; n++) await add('Many ' + n, 'x'); await refuses(add('One more', 'x'), 'GUIDE_MANY'); await add('In the store', 'x', 'owner', w.store)
})
test('a lead of one store writes for that store only, and others do not see it', async () => {
  const w = t.w.ID; w.who.far = await staff(t.env, w.entity, 'id.far', [['manager', w.second!]], t.now); w.who.helper = await staff(t.env, w.entity, 'id.helper', [['cashier', w.second!]], t.now)
  const all = (await t.view('ID', 'owner', 'guides', { q: 'wrap' })).items[0].id, here = await t.do('ID', 'far', 'guide.add', { location: w.second, title: 'Only here', steps: 'x' }), home = (await t.view('ID', 'owner', 'guides', { q: 'in the store' })).items[0].id
  const x = await t.view('ID', 'far', 'guides'); assert.equal(x.everyone, false); assert.deepEqual(x.places.map((l: Row) => l.id), [w.second]); assert((await titles('ID', 'helper')).includes('Only here')); assert.equal((await titles('ID', 'cashier')).includes('Only here'), false)
  await refuses(t.do('ID', 'far', 'guide.add', { title: 'x', steps: 'x' }), 'LOCATION'); await refuses(t.do('ID', 'far', 'guide.add', { location: w.store, title: 'x', steps: 'x' }), 'LOCATION'); assert.equal((await t.view('ID', 'far', 'guide', { id: all })).mine, false); assert.equal((await t.view('ID', 'far', 'guide', { id: here.id })).mine, true)
  await refuses(t.do('ID', 'far', 'guide.drop', { id: all }), 'LOCATION'); await refuses(t.do('ID', 'far', 'guide.edit', { id: home, rev: 1, title: 'x', steps: 'x' }), 'LOCATION'); await refuses(t.view('ID', 'far', 'guide', { id: home }), 'LOCATION'); await refuses(t.view('ID', 'cashier', 'guide', { id: here.id }), 'LOCATION')
})
test('a checklist task points to its guide, and stands alone once the guide is gone', async () => {
  const w = t.w.ID, o = t.w.MY, make = (who: string, m: 'ID' | 'MY', location?: string) => t.do(m, who, 'guide.add', { title: 'How ' + m, steps: 'x', ...(location ? { location } : {}) }), list = async (who = 'cashier') => await t.view('ID', who, 'chores', { at: w.store }), task = async (id: string) => ((await list()).items as Row[]).find(h => h.id === id)!
  await t.db.batch([t.db.q('DELETE FROM guide')]); const here = await make('owner', 'ID', w.store), away = await make('owner', 'ID', w.second), other = await make('owner', 'MY'), all = await make('owner', 'ID')
  const a = await t.do('ID', 'manager', 'chore.add', { location: w.store, part: 'open', task: 'Wrap', guide: here.id }), b = await t.do('ID', 'manager', 'chore.add', { location: w.store, part: 'open', task: 'Sweep' }), set = (guide?: string, who = 'manager') => t.do('ID', who, 'chore.guide', { id: b.id, ...(guide ? { guide } : {}) })
  assert.equal((await task(a.id)).guide, here.id); assert.equal((await task(b.id)).guide, null); await set(all.id); assert.equal((await task(b.id)).guide, all.id); await set(); assert.equal((await task(b.id)).guide, null)
  for (const bad of [away.id, other.id, 'gu_none']) { await refuses(set(bad), 'GUIDE_GONE'); await refuses(t.do('ID', 'manager', 'chore.add', { location: w.store, part: 'open', task: 'x', guide: bad }), 'GUIDE_GONE') } await refuses(set(all.id, 'cashier'), 'FORBIDDEN'); await refuses(t.do('MY', 'owner', 'chore.guide', { id: b.id }), 'CHORE_GONE'); assert(o.store)
  assert.deepEqual(((await list('manager')).guides as Row[]).map(g => g.id).sort(), [all.id, here.id].sort()); assert.deepEqual((await list()).guides, [])
  await t.do('ID', 'manager', 'guide.drop', { id: here.id }); assert.equal((await task(a.id)).guide, null); await t.do('ID', 'manager', 'chore.drop', { id: b.id }); await refuses(set(all.id), 'CHORE_GONE')
})
test('people say which guides they know, a change asks them again, and a lead sees who can do it', async () => {
  const w = t.w.ID, know = (who: string, id: string, rev = 1, m: 'ID' | 'MY' = 'ID') => t.do(m, who, 'guide.know', { id, rev }), see = (who: string, id: string) => t.view('ID', who, 'guide', { id }), name = async (who: string) => (await t.db.one('SELECT name FROM staff WHERE entity=? AND handle=?', w.entity, 'id.' + who))!.name as string, mark = async (who: string, id: string) => ((await t.view('ID', who, 'guides')).items as Row[]).find(g => g.id === id)!.known, state = (x: Row, who: string) => (x.people as Row[]).find(p => p.name === who)?.known
  await t.db.batch([t.db.q('DELETE FROM guide'), t.db.q('DELETE FROM guide_known')]); const [cashier, finance, far, helper, manager] = await Promise.all(['cashier', 'finance', 'far', 'helper', 'manager'].map(name)) as [string, string, string, string, string]
  const all = (await t.do('ID', 'owner', 'guide.add', { title: 'Everybody', steps: 'x' })).id, here = (await t.do('ID', 'manager', 'guide.add', { location: w.store, title: 'Here', steps: 'x' })).id, away = (await t.do('ID', 'far', 'guide.add', { location: w.second, title: 'Away', steps: 'x' })).id
  assert.equal((await see('cashier', all)).known, null); assert.equal(await mark('cashier', all), null); await know('cashier', all); await know('finance', all); await know('cashier', here); assert.deepEqual((await see('cashier', all)).known, { now: true, at: t.now }); assert.equal(await mark('cashier', all), 'now'); assert.equal(await mark('manager', all), null)
  // Who sees whom: the owner everybody, the lead of a store the people of that store, everybody else nobody.
  let x = await see('owner', all); assert.deepEqual([state(x, cashier), state(x, finance), state(x, helper)], ['now', 'now', 'no']); x = await see('manager', all); assert.deepEqual([state(x, cashier), state(x, finance), state(x, helper), state(x, manager)], ['now', undefined, undefined, undefined]); x = await see('far', all); assert.deepEqual([state(x, cashier), state(x, helper), state(x, far)], [undefined, 'no', undefined])
  x = await see('owner', here); assert.deepEqual([state(x, cashier), state(x, manager), state(x, helper), state(x, finance)], ['now', 'no', undefined, undefined]); for (const who of ['cashier', 'finance']) assert.deepEqual((await see(who, all)).people, [])
  // After a change the old word no longer counts, and only the version in view can be confirmed.
  await t.do('ID', 'owner', 'guide.edit', { id: all, rev: 1, title: 'Everybody', steps: 'y' }); assert.equal((await see('cashier', all)).known.now, false); assert.equal(await mark('cashier', all), 'old'); assert.equal(state(await see('owner', all), cashier), 'old'); await refuses(know('cashier', all, 1), 'GUIDE_CHANGED'); await know('cashier', all, 2); assert.equal(state(await see('owner', all), cashier), 'now')
  await refuses(know('cashier', away), 'LOCATION'); await refuses(know('owner', all, 2, 'MY'), 'GUIDE_GONE'); await refuses(know('cashier', 'gu_none'), 'GUIDE_GONE')
  await t.db.batch([t.db.q("UPDATE staff SET state='suspended' WHERE entity=? AND handle='id.helper'", w.entity)]); assert.equal(state(await see('owner', all), helper), undefined)
  await t.do('ID', 'owner', 'guide.drop', { id: all }); assert.equal(await t.db.one('SELECT 1 FROM guide_known WHERE guide=?', all), null); assert(await t.db.one('SELECT 1 FROM guide_known WHERE guide=?', here))
})
test('a lead sees what the people of the store can do and what depends on one person', async () => {
  const w = t.w.ID, see = async (who = 'manager', at?: string) => t.view('ID', who, 'skills', at ? { at } : {}), id = async (who: string) => (await t.db.one('SELECT id FROM staff WHERE entity=? AND handle=?', w.entity, 'id.' + who))!.id as string, know = (who: string, guide: string, rev = 1) => t.do('ID', who, 'guide.know', { id: guide, rev })
  await t.db.batch([t.db.q('DELETE FROM guide'), t.db.q('DELETE FROM guide_known')]); assert.deepEqual((await see()).guides, [])
  const add = async (title: string, location?: string) => (await t.do('ID', 'owner', 'guide.add', { title, steps: 'x', ...(location ? { location } : {}) })).id as string, all = await add('All'), here = await add('Here', w.store), away = await add('Away', w.second); await t.do('MY', 'owner', 'guide.add', { title: 'Other', steps: 'x' })
  const cashier = await id('cashier'), adviser = await id('adviser'), person = (x: Row, who: string) => (x.people as Row[]).find(p => p.id === who), guide = (x: Row, of: string) => (x.guides as Row[]).find(g => g.id === of)!
  await know('cashier', all); await know('adviser', all); await know('cashier', here); await know('finance', all); let x = await see()
  assert.deepEqual((x.guides as Row[]).map(g => g.id), [all, here]); assert.deepEqual([guide(x, all).n, guide(x, all).only], [2, null], 'finance works in no store'); assert.equal(guide(x, here).n, 1); assert.equal(guide(x, here).only, person(x, cashier)!.name); assert.deepEqual([person(x, cashier)!.now, person(x, cashier)!.no], [[all, here], []]); assert.deepEqual([person(x, adviser)!.now, person(x, adviser)!.no], [[all], [here]]); assert.equal(person(x, await id('finance')), undefined)
  await t.do('ID', 'owner', 'guide.edit', { id: all, rev: 1, title: 'All', steps: 'y' }); await know('adviser', all, 2); x = await see(); assert.deepEqual([person(x, cashier)!.old, person(x, cashier)!.now], [[all], [here]]); assert.deepEqual([guide(x, all).n, guide(x, all).only], [1, person(x, adviser)!.name])
  x = await see('owner', w.second); assert.deepEqual((x.guides as Row[]).map(g => g.id), [all, away]); assert.equal(person(x, cashier), undefined); assert.equal(guide(x, away).n, 0)
  await refuses(see('manager', w.second), 'LOCATION'); await refuses(see('owner', t.w.MY.store), 'LOCATION'); await refuses(see('cashier'), 'FORBIDDEN'); await refuses(see('finance'), 'FORBIDDEN')
})
