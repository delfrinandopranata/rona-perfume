// Two records of one kind can be told apart in their list, and a text in three languages is shown in the reader's.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const act = async (p: any, op: string, input: Row): Promise<Row> => { const a = await p.evaluate(async ([op, input]: any) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [op, input]); assert.ok(!a.error, op + ' ' + JSON.stringify(a.error)); return a }
const view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path), shot = async (p: any, name: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${name}.png`, fullPage: true }) }

for (const [market, size, lang] of [['ID', undefined, 0], ['MY', small, 1], ['ID', small, 2]] as const) test(`[R007] ${market} ${lang}: records in a list can be told apart`, async () => {
  const open = async (who: string, path: string) => { const p = await x.staff(who, market, '/staff', size); await setLang(p, lang); return { p, go: async () => { await p.goto(x.base + path); await p.locator('main tr').nth(1).waitFor(); return (await p.locator('main tr').allInnerTexts()).join('\n') } } }, save = (p: any, kind: string, data: Row, subject = '') => act(p, 'doc.save', { kind, subject, data })
  const f = await open('finance', '/staff/prices?part=tax'); for (const [rate_bp, starts] of [[1100, '2027-03-01'], [1200, '2027-09-01']] as const) await save(f.p, 'tax', { tax_class: 'gift-' + lang, label: 'Example tax', rate_bp, inclusive: true, starts, invoice: 'Example', evidence: ['Example'] })
  const taxes = (await f.go()).split('\n').filter(l => l.includes('gift-' + lang)); assert.equal(taxes.length, 2); assert.ok(taxes.some(l => /11\s?%/.test(l) && /2027/.test(l)) && taxes.some(l => /12\s?%/.test(l)), taxes.join(' | ')); assert.deepEqual(await sound(f.p, 'tax rules'), []); await shot(f.p, `${market}${lang}-taxes`)
  const c = await open('care', '/staff/records/common'), said = ['Tanya', 'Soal', 'Ask']; await save(c.p, 'common', { question_id: `Tanya ${lang}?`, question_ms: `Soal ${lang}?`, question_en: `Ask ${lang}?`, answer_id: 'Jawab', answer_ms: 'Balas', answer_en: 'Reply' })
  const asked = await c.go(); assert.ok(asked.includes(`${said[lang]} ${lang}?`), asked); for (const other of said.filter(s => s !== said[lang])) assert.ok(!asked.includes(`${other} ${lang}?`), 'only in the language of the reader'); await shot(c.p, `${market}${lang}-questions`)
  const a = await open('adviser', '/staff/visits?part=refills'), sku = ((await view(a.p, 'catalogue')).items as Row[]).find(k => k.code === 'S01')!.id; for (const n of [1, 2]) await save(a.p, 'refill_job', { sku, bottle_brand: 'own', bottle_ml: 30, condition: 'good', owner_confirmed: true, source_lot: 'lo_example', bottle_lot: `ENG-${lang}${n}`, measured_ul: 30000, loss_ul: 0 })
  await a.go(); const list = a.p.locator('main table').last(); for (const n of [1, 2]) assert.equal(await list.getByText(`ENG-${lang}${n}`).count(), 1); assert.deepEqual(await sound(a.p, 'refills'), []); await shot(a.p, `${market}${lang}-bottles`)
})
