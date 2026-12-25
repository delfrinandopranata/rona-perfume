import { bars } from '../lib/code128.ts'

/** A number or code as Code 128, black on white. Whole units keep the bars sharp on a 203 dpi printer. */
export function Bars({ of, label, className = 'h-10 max-w-[52mm]' }: { of: string; label: string; className?: string }) {
  const w = bars(of), all = w.reduce((a, b) => a + b, 0) + 20; let x = 10
  return <svg role="img" aria-label={label} viewBox={`0 0 ${all} 30`} preserveAspectRatio="none" shapeRendering="crispEdges" className={'mx-auto w-full ' + className}>{w.map((n, i) => { const at = x; x += n; return i % 2 ? null : <rect key={i} x={at} width={n} height={30} /> })}</svg>
}
