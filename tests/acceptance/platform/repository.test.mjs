// Public repository and public asset boundary. The repository is public, so a leak here is a leak to everyone.
import test from 'node:test'
import assert from 'node:assert/strict'
import {files, read, root} from '../lib/repo.mjs'
import {statSync} from 'node:fs'
import path from 'node:path'

const text = f => /\.(m?[jt]sx?|json|jsonc|md|sql|html|css|csv|toml|ya?ml|txt|sh|webmanifest|svg)$|_headers$/.test(f)
const all = files().filter(f => !f.startsWith('qa/') && !/package-lock\.json$/.test(f))

const secrets = {
  'private key': /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----/,
  'AWS key': /\bAKIA[0-9A-Z]{16}\b/,
  'GitHub token': /\bgh[pousr]_[A-Za-z0-9]{36,}\b/,
  'Google API key': /\bAIza[0-9A-Za-z_-]{35}\b/,
  'JWT': /\beyJ[A-Za-z0-9_-]{15,}\.eyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{20,}/,
  'assigned secret': /\b(?:api[_-]?key|app[_-]?secret|partner[_-]?key|client[_-]?secret|access[_-]?token)["']?\s*[:=]\s*["'](?!REPLACE|YOUR|test|fake|example|synthetic)[A-Za-z0-9+/_-]{24,}["']/i
}

test('no credential is committed', () => {
  const found = []
  for (const f of all.filter(text)) {
    const body = read(f)
    for (const [kind, re] of Object.entries(secrets)) if (re.test(body)) found.push(`${f}: ${kind}`)
  }
  assert.deepEqual(found, [])
})

test('no local configuration, dump or database file is committed', () => {
  assert.deepEqual(all.filter(f => /(^|\/)(\.env(\..+)?|\.dev\.vars(\..+)?|wrangler\.jsonc?|wrangler\.toml|.*\.(sqlite3?|db|pem|p12|key|bak|dump))$/.test(f)), [])
})

test('email addresses in source are reserved example domains', () => {
  const bad = []
  for (const f of all.filter(f => text(f) && !/LICENSE/.test(f))) {
    for (const [m, domain] of read(f).matchAll(/\b[A-Za-z0-9._%+-]+@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,})\b/g)) {
      if (!/(^|\.)(example\.(com|org|net)|example|test|invalid|localhost)$/i.test(domain) && domain !== 'noreply.anthropic.com' && m !== 'noreply@anthropic.com') bad.push(`${f}: address at ${domain}`)
    }
  }
  assert.deepEqual(bad, [])
})

test('public assets hold no source, data, documents or maps', () => {
  const pub = files('app', 'public', 'dist', 'platform/web/public').filter(f => !f.includes('/fonts/'))
  assert.deepEqual(pub.filter(f => /\.(ts|tsx|map|sql|csv|md|jsonc|log|env)$/.test(f)), [])
})

test('every static asset is within the 25 MiB file limit', () => {
  for (const f of files('app', 'public', 'platform/web/public')) assert(statSync(path.join(root, f)).size <= 25 * 1024 * 1024, f)
})
