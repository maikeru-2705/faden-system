/** The live game over WebSocket: welcome, heartbeat, commands, undo and music control. */
import type { WebSocket } from 'ws'
import { parseCommand, type Actor, type MusicAction } from '@faden/game'
import { changesVisibleContent, clientStaysInSync, projectLogFor, projectStateFor } from '../projection.ts'
import { musicFollowsGame } from '../services/musicReactions.ts'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { CampaignScope } from '../campaign/scope.ts'
import type { Connection } from '../campaign/runtime.ts'
import type { CampaignRegistry } from '../services/campaignRegistry.ts'

/** Liveness per socket for the heartbeat: set on every pong, cleared before every ping. */
export const alive = new WeakMap<WebSocket, boolean>()

export function registerGameSocket(
  app: FastifyInstance,
  c: CampaignScope,
  registry: CampaignRegistry,
  opt: { heartbeatMs?: number; foreignOrigin: (req: FastifyRequest) => boolean },
) {
  // ── WebSocket: the live game ──────────────────────────────────────────────
  // Heartbeat: a connection that did not answer the last ping is gone (phone asleep, network switched);
  // dropping it keeps the presence list honest and frees the socket.
  const heartbeat = setInterval(() => {
    for (const v of [...registry.loaded()].flatMap((r) => [...r.connections])) {
      if (!alive.get(v.socket)) {
        v.socket.terminate()
        continue
      }
      alive.set(v.socket, false)
      v.socket.ping()
    }
  }, opt.heartbeatMs ?? 25_000)
  heartbeat.unref()
  app.addHook('onClose', async () => clearInterval(heartbeat))
  app.get('/ws', { websocket: true }, (socket, req) => {
    const me = opt.foreignOrigin(req) ? null : c.me(req)
    if (!me) {
      socket.close(4401, 'nicht angemeldet')
      return
    }
    const rt = c.rt(req)
    const {
      store,
      session,
      connections,
      stateFor,
      logFor,
      send,
      sendPresence,
      sendState,
      musicData,
      music,
      images,
      contentFor,
      sendContent,
      critAnimations,
      rules,
    } = rt
    const v: Connection = { socket, me }
    connections.add(v)
    alive.set(socket, true)
    socket.on('pong', () => alive.set(socket, true))
    send(v, {
      type: 'welcome',
      me,
      state: stateFor(me),
      events: logFor(me),
      content: contentFor(me),
      music: musicData(),
      images: images?.list() ?? {},
      critAnimations: critAnimations?.answer() ?? { types: {}, weapons: {}, images: [] },
    })
    sendPresence()

    const onMessage = (raw: Buffer) => {
      let msgText: { type?: unknown; command?: unknown; request?: unknown }
      try {
        msgText = JSON.parse(raw.toString('utf8'))
      } catch {
        return send(v, { type: 'error', text: 'Nachricht nicht lesbar.' })
      }
      const request = typeof msgText.request === 'string' ? msgText.request : undefined
      // current permissions (the link may have been revoked meanwhile)
      const current = c.me(req)
      if (!current) {
        socket.close(4401, 'nicht angemeldet')
        return
      }
      // Client heartbeat: lets a browser notice a dead connection (it cannot see protocol-level pings)
      if (msgText.type === 'ping') {
        // Echo the client's send time and add ours: the client derives round trip and clock offset from it
        const t = (msgText as { t?: unknown }).t
        return send(v, { type: 'pong', ...(typeof t === 'number' ? { t } : {}), now: Date.now() })
      }
      if (msgText.type === 'music') {
        if (current.role !== 'gm') return send(v, { type: 'error', text: 'Die Musik steuert die Spielleitung.', request })
        if (!music) return send(v, { type: 'error', text: 'Musik ist nicht eingerichtet.', request })
        const f = music.action((msgText as { action?: MusicAction }).action as MusicAction)
        return send(v, f ? { type: 'error', text: f, request } : { type: 'ok', request })
      }
      if (msgText.type === 'undo') {
        if (current.role !== 'gm') return send(v, { type: 'error', text: 'Nur die Spielleitung kann zurücknehmen.', request })
        if (!session.undo()) return send(v, { type: 'error', text: 'Nichts zum Zurücknehmen.', request })
        // Undo can hide areas or a scene again: content first, then the state
        sendContent()
        sendState()
        if (request) send(v, { type: 'ok', request })
        return
      }
      if (msgText.type !== 'command' || typeof msgText.command !== 'object' || msgText.command === null) {
        return send(v, { type: 'error', text: 'Unbekannte Nachricht.', request })
      }
      const checked = parseCommand(msgText.command)
      if (!checked.ok) return send(v, { type: 'error', text: checked.error, request })
      const command = checked.command
      const actor: Actor = current.role === 'gm' ? { role: 'gm', name: current.name } : { role: 'player', id: current.id!, name: current.name }
      const result = session.run(store.content, actor, command, current.name, rules())
      if (!result.ok) return send(v, { type: 'error', text: result.error, request })
      const { added, before } = result
      if (music) musicFollowsGame(music, { content: store.content, before, after: session.state, added, log: app.log })
      // Content first, so a player's client knows a scene or area before the events refer to it
      if (changesVisibleContent(added, session.state)) sendContent()
      for (const w of connections) {
        const answer = w === v && request ? { request } : {}
        if (w.me.role === 'gm') {
          send(w, { type: 'events', list: added, ...answer })
          continue
        }
        const list = projectLogFor(w.me, added, session.state, store.content)
        // Applying only what the player may see must land on what they may see; otherwise send the whole state
        if (!clientStaysInSync(projectStateFor(w.me, before, store.content), list, stateFor(w.me))) {
          send(w, { type: 'state', state: stateFor(w.me), events: logFor(w.me) })
          if (w === v && request) send(w, { type: 'ok', request })
          continue
        }
        // Anyone who may not see any of it also gets no (empty) message.
        if (list.length === 0 && w !== v) continue
        send(w, { type: 'events', list, ...answer })
      }
    }
    socket.on('message', (raw: Buffer) => {
      try {
        onMessage(raw)
      } catch (err) {
        // Nothing may escape the listener: that would take the whole server down
        app.log.error({ err }, 'websocket message failed')
        send(v, { type: 'error', text: 'Interner Fehler – bitte noch einmal versuchen.' })
      }
    })
    socket.on('close', () => {
      connections.delete(v)
      sendPresence()
    })
  })
}
