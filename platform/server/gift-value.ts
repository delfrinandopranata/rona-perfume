// Digital gift value: money received before anything is sold. It is owed to the holder until it is used.
import { DAY, mac, need, sha } from './core.ts'
import type { Db, Env, Row } from './core.ts'
import type { Ctx } from './bus.ts'

/** The account that holds what buyers paid and holders have not used yet. */
export const OWED = 'gift_liability'
const LIVE = "SELECT id,data FROM doc WHERE entity=? AND kind='digital_value' AND state='approved' AND expires>?"
/** The treatment finance wrote and the owner approved. Without one, nothing is sold, used or offered. */
export async function approvedValue(db: Db, entity: string, now: number) {
  const d = await db.one(LIVE + ' ORDER BY updated DESC,id LIMIT 1', entity, now); if (!d) return null
  const x = JSON.parse(d.data); return { id: d.id as string, amounts: [...new Set((x.amounts as Row[]).map(a => a.amount as number))].sort((a, b) => a - b), valid_days: x.valid_days as number }
}
/** What a till needs: the values it may sell, or an empty list when gifts exist but the approval has gone. null means the product does not exist here. */
export async function tillGift(db: Db, entity: string, now: number) { const a = await approvedValue(db, entity, now); return a || await db.one('SELECT 1 FROM gift_value WHERE entity=? LIMIT 1', entity) ? { amounts: a?.amounts ?? [] } : null }
/** Read again inside the batch, so a suspension that lands first wins. */
export async function needApproval(c: Ctx) {
  const a = await approvedValue(c.db, c.entity, c.now); need(a, 'GIFT_NOT_APPROVED'); c.guard('GIFT_NOT_APPROVED', `EXISTS(${LIVE} AND id=?)`, c.entity, c.now, a!.id); return a!
}
/** Worked out from the id each time and never stored. */
export const giftValueCode = async (env: Env, id: string) => (await mac(env, 'gift value', id)).slice(0, 20).toUpperCase()
export const giftHash = (typed: string) => sha(typed.replace(/[^A-Za-z0-9]/g, '').toUpperCase())
export const until = (now: number, days: number) => days ? now + days * DAY : null
const LEFT = '(SELECT COALESCE(sum(e.amount),0) FROM gift_value_entry e WHERE e.gift=g.id)'
export const byCode = async (c: Ctx, code: string) => c.db.must('GIFT_CODE', `SELECT g.*,t.kind paid_by,t.merchant,${LEFT} balance,(SELECT count(*) FROM gift_value_entry e WHERE e.gift=g.id) entries FROM gift_value g JOIN tender t ON t.id=g.tender WHERE g.entity=? AND g.code_hash=?`, c.entity, await giftHash(code))
export const enter = (c: Ctx, gift: string, kind: 'sold' | 'used' | 'returned' | 'cancelled', amount: number, ref: string) => c.add('INSERT INTO gift_value_entry(gift,kind,amount,ref,person,at) VALUES(?,?,?,?,?,?)', gift, kind, amount, ref, c.actor.person, c.now)
export const giftSums = async (db: Db, entity: string, now: number) => (await db.one("SELECT count(DISTINCT g.id) n,COALESCE(sum(CASE WHEN e.kind='sold' THEN e.amount END),0) sold,-COALESCE(sum(CASE WHEN e.kind IN ('used','returned') THEN e.amount END),0) used,-COALESCE(sum(CASE WHEN e.kind='cancelled' THEN e.amount END),0) cancelled,COALESCE(sum(e.amount),0) owed,COALESCE(sum(CASE WHEN g.expires<=? THEN e.amount END),0) ended FROM gift_value g JOIN gift_value_entry e ON e.gift=g.id WHERE g.entity=?", now, entity))!
