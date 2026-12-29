// Imported before everything else. A browser that blocks saved data refuses even to name localStorage, and the shop would stay blank.
// There, both stores live in memory: the visit works as usual, and nothing is left on the device once the page closes.
/** Whether this browser keeps anything after the page closes. */
export let remembers = true
for (const name of ['localStorage', 'sessionStorage'] as const) try { void window[name].length } catch {
  remembers = false
  const held = new Map<string, string>()
  Object.defineProperty(window, name, { configurable: true, value: {
    get length() { return held.size }, key: (i: number) => [...held.keys()][i] ?? null, getItem: (k: string) => held.get(k) ?? null,
    setItem(k: string, v: string) { held.set(k, String(v)) }, removeItem(k: string) { held.delete(k) }, clear() { held.clear() }
  } satisfies Storage })
}
