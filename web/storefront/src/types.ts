// The storefront's view of the server. Every amount is an integer in the market's
// minor unit: whole rupiah for ID, sen for MY. Nothing here is ever converted.
export type Market = 'ID' | 'MY'
export type Lang = 'id' | 'ms' | 'en'
export type Text = Record<Lang, string>
export type Family = 'fresh' | 'floral' | 'woody' | 'mixed'
export type Occasion = 'day' | 'work' | 'evening'
export type Availability = 'in' | 'low' | 'out' | 'unknown'
export type OfferKind = 'bottle' | 'sample' | 'set' | 'tester'

export interface Offer {
  sku: string
  kind: OfferKind
  ml: number
  count: number
  price: number | null
  availability: Availability
  /** Highest quantity one order may ask for. The server decides again at quote time. */
  limit: number
}
export interface Review { id: string; stars: number; text: string; date: string; verified: boolean }
export interface Scent {
  slug: string
  name: string
  house: string
  provenance: 'own' | 'partner'
  family: Family
  /** 1 (close to the skin) to 5 (fills a room). */
  intensity: number
  brightness: number
  warmth: number
  occasions: Occasion[]
  notes: { opening: string[]; heart: string[]; base: string[] }
  /** Hours after spraying at which the heart and the base take over, and when it fades. */
  wear: { heart: number; base: number; fade: number }
  story: Text
  warnings: Text[]
  image: { src: string; alt: Text } | null
  offers: Offer[]
  reviews: Review[]
  status: 'active' | 'withdrawn'
  /** For sets: the scents inside. */
  contains?: string[]
  /** For a set the customer composes: how many vials it takes. */
  compose?: number
}
/** `parts` holds the vial SKUs of a set the customer composed. */
export interface Line { sku: string; qty: number; parts?: string[] }

export type Fulfilment = 'pickup' | 'delivery'
export interface Branch { id: string; name: string; address: string; ready: Text; open: boolean }
export interface Quote {
  id: string
  version: number
  market: Market
  expiresAt: number
  lines: (Line & { unit: number; total: number; blocked: Fulfilment[] })[]
  subtotal: number
  discount: number
  credit: number
  shipping: number
  tax: { label: Text; amount: number; included: boolean } | null
  total: number
  options: { mode: Fulfilment; available: boolean; fee: number; promise: Text; reason?: Text }[]
}
export interface Gift { wrap: boolean; message: string; recipient: string }
export type PaymentState = 'awaiting' | 'review' | 'paid' | 'refunded' | 'cancelled'
export type LineState = 'reserved' | 'packed' | 'ready' | 'sent' | 'delivered' | 'cancelled' | 'returned' | 'review'
export interface Order {
  reference: string
  market: Market
  placedAt: number
  holdUntil: number | null
  payment: PaymentState
  fulfilment: Fulfilment
  branch?: Branch
  lines: { sku: string; name: string; qty: number; total: number; state: LineState }[]
  total: number
  gift: boolean
}
export type Purpose = 'offers' | 'reminders' | 'journal' | 'wearnotes'
export type Channel = 'email' | 'whatsapp' | 'sms' | 'account'
export interface Consent { purpose: Purpose; channel: Channel; granted: boolean; version: string; changedAt: number | null }
export interface WalletEntry { id: string; kind: 'earned' | 'pending' | 'spent' | 'reversed' | 'expired'; points: number; at: number; order?: string }
export interface Credit { id: string; amount: number; expiresAt: number; state: 'pending' | 'ready' | 'spent' | 'expired' | 'void' }
export interface Wallet { market: Market; entity: string; balance: number; pending: number; entries: WalletEntry[]; credits: Credit[] }
export interface Reminder { id: string; slug: string; dueAt: number; state: 'on' | 'snoozed' | 'paused'; channel: Channel }
export interface Member { name: string; email: string }
export interface WearNote { slug: string; text: string; at: number }
export type DataRequestKind = 'access' | 'correction' | 'erasure'
export interface DataRequest { id: string; kind: DataRequestKind; at: number; state: 'open' | 'done'; kept: Text | null }
export interface Inquiry { id: string; topic: 'order' | 'product' | 'reaction' | 'other'; text: string; at: number; state: 'open' | 'answered'; reply: string | null; dueAt: number }
/** What the recipient of a gift may see: never prices, tender or the sender's contact. */
export interface GiftView { from: string; message: string; items: { name: string; qty: number }[]; address: string | null; locked: boolean }
export interface Contact { name: string; email: string; phone: string }
export interface Article {
  slug: string
  kind: 'story' | 'education' | 'launch' | 'store' | 'safety'
  title: Text
  body: Record<Lang, string[]>
  publishedAt: number
  corrections: { at: number; note: Text }[]
  scents: string[]
}
