// Tax documents in the layouts the tax offices publish. A person uploads or types them. Nothing here is sent.
// Compared on 2026-12-24 with: DJP "Sample Faktur PK Template v.1.6.1" and "Retail (Digunggung 1.A5, 1.A9, 1.B)",
// and the LHDN MyInvois SDK page "Invoice v1.0" with its consolidated sample. Sources and open points: docs/commerce/TAX_EXPORTS.md
import type { Ctx } from './bus.ts'
import { dayIn } from './core.ts'
import type { Row } from './core.ts'
import { part } from './books.ts'
import { monthGone } from './archive.ts'
import { layouts, monthly, taxCodes } from './layouts.ts'
import type { Layout } from './layouts.ts'

/** Something finance has to settle. A `stop` keeps the official file back; a note only informs. */
export interface Finding { code: string; stop: boolean; field?: string; n?: number; list?: string[] }
export interface Packet { document: Row | null; lines: Row[]; findings: Finding[]; file: { name: string; type: string; text: string } | null; seller: Row | null }

const LIMIT = 2000, OVER = 1000000, NIL = '0000000000000000'
const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, x => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[x]!)
type Node = [string, string | number | Node[], Record<string, string>?]
const xml = ([tag, body, at]: Node): string => `<${tag}${Object.entries(at ?? {}).map(([k, v]) => ` ${k}="${esc(v)}"`).join('')}>${Array.isArray(body) ? body.map(xml).join('') : esc(body)}</${tag}>`
const head = '<?xml version="1.0" encoding="utf-8"?>\n'
const cell = (v: unknown) => { const x = String(v ?? ''); return /[",\r\n]/.test(x) ? '"' + x.replaceAll('"', '""') + '"' : x }
const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100, two = (n: number) => round2(n).toFixed(2)
const slash = (d: string) => d.split('-').reverse().join('/')

/** Receipt numbers that follow each other become one range; a gap starts a new line, as the MyInvois guideline asks. */
export function chains<T extends { number: string }>(rows: T[]): T[][] {
  const split = (x: string) => { const m = /^(.*?)(\d+)$/.exec(x); return m ? [m[1], Number(m[2])] as const : [x, -1] as const }, out: T[][] = []
  for (const r of rows.slice().sort((a, b) => a.number < b.number ? -1 : 1)) { const last = out.at(-1), was = last && split(last.at(-1)!.number), now = split(r.number); if (last && was![0] === now[0] && now[1] >= 0 && now[1] === was![1] + 1) last.push(r); else out.push([r]) }
  return out
}
const LIVE = "('approved','pending','acknowledged')", MONTHS = "('coretax_retail','myinvois_month')", field = (k: string) => `json_extract(f.data,'$.${k}')`
interface Rule { code: string; sql: string; args: unknown[] }
/** What must hold before a document may count, as SQL so that the same words guard the batch when two people act at once.
 *  One month, one sale or one parcel is declared once. A rejected document gives way only to the one that corrects it. */
export function once(c: Ctx, d: Row, id: string): Rule[] {
  if (d.template === 'internal') return []
  const key = monthly(d.template) ? 'month' : d.parcel ? 'parcel' : 'order'; if (!d[key]) return []
  const rules: Rule[] = [{
    code: 'ALREADY_FILED', args: [c.entity, id, d[key], d.corrects ?? '', Number(monthly(d.template))],
    sql: `NOT EXISTS(SELECT 1 FROM doc f WHERE f.entity=?1 AND f.kind='filing' AND f.id<>?2 AND ${field('template')}<>'internal' AND (${field('template')} IN ${MONTHS})=?5 AND ${field(key)}=?3 AND (f.state IN ${LIVE} OR (f.state='rejected' AND f.id<>?4 AND NOT EXISTS(SELECT 1 FROM doc g WHERE g.entity=?1 AND g.kind='filing' AND g.state<>'draft' AND json_extract(g.data,'$.corrects')=f.id))))`
  }]
  // A correction keeps its place: the month file already left the original out. A frozen month file is judged by what it holds.
  if (key === 'order' && !d.corrects) rules.push({
    code: 'IN_MONTH_FILE', args: [c.entity, d.order],
    sql: `NOT EXISTS(SELECT 1 FROM hold h JOIN orders o ON o.id=h.order_id JOIN journal_ref j ON j.entity=?1 AND j.ref='fulfil:'||h.id JOIN doc f ON f.entity=?1 AND f.kind='filing' AND f.state IN ${LIVE} AND ${field('template')} IN ${MONTHS} AND ${field('month')}=substr(j.day,1,7) WHERE h.order_id=?2 AND (${field('template')}='coretax_retail' OR (o.origin IN ('pos','web') AND o.total<=${OVER})) AND (f.state='approved' OR EXISTS(SELECT 1 FROM filing_packet p,json_each(p.body,'$.lines') l WHERE p.doc=f.id AND json_extract(l.value,'$.number')=o.number)))`
  })
  return rules
}
/** Tax is rounded once per product line, and once more when a line is handed over in parts. */
const rounded = `(SELECT COALESCE(sum(1+(q.n<q.qty)),1) FROM (SELECT l.qty,sum(x.qty) n FROM hold x JOIN order_line l ON l.id=x.line WHERE x.order_id=o.id AND x.state='done' AND EXISTS(SELECT 1 FROM movement v WHERE v.entity=o.entity AND v.ref=o.id AND v.reason='fulfil' AND v.lot=x.lot AND v.at=j.at) GROUP BY l.id) q)`
/** One invoice or parcel, or every handover of one month, exactly as the books recorded it. */
async function sales(c: Ctx, d: Row, find: (code: string, stop: boolean, more?: Partial<Finding>) => void): Promise<{ document: Row | null; lines: Row[] }> {
  if (monthly(d.template)) {
    if (!d.month) return { document: null, lines: [] }
    const rows = await c.db.all(`SELECT o.id,o.number,o.origin,j.day,-sum(CASE WHEN l.account IN ('revenue','tax_payable') THEN l.amount ELSE 0 END) net,-sum(CASE WHEN l.account='tax_payable' THEN l.amount ELSE 0 END) tax,-sum(CASE WHEN l.account='shipping_income' THEN l.amount ELSE 0 END) fee,
      EXISTS(SELECT 1 FROM doc f WHERE f.entity=o.entity AND f.kind='filing' AND f.state IN ('approved','pending','acknowledged','rejected') AND json_extract(f.data,'$.template') IN ('coretax','myinvois') AND json_extract(f.data,'$.order')=o.id) own,o.total,${rounded} rounded
      FROM journal j JOIN hold h ON h.id=substr(j.ref,8) JOIN orders o ON o.id=h.order_id JOIN journal_line l ON l.journal=j.id WHERE j.entity=?1 AND j.day BETWEEN ?2||'-01' AND ?2||'-31' AND j.ref LIKE 'fulfil:%' GROUP BY j.id ORDER BY o.number,j.day LIMIT ${LIMIT + 1}`, c.entity, d.month)
    if (await monthGone(c, d.month)) find('MONTH_ARCHIVED', true)
    if (rows.length > LIMIT) find('TOO_MANY', true, { n: LIMIT })
    if (d.month >= dayIn(c.actor.market, c.now).slice(0, 7)) find('MONTH_OPEN', true)
    const numbers = (xs: Row[]) => ({ n: new Set(xs.map(x => x.id)).size, list: [...new Set(xs.map(x => x.number as string))].slice(0, 20) })
    const own = rows.filter(r => r.own); if (own.length) find('OWN_DOCUMENT', false, numbers(own))
    let kept = rows.filter(r => !r.own)
    if (d.template === 'myinvois_month') {
      const market = kept.filter(r => !['pos', 'web'].includes(r.origin)); if (market.length) find('PLATFORM_SALES', false, numbers(market))
      kept = kept.filter(r => ['pos', 'web'].includes(r.origin)); const big = kept.filter(r => r.total > OVER); if (big.length) find('OVER_LIMIT', true, numbers(big)); kept = kept.filter(r => r.total <= OVER)
    }
    // A business buyer needs an invoice of its own for each parcel, so the parcels without one are named here.
    const trade = await c.db.all("SELECT p.id FROM journal j JOIN trade_parcel p ON p.id=substr(j.ref,7) WHERE j.entity=?1 AND j.day BETWEEN ?2||'-01' AND ?2||'-31' AND j.ref LIKE 'trade:%' AND NOT EXISTS(SELECT 1 FROM doc f WHERE f.entity=?1 AND f.kind='filing' AND f.state IN ('approved','pending','acknowledged','rejected') AND json_extract(f.data,'$.template') IN ('coretax','myinvois') AND json_extract(f.data,'$.parcel')=p.id) ORDER BY j.day,p.id", c.entity, d.month)
    if (trade.length) find('TRADE_SALES', false, { n: trade.length, list: trade.slice(0, 20).map(p => tradeNumber(p.id)) })
    const came = await c.db.all("SELECT parcel id FROM trade_back WHERE entity=? AND substr(day,1,7)=? GROUP BY parcel ORDER BY parcel", c.entity, d.month); if (came.length) find('TRADE_BACK', false, { n: came.length, list: came.slice(0, 20).map(p => tradeNumber(p.id)) })
    // Money for goods that never left was never on a tax document, so its way back needs no note.
    const back = await c.db.one("SELECT count(*) n FROM refund WHERE entity=? AND state='confirmed' AND rma IS NOT NULL AND substr(day,1,7)=?", c.entity, d.month); if (back!.n) find('REFUNDS', false, { n: back!.n })
    // A marketplace pays its buyer back itself and takes the money off a payout. Malaysia's file leaves its orders out.
    if (d.template === 'coretax_retail') {
      const took = await c.db.all("SELECT o.id,o.number FROM statement s INDEXED BY statement_day CROSS JOIN statement_line x ON x.statement=s.id CROSS JOIN orders o ON o.id=x.order_id WHERE s.entity=?1 AND s.day BETWEEN ?2||'-01' AND ?2||'-31' AND s.state='current' AND x.kind='refund' AND EXISTS(SELECT 1 FROM hold h WHERE h.order_id=o.id AND h.state='done') GROUP BY o.id HAVING sum(x.amount-x.back)<0 ORDER BY o.number", c.entity, d.month)
      if (took.length) find('MARKET_REFUNDS', false, numbers(took))
    }
    const sum = (k: string) => kept.reduce((a, r) => a + r[k], 0)
    return { document: { number: d.month, day: d.month + '-01', currency: c.actor.currency, total: sum('net') + sum('fee'), tax: sum('tax'), fee: sum('fee') }, lines: kept.map(r => ({ number: r.number, day: r.day, name: r.number, code: r.origin, qty: 1, cancelled: 0, unit: r.net, discount: 0, net: r.net, tax: r.tax, fee: r.fee, rounded: r.rounded })) }
  }
  if (d.parcel) {
    const p = await c.db.one(`SELECT p.id,p.qty,p.back,k.code,s.name,j.day,-sum(CASE WHEN l.account IN ('revenue:trade','tax_payable') THEN l.amount ELSE 0 END) net,-sum(CASE WHEN l.account='tax_payable' THEN l.amount ELSE 0 END) tax FROM trade_parcel p JOIN sku k ON k.id=p.sku JOIN scent s ON s.id=k.scent JOIN journal j ON j.entity=p.entity AND j.ref='trade:'||p.id JOIN journal_line l ON l.journal=j.id WHERE p.id=? AND p.entity=? GROUP BY p.id`, d.parcel, c.entity)
    if (!p) { find('NOT_SENT', true); return { document: null, lines: [] } }
    // The invoice is for what was sent. What came back later needs a note of its own.
    if (p.back) find('PARCEL_BACK', false, { n: p.back })
    return { document: { id: p.id, number: tradeNumber(p.id), day: p.day, currency: c.actor.currency, total: p.net, tax: p.tax, fee: 0, state: 'sent' }, lines: [{ code: p.code, name: p.name, qty: p.qty, cancelled: 0, unit: p.net / p.qty, discount: 0, net: p.net, tax: p.tax }] }
  }
  const o = d.order ? await c.db.one('SELECT id,number,day,currency,total,tax,fee,state FROM orders WHERE id=? AND entity=?', d.order, c.entity) : null; if (!o) return { document: null, lines: [] }
  const lines = (await c.db.all('SELECT snapshot,qty,cancelled,unit,discount,net,tax FROM order_line WHERE order_id=? ORDER BY id', o.id)).map(({ snapshot, ...l }): Row => { const s = JSON.parse(snapshot), left = l.qty - l.cancelled; return { code: s.code, name: s.name, tax_rule: s.taxRule, ...l, net: part(l.net, l.qty, left), tax: part(l.tax, l.qty, left), discount: part(l.discount, l.qty, left) } })
  return { document: o, lines: lines.filter(l => l.qty > l.cancelled) }
}
const tradeNumber = (parcel: string) => 'T-' + parcel.slice(-8).toUpperCase()
const needs = (o: Row | null, keys: string[]) => keys.filter(k => !String(o?.[k] ?? '').trim())

export async function packet(c: Ctx, d: Row, self: { id: string; state: string }): Promise<Packet> {
  const findings: Finding[] = [], find = (code: string, stop: boolean, more: Partial<Finding> = {}) => { findings.push({ code, stop, ...more }) }
  const kept = await c.db.one("SELECT data FROM doc WHERE entity=? AND kind='tax_profile' AND state='approved' ORDER BY updated DESC LIMIT 1", c.entity), seller: Row | null = kept ? JSON.parse(kept.data) : null
  const { document, lines } = await sales(c, d, find), out = (file: Packet['file']): Packet => ({ document, lines, findings, seller, file: findings.some(f => f.stop) ? null : file })
  if (d.template === 'internal') return out(null)
  const t = d.template as Exclude<Layout, 'internal'>
  if (d.template_version !== layouts[t]) find('VERSION', true, { list: [layouts[t]] })
  if (!lines.length) find('NO_SALES', true)
  if (self.state === 'draft') for (const r of once(c, d, self.id)) if (!(await c.db.one(`SELECT ${r.sql} ok`, ...r.args))!.ok) find(r.code, true)
  if (!taxCodes[t].includes(d.tax_code)) find('TAX_CODE', true)
  if (!seller) find('NO_SELLER', true)
  if (document?.fee && c.actor.market === 'ID') find('DELIVERY_FEE', true, { n: document.fee })
  const missing = (who: 'SELLER_FIELD' | 'BUYER_FIELD', keys: string[]) => keys.forEach(field => find(who, true, { field }))
  const total = lines.reduce((a, l) => a + l.net, 0), tax = lines.reduce((a, l) => a + l.tax, 0)

  if (c.actor.market === 'ID') {
    if (seller) { if (!/^\d{16}$/.test(seller.tax_id)) find('SELLER_FIELD', true, { field: 'tax_id' }); if (t === 'coretax' && !/^\d{22}$/.test(seller.branch_id ?? '')) find('SELLER_FIELD', true, { field: 'branch_id' }) }
    // PMK 131/2024: ordinary goods carry 12% on 11/12 of the price. Code 01 carries 12% on the full price.
    const reduced = d.tax_code === 'ID04' || d.tax_code === 'Normal', charged = !['07', '08', 'NoVAT'].includes(d.tax_code), other = (base: number) => reduced ? base * 11 / 12 : base
    const off = lines.filter(l => charged ? Math.abs(other(l.net - l.tax) * 0.12 - l.tax) > (l.rounded ?? 1) : d.tax_code === 'NoVAT' && l.tax !== 0).length; if (off) find('TAX_MISMATCH', true, { n: off })
    if (t === 'coretax_retail') {
      const cols = ['TrxCode', 'BuyerName', 'BuyerIdOpt', 'BuyerIdNumber', 'GoodServiceOpt', 'SerialNo', 'TransactionDate', 'TaxBaseSellingPrice', 'OtherTaxBaseSellingPrice', 'VAT', 'STLG', 'Info']
      const rows = lines.map(l => [d.tax_code, '-', 'NIK', NIL, 'A', l.number, slash(l.day), l.net - l.tax, Math.round(other(l.net - l.tax)), l.tax, 0, ''])
      return out({ name: `digunggung-${d.month}.csv`, type: 'text/csv', text: [cols, ...rows].map(r => r.map(cell).join(',')).join('\r\n') + '\r\n' })
    }
    const own = d.buyer_id_type === 'TIN'; missing('BUYER_FIELD', needs(d, ['buyer_name', 'buyer_id_type', 'buyer_id', 'buyer_address']))
    if (d.buyer_id && ['TIN', 'NIK'].includes(d.buyer_id_type) && !/^\d{16}$/.test(d.buyer_id)) find('BUYER_FIELD', true, { field: 'buyer_id' })
    if (own && !/^\d{22}$/.test(d.buyer_branch ?? '')) find('BUYER_FIELD', true, { field: 'buyer_branch' })
    if (d.buyer_id_type && !['TIN', 'NIK', 'PASSPORT', 'OTHER'].includes(d.buyer_id_type)) find('BUYER_FIELD', true, { field: 'buyer_id_type' })
    const goods = lines.map((l): Node => {
      const qty = l.qty - l.cancelled, base = l.net - l.tax, less = l.net ? round2(l.discount * base / l.net) : 0, dpp = round2(other(base))
      return ['GoodService', [['Opt', 'A'], ['Code', '000000'], ['Name', `${l.name} ${l.code}`], ['Unit', 'UM.0021'], ['Price', two((base + less) / qty)], ['Qty', qty], ['TotalDiscount', two(less)], ['TaxBase', two(base)], ['OtherTaxBase', two(dpp)], ['VATRate', 12], ['VAT', two(dpp * 0.12)], ['STLGRate', 0], ['STLG', 0]]]
    })
    return out({
      name: `faktur-keluaran-${document?.number ?? ''}.xml`, type: 'application/xml', text: head + xml(['TaxInvoiceBulk', [['TIN', seller?.tax_id ?? ''], ['ListOfTaxInvoice', [['TaxInvoice', [
        ['TaxInvoiceDate', document?.day ?? ''], ['TaxInvoiceOpt', 'Normal'], ['TrxCode', String(d.tax_code ?? '').slice(2)], ['AddInfo', ''], ['CustomDoc', ''], ['CustomDocMonthYear', ''], ['RefDesc', document?.number ?? ''], ['FacilityStamp', ''], ['SellerIDTKU', seller?.branch_id ?? ''],
        ['BuyerTin', own ? d.buyer_id : NIL], ['BuyerDocument', ({ TIN: 'TIN', NIK: 'National ID', PASSPORT: 'Passport', OTHER: 'Other ID' } as Row)[d.buyer_id_type] ?? ''], ['BuyerCountry', d.buyer_country || 'IDN'], ['BuyerDocumentNumber', own ? '-' : d.buyer_id ?? ''], ['BuyerName', d.buyer_name ?? ''], ['BuyerAdress', d.buyer_address ?? ''], ['BuyerEmail', d.buyer_email ?? ''], ['BuyerIDTKU', own ? d.buyer_branch : '000000'],
        ['ListOfGoodService', goods]]]]]], { 'xmlns:xsi': 'http://www.w3.org/2001/XMLSchema-instance', 'xsi:noNamespaceSchemaLocation': 'TaxInvoice.xsd' }])
    })
  }

  missing('SELLER_FIELD', seller ? needs(seller, ['legal_name', 'tax_id', 'reg_no', 'msic', 'activity', 'street', 'city', 'state_code', 'phone', ...(d.tax_code === 'MY01' ? ['sst_no'] : [])]) : [])
  const month = t === 'myinvois_month', type = String(d.tax_code ?? '').replace('MY', '')
  if (!month) missing('BUYER_FIELD', needs(d, ['buyer_name', 'buyer_tin', 'buyer_id_type', 'buyer_id', 'buyer_address', 'buyer_city', 'buyer_state', 'buyer_phone']))
  if (!month && d.buyer_id_type && !['BRN', 'NRIC', 'PASSPORT', 'ARMY'].includes(d.buyer_id_type)) find('BUYER_FIELD', true, { field: 'buyer_id_type' })
  if (!month && d.buyer_id_type !== 'BRN' && String(d.buyer_id ?? '').length > 12) find('BUYER_FIELD', true, { field: 'buyer_id' })
  if (d.tax_code === 'MYE' && !d.tax_exemption) find('BUYER_FIELD', true, { field: 'tax_exemption' })
  if (type !== '01' && tax) find('TAX_MISMATCH', true, { n: lines.filter(l => l.tax).length })
  const rates = new Set(lines.map(l => Number(String(l.tax_rule ?? '').split(':')[1] ?? NaN)).filter(Number.isFinite)); if (rates.size > 1) find('MIXED_RATES', true)
  const rm = (sen: number) => (sen / 100).toFixed(2), cash = { currencyID: 'MYR' }, un = { schemeID: 'UN/ECE 5153', schemeAgencyID: '6' }, fee = document?.fee ?? 0
  const taxed = (base: number, sum: number, line: boolean): Node => ['cac:TaxTotal', [['cbc:TaxAmount', rm(sum), cash], ['cac:TaxSubtotal', [['cbc:TaxableAmount', rm(base), cash], ['cbc:TaxAmount', rm(sum), cash], ...(line ? [['cbc:Percent', base && sum ? (Math.round(sum * 1000 / base) / 10).toFixed(2) : '0.00'] as Node] : []), ['cac:TaxCategory', [['cbc:ID', type], ...(type === 'E' ? [['cbc:TaxExemptionReason', d.tax_exemption ?? ''] as Node] : []), ['cac:TaxScheme', [['cbc:ID', 'OTH', un]]]]]]]]]
  const item = (n: number, name: string, code: string, qty: number, base: number, sum: number): Node => ['cac:InvoiceLine', [['cbc:ID', n], ['cbc:InvoicedQuantity', qty, { unitCode: 'C62' }], ['cbc:LineExtensionAmount', rm(base), cash], taxed(base, sum, true), ['cac:Item', [['cbc:Description', name.slice(0, 300)], ['cac:CommodityClassification', [['cbc:ItemClassificationCode', code, { listID: 'CLASS' }]]]]], ['cac:Price', [['cbc:PriceAmount', rm(base / qty), cash]]], ['cac:ItemPriceExtension', [['cbc:Amount', rm(base), cash]]]]]
  const party = (p: Row, ids: [string, string][], first: Node[]): Node => ['cac:Party', [...first, ...ids.map(([k, v]): Node => ['cac:PartyIdentification', [['cbc:ID', v || 'NA', { schemeID: k }]]]), ['cac:PostalAddress', [['cbc:CityName', p.city ?? ''], ['cbc:PostalZone', p.postcode ?? ''], ['cbc:CountrySubentityCode', p.state ?? ''], ['cac:AddressLine', [['cbc:Line', p.address]]], ['cac:Country', [['cbc:IdentificationCode', p.country ?? '', { listID: 'ISO3166-1', listAgencyID: '6' }]]]]], ['cac:PartyLegalEntity', [['cbc:RegistrationName', p.name]]], ['cac:Contact', [['cbc:Telephone', p.phone], ['cbc:ElectronicMail', p.email || 'NA']]]]]
  const s = seller ?? {}, buyer = month ? { name: 'General Public', address: 'NA', phone: 'NA' } : { name: d.buyer_name, address: d.buyer_address, city: d.buyer_city, postcode: d.buyer_postcode, state: d.buyer_state, country: d.buyer_country || 'MYS', phone: d.buyer_phone, email: d.buyer_email }
  const items = month ? chains(lines as (Row & { number: string })[]).map((g, i) => { const base = g.reduce((a, l) => a + l.net - l.tax + l.fee, 0), sum = g.reduce((a, l) => a + l.tax, 0); return item(i + 1, 'Receipt ' + g[0].number + (g.length > 1 ? ' - ' + g.at(-1)!.number : ''), '004', 1, base, sum) })
    : [...lines.map((l, i) => item(i + 1, `${l.name} ${l.code}`, '022', l.qty - l.cancelled, l.net - l.tax, l.tax)), ...(fee ? [item(lines.length + 1, 'Delivery', '022', 1, fee, 0)] : [])]
  const base = total - tax + fee, at = new Date(c.now).toISOString(), text = head + xml(['Invoice', [
    ['cbc:ID', month ? 'CONS-' + d.month : document?.number ?? ''], ['cbc:IssueDate', at.slice(0, 10)], ['cbc:IssueTime', at.slice(11, 19) + 'Z'], ['cbc:InvoiceTypeCode', '01', { listVersionID: '1.0' }], ['cbc:DocumentCurrencyCode', 'MYR'], ['cbc:TaxCurrencyCode', 'MYR'],
    ['cac:AccountingSupplierParty', [party({ name: s.legal_name, address: s.street, city: s.city, postcode: s.postcode, state: s.state_code, country: 'MYS', phone: s.phone, email: s.email }, [['TIN', s.tax_id], ['BRN', s.reg_no], ['SST', s.sst_no], ['TTX', '']], [['cbc:IndustryClassificationCode', s.msic ?? '', { name: s.activity ?? '' }]])]],
    ['cac:AccountingCustomerParty', [party(buyer, month ? [['TIN', 'EI00000000010'], ['BRN', ''], ['SST', ''], ['TTX', '']] : [['TIN', d.buyer_tin], [d.buyer_id_type ?? 'BRN', d.buyer_id], ['SST', d.buyer_sst], ['TTX', '']], [])]],
    taxed(base, tax, false), ['cac:LegalMonetaryTotal', [['cbc:LineExtensionAmount', rm(base), cash], ['cbc:TaxExclusiveAmount', rm(base), cash], ['cbc:TaxInclusiveAmount', rm(base + tax), cash], ['cbc:PayableAmount', rm(base + tax), cash]]], ...items],
    { xmlns: 'urn:oasis:names:specification:ubl:schema:xsd:Invoice-2', 'xmlns:cac': 'urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2', 'xmlns:cbc': 'urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2' }])
  if (new TextEncoder().encode(text).length > 300000) find('TOO_LARGE', true)
  return out({ name: `myinvois-${month ? d.month : document?.number ?? ''}.xml`, type: 'application/xml', text })
}
