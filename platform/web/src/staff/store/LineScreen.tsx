// The line on a screen that guests can see: whose turn it is and who comes next. Numbers only, no names of guests or staff.
import { useEffect, useRef } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { num, wall } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Button } from '../../ui/index.tsx'
import { chime } from '../chime.ts'

/** How often it asks, in seconds. A screen that is on all day asks about 4,300 times in twelve hours. */
const EVERY = 10
export function LineScreen({ at, leave }: { at: string; leave: () => void }) {
  const d = useView('queue', { at }, EVERY), x = d.data as Row | null, ref = useRef<HTMLDialogElement>(null), heard = useRef<Set<string> | null>(null)
  const items = (x?.items ?? []) as Row[], called = items.filter(r => r.state === 'called').sort((a, b) => b.called_at - a.called_at || b.n - a.n).slice(0, 4), next = items.filter(r => r.state === 'waiting')
  useEffect(() => { const s = ref.current!; if (!s.open) s.showModal() }, [])
  // The screen stays lit while it is shown. Browsers that can't do this follow the setting of the device.
  useEffect(() => {
    let lock: { release: () => Promise<void> } | undefined, gone = false
    const hold = () => { if (document.hidden) return; navigator.wakeLock?.request('screen').then(l => { if (gone) l.release().catch(() => {}); else lock = l }).catch(() => {}) }
    hold(); document.addEventListener('visibilitychange', hold); return () => { gone = true; document.removeEventListener('visibilitychange', hold); lock?.release().catch(() => {}) }
  }, [])
  // A new number sounds where the sound for new orders is turned on. What was called before the screen opened stays silent.
  useEffect(() => { if (!x) return; const ids = called.map(r => r.id + r.called_at); if (heard.current && ids.some(i => !heard.current!.has(i))) chime(); heard.current = new Set(ids) }, [x])
  return <dialog ref={ref} aria-labelledby="line-screen" onClose={leave} className="m-0 h-dvh max-h-none w-dvw max-w-none bg-paper p-0 text-ink"><div className="flex min-h-full flex-col gap-[4vmin] p-[5vmin]">
    <header className="flex flex-wrap items-center justify-between gap-4"><p className="font-display text-[clamp(1.5rem,5vmin,3rem)] font-bold text-wine">{(x?.places as Row[] | undefined)?.find(l => l.id === at)?.name ?? ''}</p><Button look="quiet" onClick={() => ref.current?.close()}>{t('close')}</Button></header>
    <section className="grid flex-1 content-center justify-items-center gap-[2vmin] text-center"><h2 id="line-screen" className="text-[clamp(1.25rem,6vmin,3.5rem)] font-bold">{t('ln.turn')}</h2>
      <div role="status" className="flex flex-wrap items-baseline justify-center gap-x-[6vmin] font-bold tabular-nums">{called.length ? called.map((r, n) => <span key={r.id} className={n ? 'text-[clamp(3rem,16vmin,10rem)] leading-tight text-soft' : 'text-[clamp(6rem,38vmin,24rem)] leading-none text-wine'}>{num(r.n)}</span>) : <span className="text-[clamp(1.25rem,5vmin,2.5rem)] font-normal text-soft">{x ? t('ln.turn.none') : ''}</span>}</div></section>
    <footer className="grid gap-[1.5vmin] border-t border-line pt-[3vmin] text-[clamp(1rem,4vmin,2.25rem)]"><p><span className="text-soft">{t('ln.next')}</span> {next.length ? <b className="tabular-nums">{next.slice(0, 6).map(r => num(r.n)).join(' · ')}{next.length > 6 && ' …'}</b> : t('ln.none')}</p>
      {x && x.usual !== null && <p className="text-soft">{t('ln.about', { n: num(Math.max(1, x.usual)) })}</p>}
      {d.error && <p role="alert" className="text-base text-warn">{d.at && x ? t('ln.stale', { at: wall(d.at, x.tz).slice(11, 16) }) : t('ln.dark')}</p>}</footer></div></dialog>
}
