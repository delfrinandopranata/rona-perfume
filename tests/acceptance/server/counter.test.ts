// Independent tests of the stock and store work handed over in the second round: scans, whole-store counts and camera reading.
import { assert, check, key, refusal, refused } from '../lib/platform.ts'

const upc = '012345678905', long = '0' + upc
check('R018.2', 'one number written two ways is one item, and two items under it need a person', async r => {
  const { sku } = r.w.ID, scan = (code: string) => refusal(r.view('ID', 'cashier', 'scan', { code }))
  await r.do('ID', 'manager', 'alias.add', { kind: 'barcode', value: upc, target: sku.S01 })
  assert.equal(await scan(upc), 'ACCEPTED'); assert.equal(await scan(long), 'ACCEPTED'); assert.notEqual(await scan('00' + upc), 'ACCEPTED'); assert.notEqual(await refusal(r.view('MY', 'cashier', 'scan', { code: upc })), 'ACCEPTED')
  await r.do('ID', 'manager', 'alias.add', { kind: 'barcode', value: long, target: sku.S02 }); for (const c of [upc, long]) assert.notEqual(await scan(c), 'ACCEPTED', c + ' names two items');
})
check('R036.1', 'a sheet names lots of one place, gives no quantity and stays with its seller', async r => {
  const { store } = r.w.ID, x = await r.view('ID', 'cashier', 'sheet', { location: store }); assert(x.items.length); assert(!/"(qty|book|on_hand|quantity|stock)"/.test(JSON.stringify(x)), 'no quantity leaves the server')
  await refused(r.view('MY', 'cashier', 'sheet', { location: store })); await refused(r.view('ID', 'care', 'sheet', { location: store }))
})
check('R036.1', 'a count changes stock only after another person agrees, and a second count cannot hide a loss', async r => {
  const { store } = r.w.ID, lot = (await r.view('ID', 'manager', 'sheet', { location: store })).items[0].id, now = async () => (await r.db.one("SELECT qty FROM stock WHERE lot=? AND location=? AND bucket='available'", lot, store))!.qty, book = await now(), put = (who: string, counted: number, k = key()) => r.do('ID', who, 'count.submit', { location: store, lot, counted }, k)
  const same = key(), a = await put('cashier', book - 2, same); assert.equal((await put('cashier', book - 2, same)).id, a.id); assert.equal(await now(), book); assert(!JSON.stringify(a).includes('book'))
  await put('cashier', book - 1); assert.equal((await r.db.one("SELECT count(*) n FROM stock_count WHERE lot=? AND state='open'", lot))!.n, 1)
  // The shortage found first must still reach a manager after somebody enters the book figure.
  await put('cashier', book); const seen = (await r.view('ID', 'manager', 'lots')).counts.filter((c: any) => c.lot === lot); assert.equal(await now(), book); assert(seen.some((c: any) => c.counted !== c.book), 'the manager no longer sees the shortage')
})
