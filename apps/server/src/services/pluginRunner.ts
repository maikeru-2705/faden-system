/**
 * Runs the rule scripts of a campaign's switched-on plugins. The scripts live in QuickJS sandboxes in a worker
 * thread (pluginWorker.mjs): one runtime per plugin with its own memory limit, a time budget per call, no modules,
 * no I/O and no clock. The engine calls synchronously, so the server waits for each answer, but only for a fixed
 * time: a stuck worker is ended and started again, and the call counts as failed.
 *
 * Randomness comes from the engine's RNG (as a seed per call), so a command's events depend only on its seed.
 * What a script returns is only a proposal, which the engine checks (`pluginChanges` in @faden/game).
 */
import { Worker } from 'node:worker_threads'
import type { Content, Plugin } from '@faden/content'
import { HOOKS, type HookName, type HookOutcome, type PluginActionInfo, type RuleContext, type RuleHooks } from '@faden/game'

export type { PluginActionInfo }
import type { Rng } from '@faden/shared'

/** Memory per plugin. */
export const MEMORY_LIMIT = 32 * 1024 * 1024
/** Time budget inside the sandbox per hook or action call, and for loading a script. */
export const CALL_BUDGET_MS = 50
export const LOAD_BUDGET_MS = 250
/** How long the server waits for the worker at most (a script that keeps it busy past this is cut off). */
export const HARD_LIMIT_MS = 1000
/** Starting the worker includes loading the WebAssembly module. */
const START_LIMIT_MS = 10_000
/** Largest answer of a script. */
const ANSWER_BYTES = 1024 * 1024

const TARGETS = new Set(['self', 'ally', 'enemy', 'unit'])
type Answer = { error: string } | Record<string, unknown>
const TIMED_OUT = 'Zeit überschritten'

/** The worker and the synchronous wait for its answers. */
class ScriptThread {
  private worker: Worker
  private signal = new Int32Array(new SharedArrayBuffer(8))
  private data = new Uint8Array(new SharedArrayBuffer(ANSWER_BYTES))
  alive = true

  constructor() {
    this.worker = new Worker(new URL('./pluginWorker.mjs', import.meta.url), {
      workerData: {
        signalBuffer: this.signal.buffer,
        dataBuffer: this.data.buffer,
        hooks: HOOKS,
        memoryLimit: MEMORY_LIMIT,
        callBudgetMs: CALL_BUDGET_MS,
        loadBudgetMs: LOAD_BUDGET_MS,
      },
      resourceLimits: { maxOldGenerationSizeMb: 64 },
    })
    this.worker.unref()
    this.worker.on('error', () => (this.alive = false))
    this.worker.on('exit', () => (this.alive = false))
    if ('error' in this.wait(START_LIMIT_MS)) this.end()
  }

  private wait(ms: number): Answer {
    if (Atomics.wait(this.signal, 0, 0, ms) === 'timed-out') return { error: `${TIMED_OUT} (${ms} ms).` }
    const json = new TextDecoder().decode(this.data.slice(0, Atomics.load(this.signal, 1)))
    return JSON.parse(json) as Answer
  }

  /** Sends a request and waits for the answer; a worker that does not answer in time is ended. */
  ask(request: object, ms = HARD_LIMIT_MS): Answer {
    if (!this.alive) return { error: 'Die Skripte laufen gerade nicht.' }
    Atomics.store(this.signal, 0, 0)
    this.worker.postMessage(request)
    const answer = this.wait(ms)
    if (Atomics.load(this.signal, 0) === 0) this.end()
    return answer
  }

  end() {
    this.alive = false
    void this.worker.terminate()
  }
}

interface Loaded {
  plugin: Plugin
  actions: PluginActionInfo[]
  hooks: Set<string>
}

/**
 * The rule scripts of one campaign. `update` follows the content (cheap when nothing changed); a script that does
 * not load is left out and its error kept for the workshop.
 */
export class PluginRunner implements RuleHooks {
  private thread: ScriptThread | null = null
  private loaded = new Map<string, Loaded>()
  private active: Plugin[] = []
  private key = ''
  private seen: unknown = null
  /** Plugins whose script did not load: ID → message. */
  errors = new Map<string, string>()

  /** True if the scripts changed (and were loaded again). */
  update(content: Pick<Content, 'packs' | 'ownPlugins'>): boolean {
    if (content === this.seen) return false
    this.seen = content
    const active = content.ownPlugins.filter((p) => content.packs.includes(p.id) && p.rules?.trim())
    const key = JSON.stringify(active.map((p) => [p.id, p.rules]))
    if (key === this.key) return false
    this.key = key
    this.active = active
    this.reload()
    return true
  }

  /** (Re)starts the worker if needed and loads every active script into it. */
  private reload() {
    this.loaded.clear()
    this.errors.clear()
    if (!this.active.length) {
      this.thread?.end()
      this.thread = null
      return
    }
    if (!this.thread?.alive) this.thread = new ScriptThread()
    for (const p of this.active) this.load(p)
  }

  private load(p: Plugin) {
    if (!this.thread?.alive) this.thread = new ScriptThread()
    const answer = this.thread.ask({ kind: 'load', plugin: { id: p.id, rules: p.rules } }, HARD_LIMIT_MS + LOAD_BUDGET_MS)
    if ('error' in answer) {
      this.errors.set(p.id, String(answer.error))
      return
    }
    const listed = (answer.actions ?? []) as Array<Omit<PluginActionInfo, 'plugin'>>
    this.loaded.set(p.id, {
      plugin: p,
      hooks: new Set(answer.hooks as string[]),
      actions: listed.map((a) => ({
        plugin: p.id,
        id: a.id,
        name: a.name,
        description: a.description,
        targets: TARGETS.has(a.targets) ? a.targets : 'self',
        range: [Number(a.range[0]) || 0, Number(a.range[1]) || 0],
        ...(a.side === 'player' || a.side === 'enemy' ? { side: a.side } : {}),
      })),
    })
  }

  /** Asks one plugin; a worker this call had to end, or a sandbox out of memory, is set up again afterwards. */
  private call(kind: 'hook' | 'action', plugin: string, name: string, ctx: RuleContext, rng: Rng): { effects: unknown[] } | { error: string } {
    if (!this.thread?.alive) this.reload()
    if (!this.thread || !this.loaded.has(plugin)) return { error: this.errors.get(plugin) ?? 'Das Skript ist nicht geladen.' }
    const answer = this.thread.ask({ kind, plugin, name, ctx, seed: Math.floor(rng() * 2 ** 32) })
    if ('error' in answer) {
      const error = String(answer.error)
      if (!this.thread.alive) this.reload()
      else if (/out of memory|stack overflow/i.test(error)) this.load(this.loaded.get(plugin)!.plugin)
      return { error }
    }
    return { effects: Array.isArray(answer.effects) ? answer.effects : [] }
  }

  /** The actions of all switched-on plugins. */
  actions(): PluginActionInfo[] {
    return [...this.loaded.values()].flatMap((l) => l.actions)
  }

  hook(name: HookName, ctx: RuleContext, rng: Rng): HookOutcome[] {
    const out: HookOutcome[] = []
    for (const l of [...this.loaded.values()]) {
      if (!l.hooks.has(name)) continue
      const r = this.call('hook', l.plugin.id, name, ctx, rng)
      out.push('error' in r ? { plugin: l.plugin.id, effects: [], error: r.error } : { plugin: l.plugin.id, effects: r.effects })
    }
    return out
  }

  action(plugin: string, action: string, ctx: RuleContext, rng: Rng): { effects: unknown[] } | { error: string } {
    const info = this.loaded.get(plugin)?.actions.find((a) => a.id === action)
    if (!info) return { error: this.errors.get(plugin) ?? 'Diese Aktion gibt es nicht.' }
    const unit = ctx.units.find((u) => u.id === ctx.unit)
    if (info.side && unit?.side !== info.side) return { error: `${info.name}: nur für die ${info.side === 'player' ? 'Spielerseite' : 'Gegnerseite'}.` }
    const r = this.call('action', plugin, action, ctx, rng)
    return 'error' in r ? { error: `${info.name}: ${r.error}` } : r
  }

  dispose(): void {
    this.thread?.end()
    this.thread = null
    this.loaded.clear()
    this.key = ''
    this.seen = null
  }
}

/** Loads one script on its own (the workshop's "Prüfen"): its actions, or the error. */
export function checkScript(plugin: Plugin): { ok: true; actions: PluginActionInfo[] } | { ok: false; error: string } {
  const r = new PluginRunner()
  try {
    r.update({ packs: [plugin.id], ownPlugins: [plugin] })
    const error = r.errors.get(plugin.id)
    return error ? { ok: false, error } : { ok: true, actions: r.actions() }
  } finally {
    r.dispose()
  }
}
