// R016: the code from just before the newest migration runs against today's schema, as it would after a rollback.
import test from 'node:test'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {cpSync, mkdtempSync, readdirSync, rmSync, symlinkSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {root} from '../lib/repo.mjs'

const git = (...a) => execFileSync('git', a, {cwd: root, encoding: 'utf8'}).trim()
test('[R016.1] the earlier server sells, takes payment and hands over on the newer schema', async t => {
  const now = readdirSync(`${root}/platform/migrations`).sort(), added = git('log', '--diff-filter=A', '-1', '--format=%H', '--', `platform/migrations/${now.at(-1)}`)
  if (!added) return t.todo('the history that holds the earlier server is missing')
  const old = `${added}^1`, dir = mkdtempSync(`${tmpdir()}/rona-older-`)
  try {
    execFileSync('tar', ['-x', '-C', dir], {input: execFileSync('git', ['archive', old, 'platform'], {cwd: root, maxBuffer: 1 << 28})})
    const had = readdirSync(`${dir}/platform/migrations`); assert(!had.includes(now.at(-1)), 'the earlier server must predate the newest migration')
    rmSync(`${dir}/platform/migrations`, {recursive: true}); cpSync(`${root}/platform/migrations`, `${dir}/platform/migrations`, {recursive: true}); symlinkSync(`${root}/node_modules`, `${dir}/node_modules`)
    const {open} = await import(`${dir}/platform/tests/rig.ts`), {lookup} = await import(`${dir}/platform/server/public.ts`), r = await open()
    try {
      for (const m of ['ID', 'MY']) { const {o, q, secret} = await r.web(m, [{sku: r.w[m].sku.S01, qty: 1}]); await r.pay(m, o.id, q.total); await r.pick(m, o.id); await r.do(m, 'cashier', 'order.collect', {code: (await lookup(r.env, {secret}, '2.2.2.2', r.now)).pickup}); assert.equal((await r.db.one("SELECT count(*) n FROM hold WHERE order_id=? AND state='held'", o.id)).n, 0) }
      const s = await r.sale('ID', r.w.ID.sku.S01); assert(s.id); await r.balanced()
    } finally { await r.close() }
  } finally { rmSync(dir, {recursive: true, force: true}) }
})
