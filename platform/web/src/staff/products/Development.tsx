import { t, useLang } from '../../lib/lang.ts'
import { useUrl } from '../../lib/router.tsx'
import { Notice, Page } from '../../ui/index.tsx'
import { Records } from '../core/Records.tsx'
import { useMe } from '../me.ts'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { Parts, partOf, useChoices } from '../parts/index.tsx'

const order = ['brief', 'spec', 'bom', 'lotfile'] as const, tip = { brief: 'dv.brief', spec: 'pr.spec', bom: 'dv.bom', lotfile: 'dv.lotfile' }
export default function Development() {
  useLang(); const me = useMe(), pick = useChoices(), lots = useView('lots'), mine = order.filter(k => me.kinds.some(x => x.kind === k)), asked = partOf(useUrl()), part = mine.find(k => k === asked) ?? mine[0]
  const own = pick.scents.filter(s => pick.houses.find(h => h.id === s.house)?.kind === 'own').map(s => ({ value: s.id as string, label: s.name as string })), skus = pick.items.filter(k => k.house_kind === 'own').map(k => ({ value: k.id as string, label: `${k.name} · ${k.code}` }))
  const subjects = part === 'bom' ? skus : part === 'lotfile' ? ((lots.data?.items ?? []) as Row[]).filter(l => l.ownership === 'own').map(l => ({ value: l.id as string, label: `${l.code} · ${l.name}` })) : own
  return <Page title={t('nav.development')} lead={t('dv.lead')}><Parts base="/staff/development" on={part} label={t('nav.development')} items={mine.map(k => ({ id: k, label: t('kind.' + k) }))} /><Notice>{t(tip[part])}</Notice><Records key={part} kind={part} subjects={subjects} /></Page>
}
