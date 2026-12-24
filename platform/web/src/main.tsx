import './style.css'
import './words.ts'
import { StrictMode, Suspense, lazy } from 'react'
import { createRoot } from 'react-dom/client'
import { renew, start, useApp } from './lib/app.ts'
import { t, useLang } from './lib/lang.ts'
import { useUrl } from './lib/router.tsx'
import { Button, Notice } from './ui/index.tsx'

const Staff = lazy(() => import('./staff/shell.tsx')), Shop = lazy(() => import('./shop/shell.tsx'))
/** The same frame index.html shows before any code arrives. */
const Frame = () => <><div className="h-14 bg-wine sm:h-9" /><p className="mx-auto max-w-7xl px-4 py-4 font-display text-4xl leading-11 tracking-[.18em] text-(--word) sm:px-8">RONA</p></>
function Fresh() { useLang(); return useApp().fresh && <div className="no-print"><Notice tone="warn" title={t('fresh.title')} action={<Button look="plain" size="sm" className="min-h-11" onClick={renew}>{t('fresh.do')}</Button>}>{t('fresh.body')}</Notice></div> }
const App = () => <><Fresh /><Suspense fallback={<Frame />}>{useUrl().startsWith('/staff') ? <Staff /> : <Shop />}</Suspense></>
start()
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
