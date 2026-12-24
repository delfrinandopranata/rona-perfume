import './style.css'
import './words.ts'
import { StrictMode, Suspense, lazy } from 'react'
import { createRoot } from 'react-dom/client'
import { useUrl } from './lib/router.tsx'

const Staff = lazy(() => import('./staff/shell.tsx')), Shop = lazy(() => import('./shop/shell.tsx'))
const App = () => <Suspense fallback={null}>{useUrl().startsWith('/staff') ? <Staff /> : <Shop />}</Suspense>
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
if (import.meta.env.PROD && 'serviceWorker' in navigator) addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}) })
