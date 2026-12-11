/** Music, images, crit animations and sounds: upload, change, fetch. */
import { createReadStream } from 'node:fs'
import type { Readable } from 'node:stream'
import { type FastifyReply, type FastifyRequest, type RouteHandlerMethod } from 'fastify'
import { imageCharacter } from '@faden/shared'
import type { ServerContext } from '../app.ts'
import type { MediaFile } from '../services/mediaStore.ts'

/** False (and a 415 reply) unless the body was sent with a content type that starts with `prefix`. */
const hasType = (req: FastifyRequest, reply: FastifyReply, prefix: 'audio/' | 'image/', error: string) => {
  if (String(req.headers['content-type'] ?? '').startsWith(prefix)) return true
  void reply.code(415).send({ error })
  return false
}

/** Sends a stored file that never changes under its URL (the client adds a version). */
const sendFile = (reply: FastifyReply, file: MediaFile) =>
  reply
    .header('Content-Type', file.mime)
    .header('Content-Length', file.size)
    .header('Cache-Control', 'private, max-age=31536000, immutable')
    .send(createReadStream(file.path))

export function registerMediaRoutes(ctx: ServerContext) {
  const { app, session, meFrom, gmOnly, music, images, sounds, critAnimations } = ctx
  // ── Music: upload, change, fetch ──────────────────────────────────────
  // Raw data (audio/*) streamed to the handler; the music service limits the size itself.
  app.addContentTypeParser(/^audio\//, (_req, payload, done) => done(null, payload))
  app.put('/api/gm/music', { preHandler: gmOnly, bodyLimit: Number.MAX_SAFE_INTEGER }, async (req, reply) => {
    if (!music) return reply.code(503).send({ error: 'Musik ist nicht eingerichtet.' })
    if (!hasType(req, reply, 'audio/', 'Bitte als Audiodatei senden.')) return reply
    const q = req.query as { name?: string; list?: string; duration?: string }
    const r = await music.upload(req.body as Readable, { name: q.name ?? '', list: q.list ?? '', duration: Number(q.duration) })
    if (typeof r === 'string') return reply.code(400).send({ error: r })
    return r
  })
  app.post('/api/gm/music/:id', { preHandler: gmOnly }, async (req, reply) => {
    if (!music) return reply.code(503).send({ error: 'Musik ist nicht eingerichtet.' })
    const f = music.change((req.params as { id: string }).id, (req.body ?? {}) as Record<string, unknown>)
    return f ? reply.code(404).send({ error: f }) : { ok: true }
  })
  app.delete('/api/gm/music/:id', { preHandler: gmOnly }, async (req, reply) => {
    if (!music) return reply.code(503).send({ error: 'Musik ist nicht eingerichtet.' })
    return music.remove((req.params as { id: string }).id) ? { ok: true } : reply.code(404).send({ error: 'Diesen Titel gibt es nicht.' })
  })
  /** Fetch for everyone logged in, with Range (seeking within the track). */
  app.get('/api/music/:id', async (req, reply) => {
    if (!meFrom(req)) return reply.code(401).send({ error: 'Nicht angemeldet.' })
    const d = music?.file((req.params as { id: string }).id)
    if (!d) return reply.code(404).send({ error: 'Titel nicht gefunden.' })
    reply.header('Accept-Ranges', 'bytes').header('Content-Type', d.mime).header('Cache-Control', 'private, max-age=86400')
    const range = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? ''))
    if (range && (range[1] || range[2])) {
      let start = range[1] ? Number(range[1]) : d.size - Number(range[2])
      let end = range[1] && range[2] ? Number(range[2]) : d.size - 1
      start = Math.max(0, start)
      end = Math.min(d.size - 1, end)
      if (start > end) return reply.code(416).header('Content-Range', `bytes */${d.size}`).send()
      reply
        .code(206)
        .header('Content-Range', `bytes ${start}-${end}/${d.size}`)
        .header('Content-Length', end - start + 1)
      return reply.send(createReadStream(d.path, { start, end }))
    }
    reply.header('Content-Length', d.size)
    return reply.send(createReadStream(d.path))
  })

  // ── Images: upload, delete, fetch (E-81) ─────────────────────────────
  app.addContentTypeParser(/^image\//, (_req, payload, done) => done(null, payload))
  /** The GM may set any image, players only the portrait of their own character (E-94). */
  const mayEditImage = (req: FastifyRequest, key: string) => {
    const me = meFrom(req)
    if (!me) return false
    if (me.role === 'gm') return true
    const owner = imageCharacter(key)
    return !!owner && session.state.characters[owner]?.owner === me.id
  }
  const onlyImageEditors = async (req: FastifyRequest, reply: FastifyReply) => {
    if (!meFrom(req)) return reply.code(401).send({ error: 'Nicht angemeldet.' })
    if (!mayEditImage(req, (req.params as { key: string }).key)) return reply.code(403).send({ error: 'Nur das Bild deiner eigenen Figur.' })
  }
  const saveImage: RouteHandlerMethod = async (req, reply) => {
    if (!images) return reply.code(503).send({ error: 'Bilder sind nicht eingerichtet.' })
    if (!hasType(req, reply, 'image/', 'Bitte als Bild senden.')) return reply
    const f = await images.save((req.params as { key: string }).key, req.body as Readable)
    return f ? reply.code(400).send({ error: f }) : { ok: true }
  }
  const removeImage: RouteHandlerMethod = async (req, reply) => {
    if (!images) return reply.code(503).send({ error: 'Bilder sind nicht eingerichtet.' })
    return images.remove((req.params as { key: string }).key) ? { ok: true } : reply.code(404).send({ error: 'Kein Bild.' })
  }
  app.put('/api/images/:key', { preHandler: onlyImageEditors, bodyLimit: Number.MAX_SAFE_INTEGER }, saveImage)
  app.delete('/api/images/:key', { preHandler: onlyImageEditors }, removeImage)
  app.put('/api/gm/images/:key', { preHandler: gmOnly, bodyLimit: Number.MAX_SAFE_INTEGER }, saveImage)
  app.delete('/api/gm/images/:key', { preHandler: gmOnly }, removeImage)
  app.get('/api/images/:key', async (req, reply) => {
    if (!meFrom(req)) return reply.code(401).send({ error: 'Nicht angemeldet.' })
    const d = images?.file((req.params as { key: string }).key)
    if (!d) return reply.code(404).send({ error: 'Kein Bild.' })
    return sendFile(reply, d)
  })

  app.put('/api/gm/crit-animations', { preHandler: gmOnly, bodyLimit: 512 * 1024 }, async (req, reply) => {
    if (!critAnimations) return reply.code(503).send({ error: 'Kritische Animationen sind nicht eingerichtet.' })
    const error = await critAnimations.save(req.body)
    return error ? reply.code(400).send({ error }) : { ok: true }
  })
  app.put('/api/gm/crit-animations/images/:id', { preHandler: gmOnly, bodyLimit: Number.MAX_SAFE_INTEGER }, async (req, reply) => {
    if (!critAnimations) return reply.code(503).send({ error: 'Kritische Animationen sind nicht eingerichtet.' })
    if (!hasType(req, reply, 'image/', 'Bitte ein Bild senden.')) return reply
    const error = await critAnimations.saveImage((req.params as { id: string }).id, req.body as Readable)
    return error ? reply.code(400).send({ error }) : { ok: true }
  })
  app.delete('/api/gm/crit-animations/images/:id', { preHandler: gmOnly }, async (req, reply) => {
    if (!critAnimations) return reply.code(503).send({ error: 'Kritische Animationen sind nicht eingerichtet.' })
    const error = critAnimations.deleteImage((req.params as { id: string }).id)
    return error ? reply.code(400).send({ error }) : { ok: true }
  })
  app.get('/api/crit-animations', async (req, reply) => {
    if (!meFrom(req)) return reply.code(401).send({ error: 'Nicht angemeldet.' })
    return critAnimations?.answer() ?? { types: {}, weapons: {}, images: [] }
  })
  app.get('/api/crit-animations/images/:id', async (req, reply) => {
    if (!meFrom(req)) return reply.code(401).send({ error: 'Nicht angemeldet.' })
    const file = critAnimations?.file((req.params as { id: string }).id)
    if (!file) return reply.code(404).send({ error: 'Bild nicht gefunden.' })
    return sendFile(reply, file)
  })
  app.put('/api/gm/sounds/:sound', { preHandler: gmOnly, bodyLimit: Number.MAX_SAFE_INTEGER }, async (req, reply) => {
    if (!sounds) return reply.code(503).send({ error: 'Klangeffekte sind nicht eingerichtet.' })
    if (!hasType(req, reply, 'audio/', 'Bitte eine Audiodatei senden.')) return reply
    const f = await sounds.save((req.params as { sound: string }).sound, req.body as Readable)
    return f ? reply.code(400).send({ error: f }) : { ok: true }
  })
  app.delete('/api/gm/sounds/:sound', { preHandler: gmOnly }, async (req, reply) => {
    if (!sounds) return reply.code(503).send({ error: 'Klangeffekte sind nicht eingerichtet.' })
    return sounds.remove((req.params as { sound: string }).sound)
      ? { ok: true }
      : reply.code(404).send({ error: 'Für diesen Klang ist keine Datei hinterlegt.' })
  })
  app.get('/api/sounds', async (req, reply) => {
    if (!meFrom(req)) return reply.code(401).send({ error: 'Nicht angemeldet.' })
    return sounds?.list() ?? []
  })
  app.get('/api/sounds/:file', async (req, reply) => {
    if (!meFrom(req)) return reply.code(401).send({ error: 'Nicht angemeldet.' })
    const d = sounds?.file((req.params as { file: string }).file)
    if (!d) return reply.code(404).send({ error: 'Kein Klang.' })
    return sendFile(reply, d)
  })
}
