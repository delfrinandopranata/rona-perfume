// What the server sends to customers. Amounts are whole rupiah or sen and are never converted.
import type { Hours } from '../../lib/hours.ts'

export type Market = 'ID' | 'MY'
/** 0 Bahasa Indonesia, 1 Bahasa Melayu, 2 English. The same order the server uses. */
export type Lang = 0 | 1 | 2
export type Text = [string, string, string]
export type Family = 'fresh' | 'floral' | 'woody' | 'amber' | 'mixed'
export type Level = 'none' | 'low' | 'ready'
export type Kind = 'bottle' | 'partner' | 'vial' | 'kit'
export interface NoteCopy { opening: string; heart: string; drydown: string; story: string; warning: string; synonyms: string }
export interface Item {
  id: string; code: string; kind: Kind; ml: number; edition: string; name: string; slug: string; family: Family; concentration: string
  intensity: number; brightness: number; warmth: number; perfumer: string; occasion: string; house: string; own: boolean
  price: number; stock: { store: string; level: Level }[]; copy: NoteCopy[]; claims: Text[]; media: { path: string; alt: Text } | null
  /** What buyers gave the perfume, from the reviews that show. Absent without any. */ rated?: { average: number; n: number }
}
/** Days are "2026-12-28". Without `sku` it is about everything in the shop. The notes are one sentence in each of the three languages. */
export interface Season { event: string; sku: string | null; cutoff: string; promise: string; notes: string[] }
/** The days name only those of the next four weeks that differ from the week. */
export interface Store { id: string; name: string; tz: string; hours?: Hours; place?: { street: string; near: string | null; phone: string | null } }
export interface Catalogue { market: Market; currency: string; seller: string; synthetic: boolean; at: number; stores: Store[]; items: Item[]; checkout: boolean; /** The web shop is not open in this country. Orders already placed can still be read. */ closed?: boolean; /** Approved gift seasons, the one that closes first in front. */ seasons?: Season[]; lanes: (Lane & { max_ml: number; max_units: number })[] }
/** One fragrance with the formats sold in this country. */
export interface Scent extends Omit<Item, 'id' | 'code' | 'kind' | 'ml' | 'edition' | 'price' | 'stock'> { items: Item[] }
export interface Line { sku: string; qty: number }
export interface Lane { id: string; carrier: string; service: string; fee: number; days: number }
export interface Quote {
  id: string; expires: number; total: number; tax: number; fee: number; currency: string; promise: string
  options: { pickup: boolean; lanes: Lane[] }
  lines: { sku: string; name: string; qty: number; unit: number; discount: number; credit: number; net: number }[]
}
export type ContactKind = 'email' | 'whatsapp' | 'sms'
export interface Credit { value: number; state: 'granted' | 'redeemed' | 'void' | 'expired'; expires: number; code: string | null; /** It also works on a bottle of a partner. */ any?: boolean }
/** What a guest says could be better about a store visit. */
export type Better = 'welcome' | 'advice' | 'choice' | 'time' | 'place'
/** When a buyer wears a perfume. */
export type Wear = 'work' | 'leisure' | 'evening' | 'special'
export interface Review { state: 'review' | 'approved' | 'rejected' | 'retired'; rating: number; text: string; wear: Wear[]; /** What the store wrote under it, and when that was approved. */ answer?: string; answered?: number }
export interface Reviews { /** Common questions with their answers, each in the three languages. */ common: { question: string[]; answer: string[] }[]; count: number; average: number | null; spread: number[]; worn: { told: number; of: [Wear, number][] }; items: { rating: number; text: string; wear?: Wear[]; lang: Lang; at: number; answer?: string }[] }
export interface Slot { id: string; service: 'consultation' | 'refill'; starts: number; langs: string; store: string; tz: string; free: number }
export interface Visit { state: 'confirmed' | 'cancelled' | 'attended'; /** How many people come. */ party: number; /** Places still free at the same time. */ room: number; /** The store is closed on that day now. */ shut: boolean; service: Slot['service']; starts: number; store: string; tz: string; market: Market; /** What the guest wants to smell. */ smell: { slug: string; name: string }[]; /** What they smelled, once the visit was held and the adviser noted it. */ tried: { slug: string; name: string }[]; /** How they say it was, one to five. */ felt: number | null; better: Better[] }
/** A question from the page of a perfume. */
/** What was said after a question: the store's answer that stands now, and before it each earlier answer followed by what the customer wrote back. */
export interface Talk { answer: string; talk: string[]; /** The customer can write back. */ more: boolean; /** They can say that it helped, which finishes the question. */ ends: boolean }
export interface Question extends Talk { state: 'open' | 'working' | 'waiting' | 'closed'; note: string; answered: number | null }
/** `day` is when it was paid back. While it is on its way there is none. */
export interface Refund { amount: number; day: string | null; /** When it was asked for. The device remembers it as told by this. */ at: number }
export interface Order {
  sets: string[][]; gift: { recipient: string; wrap: boolean; message: string } | null; /** Nothing is prepared yet, so the gift card can still change. */ cardable: boolean; /** What the customer said about the money they sent. The store has not seen it yet. */ sent: { at: number; kind: string } | null; gift_code: string | null; gift_address: 'waiting' | 'given' | null; movable: boolean
  number: string; market: Market; seller: string; store: string; state: 'open' | 'held' | 'cancelled' | 'expired' | 'done'
  pay: 'unpaid' | 'part' | 'paid' | 'review' | 'external'; fulfil: 'pickup' | 'delivery'; total: number; tax: number; fee: number; currency: string
  day: string; expires: number | null; promise: string | null; /** The store moved the promised day. */ delay: { at: number; was: string; cause: string } | null; ready: boolean; pickup: string | null
  lines: { slug: string; reviewable: boolean; review: Review | null; name: string; ml: number; qty: number; cancelled: number; fulfilled: number; returned: number; net: number }[]
  asks: (Talk & { id: string; state: 'open' | 'working' | 'waiting' | 'closed'; at: number; back: boolean; /** 'money', 'other' or the name of a product. */ want?: string })[]
  returns: { name: string; ml: number; qty: number; state: 'waiting' | 'received' | 'undelivered' | 'lost' | 'refused'; /** The last day to bring it, while the store waits for it. */ due: number | null; /** The number of the order that replaced it. */ swap?: string; refunds: Refund[] }[]; /** Money that went back without a return. */ refunds: Refund[]
  /** When the store last answered this customer. */ answered: number | null
  /** A paid order that is collected: the day the customer will come, and the days on which they can. */ coming?: { day: string | null; shut: boolean; days: { day: string; open: [string, string] | null }[] }
  parcels: { state: string; tracking: string | null }[]; routes: { kind: string; label: string; reference: string }[]; credits: Credit[]; /** Open credits that this customer made from points. */ spare?: Credit[]
}
export type Purpose = 'marketing' | 'reminder' | 'journal' | 'attribution'
export interface Profile {
  name: string; seller: string; market: Market; contact_kind: ContactKind; points: number
  wallet: { pending: number; earned: number; spent: number; reversed: number; expired: number; next: { n: number; at: number } | null; entries: { delta: number; kind: 'earned' | 'spent' | 'reversed' | 'expired'; at: number }[] }
  /** How many points make one credit, its value and how many days it lasts. */ reward: { points: number; value: number; days: number } | null
  credits: Credit[]
  consents: { purpose: Purpose; channel: ContactKind | 'none'; state: 'granted' | 'withdrawn'; at: number }[]
  saved: { scent: string; slug: string; name: string; note: string; remind_at: number | null }[]
  answered: number | null
  requests: (Talk & { id: string; topic: string; state: 'open' | 'working' | 'waiting' | 'closed'; at: number })[]
}
export interface Article { slug: string; type: string; title: Text; body: Text; corrections: Text | null; updated: number }
export interface GiftView { store: string; message: string; recipient: string; ready: boolean; fulfil: 'pickup' | 'delivery'; address: 'waiting' | 'given' | null; open: boolean; state: 'preparing' | 'sent' | 'delivered' | 'closed'; items: { name: string; qty: number }[] }
