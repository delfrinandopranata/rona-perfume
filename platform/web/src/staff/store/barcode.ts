// Reads EAN, UPC and Code 128 bars from a camera picture, for browsers without a reader of their own (iPhone, Firefox, Windows).
// It also draws Code 128, used on the receipt. No image leaves the device.
export interface Picture { width: number; height: number; data: Uint8ClampedArray | Uint8Array }

const L = ['3211', '2221', '2122', '1411', '1132', '1231', '1114', '1312', '1213', '3112'].map(x => [...x].map(Number))
const G = L.map(x => [...x].reverse()), PARITY = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL']
const C128 = '212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232'.split(' ').map(x => [...x].map(Number)), STOP = [2, 3, 3, 1, 1, 1, 2]

const total = (r: number[]) => r.reduce((a, b) => a + b, 0)
/** How far measured runs are from a pattern, in modules. The runs are scaled by their own sum, so perspective matters little. */
function off(runs: number[], pattern: number[]) { const k = total(pattern) / total(runs); let d = 0; for (let i = 0; i < pattern.length; i++) d += Math.abs(runs[i] * k - pattern[i]); return d }
function best(runs: number[], set: number[][]) { let at = -1, low = 1.6, next = 99; set.forEach((p, i) => { const d = off(runs, p); if (d < low) { next = low; low = d; at = i } else if (d < next) next = d }); return next - low < .15 ? -1 : at }

/** Widths of the light and dark runs along one line, with edges placed between pixels. The first run is light. */
export function runsOf(line: ArrayLike<number>): number[] {
  const n = line.length, size = Math.max(12, Math.round(n / 24)), blocks = Math.ceil(n / size), lo: number[] = [], hi: number[] = []
  for (let b = 0; b < blocks; b++) { let a = 255, z = 0; for (let i = b * size; i < Math.min(n, (b + 1) * size); i++) { a = Math.min(a, line[i]); z = Math.max(z, line[i]) } lo.push(a); hi.push(z) }
  const edge = (i: number) => { const b = Math.floor(i / size), a = Math.min(lo[Math.max(0, b - 1)], lo[b], lo[Math.min(blocks - 1, b + 1)]), z = Math.max(hi[Math.max(0, b - 1)], hi[b], hi[Math.min(blocks - 1, b + 1)]); return z - a < 40 ? -1 : (a + z) / 2 }
  const out: number[] = []; let dark = false, from = 0
  for (let i = 1; i < n; i++) { const t = edge(i), now = line[i] < t; if (now === dark) continue; const step = line[i - 1] - line[i], x = step ? i - 1 + Math.min(1, Math.max(0, (line[i - 1] - t) / step)) : i; out.push(x - from); from = x; dark = now }
  out.push(n - from); return out
}
function ean(r: number[], i: number, digits: 8 | 13): string | null {
  const half = digits === 13 ? 6 : 4, count = 3 + half * 4 + 5 + half * 4 + 3, all = r.slice(i, i + count); if (all.length < count) return null
  const one = total(all) / (digits === 13 ? 95 : 67), quiet = 4 * one, guard = (from: number, n: number) => all.slice(from, from + n).every(x => x > one * .4 && x < one * 1.8)
  if (r[i - 1] < quiet || (r[i + count] ?? 0) < quiet || !guard(0, 3) || !guard(3 + half * 4, 5) || !guard(count - 3, 3)) return null
  let text = '', parity = ''
  for (let k = 0; k < half * 2; k++) { const at = 3 + k * 4 + (k >= half ? 5 : 0), four = all.slice(at, at + 4), d = best(four, k < half && digits === 13 ? [...L, ...G] : L); if (d < 0) return null; text += d % 10; if (k < half) parity += d < 10 ? 'L' : 'G' }
  if (digits === 13) { const first = PARITY.indexOf(parity); if (first < 0) return null; text = first + text }
  const sum = [...text].reverse().reduce((a, c, k) => a + +c * (k % 2 ? 3 : 1), 0); return sum % 10 ? null : text
}
function code128(r: number[], i: number): string | null {
  const first = r.slice(i, i + 6); if (first.length < 6) return null
  const one = total(first) / 11; if (r[i - 1] < 5 * one) return null
  const start = best(first, C128); if (start < 103) return null
  const codes = [start]; let at = i + 6
  for (;; at += 6) { const end = r.slice(at, at + 7); if (end.length === 7 && Math.abs(total(end) / 13 / one - 1) < .3 && off(end, STOP) < 1.8) break; const six = r.slice(at, at + 6); if (six.length < 6 || codes.length > 70 || Math.abs(total(six) / 11 / one - 1) > .3) return null; const c = best(six, C128); if (c < 0 || c > 102) return null; codes.push(c) }
  const check = codes.pop()!; if (codes.length < 2 || codes.reduce((a, c, k) => a + c * (k || 1), 0) % 103 !== check) return null
  let set = start, text = '', shift = 0
  for (const c of codes.slice(1)) {
    const use = shift || set; shift = 0
    if (use === 105) { if (c < 100) text += String(c).padStart(2, '0'); else if (c === 100) set = 104; else if (c === 101) set = 103 }
    else if (c < 96) text += String.fromCharCode(use === 103 && c > 63 ? c - 64 : c + 32)
    else if (c === 98) shift = use === 104 ? 103 : 104
    else if (c === 99) set = 105
    else if (c === 100 && use === 103) set = 104
    else if (c === 101 && use === 104) set = 103
  }
  return text || null
}
export function readLine(line: ArrayLike<number>): string | null {
  const r = runsOf(line)
  for (const way of [r, [...r].reverse()]) { if (way.length % 2 === 0) way.unshift(0); for (let i = 1; i < way.length - 40; i += 2) { const hit = ean(way, i, 13) ?? ean(way, i, 8) ?? code128(way, i); if (hit) return hit } }
  return null
}
/** Looks along lines across and down the picture. Two lines must agree, because a check digit alone lets one misread in ten through. */
export function readPicture({ width: w, height: h, data }: Picture, lines = 24): string | null {
  const step = data.length / (w * h), seen = new Map<string, number>(), grey = (i: number) => step === 1 ? data[i] : (data[i * step] * 77 + data[i * step + 1] * 150 + data[i * step + 2] * 29) >> 8
  for (let k = 0; k < lines; k++) for (const down of [false, true]) {
    // From the middle outwards: people hold the code in the centre.
    const off = (k % 2 ? 1 : -1) * Math.ceil(k / 2) / lines * .9, n = down ? h : w, across = Math.round((down ? w : h) * (.5 + off)), line = new Uint8Array(n)
    for (let i = 0; i < n; i++) line[i] = down ? grey(i * w + across) : grey(across * w + i)
    const hit = readLine(line); if (hit) { const c = (seen.get(hit) ?? 0) + 1; if (c > 1) return hit; seen.set(hit, c) }
  }
  return null
}
/** Code 128 set B as run widths, dark first. Used to print a number that a scanner can read back. */
export function bars(text: string): number[] {
  if (!/^[ -~]{1,40}$/.test(text)) throw new RangeError('CHARACTERS')
  const codes = [104, ...[...text].map(c => c.charCodeAt(0) - 32)]
  return [...codes, codes.reduce((a, c, i) => a + c * (i || 1), 0) % 103].flatMap(c => C128[c]).concat(STOP)
}
