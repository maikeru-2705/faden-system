/**
 * The worker thread that runs a campaign's plugin rule scripts (see pluginRunner.ts). Plain JavaScript, so it runs
 * the same under tsx, vitest and node. Every script gets its own QuickJS runtime with a memory limit and a time
 * budget; the server additionally waits only a fixed time for each answer and ends this whole thread if it is
 * stuck, so no script can hold up or bring down the server.
 *
 * Protocol: the server posts a request and blocks on `signal[0]`; the answer (JSON) goes to the shared `data`
 * buffer, its length to `signal[1]`, then `signal[0]` becomes 1.
 */
import { parentPort, workerData } from 'node:worker_threads'
import { getQuickJS, shouldInterruptAfterDeadline } from 'quickjs-emscripten'

const { signalBuffer, dataBuffer, hooks: HOOKS, memoryLimit, callBudgetMs, loadBudgetMs } = workerData
const signal = new Int32Array(signalBuffer)
const data = new Uint8Array(dataBuffer)
const encoder = new TextEncoder()

function reply(value) {
  let bytes = encoder.encode(JSON.stringify(value))
  if (bytes.length > data.length) bytes = encoder.encode(JSON.stringify({ error: 'Die Antwort des Skripts ist zu groß.' }))
  data.set(bytes)
  Atomics.store(signal, 1, bytes.length)
  Atomics.store(signal, 0, 1)
  Atomics.notify(signal, 0)
}

/** Mulberry32, as in @faden/shared: the engine passes a seed, so the same command gives the same rolls. */
function seededRng(seed) {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** The script API inside the sandbox, evaluated before the plugin's own script. */
const PRELUDE = `
'use strict'
const __hooks = Object.create(null)
const __actions = Object.create(null)
const __id = (u) => (typeof u === 'string' ? u : u && u.id)
delete globalThis.Date
Math.random = () => __random()
const __list = (r) => (r == null ? [] : Array.isArray(r) ? r.flat(Infinity).filter((x) => x != null) : [r])
const __ctx = (data) => {
  const byId = Object.create(null)
  for (const u of data.units) {
    u.counters = Object.freeze(u.counters)
    u.statuses = Object.freeze(u.statuses)
    byId[u.id] = Object.freeze(u)
  }
  return Object.freeze({
    ...data,
    units: Object.freeze(data.units.map((u) => byId[u.id])),
    unit: (id) => byId[__id(id)],
    self: data.unit ? byId[data.unit] : undefined,
    target: data.target ? byId[data.target] : undefined,
    roll: (n = 100) => Math.floor(__random() * n) + 1,
    distance: (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y),
  })
}
globalThis.faden = Object.freeze({
  on(name, fn) {
    if (!${JSON.stringify(HOOKS)}.includes(name)) throw new Error('Unbekannter Zeitpunkt: ' + name)
    if (typeof fn !== 'function') throw new Error('faden.on braucht eine Funktion.')
    ;(__hooks[name] = __hooks[name] || []).push(fn)
  },
  action(def) {
    if (!def || typeof def.id !== 'string' || !/^[a-z0-9_]{1,60}$/.test(def.id)) throw new Error('Eine Aktion braucht eine ID aus a–z, 0–9 und _.')
    if (typeof def.run !== 'function') throw new Error('Die Aktion ' + def.id + ' braucht run(ctx).')
    __actions[def.id] = def
  },
  damage: (unit, amount) => ({ type: 'damage', unit: __id(unit), amount }),
  heal: (unit, amount) => ({ type: 'heal', unit: __id(unit), amount }),
  setCounter: (unit, counter, value) => ({ type: 'setCounter', unit: __id(unit), counter, value }),
  addStatus: (unit, status) => ({ type: 'addStatus', unit: __id(unit), status }),
  removeStatus: (unit, status) => ({ type: 'removeStatus', unit: __id(unit), status }),
  move: (unit, x, y) => ({ type: 'move', unit: __id(unit), x, y }),
  message: (text) => ({ type: 'message', text: String(text) }),
})
globalThis.__runHook = (name, json) => {
  const ctx = __ctx(JSON.parse(json))
  const out = []
  for (const fn of __hooks[name] || []) out.push(...__list(fn(ctx)))
  return JSON.stringify(out)
}
globalThis.__hookNames = () => JSON.stringify(Object.keys(__hooks).filter((k) => __hooks[k].length))
globalThis.__runAction = (id, json) => {
  const a = __actions[id]
  if (!a) throw new Error('Diese Aktion gibt es nicht.')
  const ctx = __ctx(JSON.parse(json))
  if (a.available) {
    const ok = a.available(ctx)
    if (ok !== true && ok !== undefined) throw new Error(typeof ok === 'string' ? ok : 'Das geht gerade nicht.')
  }
  return JSON.stringify(__list(a.run(ctx)))
}
globalThis.__listActions = () =>
  JSON.stringify(
    Object.values(__actions).map((a) => ({
      id: a.id,
      name: String(a.name || a.id),
      description: String(a.description || ''),
      targets: a.targets || 'self',
      range: Array.isArray(a.range) ? a.range : [0, 0],
      side: a.side,
    })),
  )
`

const quickJS = await getQuickJS()

class Sandbox {
  constructor(plugin) {
    this.file = `${plugin.id}.js`
    this.rng = () => 0.5
    this.runtime = quickJS.newRuntime()
    this.runtime.setMemoryLimit(memoryLimit)
    this.runtime.setMaxStackSize(512 * 1024)
    this.context = this.runtime.newContext()
    const random = this.context.newFunction('__random', () => this.context.newNumber(this.rng()))
    this.context.setProp(this.context.global, '__random', random)
    random.dispose()
    this.eval(PRELUDE, loadBudgetMs, 'prelude.js')
    this.eval(plugin.rules || '', loadBudgetMs, this.file)
    this.actions = JSON.parse(this.eval('__listActions()', callBudgetMs))
    this.hooks = JSON.parse(this.eval('__hookNames()', callBudgetMs))
  }

  eval(code, budgetMs, filename = 'call.js') {
    this.runtime.setInterruptHandler(shouldInterruptAfterDeadline(Date.now() + budgetMs))
    const r = this.context.evalCode(code, filename)
    if (r.error) {
      const e = this.context.dump(r.error)
      r.error.dispose()
      const message = typeof e === 'string' ? e : `${e?.name ?? 'Error'}: ${e?.message ?? ''}`
      if (message.includes('interrupted')) throw new Error(`Zeit überschritten (${budgetMs} ms).`)
      // Where in the plugin's own script (for the editor's markers)
      const line = new RegExp(`${this.file.replace('.', '\\.')}:(\\d+)`).exec(`${e?.stack ?? ''}${message}`)?.[1]
      throw new Error(line ? `${message} (Zeile ${line})` : message)
    }
    const v = this.context.dump(r.value)
    r.value.dispose()
    return String(v)
  }

  call(fn, name, ctx, seed) {
    this.rng = seededRng(seed)
    try {
      return JSON.parse(this.eval(`${fn}(${JSON.stringify(name)}, ${JSON.stringify(JSON.stringify(ctx))})`, callBudgetMs))
    } finally {
      this.rng = () => 0.5
    }
  }

  dispose() {
    try {
      this.context.dispose()
      this.runtime.dispose()
    } catch {
      // A runtime that ran out of memory may not free cleanly; the thread's memory goes with the worker
    }
  }
}

const sandboxes = new Map()

function handle(req) {
  switch (req.kind) {
    case 'load': {
      sandboxes.get(req.plugin.id)?.dispose()
      sandboxes.delete(req.plugin.id)
      const s = new Sandbox(req.plugin)
      sandboxes.set(req.plugin.id, s)
      return { actions: s.actions, hooks: s.hooks }
    }
    case 'drop':
      sandboxes.get(req.id)?.dispose()
      sandboxes.delete(req.id)
      return {}
    case 'hook':
    case 'action': {
      const s = sandboxes.get(req.plugin)
      if (!s) return { error: 'Das Skript ist nicht geladen.' }
      const effects = s.call(req.kind === 'hook' ? '__runHook' : '__runAction', req.name, req.ctx, req.seed)
      return { effects }
    }
    default:
      return { error: 'Unbekannte Anfrage.' }
  }
}

parentPort.on('message', (req) => {
  try {
    reply(handle(req))
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    // A sandbox out of memory may be broken: drop it, the server loads it again
    if (/out of memory|stack overflow/i.test(message) && req.plugin) {
      const id = typeof req.plugin === 'string' ? req.plugin : req.plugin.id
      sandboxes.get(id)?.dispose()
      sandboxes.delete(id)
    }
    reply({ error: message.slice(0, 300) })
  }
})
reply({ ready: true })
