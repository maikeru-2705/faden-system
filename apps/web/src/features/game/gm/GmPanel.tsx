/** Game master tools: invitations, assignment, encounters, phases, interventions. */
import { useCommand, useNotify } from '../../../lib/gameContext.tsx'
import { useEffect, useState } from 'react'
import {
  thisPhaseEnd,
  hasStatus,
  withStatus,
  nextPhaseEnd,
  defaultParticipants,
  WOUND_LIMIT,
  STATUS_NAME,
  type Command,
  type MusicAction,
  type UnitState,
  type GameState,
  type StatusKind,
} from '@faden/game'
import { api } from '../../../lib/api.ts'
import { content, contentFor } from '../../../lib/content.ts'
import type { Presence } from '../../../lib/useGame.ts'
import { Icon } from '../../../components/Icon.tsx'
import { SceneControls } from './SceneControls.tsx'
import { ExplorationControls, LinkBox, GiveItem } from './ExplorationControls.tsx'
import { Announcements, EnemyTurn, OutcomeControls, Victory, Reinforcement, BarrierTool, Announce } from './EncounterControls.tsx'

type Area = 'round' | 'exploration' | 'eingreifen' | 'encounter' | 'scene' | 'player'

interface Props {
  /** Start the scene music (E-102). */
  musicCommand?: (a: MusicAction) => Promise<string | null>
  state: GameState
  presence: Presence
  selection: UnitState | null
  undo: () => void
  relocate: boolean
  setRelocate: (v: boolean) => void
  /** Next click on a map tile places a marker (E-132); null = off. */
  placing: ((x: number, y: number) => void) | null
  setPlacing: (f: ((x: number, y: number) => void) | null) => void
}

export function GmPanel({ state: gameState, presence, selection, undo: undoStep, relocate, setRelocate, musicCommand, placing, setPlacing }: Props) {
  const command = useCommand()
  const message = useNotify()
  const [name, setName] = useState('')
  const [left, setLeft] = useState<Record<string, string>>({})
  const [encounter, setEncounter] = useState([...content.encounters.keys()][0] ?? '')
  const b = content.encounters.get(encounter)
  const [startZone, setStartZone] = useState('')
  const zones = b ? b.startZones : []
  const zone = zones.includes(startZone) ? startZone : (zones[0] ?? '')
  const c = contentFor(gameState)
  const [participantChoice, setParticipants] = useState<string[] | null>(null)
  const [withDeployment, setWithDeployment] = useState(true)
  const participants = (participantChoice ?? defaultParticipants(c, gameState)).filter((id) => c.characters.has(id))
  const zoneTiles = b ? (content.maps.get(b.map)?.zones.find((z) => z.id === zone)?.tiles.length ?? 0) : 0

  // Subtabs (E-88): during the round "Runde" first, otherwise "Begegnung" or "Spieler" as long as nobody is invited
  const [area, setArea] = useState<Area>(() =>
    gameState.encounter ? 'round' : gameState.exploration ? 'exploration' : presence.player.length ? 'encounter' : 'player',
  )
  const explorationRunning = !!gameState.exploration
  useEffect(() => {
    if (gameState.encounter) setArea('round')
    else if (explorationRunning) setArea('exploration')
  }, [gameState.encounter, explorationRunning])

  const execute = async (x: Command) => message(await command(x))
  const showLink = (id: string, path: string) => setLeft((l) => ({ ...l, [id]: `${location.origin}${path}` }))

  return (
    <div className="gm-panel">
      <nav className="subtab" aria-label="Bereiche der Spielleitung">
        {(
          [
            ['round', 'Runde'],
            ['exploration', 'Erkundung'],
            ['eingreifen', 'Eingreifen'],
            ['encounter', 'Begegnung'],
            ['scene', 'Szene'],
            ['player', 'Spieler'],
          ] as Array<[Area, string]>
        ).map(([k, t]) => (
          <button key={k} aria-pressed={area === k} onClick={() => setArea(k)}>
            {t}
          </button>
        ))}
      </nav>
      {area === 'round' && !gameState.encounter && (
        <section className="panel empty-hint">
          <p className="hint">Kein Kampf läuft. Unter „Begegnung“ einen starten oder unter „Erkundung“ auf der Karte beginnen.</p>
        </section>
      )}
      {area === 'round' && gameState.encounter && (gameState.announcements?.length ?? 0) > 0 && (
        <section className="panel">
          <Announcements state={gameState} execute={execute} />
        </section>
      )}
      {area === 'round' && gameState.encounter && gameState.phase === 'enemy' && (
        <section className="panel">
          <EnemyTurn state={gameState} execute={execute} />
        </section>
      )}
      {area === 'exploration' && (
        <ExplorationControls
          state={gameState}
          execute={execute}
          participants={participants}
          setParticipants={setParticipants}
          placing={placing}
          setPlacing={setPlacing}
        />
      )}
      {area === 'scene' && <SceneControls state={gameState} presence={presence} execute={execute} musicCommand={musicCommand} />}
      {area === 'player' && (
        <>
          <section className="panel">
            <h2>Spieler einladen</h2>
            <form
              className="line-row"
              onSubmit={async (ev) => {
                ev.preventDefault()
                if (!name.trim()) return
                try {
                  const r = await api.invitePlayer(name.trim())
                  showLink(r.id, r.path)
                  setName('')
                  message(null)
                } catch (err) {
                  message((err as Error).message)
                }
              }}
            >
              <input id="gm-invite-name" placeholder="Name des Spielers" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
              <button type="submit">Link erstellen</button>
            </form>
            <ul className="list">
              {presence.player.map((s) => {
                const online = presence.online.some((o) => o.id === s.id)
                return (
                  <li key={s.id}>
                    <div className="line-row">
                      <span className={online ? 'dot online' : 'dot'} aria-label={online ? 'online' : 'offline'} />
                      <strong>{s.name}</strong>
                      {s.revoked && <span className="warn">widerrufen</span>}
                      <span className="grow" />
                      <button
                        className="quiet"
                        onClick={async () => {
                          try {
                            const r = await api.newLink(s.id)
                            showLink(s.id, r.path)
                          } catch (err) {
                            message((err as Error).message)
                          }
                        }}
                      >
                        Neuer Link
                      </button>
                      {!s.revoked && (
                        <button className="quiet" onClick={() => api.revokePlayer(s.id).catch((e: Error) => message(e.message))}>
                          Sperren
                        </button>
                      )}
                    </div>
                    {left[s.id] && <LinkBox url={left[s.id]!} />}
                  </li>
                )
              })}
            </ul>
            <p className="hint">Jeder Link ist ein Schlüssel. Nur an die richtige Person schicken. „Neuer Link“ macht den alten ungültig.</p>
          </section>

          <section className="panel">
            <h2>Erben zuteilen</h2>
            <p className="hint">Spielerfiguren steuert automatisch, wer sie erschaffen hat.</p>
            <div className="raster-2">
              {[...content.characters.values()].map((f) => (
                <label key={f.id}>
                  {f.name.split(' ')[0]}
                  <select
                    value={gameState.assignment[f.id] ?? ''}
                    onChange={(ev) => {
                      const sp = presence.player.find((s) => s.id === ev.target.value)
                      execute({ type: 'assign', character: f.id, player: ev.target.value || null, ...(sp ? { playerName: sp.name } : {}) })
                    }}
                  >
                    <option value="">Spielleitung</option>
                    {presence.player
                      .filter((s) => !s.revoked)
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                  </select>
                </label>
              ))}
            </div>
          </section>
          <section className="panel">
            <h2>Sicherung</h2>
            <p className="hint">
              Kopie des Spielstands (Figuren, Protokoll, Spieler) als Datei. Musik, Bilder und Klänge liegen in daten/ und werden mit dem Ordner gesichert.
            </p>
            <div className="button-row">
              <a className="button" href="/api/gm/backup" download>
                Sicherung herunterladen
              </a>
            </div>
          </section>
        </>
      )}

      {area === 'encounter' && !gameState.encounter && Object.values(gameState.characters).some((f) => f.status === 'released') && (
        <section className="panel">
          <h2>Kapitel und Lager</h2>
          <p className="hint">
            HP, Haltbarkeit und Wunden bleiben zwischen den Begegnungen; Erstarrung endet mit dem Kampf. Das Lager (etwa einmal pro Session) stellt alles wieder
            her.
          </p>
          <ul className="list small">
            {Object.values(gameState.characters)
              .filter((f) => f.status === 'released')
              .map((f) => (
                <li key={f.id}>
                  <strong>{f.creation.name}</strong>{' '}
                  {f.chapter ? (
                    <span className="hint">
                      HP {f.chapter.hp}
                      {f.chapter.wounds ? ` · ${f.chapter.wounds} ${f.chapter.wounds === 1 ? 'Wunde' : 'Wunden'}` : ''}
                      {f.chapter.torpor ? ` · Erstarrung ${f.chapter.torpor}` : ''}
                    </span>
                  ) : (
                    <span className="hint">ausgeruht</span>
                  )}
                </li>
              ))}
          </ul>
          <div className="button-row">
            <button
              onClick={() => execute({ type: 'make_camp' })}
              disabled={
                !Object.values(gameState.characters).some((f) => f.chapter) &&
                !Object.values(gameState.units).some((e) => e.side === 'player' && e.hp < e.maxHp)
              }
            >
              Lager aufschlagen
            </button>
          </div>
        </section>
      )}
      {area === 'encounter' && (
        <section className="panel">
          <h2>Begegnung</h2>
          <label>
            Begegnung
            <select id="gm-encounter" value={encounter} onChange={(e) => setEncounter(e.target.value)}>
              {[...content.encounters.values()].map((x) => (
                <option key={x.id} value={x.id}>
                  {x.place} – {x.name}
                </option>
              ))}
            </select>
          </label>
          {zones.length > 1 && (
            <label>
              Startzone der Erben
              <select id="gm-start-zone" value={zone} onChange={(e) => setStartZone(e.target.value)}>
                {zones.map((z) => (
                  <option key={z} value={z}>
                    {content.maps.get(b!.map)!.zones.find((x) => x.id === z)?.name ?? z}
                  </option>
                ))}
              </select>
            </label>
          )}
          {b && (
            <details>
              <summary>Sonderregeln ({b.rules.length})</summary>
              <ul className="rules">
                {b.rules.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
                <li>
                  <strong>Sieg:</strong> {b.victoryCondition}
                </li>
              </ul>
            </details>
          )}
          <fieldset className="participants">
            <legend>
              Es kämpfen mit ({participants.length}/{zoneTiles} Startfelder)
            </legend>
            {[...c.characters.values()].map((f) => (
              <label key={f.id} className="check">
                <input
                  type="checkbox"
                  checked={participants.includes(f.id)}
                  disabled={(gameState.characters[f.id]?.chapter?.wounds ?? 0) >= WOUND_LIMIT}
                  onChange={(e) => setParticipants(e.target.checked ? [...participants, f.id] : participants.filter((x) => x !== f.id))}
                />
                {f.name.split(' ')[0]}
                {gameState.characters[f.id] ? ' (Spielerfigur)' : f.companion ? ' (Begleiter)' : ''}
                {(gameState.characters[f.id]?.chapter?.wounds ?? 0) >= WOUND_LIMIT && (
                  <span className="warn"> – {WOUND_LIMIT} Wunden, bis zum Lager nicht einsetzbar</span>
                )}
              </label>
            ))}
          </fieldset>
          <div className="button-row">
            <label className="check" title="Die Spieler stellen ihre Einheiten in der Startzone um; du beginnst dann den Kampf">
              <input type="checkbox" checked={withDeployment} onChange={(e) => setWithDeployment(e.target.checked)} /> Aufstellung vor dem Kampf
            </label>
            {gameState.exploration && <p className="hint">Während der Erkundung beginnt der Kampf auf der Karte: Reiter „Erkundung“, „Kampf hier beginnen“.</p>}
            <button
              className="primary"
              disabled={!!gameState.exploration}
              onClick={() => execute({ type: 'start_encounter', encounter, startZone: zone, participants, deployment: withDeployment })}
            >
              {gameState.encounter ? 'Neu starten' : 'Starten'}
            </button>
            {gameState.encounter && (
              <button title="Abrupt beenden, ohne Sieg oder Niederlage" onClick={() => execute({ type: 'end_encounter' })}>
                {gameState.outcome ? 'Abschließen' : gameState.exploration ? 'Kampf abbrechen' : 'Abbrechen'}
              </button>
            )}
          </div>
        </section>
      )}

      {area === 'round' && gameState.encounter && (
        <section className="panel">
          <h2>
            {gameState.round === 0 ? 'Hinterhalt' : `Runde ${gameState.round}`} · {gameState.phase === 'player' ? 'Spielerphase' : 'Gegnerphase'}
          </h2>
          {gameState.exploration && <p className="hint">Kampf auf der Erkundungskarte: Nach dem Abschließen geht die Erkundung hier weiter.</p>}
          <OutcomeControls state={gameState} execute={execute} />
          <Victory state={gameState} execute={execute} />
          <div className="button-row">
            <button className="primary" onClick={() => execute({ type: 'end_phase' })}>
              {gameState.phase === 'player' ? 'Spielerphase beenden' : 'Gegnerphase beenden'}
            </button>
            <button onClick={undoStep}>
              <Icon name="undo" /> Letzten Schritt zurücknehmen
            </button>
          </div>
          <Reinforcement state={gameState} execute={execute} />
        </section>
      )}

      {area === 'eingreifen' && !selection && (
        <section className="panel empty-hint">
          <p className="hint">Eine Einheit auf der Karte anklicken: HP, Erstarrung, Versetzen, Zug zurückgeben, Gegenstände.</p>
        </section>
      )}
      {area === 'eingreifen' && selection && (
        <section className="panel">
          <h2>Eingreifen: {selection.name}</h2>
          {selection.barrier && <BarrierTool e={selection} state={gameState} execute={execute} />}
          <Announce e={selection} state={gameState} execute={execute} />
          <GiveItem id={selection.id} execute={execute} />
          <div className="raster-2">
            <label>
              HP
              <input
                id="gm-hp"
                type="number"
                min={0}
                max={selection.maxHp}
                defaultValue={selection.hp}
                key={`${selection.id}-${selection.hp}`}
                onBlur={(e) => execute({ type: 'gm_unit', id: selection.id, patch: { hp: Math.max(0, Math.min(selection.maxHp, Number(e.target.value))) } })}
              />
            </label>
            <label>
              Erstarrung
              <select
                id="gm-torpor"
                value={selection.torpor}
                onChange={(e) => execute({ type: 'gm_unit', id: selection.id, patch: { torpor: Number(e.target.value) } })}
              >
                {[0, 1, 2, 3, 4].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <fieldset className="statuses-choice">
            <legend>Zustände</legend>
            {(['rooted', 'incapacitated', 'burdened', 'marked', 'empowered'] as StatusKind[]).map((kind) => (
              <label key={kind} className="check" title={kind === 'empowered' ? 'bis Ende dieser Phase' : 'bis Ende der nächsten eigenen Phase'}>
                <input
                  type="checkbox"
                  checked={hasStatus(selection, kind)}
                  onChange={(ev) =>
                    execute({
                      type: 'gm_unit',
                      id: selection.id,
                      patch: {
                        statuses: ev.target.checked
                          ? withStatus(selection.statuses, {
                              kind,
                              source: 'SL',
                              until: kind === 'empowered' ? thisPhaseEnd(gameState) : nextPhaseEnd(gameState, selection.side),
                            })
                          : (selection.statuses ?? []).filter((z) => z.kind !== kind),
                      },
                    })
                  }
                />
                {STATUS_NAME[kind]}
              </label>
            ))}
          </fieldset>
          <div className="button-row">
            <button className={relocate ? 'primary' : ''} onClick={() => setRelocate(!relocate)}>
              {relocate ? 'Feld anklicken …' : 'Versetzen'}
            </button>
            <button onClick={() => execute({ type: 'gm_unit', id: selection.id, patch: { hasMoved: false, hasActed: false } })}>Zug zurückgeben</button>
            {selection.downed ? (
              <button onClick={() => execute({ type: 'gm_unit', id: selection.id, patch: { downed: null, hp: Math.max(1, selection.hp) } })}>
                Aufstehen lassen
              </button>
            ) : (
              selection.side === 'player' && (
                <button
                  onClick={() => execute({ type: 'gm_unit', id: selection.id, patch: { hp: 0, downed: { kind: 'countdown', remaining: 2, carried: false } } })}
                >
                  Zu Boden
                </button>
              )
            )}
            <button
              onClick={() =>
                execute({ type: 'gm_unit', id: selection.id, patch: { active: !selection.active, status: selection.active ? 'retreated' : 'ready' } })
              }
            >
              {selection.active ? 'Vom Feld nehmen' : 'Aufs Feld'}
            </button>
          </div>
        </section>
      )}
    </div>
  )
}
