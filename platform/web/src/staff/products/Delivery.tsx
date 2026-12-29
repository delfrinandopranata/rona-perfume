// How suppliers keep the days that their orders promise. The one that keeps them least stands first.
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { num, percent } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Notice, Ready, Table } from '../../ui/index.tsx'

export function Delivery() {
  const d = useView('delivery'), some = (n: number, bad?: boolean) => n ? <span className={bad ? 'font-bold text-bad' : undefined}>{num(n)}</span> : '–'
  return <><Notice>{t('hs.what')}</Notice><Ready of={d} empty={x => !x.items.length && t('hs.none')}>{x => <>{x.more && <Notice tone="warn">{t('hs.more', { n: num(5000) })}</Notice>}<Table caption={t('hs.title')} rows={x.items as Row[]} id={r => r.id} cols={[
    { at: 'lead', head: t('kind.supplier'), cell: r => r.name }, { at: 'side', head: t('hs.ontime'), num: true, cell: r => r.promised ? <b>{percent(Math.round(r.ontime / r.promised * 100) * 100)}</b> : <span className="text-soft">{t('hs.nodays')}</span> },
    { head: t('hs.late'), num: true, cell: r => r.late ? t('hs.late.n', { n: num(r.late), d: num(r.days) }) : '–' }, { head: t('hs.missing'), num: true, cell: r => some(r.missing, true) }, { head: t('hs.came'), num: true, cell: r => num(r.came) }, { head: t('hs.damaged'), num: true, cell: r => some(r.damaged) }, { head: t('hs.undated'), num: true, cell: r => some(r.undated) }, { head: t('hs.orders'), num: true, cell: r => num(r.orders) }]} /></>}</Ready></>
}
