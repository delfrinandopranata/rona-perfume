// The camera reader is tried on drawn pictures: clean, noisy, blurred, tilted, unevenly lit, sideways and upside down.
import assert from 'node:assert/strict'
import test from 'node:test'
import { bars, readPicture } from '../web/src/staff/store/barcode.ts'
import { gtinCheckDigit } from '../web/src/staff/store/scan.ts'

const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'], R = L.map(x => x.replace(/./g, c => String(1 - +c))), G = R.map(x => [...x].reverse().join('')), P = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL']
export const ean = (c: string) => c.length === 13 ? '101' + [...c.slice(1, 7)].map((d, i) => (P[+c[0]][i] === 'L' ? L : G)[+d]).join('') + '01010' + [...c.slice(7)].map(d => R[+d]).join('') + '101' : '101' + [...c.slice(0, 4)].map(d => L[+d]).join('') + '01010' + [...c.slice(4)].map(d => R[+d]).join('') + '101'
const c128 = (s: string) => bars(s).map((n, i) => (i % 2 ? '0' : '1').repeat(n)).join('')
let seed = 7; const rnd = () => (seed = seed * 48271 % 2147483647) / 2147483647
function draw(bits: string, { module = 3, w = 640, h = 400, noise = 0, blur = 0, tilt = 0, shade = 0 } = {}) {
  const data = new Uint8Array(w * h), x0 = (w - bits.length * module) / 2, ink = (x: number) => bits[Math.floor((x - x0) / module)] === '1' ? 35 : 215
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = 0, n = 0; const sx = x + (y - h / 2) * tilt; for (let d = -blur; d <= blur; d += .25) { v += y > h * .2 && y < h * .8 ? ink(sx + d) : 215; n++ } data[y * w + x] = Math.max(0, Math.min(255, v / n * (1 - shade * x / w) + (rnd() - .5) * noise)) }
  return { width: w, height: h, data }
}
const turn = (p: ReturnType<typeof draw>) => { const data = new Uint8Array(p.data.length); for (let y = 0; y < p.height; y++) for (let x = 0; x < p.width; x++) data[x * p.height + p.height - 1 - y] = p.data[y * p.width + x]; return { width: p.height, height: p.width, data } }

test('R053 product barcodes and lot labels are read from a picture', () => {
  for (const code of ['8991234567891', '9551234567892', '0012345678905', '4006381333931'].map(c => c.slice(0, 12) + gtinCheckDigit(c.slice(0, 12)))) assert.equal(readPicture(draw(ean(code))), code)
  assert.equal(readPicture(draw(ean('96385074'))), '96385074')
  for (const text of ['S01-A1', 'P01-NEW', 'R-000001', '2027/04:x_9.b']) assert.equal(readPicture(draw(c128(text), { module: 2 })), text)
})
test('R053 a poor picture still reads, or reads nothing', () => {
  const code = '8991234567891'.slice(0, 12) + gtinCheckDigit('899123456789'), p = (o: object) => readPicture(draw(ean(code), o))
  assert.equal(p({ noise: 40 }), code); assert.equal(p({ blur: 1.5 }), code); assert.equal(p({ tilt: .2, noise: 20 }), code); assert.equal(p({ shade: .5, noise: 20 }), code); assert.equal(p({ module: 1.7, noise: 10 }), code)
  const side = turn(draw(ean(code))); assert.equal(readPicture(side), code); assert.equal(readPicture(turn(turn(draw(ean(code), { noise: 20 })))), code)
  const wrong = code.slice(0, 12) + (+code[12] + 1) % 10; assert.equal(readPicture(draw(ean(wrong))), null)
  let misread = 0; for (let i = 0; i < 60; i++) { const got = p({ h: 100, noise: 60 + i * 3, blur: 1 + i / 20, module: 2 + i % 3 }); if (got && got !== code) misread++ } assert.equal(misread, 0)
  assert.equal(readPicture(draw('', { noise: 255 })), null)
})
test('R055 only plain characters can be drawn as bars', () => { assert.throws(() => bars('Struk №1')); assert.throws(() => bars('')); assert.equal(bars('A').reduce((a, b) => a + b, 0), 11 * 3 + 13) })
