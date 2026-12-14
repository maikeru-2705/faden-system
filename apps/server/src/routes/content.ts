/** Backup, workshop changes and the content exchange (E-101, E-141). */
import { createReadStream, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { type FastifyReply } from 'fastify'
import { type ImportStatus } from '@faden/shared'

import { CONTENT_KINDS } from '@faden/content/contentFiles'
import { parsePlugin, type TermsChange } from '@faden/content'
import { allEntries, displayName, readExchange, imageKey, dataUrlBytes, exportContent, withDependencies, type Entry } from '../services/exchange.ts'
import { checkScript } from '../services/pluginRunner.ts'

import { MAX_IMAGE_BYTES } from '../services/images.ts'
import { Readable } from 'node:stream'

import type { FastifyInstance } from 'fastify'
import type { CampaignScope } from '../campaign/scope.ts'
import type { Result, Change } from '../campaign/runtime.ts'

export function registerContentRoutes(app: FastifyInstance, c: CampaignScope) {
  const { gmOnly } = c
  // ── Backup (E-101) ───────────────────────────────────────────────────────
  app.get('/gm/backup', { preHandler: gmOnly }, async (req, reply) => {
    const { db } = c.rt(req)
    const dir = mkdtempSync(join(tmpdir(), 'faden-sicherung-'))
    const file = join(dir, 'faden.db')
    db.backup(file)
    const name = `faden-sicherung-${new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-')}.db`
    const stream = createReadStream(file)
    stream.on('close', () => rmSync(dir, { recursive: true, force: true }))
    reply
      .header('Content-Type', 'application/vnd.sqlite3')
      .header('Content-Disposition', `attachment; filename="${name}"`)
      .header('Content-Length', statSync(file).size)
    return reply.send(stream)
  })

  // ── Workshop (GM only) ─────────────────────────────────────────────────────
  const LARGE = { bodyLimit: 512 * 1024 }
  const answer = (reply: FastifyReply, e: Result) =>
    e.ok ? { ok: true } : reply.code(e.code).send({ error: e.error, ...(e.problems ? { problems: e.problems } : {}) })

  /** Rule packs and the campaign's own names (`terms.ts`). */
  app.put('/gm/rules', { preHandler: gmOnly }, async (req, reply) => {
    const { packs, terms } = (req.body ?? {}) as { packs?: unknown; terms?: unknown }
    if (!Array.isArray(packs) || packs.some((p) => typeof p !== 'string')) return reply.code(400).send({ error: 'packs fehlt.' })
    if (terms !== undefined && (typeof terms !== 'object' || terms === null || Array.isArray(terms))) return reply.code(400).send({ error: 'Ungültige Namen.' })
    return answer(reply, c.rt(req).changeRules({ packs: packs as string[], ...(terms ? { terms: terms as TermsChange } : {}) }))
  })

  /** The GM's own plugins: store one (manifest, content, scripts) or delete it. */
  /**
   * Store an own plugin (`?check=1`: only check it). The content must fit the campaign; a rule script that does not
   * load is reported as `scriptError` (with the line, if known) but does not stop saving, so work can go on.
   */
  app.put('/gm/plugins/:id', { ...LARGE, preHandler: gmOnly }, async (req, reply) => {
    const { id } = req.params as { id: string }
    const checkOnly = (req.query as { check?: string }).check === '1'
    const body = req.body
    if (!body || typeof body !== 'object' || Array.isArray(body)) return reply.code(400).send({ error: 'Ungültiges Plugin.' })
    const r = c.rt(req).savePlugin(id, body, { checkOnly })
    if (!r.ok) return answer(reply, r)
    const parsed = parsePlugin({ ...body, id }).plugin
    const script = parsed?.rules?.trim() ? checkScript(parsed) : null
    return {
      ok: true,
      ...(script && !script.ok ? { scriptError: script.error } : {}),
      ...(script?.ok ? { actions: script.actions } : {}),
    }
  })
  app.delete('/gm/plugins/:id', { preHandler: gmOnly }, async (req, reply) => {
    const { id } = req.params as { id: string }
    return answer(reply, c.rt(req).savePlugin(id, null))
  })

  /** Several changes at once, e.g. enlarge a map and shift its encounters along with it. */
  app.post('/gm/content', { ...LARGE, preHandler: gmOnly }, async (req, reply) => {
    const { changeContent } = c.rt(req)
    const { changes } = (req.body ?? {}) as { changes?: unknown }
    if (!Array.isArray(changes)) return reply.code(400).send({ error: 'aenderungen fehlt.' })
    return answer(reply, changeContent(changes as Change[]))
  })
  // ── Exchange (E-141): export as a file, import with preview ─────────────────
  app.post('/gm/content/export', { ...LARGE, preHandler: gmOnly }, async (req, reply) => {
    const { store, images } = c.rt(req)
    const { selection, images: withImages } = (req.body ?? {}) as { selection?: unknown; images?: unknown }
    const selected = Array.isArray(selection)
      ? (selection as Entry[]).filter((e) => e && (CONTENT_KINDS as readonly string[]).includes(e.kind) && typeof e.id === 'string')
      : allEntries(store.content)
    if (selected.length === 0) return reply.code(400).send({ error: 'Nichts ausgewählt.' })
    const entries = withDependencies(store.content, selected)
    const file = exportContent(store.content, entries)
    if (withImages === true && images) {
      file.images = {}
      for (const k of entries.flatMap(imageKey)) {
        const d = images.file(k)
        if (d) file.images[k] = `data:${d.mime};base64,${readFileSync(d.path).toString('base64')}`
      }
    }
    const name = `faden-content-${new Date().toISOString().slice(0, 10)}.json`
    reply.header('Content-Type', 'application/json; charset=utf-8').header('Content-Disposition', `attachment; filename="${name}"`)
    return reply.send(JSON.stringify(file))
  })
  /**
   * Import: first "pruefen" (preview: new, existing, unchanged; validated as when saving), then "uebernehmen"
   * with the selection. Existing items are replaced only if selected. Images come with their entries.
   */
  app.post('/gm/content/import', { bodyLimit: 200 * 1024 * 1024, preHandler: gmOnly }, async (req, reply) => {
    const { store, images, changeContent } = c.rt(req)
    const { file, take, selection } = (req.body ?? {}) as { file?: unknown; take?: unknown; selection?: unknown }
    const read = readExchange(file)
    if (typeof read === 'string') return reply.code(400).send({ error: read })
    const preview = read.entries.map((e) => {
      const existing = (store.content[e.kind] as ReadonlyMap<string, unknown>).get(e.id) as Record<string, unknown> | undefined
      const status: ImportStatus = !existing ? 'new' : JSON.stringify({ ...existing }) === JSON.stringify({ ...e.data }) ? 'same' : 'existing'
      return { kind: e.kind, id: e.id, name: displayName(e.data, e.id), status, images: imageKey(e).filter((k) => read.images[k]).length }
    })
    // Default: new items yes, existing ones only on request, unchanged ones never
    const selected = new Set(Array.isArray(selection) ? (selection as string[]) : preview.filter((v) => v.status === 'new').map((v) => `${v.kind}:${v.id}`))
    const changes = read.entries
      .filter((e) => selected.has(`${e.kind}:${e.id}`) && preview.find((v) => v.kind === e.kind && v.id === e.id)!.status !== 'same')
      .map((e) => ({ kind: e.kind, id: e.id, data: e.data }))
    // Content that needs a rule pack the campaign does not use yet switches it on (Faden content needs the Faden pack)
    const addPacks = read.packs.filter((p) => !store.content.packs.includes(p))
    // Own plugins from the file that the campaign does not have yet are installed with the content
    const addPlugins = read.plugins.filter((p) => !store.content.ownPlugins.some((o) => o.id === p.id))
    const pluginNames = Object.fromEntries(read.plugins.map((p) => [p.id, p.name]))
    const check = changes.length ? changeContent(changes, { atMost: 5000, checkOnly: true, addPacks, addPlugins }) : ({ ok: true } as Result)
    if (take !== true) return { preview, selection: [...selected], check, addPacks, pluginNames }
    if (!changes.length) return reply.code(400).send({ error: 'Nichts zu übernehmen.' })
    const r = changeContent(changes, { atMost: 5000, addPacks, addPlugins })
    if (!r.ok) return answer(reply, r)
    // Images of the imported entries
    const error: string[] = []
    if (images)
      for (const e of changes)
        for (const k of imageKey(e)) {
          const url = read.images[k]
          if (!url) continue
          const bytes = dataUrlBytes(url)
          if (!bytes || bytes.length > MAX_IMAGE_BYTES) {
            error.push(`${k}: kein gültiges Bild`)
            continue
          }
          const f = await images.save(k, Readable.from(bytes))
          if (f) error.push(`${k}: ${f}`)
        }
    return { ok: true, taken: changes.length, imageError: error }
  })
  app.put('/gm/maps/:id', { ...LARGE, preHandler: gmOnly }, async (req, reply) => {
    const { changeContent } = c.rt(req)
    const { id } = req.params as { id: string }
    return answer(reply, changeContent([{ kind: 'maps', id, data: req.body ?? {} }]))
  })
  app.delete('/gm/maps/:id', { preHandler: gmOnly }, async (req, reply) => {
    const { store, session, changeContent } = c.rt(req)
    const { id } = req.params as { id: string }
    if (!store.content.maps.has(id)) return reply.code(404).send({ error: 'Karte nicht gefunden.' })
    if (session.state.map === id) return reply.code(409).send({ error: 'Auf dieser Karte läuft gerade eine Begegnung.' })
    const user = [...store.content.encounters.values()].filter((b) => b.map === id).map((b) => b.name)
    if (user.length > 0) return reply.code(409).send({ error: `Diese Karte nutzen noch: ${user.join(', ')}.` })
    return answer(reply, changeContent([{ kind: 'maps', id, data: null }]))
  })
  app.put('/gm/scenes/:id', { ...LARGE, preHandler: gmOnly }, async (req, reply) => {
    const { changeContent } = c.rt(req)
    const { id } = req.params as { id: string }
    return answer(reply, changeContent([{ kind: 'scenes', id, data: req.body ?? {} }]))
  })
  app.delete('/gm/scenes/:id', { preHandler: gmOnly }, async (req, reply) => {
    const { store, changeContent } = c.rt(req)
    const { id } = req.params as { id: string }
    if (!store.content.scenes.has(id)) return reply.code(404).send({ error: 'Szene nicht gefunden.' })
    return answer(reply, changeContent([{ kind: 'scenes', id, data: null }]))
  })
  app.put('/gm/encounters/:id', { ...LARGE, preHandler: gmOnly }, async (req, reply) => {
    const { changeContent } = c.rt(req)
    const { id } = req.params as { id: string }
    return answer(reply, changeContent([{ kind: 'encounters', id, data: req.body ?? {} }]))
  })
  app.delete('/gm/encounters/:id', { preHandler: gmOnly }, async (req, reply) => {
    const { store, session, changeContent } = c.rt(req)
    const { id } = req.params as { id: string }
    if (!store.content.encounters.has(id)) return reply.code(404).send({ error: 'Begegnung nicht gefunden.' })
    if (session.state.encounter === id) return reply.code(409).send({ error: 'Diese Begegnung läuft gerade.' })
    return answer(reply, changeContent([{ kind: 'encounters', id, data: null }]))
  })
}
