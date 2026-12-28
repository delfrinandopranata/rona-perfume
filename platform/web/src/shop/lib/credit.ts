import { findItem } from './catalogue.ts'
import type { Credit, Order, Scent } from './types.ts'

/** The credit that ends first is the one to use first. A code is only there while it can be used. */
export const usable = (orders: Order[], now = Date.now()): Credit | null => orders.flatMap(o => o.credits).filter(c => c.state === 'granted' && c.code && c.expires > now).sort((a, b) => a.expires - b.expires)[0] ?? null
/** A sample credit works on one Rona bottle. The server decides again when it prices the bag. */
export const takesCredit = (scents: Scent[], skus: string[]): boolean => skus.some(k => { const i = findItem(scents, k); return !!i?.own && i.kind === 'bottle' })
