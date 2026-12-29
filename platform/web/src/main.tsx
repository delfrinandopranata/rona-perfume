import './lib/storage.ts'
import './style.css'
import './words.ts'
import { StrictMode, Suspense, lazy } from 'react'
import type { ComponentType } from 'react'
import { createRoot } from 'react-dom/client'
import { renew, start, useApp } from './lib/app.ts'
import { t, useLang } from './lib/lang.ts'
import { useUrl } from './lib/router.tsx'
import { Button, Notice } from './ui/index.tsx'

type Part = { default: ComponentType }
const parts = { staff: () => import('./staff/shell.tsx') as Promise<Part>, shop: () => import('./shop/shell.tsx') as Promise<Part> }
const later = { staff: lazy(parts.staff), shop: lazy(parts.shop) }, here: { staff?: ComponentType; shop?: ComponentType } = {}
/** The same frame index.html shows before any code arrives. */
const Frame = () => <><div className="h-14 bg-wine sm:h-9" /><p className="mx-auto max-w-7xl px-4 py-4 font-display text-4xl leading-11 tracking-[.18em] text-(--word) sm:px-8">RONA</p></>
function Fresh() { useLang(); return useApp().fresh && <div className="no-print"><Notice tone="warn" title={t('fresh.title')} action={<Button look="plain" size="sm" className="min-h-11" onClick={renew}>{t('fresh.do')}</Button>}>{t('fresh.body')}</Notice></div> }
function Side() { const at = useUrl().startsWith('/staff') ? 'staff' : 'shop', Now = here[at] ?? later[at]; return <Now /> }
const App = () => <><Fresh /><Suspense fallback={<Frame />}><Side /></Suspense></>
start()
// index.html already shows the frame, so React starts once the first side is here. Were it to show the frame itself, it would then hold the page back for 0.3 s, as it does after every placeholder.
const open = () => createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>), first = location.pathname.startsWith('/staff') ? 'staff' : 'shop'
const again = window as unknown as { ronaUp?: 'start' | 'open'; ronaAgain?: () => boolean }; again.ronaUp = 'start'
// Without its code the page would stay empty, so public/assets/early.js opens it again. After a few times it shows what it can.
parts[first]().then(m => { here[first] = m.default; again.ronaUp = 'open'; dispatchEvent(new Event('rona-open')); open() }, () => { if (!again.ronaAgain?.()) open() })
