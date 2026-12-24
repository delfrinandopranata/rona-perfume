// A stand-in server that lives in the browser tab. For local work, demos and tests only.
// It keeps the rules the screens depend on; it is not evidence that the real server does.
import { ApiError, type Api, type OrderInput } from '../src/api.ts'
import type * as T from '../src/types.ts'
import { findOffer, partsOk, lineKey } from '../src/domain/basket.ts'
import { buyable } from '../src/domain/search.ts'
import { articles, scents } from './fixtures.ts'

const both = (id: string, ms: string, en: string): T.Text => ({ id, ms, en })
const branches: Record<T.Market, T.Branch[]> = {
  ID: [
    { id: 'jkt', name: 'Rona Contoh Jakarta', address: 'Jalan Contoh 1, Jakarta', ready: both('Siap hari ini setelah 16.00', 'Sedia hari ini selepas 4 petang', 'Ready today after 4 pm'), open: true },
    { id: 'bdg', name: 'Rona Contoh Bandung', address: 'Jalan Contoh 2, Bandung', ready: both('Penuh untuk hari ini', 'Penuh untuk hari ini', 'Fully booked today'), open: false },
  ],
  MY: [{ id: 'kul', name: 'Rona Contoh Kuala Lumpur', address: 'Jalan Contoh 3, Kuala Lumpur', ready: both('Siap besok setelah 11.00', 'Sedia esok selepas 11 pagi', 'Ready tomorrow after 11 am'), open: true }],
}
const day = 86400000
export interface Memory extends Api {
  /** Test controls. */
  world: {
    now: () => number
    catalogue: Record<T.Market, T.Scent[]>
    down: boolean
    placed: number
    giftToken: string
  }
}
export function memoryApi(now: () => number = Date.now): Memory {
  const world: Memory['world'] = { now, catalogue: { ID: scents('ID'), MY: scents('MY') }, down: false, placed: 0, giftToken: '' }
  const quotes = new Map<string, { quote: T.Quote; input: Parameters<Api['quote']>[0] }>()
  const orders = new Map<string, T.Order & { email: string; phone: string }>()
  const replies = new Map<string, { body: string; order: T.Order }>()
  const gifts = new Map<string, T.GiftView & { order: string }>()
  let member: T.Member | null = null, tries = 0, serial = 0
  const id = (p: string) => p + String(++serial).padStart(4, '0')
  const book = (m: T.Market) => ({
    consents: [
      { purpose: 'offers', channel: 'email' }, { purpose: 'offers', channel: 'whatsapp' }, { purpose: 'offers', channel: 'sms' },
      { purpose: 'reminders', channel: 'email' }, { purpose: 'reminders', channel: 'whatsapp' }, { purpose: 'journal', channel: 'email' }, { purpose: 'wearnotes', channel: 'account' },
    ].map(c => ({ ...c, granted: false, version: '2026-12', changedAt: null })) as T.Consent[],
    saved: [] as string[], notes: [] as T.WearNote[], reminders: [] as T.Reminder[], data: [] as T.DataRequest[], inquiries: [] as T.Inquiry[],
    wallet: {
      market: m, entity: m === 'ID' ? 'Rona Contoh Indonesia' : 'Rona Contoh Malaysia', balance: 120, pending: 45,
      entries: [
        { id: 'w4', kind: 'pending', points: 45, at: now() - 1 * day }, { id: 'w3', kind: 'reversed', points: -30, at: now() - 6 * day },
        { id: 'w2', kind: 'spent', points: -50, at: now() - 14 * day }, { id: 'w1', kind: 'earned', points: 200, at: now() - 30 * day },
      ],
      credits: [{ id: 'cr-' + m, amount: m === 'ID' ? 99000 : 2900, expiresAt: now() + 40 * day, state: 'ready' }, { id: 'cp-' + m, amount: m === 'ID' ? 99000 : 2900, expiresAt: now() + 88 * day, state: 'pending' }],
    } as T.Wallet,
  })
  const books = { ID: book('ID'), MY: book('MY') }
  const copy = <X>(x: X): X => structuredClone(x)
  const up = () => { if (world.down) throw new ApiError('UNAVAILABLE') }
  const mine = (m: T.Market) => { up(); if (!member) throw new ApiError('SIGNED_OUT'); return books[m] }

  function price(input: Parameters<Api['quote']>[0]): T.Quote {
    const all = world.catalogue[input.market]
    if (!input.lines.length) throw new ApiError('INVALID')
    const lines = input.lines.map(l => {
      const hit = findOffer(all, l.sku)
      if (!hit || hit.scent.status !== 'active' || !buyable(hit.offer) || l.qty > hit.offer.limit) throw new ApiError('SHORTAGE')
      if (hit.scent.compose && !partsOk(all, l.parts ?? [], hit.scent.compose, l.qty)) throw new ApiError('SHORTAGE')
      // Partner bottles have no approved carrier in the example data.
      return { ...l, unit: hit.offer.price!, total: hit.offer.price! * l.qty, blocked: (hit.scent.provenance === 'partner' ? ['delivery'] : []) as T.Fulfilment[] }
    })
    const subtotal = lines.reduce((n, l) => n + l.total, 0), blocked = lines.some(l => l.blocked.includes('delivery'))
    const fee = input.market === 'ID' ? 18000 : 800, shipping = input.mode === 'delivery' ? fee : 0
    let credit = 0
    if (input.credit) {
      const c = member && books[input.market].wallet.credits.find(x => x.id === input.credit)
      if (!c || c.state !== 'ready' || c.expiresAt <= now()) throw new ApiError('CREDIT_USED')
      const eligible = lines.map(l => ({ l, hit: findOffer(all, l.sku)! })).filter(x => x.hit.scent.provenance === 'own' && x.hit.offer.kind === 'bottle')
      credit = Math.min(c.amount, Math.max(0, ...eligible.map(x => x.l.unit)))
    }
    return {
      id: id('Q'), version: 1, market: input.market, expiresAt: now() + 10 * 60000, lines, subtotal, discount: 0, credit, shipping,
      tax: null, total: subtotal - credit + shipping,
      options: [
        { mode: 'pickup', available: true, fee: 0, promise: branches[input.market].find(b => b.open)!.ready },
        { mode: 'delivery', available: !blocked, fee, promise: both('Dikirim 2 sampai 4 hari kerja', 'Dihantar dalam 2 hingga 4 hari bekerja', 'Arrives in 2 to 4 working days'), ...(blocked ? { reason: both('Kurir belum disetujui untuk salah satu produk di tas ini.', 'Kurier belum diluluskan untuk satu produk dalam beg ini.', 'No approved carrier yet for one item in this bag.') } : {}) },
      ],
    }
  }
  const strip = ({ email: _e, phone: _p, ...o }: T.Order & { email: string; phone: string }): T.Order => copy(o)

  return {
    world,
    async scents(m) { up(); return copy(world.catalogue[m]) },
    async branches(m) { up(); return copy(branches[m]) },
    async articles() { up(); return copy(articles(now())) },
    async quote(input) { up(); const quote = price(input); quotes.set(quote.id, { quote, input: copy(input) }); return copy(quote) },
    async place(o: OrderInput) {
      up()
      const body = JSON.stringify(o), prior = replies.get(o.key)
      if (prior) { if (prior.body !== body) throw new ApiError('CONFLICT'); return copy(prior.order) }
      const q = quotes.get(o.quote)
      if (!q || q.quote.version !== o.version) throw new ApiError('PRICE_CHANGED')
      if (q.quote.expiresAt <= now()) throw new ApiError('QUOTE_EXPIRED')
      const fresh = price(q.input)
      if (fresh.total !== q.quote.total) throw new ApiError('PRICE_CHANGED')
      if (!o.contact.name.trim() || !(o.contact.email.trim() || o.contact.phone.trim())) throw new ApiError('INVALID')
      if (q.input.mode === 'delivery' && (!fresh.options[1]!.available || (!o.address?.trim() && !o.gift?.recipient))) throw new ApiError('INVALID')
      const all = world.catalogue[q.quote.market]
      const take = (sku: string, n: number) => { const f = findOffer(all, sku)!.offer; f.limit -= n; if (f.limit <= 0) { f.limit = 0; f.availability = 'out' } }
      for (const l of q.quote.lines) { take(l.sku, l.qty); for (const p of l.parts ?? []) take(p, l.qty) }
      const c = q.input.credit && books[q.quote.market].wallet.credits.find(x => x.id === q.input.credit)
      if (c && q.quote.credit) c.state = 'spent'
      const branch = q.input.mode === 'pickup' ? branches[q.quote.market].find(b => b.id === o.branch && b.open) : undefined
      if (q.input.mode === 'pickup' && !branch) throw new ApiError('INVALID')
      const order: T.Order = {
        reference: 'RN-' + q.quote.market + '-' + String(4100 + ++world.placed), market: q.quote.market, placedAt: now(), holdUntil: now() + 2 * 3600000, payment: 'awaiting',
        fulfilment: q.input.mode, ...(branch ? { branch } : {}), total: q.quote.total, gift: Boolean(o.gift),
        lines: q.quote.lines.map(l => ({ sku: lineKey(l), name: findOffer(all, l.sku)!.scent.name, qty: l.qty, total: l.total, state: 'reserved' })),
      }
      orders.set(order.reference, { ...order, email: o.contact.email.trim().toLowerCase(), phone: o.contact.phone.replace(/\D/g, '') })
      replies.set(o.key, { body, order: copy(order) })
      if (o.gift) {
        world.giftToken = 'gift-' + order.reference.toLowerCase()
        gifts.set(world.giftToken, { from: o.contact.name, message: o.gift.message, items: order.lines.map(l => ({ name: l.name, qty: l.qty })), address: null, locked: false, order: order.reference })
      }
      return copy(order)
    },
    async lookup(reference, contact) {
      up()
      if (++tries > 8) throw new ApiError('TOO_MANY')
      const o = orders.get(reference.trim().toUpperCase()), c = contact.trim().toLowerCase(), digits = c.replace(/\D/g, '')
      if (!o || !((o.email && o.email === c) || (o.phone && digits.length > 6 && o.phone === digits))) throw new ApiError('NOT_FOUND')
      tries = 0; return strip(o)
    },
    async requestCode() { up() },
    async verifyCode(email, code) { up(); if (code !== '246810') throw new ApiError('WRONG_CODE'); member = { name: email.split('@')[0]!, email }; return copy(member) },
    async me() { up(); return copy(member) },
    async signOut() { member = null },
    async orders(m) { mine(m); return [...orders.values()].filter(o => o.market === m && o.email === member!.email.toLowerCase()).map(strip) },
    async wallet(m) { return copy(mine(m).wallet) },
    async consents(m) { return copy(mine(m).consents) },
    async setConsent(m, _lang, c) {
      const b = mine(m), row = b.consents.find(x => x.purpose === c.purpose && x.channel === c.channel)
      if (!row) throw new ApiError('INVALID')
      Object.assign(row, { granted: c.granted, version: c.version, changedAt: now() })
      if (!c.granted && c.purpose === 'reminders') b.reminders = b.reminders.filter(r => r.channel !== c.channel)
      if (!c.granted && c.purpose === 'wearnotes') b.notes = []
      return copy(b.consents)
    },
    async saved(m) { return copy(mine(m).saved) },
    async setSaved(m, slug, on) {
      const b = mine(m); b.saved = b.saved.filter(s => s !== slug)
      if (on) b.saved.push(slug); else b.reminders = b.reminders.filter(r => r.slug !== slug)
      return copy(b.saved)
    },
    async wearNotes(m) { return copy(mine(m).notes) },
    async setWearNote(m, slug, text) {
      const b = mine(m)
      if (!b.consents.some(c => c.purpose === 'wearnotes' && c.granted)) throw new ApiError('BLOCKED')
      b.notes = b.notes.filter(n => n.slug !== slug); if (text.trim()) b.notes.push({ slug, text: text.trim(), at: now() })
      return copy(b.notes)
    },
    async reminders(m) { return copy(mine(m).reminders) },
    async setReminder(m, r) {
      const b = mine(m), old = b.reminders.find(x => x.slug === r.slug)
      if (r.action === 'stop') b.reminders = b.reminders.filter(x => x.slug !== r.slug)
      else if (r.action === 'snooze') { if (!old) throw new ApiError('NOT_FOUND'); old.dueAt += 14 * day; old.state = 'snoozed' }
      else {
        const s = world.catalogue[m].find(x => x.slug === r.slug), channel = r.channel ?? 'email'
        if (!s || s.status !== 'active' || !b.consents.some(c => c.purpose === 'reminders' && c.channel === channel && c.granted)) throw new ApiError('BLOCKED')
        b.reminders = [...b.reminders.filter(x => x.slug !== r.slug), { id: id('R'), slug: r.slug, dueAt: r.dueAt!, state: 'on', channel }]
        if (!b.saved.includes(r.slug)) b.saved.push(r.slug)
      }
      return copy(b.reminders)
    },
    async dataRequests(m) { return copy(mine(m).data) },
    async requestData(m, kind) {
      const b = mine(m)
      if (b.data.some(d => d.kind === kind && d.state === 'open')) throw new ApiError('CONFLICT')
      b.data.unshift({ id: id('D'), kind, at: now(), state: 'open', kept: kind === 'erasure' ? both('Struk dan catatan pajak disimpan selama diwajibkan hukum.', 'Resit dan rekod cukai disimpan selagi dikehendaki undang-undang.', 'Receipts and tax records are kept for as long as the law requires.') : null })
      return copy(b.data)
    },
    async inquiries(m) { return copy(mine(m).inquiries) },
    async inquire(m, i) { const b = mine(m); if (!i.text.trim()) throw new ApiError('INVALID'); b.inquiries.unshift({ id: id('C'), ...i, at: now(), state: 'open', reply: null, dueAt: now() + day }); return copy(b.inquiries) },
    async gift(token) { up(); const g = gifts.get(token); if (!g) throw new ApiError('NOT_FOUND'); const { order: _o, ...v } = g; return copy(v) },
    async setGiftAddress(token, address) { up(); const g = gifts.get(token); if (!g) throw new ApiError('NOT_FOUND'); if (g.locked) throw new ApiError('CONFLICT'); if (address.trim().length < 10) throw new ApiError('INVALID'); g.address = address.trim(); const { order: _o, ...v } = g; return copy(v) },
  }
}
