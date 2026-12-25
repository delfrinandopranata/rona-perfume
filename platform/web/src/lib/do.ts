import { useEffect, useRef, useState } from 'react'
import { ApiError, newKey } from './api.ts'
import type { Row } from './api.ts'
import { commit, hold, release } from './unsure.ts'
import type { Draft, Sent } from './unsure.ts'

/** One staff action with its busy state and lasting outcome. After a lost answer the key is kept, so pressing again is safe, and the outcome appears here as soon as the server can be asked. `draft` names the typed entries to clear once it is saved. */
export function useDo(after?: (r: Row) => void, draft?: Draft) {
  const [s, set] = useState<{ busy: boolean; error: ApiError | null; result: Row | null }>({ busy: false, error: null, result: null }), last = useRef({ sig: '', key: '' }), going = useRef(false), here = useRef(true)
  useEffect(() => { here.current = true; return () => { here.current = false; release(last.current.key) } }, [])
  const told = (x: Sent) => { if (x.key === last.current.key && !going.current) set({ busy: false, error: new ApiError(x.state === 'saved' ? 'NOW_SAVED' : 'NOT_SAVED'), result: null }) }
  const run = async (op: string, input: Row = {}) => {
    if (going.current) return null
    going.current = true; const sig = op + JSON.stringify(input); if (last.current.sig !== sig) { release(last.current.key); last.current = { sig, key: newKey() } } set({ busy: true, error: null, result: null })
    try { const result = await commit(op, input, last.current, { draft }); last.current = { sig: '', key: '' }; set({ busy: false, error: null, result }); after?.(result); return result } catch (e) {
      const error = e instanceof ApiError ? e : new ApiError('UNAVAILABLE'); if (error.code === 'UNSURE' && here.current) hold(last.current.key, told); set({ busy: false, error, result: null }); return null
    } finally { going.current = false }
  }
  return { ...s, run, clear: () => { release(last.current.key); last.current = { sig: '', key: '' }; set({ busy: false, error: null, result: null }) } }
}
