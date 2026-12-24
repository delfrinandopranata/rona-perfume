// One scan field for the till, receiving and picking. Works with a keyboard scanner, typing, or the device camera where the browser can read barcodes.
import { ScanLine } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { ApiError, staff } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { t, useLang } from '../../lib/lang.ts'
import { Button, Dialog, Field, Input, Notice, problem } from '../../ui/index.tsx'
import { WedgeReader, readScan } from './scan.ts'

type Detector = { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> }
const Reader = (globalThis as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => Detector }).BarcodeDetector
/** Checks the code, then asks the server what it is. A bad check digit is a misread only if nobody registered that code. `raw` hands the code back without asking. */
export function ScanBox({ onFound, onCode, onProblem, label, raw, busy: held }: { onFound?: (sku: Row, code: string) => void; onCode?: (code: string) => void; onProblem: (text: string, code?: string) => void; label?: string; raw?: boolean; busy?: boolean }) {
  useLang(); const [v, set] = useState(''), [busy, setBusy] = useState(false), [cam, setCam] = useState(false), box = useRef<HTMLInputElement>(null), go = useRef<(c: string) => void>(() => {})
  go.current = async text => {
    const r = readScan(text), odd = !r.ok && r.reason === 'CHECK_DIGIT', code = r.ok ? r.code : text.trim(); if (!r.ok && !odd) { onProblem(t('scan.' + r.reason)); box.current?.select(); return }
    set(''); if (raw) { onCode?.(code); return }
    setBusy(true); try { onFound?.(await staff.view('scan', { code }), code) } catch (e) { const x = e instanceof ApiError ? e : new ApiError('UNAVAILABLE', 500); onProblem(odd && x.code === 'SCAN_UNKNOWN' ? t('scan.CHECK_DIGIT') : problem(x), x.code) } setBusy(false); box.current?.focus()
  }
  // A scan made while focus is on a button still counts. Keys typed into a field are left alone.
  useEffect(() => { const w = new WedgeReader(), f = (e: KeyboardEvent) => { const el = e.target as HTMLElement; if (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || document.querySelector('dialog[open]')) return; const code = w.key(e.key, e.timeStamp); if (code) { e.preventDefault(); go.current(code) } }; addEventListener('keydown', f, true); return () => removeEventListener('keydown', f, true) }, [])
  return <div className="flex items-end gap-2"><Field label={label ?? t('scan.label')} className="flex-1"><Input ref={box} autoComplete="off" autoCapitalize="none" spellCheck={false} enterKeyHint="done" value={v} onChange={e => set(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); go.current(v) } }} /></Field><Button look="plain" busy={busy || held} onClick={() => go.current(v)}>{t('add')}</Button>{Reader && <Button look="plain" size="icon" aria-label={t('scan.camera')} onClick={() => setCam(true)}><ScanLine className="size-5" aria-hidden /></Button>}
    <Dialog open={cam} onClose={() => setCam(false)} title={t('scan.camera')}><Camera onCode={c => { setCam(false); go.current(c) }} /></Dialog></div>
}
function Camera({ onCode }: { onCode: (c: string) => void }) {
  const video = useRef<HTMLVideoElement>(null), [bad, setBad] = useState(false), done = useRef(onCode); done.current = onCode
  useEffect(() => {
    let live = true, stream: MediaStream | undefined, timer = 0; const d = new Reader!({ formats: ['ean_13', 'ean_8', 'upc_a', 'code_128', 'qr_code'] })
    const look = async () => { if (!live || !video.current) return; const hit = await d.detect(video.current).catch(() => []); if (!live) return; if (hit[0]) done.current(hit[0].rawValue); else timer = window.setTimeout(look, 200) }
    navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }).then(async s => { stream = s; if (!live) { s.getTracks().forEach(x => x.stop()); return } video.current!.srcObject = s; await video.current!.play(); look() }).catch(() => setBad(true))
    return () => { live = false; clearTimeout(timer); stream?.getTracks().forEach(x => x.stop()) }
  }, [])
  return bad ? <Notice tone="warn">{t('scan.nocamera')}</Notice> : <video ref={video} muted playsInline aria-label={t('scan.camera')} className="aspect-video w-full rounded-md bg-ink object-cover" />
}
