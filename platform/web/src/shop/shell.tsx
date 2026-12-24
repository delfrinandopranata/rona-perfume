// Placeholder until the storefront area lands. The storefront owns this folder and this file.
import { t, useLang } from '../lib/lang.ts'

export default function Shop() { useLang(); return <main id="main" className="mx-auto grid max-w-3xl gap-4 p-6"><h1 className="font-display text-5xl text-wine">Rona</h1><p>{t('demo')}</p></main> }
