/** The live game over WebSocket: welcome, heartbeat, commands, undo and music control. */
import type { WebSocket } from 'ws'
import { randomInt, randomUUID } from 'node:crypto'
import { seededRng } from '@faden/shared'

import { apply, executeCommand, parseCommand, type Actor } from '@faden/game'
import { clientStaysInSync, projectLogFor, projectStateFor, LOG_LENGTH } from '../projection.ts'
import type { MusicAction } from '@faden/game'

import { type ServerContext, type Connection } from '../app.ts'

/** Liveness per socket for the heartbeat: set on every pong, cleared before every ping. */
export const alive = new WeakMap<WebSocket, boolean>()

export function registerGameSocket(ctx: ServerContext) {
  const {
    app,
    db,
    opt,
    store,
    session,
    foreignOrigin,
    meFrom,
    replayLog,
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
  } = ctx
  // ── WebSocket: the live game ──────────────────────────────────────────────
  // Heartbeat: a connection that did not answer the last ping is gone (phone asleep, network switched);
  // dropping it keeps the presence list honest and frees the socket.
  const heartbeat = setInterval(() => {
    for (const v of connections) {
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
    const me = foreignOrigin(req) ? null : meFrom(req)
    if (!me) {
      socket.close(4401, 'nicht angemeldet')
      return
    }
    const v: Connection = { socket, me: me }
    connections.add(v)
    alive.set(socket, true)
    socket.on('pong', () => alive.set(socket, true))
    send(v, {
      type: 'welcome',
      me: me,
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
      const current = meFrom(req)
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
        if (current.role !== 'gm') return send(v, { type: 'error', text: 'Die Musik steuert die Spielleitung.', request: request })
        if (!music) return send(v, { type: 'error', text: 'Musik ist nicht eingerichtet.', request: request })
        const f = music.action((msgText as { action?: MusicAction }).action as MusicAction)
        return send(v, f ? { type: 'error', text: f, request: request } : { type: 'ok', request: request })
      }
      if (msgText.type === 'undo') {
        if (current.role !== 'gm') return send(v, { type: 'error', text: 'Nur die Spielleitung kann zurücknehmen.', request: request })
        if (db.undoLastCommand() === 0) return send(v, { type: 'error', text: 'Nichts zum Zurücknehmen.', request: request })
        replayLog()
        // Undo can hide areas or a scene again: content first, then the state
        sendContent()
        sendState()
        if (request) send(v, { type: 'ok', request: request })
        return
      }
      if (msgText.type !== 'command' || typeof msgText.command !== 'object' || msgText.command === null) {
        return send(v, { type: 'error', text: 'Unbekannte Nachricht.', request: request })
      }
      const checked = parseCommand(msgText.command)
      if (!checked.ok) return send(v, { type: 'error', text: checked.error, request: request })
      const command = checked.command
      const actor: Actor = current.role === 'gm' ? { role: 'gm', name: current.name } : { role: 'player', id: current.id!, name: current.name }
      let result
      try {
        result = executeCommand(store.content, session.state, actor, command, seededRng(randomInt(2 ** 32)))
      } catch (err) {
        app.log.warn(err)
        return send(v, { type: 'error', text: 'Dieser Befehl ist ungültig.', request: request })
      }
      if (!result) return send(v, { type: 'error', text: 'Unbekannter Befehl.', request: request })
      if (!result.ok) return send(v, { type: 'error', text: result.error, request: request })
      // Apply in memory first: only a command whose events all apply cleanly is stored, in one transaction
      const encounterBefore = session.state.encounter
      let nextOf = session.state
      try {
        for (const ev of result.events) nextOf = apply(nextOf, ev)
      } catch (err) {
        app.log.error({ err, command: command }, 'command produced events that cannot be applied; nothing stored')
        return send(v, { type: 'error', text: 'Dieser Befehl ließ sich nicht anwenden; es wurde nichts gespeichert.', request: request })
      }
      const isNew = db.appendEvents(current.name, result.events, randomUUID())
      const stateBefore = session.state
      session.state = nextOf
      session.events.push(...isNew)
      if (session.events.length > 5000) session.events = session.events.slice(-LOG_LENGTH)
      // Target announcement closed (E-125): start the encounter's music
      if (music && isNew.some((e) => e.event.type === 'target/announcement_cleared')) {
        const m = session.state.encounter ? store.content.encounters.get(session.state.encounter)?.music : undefined
        const f = m && (m.title || m.list) ? music.startEncounter(m) : null
        if (f) app.log.warn(f)
      }
      // Fight on the exploration map (E-132): remember the running music
      if (music && session.state.exploration && isNew.some((e) => e.event.type === 'encounter/started')) music.rememberPreCombat()
      // Encounter ended (E-125): also stop the encounter's music for everyone.
      // On the exploration map (E-132): if the fight had its own music, the previous music resumes afterwards; otherwise it simply keeps playing.
      if (music && isNew.some((e) => e.event.type === 'encounter/ended')) {
        if (!session.state.exploration) music.action({ kind: 'stop' })
        else {
          const m = encounterBefore ? store.content.encounters.get(encounterBefore)?.music : undefined
          if (m && (m.title || m.list)) music.resumePreCombat()
        }
      }
      // Scene shown/ended: send the matching content first (only those entitled get the text, E-102)
      // Exploration (E-132): area uncovered, exploration started/ended – players get the map again
      const fog = (t: string) =>
        t.startsWith('scene/') ||
        t.startsWith('area/') ||
        t === 'exploration/started' ||
        t === 'exploration/ended' ||
        (t === 'encounter/started' && !!session.state.exploration)
      if (isNew.some((e) => fog(e.event.type))) sendContent()
      for (const w of connections) {
        const answer = w === v && request ? { request: request } : {}
        if (w.me.role === 'gm') {
          send(w, { type: 'events', list: isNew, ...answer })
          continue
        }
        const list = projectLogFor(w.me, isNew, session.state, store.content)
        // Applying only what the player may see must land on what they may see; otherwise send the whole state
        if (!clientStaysInSync(projectStateFor(w.me, stateBefore, store.content), list, stateFor(w.me))) {
          send(w, { type: 'state', state: stateFor(w.me), events: logFor(w.me) })
          if (w === v && request) send(w, { type: 'ok', request: request })
          continue
        }
        // Anyone who may not see any of it also gets no (empty) message.
        if (list.length === 0 && w !== v) continue
        send(w, { type: 'events', list: list, ...answer })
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
