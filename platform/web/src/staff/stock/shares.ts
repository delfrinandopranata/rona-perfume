/** Which lots a quantity comes from: the one that ends first goes first, and a lot without a date goes last. */
export function shares<T extends { free: number; expiry: number | null }>(lots: T[], qty: number): (T & { qty: number })[] {
  const out: (T & { qty: number })[] = []; let left = qty
  for (const l of [...lots].sort((a, b) => (a.expiry ?? Infinity) - (b.expiry ?? Infinity) || 0)) { const n = Math.min(left, l.free); if (n > 0) out.push({ ...l, qty: n }); left -= n }
  return out
}
