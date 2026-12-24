// Real Chrome against the built app under production headers: enrolment, sign-in, phone width, keyboard, outage, sign-out.
// Run `npm run platform:build`, then `npm run test:browser`. Set CHROME when Chrome is somewhere else.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { chromium } from 'playwright-core'
import { totp } from '../server/auth.ts'

const port = process.env.PORT ?? '5190', at = `http://localhost:${port}`, chrome = process.env.CHROME ?? ['/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(existsSync)
let server, browser
before(async () => {
  server = spawn(process.execPath, [join(import.meta.dirname, '../tools/dev.ts'), '--dist'], { env: { ...process.env, PORT: port }, stdio: 'ignore' })
  for (let i = 0; i < 120 && !(await fetch(at + '/api/v1/health').then(r => r.ok, () => false)); i++) await new Promise(f => setTimeout(f, 500))
  browser = await chromium.launch({ executablePath: chrome, args: ['--no-sandbox'] })
})
after(async () => { await browser?.close(); server?.kill() })
const phone = async (width = 320) => { const c = await browser.newContext({ viewport: { width, height: 640 }, locale: 'en-GB' }), p = await c.newPage(); p.setDefaultTimeout(10000); return { c, p } }
const wide = p => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
const english = p => p.getByRole('combobox', { name: /Bahasa|Language/ }).first().selectOption({ label: 'English' })

test('R005 a new cashier enrols with an authenticator, signs in, and a used code is refused', async () => {
  const { c, p } = await phone(); await p.goto(at + '/__dev/login?as=owner&market=ID'); await p.getByRole('heading', { name: 'Today' }).waitFor()
  const made = await p.evaluate(async () => (await fetch('/api/v1/staff/do/staff.invite', { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify({ handle: 'putri', name: 'Putri', grants: ['cashier'] }) })).json())
  const token = made.invite?.token ?? made.invite; assert(token, JSON.stringify(made))
  const n = await phone(); await n.p.goto(`${at}/staff#invite=${token}`); await english(n.p); await n.p.locator('button[type=submit]').click()
  const secret = await n.p.locator('code').first().innerText(), step = () => Math.floor(Date.now() / 30000), first = await totp(secret, step()); await n.p.getByRole('textbox').last().fill(first); await n.p.locator('button[type=submit]').click()
  await n.p.locator('code').nth(1).waitFor(); const key = await n.p.locator('code').first().innerText(); assert.equal(await wide(n.p), 0)
  await n.p.getByRole('main').getByRole('button').last().click(); await n.p.locator('input[type=password]').fill(key)
  const login = async code => { await n.p.locator('input[inputmode=numeric]').fill(code); await n.p.locator('button[type=submit]').click() }
  await login(first); await n.p.getByRole('alert').waitFor(); await login(await totp(secret, step() + 1)); await n.p.getByRole('heading', { name: 'Today' }).waitFor()
  await n.p.getByRole('button', { name: 'Menu' }).click(); assert.equal(await n.p.getByRole('dialog').getByRole('link', { name: /Approvals/ }).count() > 0, true)
  await c.close(); await n.c.close()
})
test('R009 R011 a phone reaches the menu by keyboard and focus comes back to the button that opened it', async () => {
  const { c, p } = await phone(); await p.goto(at + '/__dev/login?as=owner&market=MY'); await p.getByRole('heading', { name: 'Today' }).waitFor(); assert.equal(await wide(p), 0)
  const m = p.getByRole('button', { name: 'Menu' }); await m.focus(); await p.keyboard.press('Enter'); await p.getByRole('dialog').waitFor(); await p.keyboard.press('Escape'); assert(await m.evaluate(e => e === document.activeElement)); await c.close()
})
test('R012 R014 an outage says stock is unconfirmed, and nothing private stays after sign-out', async () => {
  const { c, p } = await phone(); await p.goto(at + '/__dev/login?as=owner&market=ID'); await p.getByRole('heading', { name: 'Today' }).waitFor()
  const m = p.getByRole('button', { name: 'Menu' }), pick = async (role, name) => { await m.click(); await p.getByRole('dialog').getByRole(role, { name }).click() }
  await c.setOffline(true); await pick('link', 'Approvals'); await p.getByText('Stock is unconfirmed').waitFor(); await p.getByRole('button', { name: 'Stop-sale steps' }).click(); await p.getByText('Do not sell, take payment').waitFor(); await p.keyboard.press('Escape'); await c.setOffline(false)
  await p.reload(); await pick('button', 'Sign out'); await p.locator('input[type=password]').waitFor()
  const kept = await p.evaluate(async () => { const urls = []; for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) urls.push(r.url); return { api: urls.filter(u => u.includes('/api/')), local: Object.keys(localStorage), session: Object.keys(sessionStorage), db: (await indexedDB.databases()).length } })
  assert.deepEqual(kept.api, []); assert.deepEqual([...kept.local, ...kept.session].filter(k => !/lang|market/.test(k)), []); assert.equal(kept.db, 0)
  await c.setOffline(true); await p.goBack().catch(() => {}); assert.doesNotMatch(await p.evaluate(() => document.body.innerText), /Rona Indonesia|Atelier/); await c.close()
})
