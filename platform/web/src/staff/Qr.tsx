// The authenticator secret as a QR code. It is drawn in the browser, so the secret goes to no other service.
import qrcode from 'qrcode-generator'

/** Black on white in both themes, with the quiet edge of four squares that cameras need. */
export default function Qr({ text, label }: { text: string; label: string }) {
  const q = qrcode(0, 'M'); q.addData(text); q.make()
  const n = q.getModuleCount(), at = [...Array(n).keys()], path = at.flatMap(y => at.filter(x => q.isDark(y, x)).map(x => `M${x + 4} ${y + 4}h1v1h-1z`)).join('')
  return <svg role="img" aria-label={label} viewBox={`0 0 ${n + 8} ${n + 8}`} shapeRendering="crispEdges" className="size-full"><rect width="100%" height="100%" fill="#fff" /><path d={path} fill="#000" /></svg>
}
