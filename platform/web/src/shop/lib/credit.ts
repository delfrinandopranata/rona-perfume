import { findItem } from './catalogue.ts'
import type { Credit, Order, Scent } from './types.ts'

/** The credit that ends first is the one to use first. A code is only there while it can be used. */
const open = (orders: Order[], now: number): Credit[] => orders.flatMap(o => [...o.credits, ...o.spare ?? []]).filter(c => c.state === 'granted' && c.code && c.expires > now).sort((a, b) => a.expires - b.expires)
export const usable = (orders: Order[], now = Date.now()): Credit | null => open(orders, now)[0] ?? null
/** The first one to end that also fits what is in the bag. */
export const fitting = (orders: Order[], scents: Scent[], skus: string[], now = Date.now()): Credit | null => open(orders, now).find(c => takesCredit(scents, skus, c.any)) ?? null
/** A sample credit works on one Rona bottle, and one from points on any bottle. The server decides again when it prices the bag. */
export const takesCredit = (scents: Scent[], skus: string[], any = false): boolean => skus.some(k => { const i = findItem(scents, k); return !!i && (i.kind === 'bottle' ? i.own || any : any && i.kind === 'partner') })
