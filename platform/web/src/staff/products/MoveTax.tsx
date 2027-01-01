// Moves products with stock or sales to another tax class. The server asks a second person, and past sales keep their tax.
import type { Row } from '../../lib/api.ts'
import { num } from '../../lib/format.ts'
import { t, useLang } from '../../lib/lang.ts'
import { Section, Table } from '../../ui/index.tsx'
import { useMe } from '../me.ts'
import { Act, list, ref, skuName, text, useChoices } from '../parts/index.tsx'

/** `ids` moves just these. Without them the person ticks products of this class. */
export function MoveTax({ of, ids, from = [], taxed, done }: { of: string; ids?: string[]; from?: { value: string; label: string }[]; taxed: string[]; done: () => void }) {
  const to = taxed.filter(x => x !== of).map(x => ({ value: x, label: x })); if (!to.length) return null
  return <Act op="sku.tax" size="sm" label={t('sku.tax')} title={`${t('sku.tax')}: ${of}`} about={t('sku.tax.what')} shapes={{ ...(ids ? {} : { skus: list(ref()) }), tax_class: ref(), reason: text() }} picks={{ tax_class: to, skus: from }} hints={{ tax_class: t('sku.tax.rule') }} fixed={{ was_class: of, ...(ids ? { skus: ids } : {}) }} done={done} />
}
export function TaxClasses() {
  useLang(); const me = useMe(), pick = useChoices(), of = (c: string) => pick.items.filter(k => k.tax_class === c && k.state === 'active')
  if (!me.can.includes('sku.tax') || !pick.classes.length) return null
  return <Section title={t('sku.taxes')}><Table caption={t('sku.taxes')} rows={pick.classes.map((id): Row => ({ id, n: of(id).length }))} id={r => r.id} cols={[{ at: 'lead', head: t('f.tax_class'), cell: r => r.id }, { head: t('sku.taxes.n'), num: true, cell: r => num(r.n) }, { at: 'side', head: '', cell: r => r.n > 0 && <MoveTax of={r.id} from={of(r.id).map(k => ({ value: k.id as string, label: `${skuName(k)} · ${k.code}` }))} taxed={pick.taxed} done={pick.reload} /> }]} /></Section>
}
