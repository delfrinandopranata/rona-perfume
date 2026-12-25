// Web Push (RFC 8030) with a signed sender (RFC 8292), to the browsers' own free push hosts. A message carries no content, so no order data leaves.
import { net } from './shared.ts'

/** The push hosts of Chrome, Firefox, Safari and Edge. A leading dot stands for any name below it. */
export const pushHosts = ['fcm.googleapis.com', 'updates.push.services.mozilla.com', '.push.apple.com', '.notify.windows.com']
/** The address if it is a push host's, else null. The browser hands it over, so it is checked when it arrives and again before each message. */
export function pushAddress(v: unknown): URL | null {
  let u: URL; try { u = new URL(String(v)) } catch { return null }
  return u.protocol === 'https:' && !u.port && !u.username && !u.password && u.href.length <= 1000 && pushHosts.some(h => h[0] === '.' ? u.hostname.endsWith(h) : u.hostname === h) ? u : null
}
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), bytes = new TextEncoder()
const curve = { name: 'ECDSA', namedCurve: 'P-256' }
export async function pushKey() {
  const k = await crypto.subtle.generateKey(curve, true, ['sign', 'verify']) as CryptoKeyPair
  return { public: b64(new Uint8Array(await crypto.subtle.exportKey('raw', k.publicKey) as ArrayBuffer)), private: JSON.stringify(await crypto.subtle.exportKey('jwk', k.privateKey)) }
}
/** Signed proof of who sends, for one push host. `site` is the contact that push hosts ask for: the shop's own address, never a person's. */
export async function pass(privateKey: string, host: string, site: string, until: number) {
  const key = await crypto.subtle.importKey('jwk', JSON.parse(privateKey), curve, false, ['sign'])
  const text = [{ typ: 'JWT', alg: 'ES256' }, { aud: host, exp: Math.floor(until / 1000), sub: site }].map(x => b64(bytes.encode(JSON.stringify(x)))).join('.')
  return text + '.' + b64(new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, bytes.encode(text))))
}
/** 'gone' means the device no longer listens. Everything else that is not a success may pass. */
export async function wake(address: string, token: string, publicKey: string): Promise<'sent' | 'gone' | 'failed'> {
  const to = pushAddress(address); if (!to) return 'gone'
  try {
    const r = await net.fetch(to.href, { method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(10000), headers: { authorization: `vapid t=${token}, k=${publicKey}`, ttl: '3600', urgency: 'high', topic: 'order' } })
    await r.body?.cancel(); return r.ok ? 'sent' : r.status === 404 || r.status === 410 ? 'gone' : 'failed'
  } catch { return 'failed' }
}
