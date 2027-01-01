// Why stock moved. A movement stores a short cause from the command that made it, or the words a person typed.
import type { Row } from './core.ts'

/** What each stored cause is called on screen (`mv.<name>`). A command that writes a new cause adds it here. */
export const CAUSES: Record<string, string> = {
  receive: 'receive', miscount: 'miscount', hold: 'hold', release: 'release', recall: 'recall', count: 'count', assemble: 'assemble', split: 'split',
  transfer: 'transfer', 'transfer short': 'short', 'transfer cancelled': 'unsent',
  reserve: 'reserve', oversell: 'reserve', pick: 'pick', swap: 'swap', fulfil: 'fulfil', cancel: 'cancel', 'cancel units': 'cancel', 'customer cancel': 'cancel', 'marketplace cancel': 'cancel', expired: 'lapsed',
  'parcel lost': 'parcel', return: 'return', 'return restock': 'checked', 'return dispose': 'checked', 'return supplier': 'checked',
  trade: 'trade', 'trade swap': 'swap', 'trade release': 'cancel', 'trade return': 'return', refill: 'refill', giveaway: 'giveaway', 'giveaway back': 'ungive', tester: 'tester',
}
export const WHY = [...new Set(Object.values(CAUSES)), 'moved', 'other']
/** Units moved by hand point at their own lot, like receiving, holding and releasing do. Those three also have one way to go, and any other words were typed by a person. */
export function whyMoved(m: Row): { why: string; note?: string } {
  const own = m.ref === m.lot, system = !own || (m.reason === 'receive' ? !m.from_bucket : m.reason === 'hold' ? m.from_bucket === 'available' && m.to_bucket === 'quarantine' : m.reason === 'release' && m.from_bucket === 'quarantine' && m.to_bucket === 'available')
  if (!system) return { why: 'moved', note: m.reason }
  return Object.hasOwn(CAUSES, m.reason) ? { why: CAUSES[m.reason]! } : { why: 'other', note: m.reason }
}
