// A page about one store: it opens with the store this device was last used for.
import { useState } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { Places } from '../parts/index.tsx'

/** Reads a view that takes a store as `at` and names the person's own stores as `places`. */
export function useStore(view: string, every = 0, more: Record<string, string> = {}) {
  const [at, set] = useState(() => localStorage.getItem('rona.place') ?? ''), [lost, setLost] = useState(false), d = useView(view, { at: lost ? '' : at, ...more }, every)
  // The store that this device remembers may be one the person does not work in.
  if (d.error?.code === 'LOCATION' && at && !lost) setLost(true)
  const pick = (v: string) => { if (v) { localStorage.setItem('rona.place', v); setLost(false); set(v) } }
  return { d, choose: (x: Row) => { const of = x.places as Row[]; return of.length > 1 && <Places of={of.map(l => ({ value: l.id, label: l.n ? `${l.name} (${l.n})` : l.name }))} value={x.at} onChange={pick} /> } }
}
