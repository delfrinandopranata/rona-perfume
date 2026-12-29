// One scan field for the till, receiving and picking. Works with a keyboard scanner, typing, or the device camera where the browser can read barcodes.
import { ScanLine } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ApiError, contact, staff } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { t, useLang } from '../../lib/lang.ts'
import { Button, Dialog, Field, Input, Notice, problem } from '../../ui/index.tsx'
import { readPicture } from './barcode.ts'
import { WedgeReader, readScan } from './scan.ts'

type Detector = { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> }
const Native = (globalThis as unknown as { BarcodeDetector?: { new (o: { formats: string[] }): Detector; getSupportedFormats?: () => Promise<string[]> } }).BarcodeDetector
/** The browser's own reader where it knows product barcodes, otherwise ours. Some browsers offer the reader but support no formats. */
async function reader(): Promise<(v: HTMLVideoElement) => Promise<string | null>> {
  const known = await Native?.getSupportedFormats?.().catch(() => []) ?? []
  if (known.includes('ean_13')) { const d = new Native!({ formats: ['ean_13', 'ean_8', 'upc_a', 'code_128', 'qr_code'].filter(f => known.includes(f)) }); return async v => (await d.detect(v))[0]?.rawValue ?? null }
  const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true })!
  return async v => { const k = Math.min(1, 1280 / v.videoWidth); c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k); if (!c.width) return null; g.drawImage(v, 0, 0, c.width, c.height); return readPicture(g.getImageData(0, 0, c.width, c.height)) }
}
/** No answer, as opposed to an answer that says no. */
const silent = (e: ApiError) => ['OFFLINE', 'UNAVAILABLE'].includes(e.code)
/** Checks the code, then asks the server what it is. A bad check digit is a misread only if nobody registered that code. `raw` hands the code back without asking. `many` keeps the camera open for the next product and shows `note` under it. */
export function ScanBox({ onFound, onCode, onProblem, label, raw, many, note, first, busy: other, does, find }: { /** What the button says it does with a typed code. */ does?: string; /** One field for codes and names: the text is held outside, and `named` looks up a typed name. It answers false for anything it does not know. */ find?: { id: string; text: string; onText: (v: string) => void; named: (text: string) => Promise<boolean> }; onFound?: (sku: Row, code: string) => void; onCode?: (code: string) => void; onProblem: (text: string, code?: string) => void; label?: string; raw?: boolean; many?: boolean; note?: ReactNode; first?: string; busy?: boolean }) {
  useLang(); const [own, setOwn] = useState(''), v = find?.text ?? own, set = find?.onText ?? setOwn, [busy, setBusy] = useState(false), [cam, setCam] = useState(false), box = useRef<HTMLInputElement>(null), go = useRef<(c: string, typed?: boolean) => void>(() => {})
  // Codes that got no answer wait here, also through a reload, and are looked up again by themselves.
  const shelf = 'rona.scans.' + location.pathname, [held, hold] = useState<string[]>(() => { try { return raw ? [] : JSON.parse(sessionStorage.getItem(shelf) ?? '[]') } catch { return [] } }), again = useRef(() => {}), asking = useRef(false)
  useEffect(() => { if (!raw) sessionStorage.setItem(shelf, JSON.stringify(held)) }, [held, raw, shelf])
  again.current = async () => {
    if (asking.current || !held.length) return
    asking.current = true; const left = [...held]; let bad: { text: string; code: string } | null = null
    while (left.length) { try { onFound?.(await staff.view('scan', { code: left[0] }), left[0]) } catch (e) { const x = e instanceof ApiError ? e : new ApiError('UNAVAILABLE', 500); if (silent(x)) break; bad = { text: `${left[0]}: ${problem(x)}`, code: x.code } } const done = left.shift()!; hold(l => { const i = l.indexOf(done); return l.filter((_, j) => j !== i) }) }
    if (bad) onProblem(bad.text, bad.code); asking.current = false
  }
  useEffect(() => { if (!held.length) return; const f = () => { if (!contact.failed) again.current() }, h = setInterval(() => again.current(), 5000); contact.subs.add(f); return () => { clearInterval(h); contact.subs.delete(f) } }, [held.length > 0])
  go.current = async (text, typed) => {
    // The field is cleared once, before the search. After it, the text in the field is the next one.
    const name = !!find && !!typed && /[^\d\s]/.test(text)
    if (name) { set(''); setBusy(true); const known = await find.named(text.trim()); setBusy(false); if (known) return }
    const r = readScan(text), odd = !r.ok && r.reason === 'CHECK_DIGIT', code = r.ok ? r.code : text.trim(); if (!r.ok && !odd) { onProblem(t('scan.' + r.reason)); if (!name) box.current?.select(); return }
    if (!name) set(''); if (raw) { onCode?.(code); return }
    setBusy(true); try { onFound?.(await staff.view('scan', { code }), code) } catch (e) { const x = e instanceof ApiError ? e : new ApiError('UNAVAILABLE', 500); if (silent(x)) hold(l => many ? [...l, code] : [code]); else onProblem(odd && x.code === 'SCAN_UNKNOWN' ? t('scan.CHECK_DIGIT') : problem(x), x.code) } setBusy(false)
    // A handheld scanner may already be sending the next code. Moving focus then would split it between two places.
    if (typed) box.current?.focus()
  }
  // `first` is a code scanned on the page before this one.
  useEffect(() => { if (first) go.current(first) }, [first])
  // A scan made while focus is on a button still counts. Keys typed into a field, or behind an open dialog, are left alone.
  useEffect(() => { const w = new WedgeReader(), f = (e: KeyboardEvent) => { const el = e.target as HTMLElement; const top = [...document.querySelectorAll('dialog[open]')].at(-1); if (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || (top && !top.contains(box.current))) return; const code = w.key(e.key, e.timeStamp); if (code) { e.preventDefault(); go.current(code) } }; addEventListener('keydown', f, true); return () => removeEventListener('keydown', f, true) }, [])
  return <div className="grid gap-2">{held.length > 0 && <div className="order-1"><Notice tone="warn" title={held.join(', ')} action={<Button look="plain" size="sm" onClick={() => hold([])}>{t('remove')}</Button>}>{t('scan.held')}</Notice></div>}<div className="flex items-end gap-2"><Field label={label ?? t('scan.label')} className="flex-1"><Input ref={box} id={find?.id} type={find ? 'search' : 'text'} autoComplete="off" autoCapitalize="none" spellCheck={false} enterKeyHint="done" value={v} onChange={e => set(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); go.current(v, true) } }} /></Field>{!find && <Button look="plain" busy={busy || other} onClick={() => go.current(v, true)}>{does ?? t('add')}</Button>}{canFilm && <Button look="plain" size="icon" aria-label={t('scan.camera')} onClick={() => setCam(true)}><ScanLine className="size-5" aria-hidden /></Button>}
    <Dialog open={cam} onClose={() => setCam(false)} title={t('scan.camera')}><Camera many={many} onCode={c => { if (!many) setCam(false); go.current(c) }} />{many && <><div aria-live="polite">{note}</div><Button look="plain" onClick={() => setCam(false)}>{t('scan.done')}</Button></>}</Dialog></div></div>
}
/** The camera alone, for a dialog that has its own field. Nothing where there is no camera. */
export function ScanButton({ label, onCode }: { label: string; onCode: (code: string) => void }) {
  const [on, set] = useState(false)
  return canFilm ? <><Button look="plain" size="wide" onClick={() => set(true)}><ScanLine className="size-5" aria-hidden />{label}</Button><Dialog open={on} onClose={() => set(false)} title={label}><Camera onCode={c => { set(false); onCode(c) }} /></Dialog></> : null
}
const canFilm = !!navigator.mediaDevices?.getUserMedia
function Camera({ onCode, many }: { onCode: (c: string) => void; many?: boolean }) {
  const video = useRef<HTMLVideoElement>(null), [bad, setBad] = useState(''), done = useRef(onCode); done.current = onCode
  useEffect(() => {
    let live = true, stream: MediaStream | undefined, timer = 0, last = '', seen = 0
    const start = async () => {
      const read = await reader(), s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } } }); stream = s
      if (!live) { s.getTracks().forEach(x => x.stop()); return }
      video.current!.srcObject = s; await video.current!.play()
      const look = async () => {
        if (!live || !video.current) return
        const code = await read(video.current).catch(() => null), now = Date.now(); if (!live) return
        // While the camera stays open, a product has to leave the picture before it counts again.
        if (code) { const again = code === last && now - seen < 1200; last = code; seen = now; if (!again) { done.current(code); if (!many) return } }
        timer = window.setTimeout(look, 150)
      }
      look()
    }
    start().catch(e => { if (live) setBad(e?.name === 'NotAllowedError' ? 'scan.blocked' : 'scan.nocamera') })
    return () => { live = false; clearTimeout(timer); stream?.getTracks().forEach(x => x.stop()) }
  }, [])
  return bad ? <Notice tone="warn">{t(bad)}</Notice> : <><video ref={video} muted playsInline aria-label={t('scan.camera')} className="aspect-video w-full rounded-md bg-ink object-cover" /><p className="text-sm text-soft">{t('scan.aim')}</p></>
}
