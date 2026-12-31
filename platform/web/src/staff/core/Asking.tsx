// What still waits for a second person, on the page of the lot, product or recall it would change.
import { useEffect } from 'react'
import { ASKED, useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { dateTime, num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { did } from '../office/parts.tsx'
import { To } from '../parts/index.tsx'
import { Notice } from '../../ui/index.tsx'

export function Asking({ of }: { of: string }) {
  useLang(); const { data, reload } = useView('asking', { id: of }, 60)
  useEffect(() => { addEventListener(ASKED, reload); return () => removeEventListener(ASKED, reload) }, [reload])
  const rows = (data?.items ?? []) as Row[]; if (!rows.length) return null
  return <Notice tone="warn" title={t('ap.wait')}><ul className="grid gap-1">{rows.map(r => <li key={r.id}><b>{did(r.op)}{r.qty ? ` · ${t('ap.wait.n', { n: num(r.qty) })}` : ''}</b>. {t('ap.wait.what', { name: r.asker ?? '–', at: dateTime(r.expires) })}</li>)}</ul>{rows.some(r => r.open) && <To href="/staff/approvals">{t('nav.approvals')}</To>}</Notice>
}
