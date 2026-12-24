import type * as T from './types.ts'

export type Code = 'PRICE_CHANGED' | 'SHORTAGE' | 'QUOTE_EXPIRED' | 'CREDIT_USED' | 'NOT_FOUND' | 'SIGNED_OUT' | 'WRONG_CODE' | 'TOO_MANY' | 'INVALID' | 'CONFLICT' | 'BLOCKED' | 'UNAVAILABLE'
export class ApiError extends Error {
  code: Code
  constructor(code: Code) { super(code); this.code = code }
}
export interface QuoteInput { market: T.Market; lines: T.Line[]; mode: T.Fulfilment; branch?: string; credit?: string }
export interface OrderInput {
  quote: string; version: number; key: string; contact: T.Contact
  branch?: string; address?: string; gift?: T.Gift
}
/** Everything the screens need from the server. `http.ts` is the only file that knows the routes. */
export interface Api {
  scents(m: T.Market): Promise<T.Scent[]>
  branches(m: T.Market): Promise<T.Branch[]>
  articles(m: T.Market): Promise<T.Article[]>
  quote(q: QuoteInput): Promise<T.Quote>
  place(o: OrderInput): Promise<T.Order>
  lookup(reference: string, contact: string): Promise<T.Order>

  requestCode(email: string): Promise<void>
  verifyCode(email: string, code: string): Promise<T.Member>
  me(): Promise<T.Member | null>
  signOut(): Promise<void>
  orders(m: T.Market): Promise<T.Order[]>
  wallet(m: T.Market): Promise<T.Wallet>
  consents(m: T.Market): Promise<T.Consent[]>
  setConsent(m: T.Market, lang: T.Lang, c: { purpose: T.Purpose; channel: T.Channel; granted: boolean; version: string }): Promise<T.Consent[]>
  saved(m: T.Market): Promise<string[]>
  setSaved(m: T.Market, slug: string, on: boolean): Promise<string[]>
  wearNotes(m: T.Market): Promise<T.WearNote[]>
  setWearNote(m: T.Market, slug: string, text: string): Promise<T.WearNote[]>
  reminders(m: T.Market): Promise<T.Reminder[]>
  setReminder(m: T.Market, r: { slug: string; action: 'set' | 'snooze' | 'stop'; dueAt?: number; channel?: T.Channel }): Promise<T.Reminder[]>
  dataRequests(m: T.Market): Promise<T.DataRequest[]>
  requestData(m: T.Market, kind: T.DataRequestKind, detail: string): Promise<T.DataRequest[]>
  inquiries(m: T.Market): Promise<T.Inquiry[]>
  inquire(m: T.Market, i: { topic: T.Inquiry['topic']; text: string }): Promise<T.Inquiry[]>

  gift(token: string): Promise<T.GiftView>
  setGiftAddress(token: string, address: string): Promise<T.GiftView>
}
