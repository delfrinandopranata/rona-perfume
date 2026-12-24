// A quote is entered as lines of product, units and price. The server keeps each line as one text entry.
import { useState } from 'react'
import { useDo } from '../../lib/api.ts'
import type { Row } from '../../lib/api.ts'
import { money, num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { MoneyInput, ShapeForm } from '../../ui/form.tsx'
import type { Picks } from '../../ui/form.tsx'
import { Button, Dialog, Field, Input, Notice, Outcome, Select } from '../../ui/index.tsx'
import { useMe } from '../me.ts'
import { nice } from '../office/parts.tsx'

export interface Line { sku: string; qty: number; unit: number | null }
export function QuoteForm({ label, record, picks, skus, look = 'primary', after }: { label: string; record?: { id: string; rev: number; subject: string; data: Row }; picks: Picks; skus: { value: string; label: string }[]; look?: 'primary' | 'plain'; after: (id?: string) => void }) {
  useLang(); const me = useMe(), k = me.kinds.find(x => x.kind === 'trade_quote'), save = useDo(), [open, set] = useState(false), start = (): Line[] => record ? (record.data.lines as string[]).map(l => { const [sku, qty, unit] = l.split('|'); return { sku, qty: +qty, unit: +unit } }) : [{ sku: '', qty: 1, unit: null }], [lines, setLines] = useState<Line[]>(start)
  if (!k?.canWrite) return null
  const { lines: _, artwork_ok: __, ...shapes } = k.fields, ready = lines.length > 0 && lines.every(l => l.sku && l.qty > 0 && l.unit), same = new Set(lines.map(l => l.sku)).size < lines.length, put = (i: number, v: Partial<Line>) => setLines(lines.map((l, j) => j === i ? { ...l, ...v } : l))
  const close = () => { set(false); if (save.result) after(save.result.id); save.clear() }
  return <><Button look={look} onClick={() => { setLines(start()); set(true) }}>{label}</Button><Dialog open={open} onClose={close} title={label}>{save.result ? <><Outcome of={save} /><Button className="justify-self-start" onClick={close}>{t('close')}</Button></> : <>
    {record && <Notice tone="warn">{t('rc.again')}</Notice>}
    <fieldset className="grid gap-3"><legend className="pb-2 text-sm font-bold">{t('f.lines')}</legend>{lines.map((l, i) => <div key={i} className="grid grid-cols-2 gap-3 rounded-md border border-line p-3"><Field label={t('f.sku')} className="col-span-2"><Select value={l.sku} onChange={e => put(i, { sku: e.target.value })}><option value="">{t('choose')}</option>{skus.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}</Select></Field><Field label={t('f.qty')}><Input type="number" inputMode="numeric" min={1} value={l.qty || ''} onChange={e => put(i, { qty: Math.floor(+e.target.value) })} /></Field><Field label={t('tr.unit')}><MoneyInput value={l.unit} currency={me.currency} onChange={unit => put(i, { unit })} /></Field>{lines.length > 1 && <Button look="quiet" size="sm" className="justify-self-start px-0" onClick={() => setLines(lines.filter((_, j) => j !== i))}>{t('remove')}</Button>}</div>)}
      <div className="flex flex-wrap items-center justify-between gap-3"><Button look="plain" size="sm" onClick={() => setLines([...lines, { sku: '', qty: 1, unit: null }])}>{t('add')}</Button><p className="text-sm">{t('tr.units', { n: num(lines.reduce((a, l) => a + (l.qty || 0), 0)) })} · <b>{money(lines.reduce((a, l) => a + (l.qty || 0) * (l.unit ?? 0), 0), me.currency)}</b></p></div>{same && <p className="text-sm font-bold text-bad">{t('tr.twice')}</p>}</fieldset>
    <ShapeForm shapes={shapes} initial={record?.data} picks={picks} currency={me.currency} busy={save.busy || !ready || same} error={nice(save.error, me.currency)} submit={t('save')} hints={{ artwork: t('tr.artwork.hint'), partial: undefined }} onSubmit={v => save.run('doc.save', { ...(record ? { id: record.id, rev: record.rev } : {}), kind: 'trade_quote', subject: record?.subject ?? v.account ?? '', data: { ...v, lines: lines.map(l => [l.sku, l.qty, l.unit].join('|')) } })} /></>}</Dialog></>
}
