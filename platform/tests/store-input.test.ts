import assert from 'node:assert/strict'
import test from 'node:test'
import { countCash, denominations, handed } from '../web/src/staff/store/cash.ts'
import { WedgeReader, gtinCheckDigit, readScan } from '../web/src/staff/store/scan.ts'

// The amount reader sits beside the language switch, which expects a page.
Object.assign(globalThis, { document: { documentElement: {} } })
const { fromWall, wall } = await import(new URL('../web/src/lib/format.ts', import.meta.url).href) as { fromWall: (text: string, tz: string) => number; wall: (at: number, tz: string) => string }
const { pair, readBank } = await import(new URL('../web/src/staff/store/bank.ts', import.meta.url).href) as { pair: (lines: { id: string; reference: string; amount: number }[], paid: { id: string; kind: string; amount: number; reference: string }[]) => Map<string, { sure: boolean; to: { id: string } }>; readBank: (text: string, currency: string) => { rows: { day: string; reference: string; amount: number }[]; bad: number[] } }

test('a scan is cleaned, and a misread barcode is refused', () => {
  const twelve = '899123456789', good = twelve + gtinCheckDigit(twelve), wrong = twelve + (gtinCheckDigit(twelve) + 1) % 10
  assert.deepEqual(readScan(` ${good}\n`).ok, true)
  assert.deepEqual(readScan(wrong), { ok: false, reason: 'CHECK_DIGIT' })
  assert.deepEqual(readScan('  '), { ok: false, reason: 'EMPTY' })
  assert.deepEqual(readScan('<script>'), { ok: false, reason: 'CHARACTERS' })
  assert.deepEqual(readScan('A'.repeat(65)), { ok: false, reason: 'LENGTH' })
})
test('a keyboard scanner is told apart from typing', () => {
  const type = (gap: number) => { const w = new WedgeReader(); let at = 0, out: string | null | undefined = null; for (const k of [...'RONA-KT-30', 'Enter']) { at += gap; out = w.key(k, at) } return out }
  assert.equal(type(8), 'RONA-KT-30'); assert.ok(!type(300))
})
test('the till offers the sums that customers hand over, and always the one in the largest notes', () => {
  assert.deepEqual(handed('IDR', 429000), [429000, 430000, 450000, 500000]); assert.deepEqual(handed('IDR', 39000), [39000, 40000, 50000, 100000]); assert.deepEqual(handed('IDR', 1118000), [1118000, 1120000, 1150000, 1200000])
  assert.deepEqual(handed('MYR', 14200), [14200, 14500, 15000, 20000]); assert.deepEqual(handed('IDR', 500000), [500000]); assert.deepEqual(handed('IDR', 0), [])
})
test('cash is counted in whole minor units of its own currency', () => {
  const id = Object.fromEntries(denominations.IDR.map(d => [d.id, 0])), my = Object.fromEntries(denominations.MYR.map(d => [d.id, 0]))
  assert.equal(countCash('IDR', { ...id, 'note-100000': 3, 'note-2000': 2 }), 304000)
  assert.equal(countCash('MYR', { ...my, 'note-5000': 1, 'coin-5': 3 }), 5015)
})
test('bank lines are read exactly, and an unclear line is named', () => {
  assert.deepEqual(readBank('2026-12-24; TRF-1; 389.000\n\n2026-12-23\tQR-2\t-12.500', 'IDR'), { rows: [{ day: '2026-12-24', reference: 'TRF-1', amount: 389000 }, { day: '2026-12-23', reference: 'QR-2', amount: -12500 }], bad: [] })
  assert.deepEqual(readBank('2026-12-24; TRF-1; 119.00', 'MYR').rows[0].amount, 11900)
  assert.deepEqual(readBank('2026-02-30; A; 5\n2026-12-24; ; 5\n2026-12-24; B; five\n2026-12-24; C; 5; extra', 'IDR').bad, [1, 2, 3, 4])
})
test('a bank line is sure of its payment only when amount and number both agree, once', () => {
  const pay = (id: string, reference: string, amount: number) => ({ id, kind: 'tender', reference, amount }), line = (id: string, reference: string, amount: number) => ({ id, reference, amount }), see = (l: ReturnType<typeof line>[], p: ReturnType<typeof pay>[]) => [...pair(l, p)].map(([k, v]) => [k, v.to.id, v.sure])
  assert.deepEqual(see([line('b', 'IBG trf 1041 AINA', 11900)], [pay('p', 'TRF-1041', 11900), pay('q', 'TRF-1042', 11900)]), [['b', 'p', true]])
  assert.deepEqual(see([line('b', 'TRF-10411', 11900)], [pay('p', 'TRF-1041', 11900), pay('q', 'TRF-9', 11900)]), [], 'a longer number is another number')
  assert.deepEqual(see([line('b', 'TRF-1041', 12000)], [pay('p', 'TRF-1041', 11900)]), [], 'another amount is never offered')
  assert.deepEqual(see([line('b', 'UNKNOWN', 11900)], [pay('p', 'TRF-1041', 11900)]), [['b', 'p', false]], 'the only payment of that amount has to be looked at')
  assert.deepEqual(see([line('b', 'UNKNOWN', 5), line('c', 'OTHER', 5)], [pay('p', 'TRF-1041', 5)]), [], 'two lines and one payment is a question')
  assert.ok(see([line('b', 'TRF-1041', 5), line('c', 'TRF-1041 again', 5)], [pay('p', 'TRF-1041', 5)]).every(x => !x[2]), 'one payment is never sure for two lines')
  assert.ok(see([line('b', 'QR 12', 5)], [pay('p', '12', 5)]).every(x => !x[2]), 'a very short number proves nothing')
})
test('a time is read on the wall clock of the store, whatever the device says', () => {
  for (const [tz, iso] of [['Asia/Jakarta', '2026-12-28T02:00:00Z'], ['Asia/Makassar', '2026-12-28T01:00:00Z'], ['Asia/Jayapura', '2026-12-28T00:00:00Z'], ['Asia/Kuala_Lumpur', '2026-12-28T01:00:00Z']]) { assert.equal(fromWall('2026-12-28T09:00', tz), Date.parse(iso)); assert.equal(wall(Date.parse(iso), tz), '2026-12-28T09:00') }
  assert.equal(wall(fromWall('2027-01-01T00:00', 'Asia/Makassar'), 'Asia/Makassar'), '2027-01-01T00:00'); assert.equal(wall(fromWall('2026-07-01T12:30', 'Europe/Berlin'), 'Europe/Berlin'), '2026-07-01T12:30')
})
