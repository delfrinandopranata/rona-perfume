// Digital gift value at the till: sell, check and take back.
import { id, int, need, newId, opt, s, sha } from '../core.ts'
import { define } from '../bus.ts'
import { post } from '../books.ts'
import { OWED, approvedValue, byCode, enter, giftValueCode, needApproval, until } from '../gift-value.ts'
import { account, inDrawer, kindsOfTender, openShift, shiftGuard, tender } from './sales.ts'

define({
  'gift_value.sell': {
    roles: ['cashier', 'manager'], input: { shift: id, amount: int(1), kind: kindsOfTender, reference: opt(s(80, 4)) },
    async run(c, i) {
      const a = await needApproval(c), sh = await openShift(c, i.shift); shiftGuard(c, i.shift); need(a.amounts.includes(i.amount), 'GIFT_AMOUNT', 400)
      const g = newId('gv'), t = await tender(c, {}, i, 'confirmed', await c.day(sh.location), sh.id, 'gift value', OWED), expires = until(c.now, a.valid_days)
      c.add('INSERT INTO gift_value(id,entity,approval,tender,location,shift,currency,value,code_hash,expires,at) VALUES(?,?,?,?,?,?,?,?,?,?,?)', g, c.entity, a.id, t, sh.location, sh.id, c.actor.currency, i.amount, await sha(await giftValueCode(c.env, g)), expires, c.now)
      enter(c, g, 'sold', i.amount, t); return { id: g, value: i.amount, expires }
    }
  },
  // The code travels in the request body and is left out of the trail.
  'gift_value.check': {
    roles: ['cashier', 'manager'], input: { code: s(40, 8) },
    async run(c, i) { const g = await byCode(c, i.code); c.object = g.id; return { id: g.id, value: g.value, balance: g.balance, expires: g.expires, paid_by: g.paid_by, usable: g.balance > 0 && (!g.expires || g.expires > c.now) && !!(await approvedValue(c.db, c.entity, c.now)), unused: g.balance === g.value } }
  },
  // Money goes back the way it came, only while the whole value is there: nothing was bought with it, or all of that came back. A suspended approval never blocks this.
  'gift_value.cancel': {
    roles: ['cashier', 'manager'], dual: () => ['manager', 'finance', 'owner'], place: async (i, c) => (await c.db.one('SELECT location FROM shift WHERE id=? AND entity=?', i.shift, c.entity))?.location,
    input: { id, shift: id, reference: opt(s(80, 4)), reason: s() },
    async run(c, i) {
      const g = await c.db.must('GIFT_CODE', 'SELECT g.*,t.kind paid_by FROM gift_value g JOIN tender t ON t.id=g.tender WHERE g.id=? AND g.entity=?', i.id, c.entity), sh = await openShift(c, i.shift); shiftGuard(c, i.shift)
      c.guard('GIFT_USED', '(SELECT sum(amount) FROM gift_value_entry WHERE gift=?)=?', g.id, g.value); need(g.paid_by === 'cash' || i.reference, 'REFERENCE_REQUIRED', 400)
      if (g.paid_by === 'cash') { inDrawer(c, sh.id, g.value); c.add("INSERT INTO cash_move(id,entity,shift,kind,amount,reason,person,at) VALUES(?,?,?,'paid_out',?,?,?,?)", newId('cm'), c.entity, sh.id, g.value, i.reason, c.actor.person, c.now) }
      enter(c, g.id, 'cancelled', -g.value, g.id); post(c, await c.day(sh.location), 'giftback:' + g.id, 'Gift value taken back' + (i.reference ? ' ' + i.reference : ''), [[OWED, g.value], [account(g.paid_by), -g.value]]); return { id: g.id, state: 'cancelled' }
    }
  }
})
