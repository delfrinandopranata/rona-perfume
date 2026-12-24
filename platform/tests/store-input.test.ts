import assert from 'node:assert/strict'
import test from 'node:test'
import { countCash, denominations } from '../web/src/staff/store/cash.ts'
import { WedgeReader, gtinCheckDigit, readScan } from '../web/src/staff/store/scan.ts'

// The amount reader sits beside the language switch, which expects a page.
Object.assign(globalThis, { document: { documentElement: {} } })
const { readBank } = await import(new URL('../web/src/staff/store/bank.ts', import.meta.url).href) as { readBank: (text: string, currency: string) => { rows: { day: string; reference: string; amount: number }[]; bad: number[] } }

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
