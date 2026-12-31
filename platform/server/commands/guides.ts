// How the team does a job, step by step. An owner or manager writes it, and everybody who works there reads it.
import { id, int, need, newId, opt, s } from '../core.ts'
import { define, roles } from '../bus.ts'
import type { Ctx } from '../bus.ts'
import { leads } from './chores.ts'

/** One step a line. Empty lines between them mean nothing. */
const tidy = (steps: string) => steps.split('\n').map(l => l.trim()).filter(Boolean).join('\n')
/** A guide for everybody belongs to those who lead the whole company. */
const mine = (c: Ctx, location: string | null | undefined) => { if (location) c.at(location, ...leads); else need(c.wide(...leads), 'LOCATION', 403) }
const find = async (c: Ctx, n: string) => { const x = await c.db.must('GUIDE_GONE', 'SELECT location FROM guide WHERE id=? AND entity=?', n, c.entity); mine(c, x.location); c.object = n; return x }

define({
  'guide.add': { roles: leads, input: { location: opt(id), title: s(80), steps: s(3000) }, place: i => i.location, async run(c, i) {
    const n = newId('gu'); mine(c, i.location); if (i.location) need((await c.location(i.location)).state === 'active', 'LOCATION')
    c.guard('GUIDE_MANY', '(SELECT count(*) FROM guide INDEXED BY guide_place WHERE entity=? AND location IS ?)<100', c.entity, i.location ?? null)
    c.object = n; c.add('INSERT INTO guide(id,entity,location,title,steps,staff,at) VALUES(?,?,?,?,?,?,?)', n, c.entity, i.location ?? null, i.title, tidy(i.steps), c.actor.staff, c.now); return { id: n }
  } },
  /** `rev` is the version the writer had open, so two people can't write over each other unseen. */
  'guide.edit': { roles: leads, input: { id, rev: int(1), title: s(80), steps: s(3000) }, async run(c, i) {
    await find(c, i.id); c.guard('GUIDE_CHANGED', 'EXISTS(SELECT 1 FROM guide WHERE id=? AND rev=?)', i.id, i.rev)
    c.add('UPDATE guide SET title=?,steps=?,rev=rev+1,staff=?,at=? WHERE id=?', i.title, tidy(i.steps), c.actor.staff, c.now, i.id)
  } },
  'guide.drop': { roles: leads, input: { id }, async run(c, i) { await find(c, i.id); c.guard('GUIDE_GONE', 'EXISTS(SELECT 1 FROM guide WHERE id=?)', i.id).add('DELETE FROM guide_known WHERE guide=?', i.id).add('DELETE FROM guide WHERE id=?', i.id) } },
  /** Everybody says it for themselves, about the version they had open. A later change asks them to look again. */
  'guide.know': { roles, input: { id, rev: int(1) }, async run(c, i) {
    const x = await c.db.must('GUIDE_GONE', 'SELECT location FROM guide WHERE id=? AND entity=?', i.id, c.entity); if (x.location) c.at(x.location, ...roles); c.object = i.id
    c.guard('GUIDE_CHANGED', 'EXISTS(SELECT 1 FROM guide WHERE id=? AND rev=?)', i.id, i.rev).add('INSERT INTO guide_known(guide,staff,rev,at) VALUES(?,?,?,?) ON CONFLICT(guide,staff) DO UPDATE SET rev=excluded.rev,at=excluded.at', i.id, c.actor.staff, i.rev, c.now)
  } }
})
