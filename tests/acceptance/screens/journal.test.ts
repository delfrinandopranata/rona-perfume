// A journal article whose words change after it was public: the refusal, the correction and what a reader sees.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const iso = (n: number) => new Date(Date.now() + n * 86400000 + 8 * 3600000).toISOString().slice(0, 10)
const act = async (p: any, op: string, input: Row): Promise<Row> => { const a = await p.evaluate(async ([op, input]: any) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [op, input]); assert.ok(!a.error, op + ' ' + JSON.stringify(a.error)); return a }
const shot = async (p: any, name: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${name}.png`, fullPage: true }) }

for (const [market, size] of [['ID', undefined], ['MY', small]] as const) test(`[R113] ${market}: a changed article asks for its correction, and the reader sees it in their language`, async () => {
  const p = await x.staff('marketing', market, '/staff', size), o = await x.staff('owner', market, '/staff'), slug = 'amount-' + market.toLowerCase(); await setLang(p, 2)
  const approver = await x.staff('safety', market, '/staff'), data = { slug, type: 'story', title_id: 'Takaran vial', title_ms: 'Sukatan vial', title_en: 'How much a vial holds', body_id: 'Dua mililiter.', body_ms: 'Dua mililiter.', body_en: 'Two millilitres.', markets: [market], embargo: iso(-1), expires: iso(60) }
  const { id } = await act(p, 'doc.save', { kind: 'article', data }); const out = async (rev: number) => { await act(p, 'doc.move', { id, rev, to: 'review', reason: 'Ready' }); await act(approver, 'doc.move', { id, rev, to: 'approved', reason: 'Read' }) }; await out(1)
  await act(p, 'doc.save', { kind: 'article', id, rev: 1, data: { ...data, body_en: 'Three millilitres.' } })
  await p.goto(x.base + '/staff/publishing?part=article'); await p.locator('main tbody tr, main li').filter({ hasText: data.title_en }).first().getByRole('button').first().click(); const d = p.locator('dialog[open]').last(); await d.waitFor(); const why = d.getByLabel(/^Reason/).first(); if (await why.count()) await why.fill('Ready')
  await d.getByRole('button', { name: 'Send for review' }).first().click(); await d.getByText('This article was public and its words changed.', { exact: false }).first().waitFor(); assert.deepEqual(await sound(p, 'the refusal'), []); await shot(p, market + '-refused')
  await d.getByRole('button', { name: /^Edit/ }).first().click(); const f = p.locator('dialog[open]').last(); await f.getByLabel(/^Correction, English/).fill('A vial holds three millilitres, not two.'); await f.getByLabel(/^Correction, Malay/).fill('Vial berisi tiga mililiter, bukan dua.'); await f.getByLabel(/^Correction, Indonesian/).fill('Vial berisi tiga mililiter, bukan dua.'); assert.deepEqual(await sound(p, 'the form'), []); await shot(p, market + '-form'); await f.locator('button[type=submit]').last().click(); await f.getByLabel(/^Correction, English/).waitFor({ state: 'detached' }); await out(3)
  for (const [l, words] of [['id', 'bukan dua'], ['en', 'not two']] as const) { await o.goto(`${x.base}/${market.toLowerCase()}/${l}/journal/${slug}`); await o.getByText(words, { exact: false }).first().waitFor() }
  assert.deepEqual(await sound(o, 'the article'), []); await shot(o, market + '-article')
})
