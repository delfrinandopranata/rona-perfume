// Which products customers bring back. The share is of the units sold in the chosen days, whenever they came back.
import { useState } from 'react'
import { useView } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { num, percent, volume } from '../../lib/format.ts'
import { t } from '../../lib/lang.ts'
import { Button, Notice, Ready, Section, Table } from '../../ui/index.tsx'
import { Scent, word } from '../office/parts.tsx'

/** One decimal is enough. The rate is kept in hundredths of a percent. */
const part = (x: Row) => percent(Math.round(x.back / x.units * 1000) * 10)
/** Read only when somebody asks for it, because it goes through every order of the chosen days. */
export function Back({ from, to }: { from: string; to: string }) {
  const [open, set] = useState(false)
  return <Section title={t('cb.title')}><p className="max-w-prose text-sm text-soft">{t('cb.what')}</p>{open ? <List from={from} to={to} /> : <Button look="plain" className="justify-self-start" onClick={() => set(true)}>{t('cb.show')}</Button>}</Section>
}
function List({ from, to }: { from: string; to: string }) {
  const d = useView('broughtback', { from, to })
  return <Ready of={d}>{x => !x.back ? <Notice>{t('cb.none')}</Notice> : <><p>{t('cb.all', { n: num(x.back), of: num(x.units), x: part(x) })}{x.swapped > 0 && ' ' + t('cb.swapped', { n: num(x.swapped) })}</p>
    <Table caption={t('cb.why')} rows={x.why as Row[]} id={w => w.id} cols={[{ at: 'lead', head: t('reason'), cell: w => t('why.' + w.id) }, { at: 'side', head: t('cb.back'), num: true, cell: w => <b>{num(w.n)}</b> }, { head: t('cb.ofback'), num: true, cell: w => percent(Math.round(w.n / x.back * 1000) * 10) }]} />
    <Table caption={t('cb.title')} rows={x.items as Row[]} id={k => k.id} cols={[{ at: 'lead', head: t('f.sku'), cell: k => <Scent field={k.field}>{k.name} {k.volume_ul ? volume(k.volume_ul) : word('kind', k.kind)}</Scent> }, { at: 'side', head: t('cb.share'), num: true, cell: k => <b>{part(k)}</b> }, { head: t('cb.back'), num: true, cell: k => num(k.back) }, { head: t('cb.opened'), num: true, cell: k => num(k.opened) }, { head: t('cb.sold'), num: true, cell: k => num(k.units) }, { at: 'note', head: t('cb.why'), cell: k => (k.why as Row[]).map(w => `${t('why.' + w.id)} ${num(w.n)}`).join(', ') }]} /></>}</Ready>
}
