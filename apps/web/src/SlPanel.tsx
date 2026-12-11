/** Werkzeuge der Spielleitung: Einladungen, Zuteilung, Begegnungen, Phasen, Eingriffe. */
import { useEffect, useState } from 'react'
import {
  thisPhaseEnd,
  exploredFree,
  SPONTANEOUS,
  enemySuggestion,
  hasStatus,
  withStatus,
  nextPhaseEnd,
  openEnemies,
  victoryState,
  defaultParticipants,
  gambitAnnounceable,
  WOUND_LIMIT,
  STATUS_NAME,
  type Command,
  type MusicAction,
  type UnitState,
  type GameState,
  type StatusKind,
} from '@faden/game'
import { api } from './api.ts'
import { content, contentFor } from './inhalt.ts'
import type { Presence } from './verbindung.ts'
import { Symbol } from './Symbol.tsx'

type Area = 'round' | 'exploration' | 'eingreifen' | 'encounter' | 'scene' | 'player'

interface Props {
  /** Musik der Szene starten (E-102). */
  musicCommand?: (a: MusicAction) => Promise<string | null>
  state: GameState
  presence: Presence
  selection: UnitState | null
  command: (b: Command) => Promise<string | null>
  undo: () => void
  message: (t: string | null) => void
  relocate: boolean
  setRelocate: (v: boolean) => void
  /** Nächster Klick auf ein Kartenfeld setzt eine Marke (E-132); null = aus. */
  placing: ((x: number, y: number) => void) | null
  setPlacing: (f: ((x: number, y: number) => void) | null) => void
}

export function GmPanel({
  state: gameState,
  presence: presence,
  selection: selection,
  command: command,
  undo: undoStep,
  message: message,
  relocate: relocate,
  setRelocate: setRelocate,
  musicCommand: musicCommand,
  placing: placing,
  setPlacing: setPlacing,
}: Props) {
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

  // Unterreiter (E-88): während der Runde zuerst „Runde“, sonst „Begegnung“ bzw. „Spieler“, solange niemand eingeladen ist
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
    <div className="sl-panel">
      <nav className="unterreiter" aria-label="Bereiche der Spielleitung">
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
        <section className="panel leer-hinweis">
          <p className="hinweis">Kein Kampf läuft. Unter „Begegnung“ einen starten oder unter „Erkundung“ auf der Karte beginnen.</p>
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
              className="zeile"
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
              <input id="sl-einladen-name" placeholder="Name des Spielers" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
              <button type="submit">Link erstellen</button>
            </form>
            <ul className="liste">
              {presence.player.map((s) => {
                const online = presence.online.some((o) => o.id === s.id)
                return (
                  <li key={s.id}>
                    <div className="zeile">
                      <span className={online ? 'punkt online' : 'punkt'} aria-label={online ? 'online' : 'offline'} />
                      <strong>{s.name}</strong>
                      {s.revoked && <span className="warn">widerrufen</span>}
                      <span className="wachsen" />
                      <button
                        className="leise"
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
                        <button className="leise" onClick={() => api.revokePlayer(s.id).catch((e: Error) => message(e.message))}>
                          Sperren
                        </button>
                      )}
                    </div>
                    {left[s.id] && <LinkBox url={left[s.id]!} />}
                  </li>
                )
              })}
            </ul>
            <p className="hinweis">Jeder Link ist ein Schlüssel. Nur an die richtige Person schicken. „Neuer Link“ macht den alten ungültig.</p>
          </section>

          <section className="panel">
            <h2>Erben zuteilen</h2>
            <p className="hinweis">Spielerfiguren steuert automatisch, wer sie erschaffen hat.</p>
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
            <p className="hinweis">
              Kopie des Spielstands (Figuren, Protokoll, Spieler) als Datei. Musik, Bilder und Klänge liegen in daten/ und werden mit dem Ordner gesichert.
            </p>
            <div className="knopf-reihe">
              <a className="knopf" href="/api/sl/sicherung" download>
                Sicherung herunterladen
              </a>
            </div>
          </section>
        </>
      )}

      {area === 'encounter' && !gameState.encounter && Object.values(gameState.characters).some((f) => f.status === 'released') && (
        <section className="panel">
          <h2>Kapitel und Lager</h2>
          <p className="hinweis">
            HP, Haltbarkeit und Wunden bleiben zwischen den Begegnungen; Erstarrung endet mit dem Kampf. Das Lager (etwa einmal pro Session) stellt alles wieder
            her.
          </p>
          <ul className="liste klein">
            {Object.values(gameState.characters)
              .filter((f) => f.status === 'released')
              .map((f) => (
                <li key={f.id}>
                  <strong>{f.creation.name}</strong>{' '}
                  {f.chapter ? (
                    <span className="hinweis">
                      HP {f.chapter.hp}
                      {f.chapter.wounds ? ` · ${f.chapter.wounds} ${f.chapter.wounds === 1 ? 'Wunde' : 'Wunden'}` : ''}
                      {f.chapter.torpor ? ` · Erstarrung ${f.chapter.torpor}` : ''}
                    </span>
                  ) : (
                    <span className="hinweis">ausgeruht</span>
                  )}
                </li>
              ))}
          </ul>
          <div className="knopf-reihe">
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
            <select id="sl-begegnung" value={encounter} onChange={(e) => setEncounter(e.target.value)}>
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
              <select id="sl-startzone" value={zone} onChange={(e) => setStartZone(e.target.value)}>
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
              <ul className="regeln">
                {b.rules.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
                <li>
                  <strong>Sieg:</strong> {b.victoryCondition}
                </li>
              </ul>
            </details>
          )}
          <fieldset className="teilnehmer">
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
          <div className="knopf-reihe">
            <label className="check" title="Die Spieler stellen ihre Einheiten in der Startzone um; du beginnst dann den Kampf">
              <input type="checkbox" checked={withDeployment} onChange={(e) => setWithDeployment(e.target.checked)} /> Aufstellung vor dem Kampf
            </label>
            {gameState.exploration && (
              <p className="hinweis">Während der Erkundung beginnt der Kampf auf der Karte: Reiter „Erkundung“, „Kampf hier beginnen“.</p>
            )}
            <button
              className="primaer"
              disabled={!!gameState.exploration}
              onClick={() =>
                execute({ type: 'start_encounter', encounter: encounter, startZone: zone, participants: participants, deployment: withDeployment })
              }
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
          {gameState.exploration && <p className="hinweis">Kampf auf der Erkundungskarte: Nach dem Abschließen geht die Erkundung hier weiter.</p>}
          <OutcomeControls state={gameState} execute={execute} />
          <Victory state={gameState} execute={execute} />
          <div className="knopf-reihe">
            <button className="primaer" onClick={() => execute({ type: 'end_phase' })}>
              {gameState.phase === 'player' ? 'Spielerphase beenden' : 'Gegnerphase beenden'}
            </button>
            <button onClick={undoStep}>
              <Symbol name="undo" /> Letzten Schritt zurücknehmen
            </button>
          </div>
          <Reinforcement state={gameState} execute={execute} />
        </section>
      )}

      {area === 'eingreifen' && !selection && (
        <section className="panel leer-hinweis">
          <p className="hinweis">Eine Einheit auf der Karte anklicken: HP, Erstarrung, Versetzen, Zug zurückgeben, Gegenstände.</p>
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
                id="sl-hp"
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
                id="sl-erstarrung"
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
          <fieldset className="zustaende-wahl">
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
                              kind: kind,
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
          <div className="knopf-reihe">
            <button className={relocate ? 'primaer' : ''} onClick={() => setRelocate(!relocate)}>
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

/** Kreise einer Barriere (E-124): Anzeige, Siegel lösen (die Wende), Kreis brechen (ein gesprochener Satz). */
function BarrierTool({ e, state: gameState, execute: execute }: { e: UnitState; state: GameState; execute: (b: Command) => Promise<void> | void }) {
  const b = e.barrier!
  const total = content.enemies.get(e.source.kind === 'enemy' ? e.source.template : '')?.barrier?.circles ?? b.circles
  const heirs = Object.values(gameState.units).filter((u) => u.side === 'player' && u.active)
  const [who, setWho] = useState('')
  return (
    <fieldset>
      <legend>Kreise (Barriere)</legend>
      <div className="barriere-anzeige" aria-label={`${b.circles} von ${total} Kreisen`}>
        {Array.from({ length: total }, (_, i) => (
          <span key={i} className={`circle ${i >= b.circles ? 'gebrochen' : b.sealed ? 'versiegelt' : ''}`} />
        ))}
        <span className="hinweis klein">{b.sealed ? 'versiegelt – Treffer bewirken nichts' : `äußerer Kreis ${b.points}/${b.max}`}</span>
      </div>
      <div className="knopf-reihe">
        {b.sealed && <button onClick={() => execute({ type: 'open_barrier', id: e.id })}>Siegel lösen (die Wende)</button>}
        <select value={who} onChange={(x) => setWho(x.target.value)} aria-label="Wer spricht den Satz?">
          <option value="">ohne Grund</option>
          {heirs.map((u) => (
            <option key={u.id} value={u.name}>
              {u.name} spricht den Satz
            </option>
          ))}
        </select>
        <button disabled={b.circles <= 0} onClick={() => execute({ type: 'break_circle', id: e.id, ...(who ? { reason: `${who} spricht den Satz` } : {}) })}>
          Kreis brechen
        </button>
      </div>
    </fieldset>
  )
}

/** Gambit ankündigen (E-124): Die Felder leuchten für alle, bis die SL die Seite ausführt. */
function Announce({ e, state: gameState, execute: execute }: { e: UnitState; state: GameState; execute: (b: Command) => Promise<void> | void }) {
  const c = contentFor(gameState)
  const gambits = [...c.abilities.values()]
    .filter((f) => f.effects.some((x) => x.type === 'gambit'))
    .filter(
      (f) =>
        gambitAnnounceable(c, gameState, e, f.id).length > 0 &&
        (e.source.kind === 'enemy' ? c.enemies.get(e.source.template)?.abilities.includes(f.id) : false),
    )
  if (!gambits.length) return null
  return (
    <details>
      <summary>Gambit ankündigen</summary>
      {gambits.map((f) => (
        <div key={f.id}>
          <strong>{f.name}</strong>
          <div className="knopf-reihe">
            {gambitAnnounceable(c, gameState, e, f.id).map((o) => (
              <button key={o.id} onClick={() => execute({ type: 'announce', id: e.id, ability: f.id, option: o.id })}>
                {o.text}
              </button>
            ))}
          </div>
        </div>
      ))}
    </details>
  )
}

/** Angekündigte Seiten (E-124): ausführen (in der Phase der Einheit) oder verwerfen. */
function Announcements({ state: gameState, execute: execute }: { state: GameState; execute: (b: Command) => Promise<void> | void }) {
  return (
    <>
      <h2>Angekündigt</h2>
      <ul className="ankuendigungen">
        {(gameState.announcements ?? []).map((a) => {
          const from = gameState.units[a.from]
          const turnOf = from && from.side === gameState.phase && !from.hasActed
          return (
            <li key={a.id}>
              <span>
                {from?.name}: <strong>{content.abilities.get(a.ability)?.name ?? a.ability}</strong> · {a.tiles.length} Felder
              </span>
              <button
                className="primaer"
                disabled={!turnOf}
                title={turnOf ? '' : 'In der Phase der Einheit, solange sie handeln kann'}
                onClick={() => execute({ type: 'execute_announced', announcement: a.id })}
              >
                Ausführen
              </button>
              <button className="leise" onClick={() => execute({ type: 'discard_announcement', announcement: a.id })}>
                Verwerfen
              </button>
            </li>
          )
        })}
      </ul>
    </>
  )
}

/** Gegnerphase (E-78): Vorschlag je Gegner, einzeln oder alle ausführen. Von Hand ziehen geht weiterhin. */
function EnemyTurn({ state: gameState, execute: execute }: { state: GameState; execute: (b: Command) => Promise<void> | void }) {
  const [running, setRunning] = useState(false)
  const c = contentFor(gameState)
  const open = openEnemies(gameState)
  if (open.length === 0) return <p className="hinweis">Alle Gegner haben gehandelt. Jetzt die Gegnerphase beenden.</p>
  const go = async (b: Command) => {
    setRunning(true)
    await execute(b)
    setRunning(false)
  }
  return (
    <div className="gegnerzug">
      <div className="zeile">
        <strong className="wachsen">Gegnerzug ({open.length} offen)</strong>
        <button className="primaer" disabled={running} onClick={() => go({ type: 'enemy_turn' })}>
          Alle ausführen
        </button>
      </div>
      <ul className="liste klein">
        {open.map((e) => {
          const v = enemySuggestion(c, gameState, e.id)
          return (
            <li key={e.id} className="gegnerzug-zeile">
              <span>
                <strong>{e.name}</strong>
                {v && (v.tile[0] !== e.x || v.tile[1] !== e.y) ? ` → [${v.tile[0]}, ${v.tile[1]}]` : ''}
                <br />
                <span className="hinweis">{v?.text ?? '–'}</span>
              </span>
              <button disabled={running || !v} onClick={() => go({ type: 'enemy_turn', id: e.id })}>
                Ausführen
              </button>
            </li>
          )
        })}
      </ul>
      <p className="hinweis">Lieber selbst ziehen? Gegner auf der Karte anklicken und wie eine eigene Einheit bewegen.</p>
    </div>
  )
}

/**
 * Sieg, Niederlage, Abbruch (E-138). Steht der Ausgang fest, sehen alle die Einblendung über der Karte;
 * „Abschließen“ beendet die Begegnung damit, „Weiterkämpfen“ nimmt ihn zurück (dann nicht mehr von selbst).
 */
function OutcomeControls({ state: gameState, execute: execute }: { state: GameState; execute: (b: Command) => void }) {
  const a = gameState.outcome
  if (a)
    return (
      <div className={`ausgang-steuerung ${a.kind}`} role="status">
        <p>
          <strong>{a.kind === 'victory' ? 'Sieg' : 'Niederlage'}</strong>
          {a.auto ? ' – von selbst erkannt' : ''}
          {a.reason ? `: ${a.reason}` : ''}. Alle sehen die Einblendung; die Karte ist gesperrt.
        </p>
        <div className="knopf-reihe">
          <button className="primaer" onClick={() => execute({ type: 'end_encounter' })}>
            Abschließen
          </button>
          <button
            className="leise"
            title="Ausgang zurücknehmen; in dieser Begegnung dann nicht mehr von selbst"
            onClick={() => execute({ type: 'encounter_outcome', kind: null })}
          >
            Zurücknehmen, weiterkämpfen
          </button>
        </div>
      </div>
    )
  return (
    <div className="knopf-reihe">
      <button title="Sieg ausrufen: Einblendung für alle, dann abschließen" onClick={() => execute({ type: 'encounter_outcome', kind: 'victory' })}>
        Gewonnen
      </button>
      <button title="Niederlage ausrufen: Einblendung für alle, dann abschließen" onClick={() => execute({ type: 'encounter_outcome', kind: 'defeat' })}>
        Verloren
      </button>
      <button className="leise" title="Abrupt beenden, ohne Sieg oder Niederlage" onClick={() => execute({ type: 'end_encounter' })}>
        Begegnung abbrechen
      </button>
    </div>
  )
}

/** Sieg-Hinweis (E-80): Bedingung erfüllt, aber kein Ausgang (die SL hat ihn zurückgenommen, E-138). */
function Victory({ state: gameState, execute: execute }: { state: GameState; execute: (b: Command) => void }) {
  const s = victoryState(contentFor(gameState), gameState)
  if (!s?.fulfilled || gameState.outcome) return null
  const b = gameState.encounter ? content.encounters.get(gameState.encounter) : undefined
  return (
    <div className="victory" role="status">
      <strong>
        Sieg?{' '}
        {s.rows
          .filter((z) => z.fulfilled)
          .map((z) => z.text)
          .join(' · ')}{' '}
        – erfüllt.
      </strong>
      {b && <p className="hinweis">Siegbedingung: {b.victoryCondition}</p>}
      <button
        className="primaer"
        onClick={() =>
          execute({
            type: 'encounter_outcome',
            kind: 'victory',
            reason: s.rows
              .filter((z) => z.fulfilled)
              .map((z) => z.text)
              .join(' · '),
          })
        }
      >
        Gewonnen
      </button>
    </div>
  )
}

function Reinforcement({ state: gameState, execute: execute }: { state: GameState; execute: (b: Command) => void }) {
  const waitingOnes = Object.values(gameState.units).filter((e) => !e.active && e.status === 'awaiting_deployment')
  if (waitingOnes.length === 0) return null
  return (
    <div>
      <p className="hinweis">Verstärkung: ohne Bedingung kommt sie von selbst zu Beginn der Gegnerphase ihrer Runde; mit Bedingung lässt du sie erscheinen.</p>
      <ul className="liste klein">
        {waitingOnes.map((e) => (
          <li key={e.id} className="gegnerzug-zeile">
            <span>
              {e.name}{' '}
              <span className="hinweis">{e.use ? `Runde ${e.use.round}${e.use.condition ? ` · Bedingung: ${e.use.condition}` : ' · automatisch'}` : ''}</span>
            </span>
            <button onClick={() => execute({ type: 'gm_unit', id: e.id, patch: { active: true, status: 'ready' } })}>Jetzt</button>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Erkundung (E-132): beginnen, Bereiche aufdecken, Bewegung anhalten, Marken, Kampf hier beginnen, beenden. */
function ExplorationControls({
  state: gameState,
  execute: execute,
  participants: participants,
  setParticipants: setParticipants,
  placing: placing,
  setPlacing: setPlacing,
}: {
  state: GameState
  execute: (b: Command) => Promise<void> | void
  participants: string[]
  setParticipants: (t: string[]) => void
  placing: ((x: number, y: number) => void) | null
  setPlacing: (f: ((x: number, y: number) => void) | null) => void
}) {
  const c = contentFor(gameState)
  const maps = [...content.maps.values()].filter((k) => k.kind === 'exploration')
  const [mapId, setMapId] = useState(maps[0]?.id ?? '')
  const selectedMap = content.maps.get(mapId)
  const starts = selectedMap?.zones.filter((z) => z.kind === 'start') ?? []
  const [startZone, setStartZone] = useState('')
  const zone = starts.find((z) => z.id === startZone) ?? starts[0]
  const [template, setTemplate] = useState([...content.enemies.keys()][0] ?? '')
  const [level, setLevel] = useState(5)
  const [markerName, setMarkerName] = useState('')
  const [combat, setCombat] = useState<string>(SPONTANEOUS)
  const [characterToAdd, setCharacterToAdd] = useState('')
  const [whoStarts, setWhoStarts] = useState<'player' | 'enemy'>('player')
  // Platzieren beim Verlassen des Reiters beenden
  useEffect(() => () => setPlacing(null), [setPlacing])

  if (!gameState.exploration) {
    return (
      <section className="panel">
        <h2>Erkundung beginnen</h2>
        {maps.length === 0 ? (
          <p className="hinweis">Noch keine Erkundungskarte. In der Werkstatt bei einer Karte „Art: Erkundung“ wählen und Bereiche zeichnen.</p>
        ) : (
          <>
            <label>
              Karte
              <select id="sl-erkundung-karte" value={mapId} onChange={(e) => setMapId(e.target.value)}>
                {maps.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.name}
                  </option>
                ))}
              </select>
            </label>
            {starts.length > 1 && (
              <label>
                Startzone
                <select value={zone?.id ?? ''} onChange={(e) => setStartZone(e.target.value)}>
                  {starts.map((z) => (
                    <option key={z.id} value={z.id}>
                      {z.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {!zone && <p className="warn">Die Karte braucht eine Startzone.</p>}
            <fieldset className="teilnehmer">
              <legend>
                Dabei ({participants.length}/{zone?.tiles.length ?? 0} Startfelder)
              </legend>
              {[...c.characters.values()].map((f) => (
                <label key={f.id} className="check">
                  <input
                    type="checkbox"
                    checked={participants.includes(f.id)}
                    onChange={(e) => setParticipants(e.target.checked ? [...participants, f.id] : participants.filter((x) => x !== f.id))}
                  />
                  {f.name.split(' ')[0]}
                  {gameState.characters[f.id] ? ' (Spielerfigur)' : f.companion ? ' (Begleiter)' : ''}
                </label>
              ))}
            </fieldset>
            <div className="knopf-reihe">
              <button
                className="primaer"
                disabled={!!gameState.encounter || !zone}
                onClick={() => execute({ type: 'start_exploration', map: mapId, ...(zone ? { startZone: zone.id } : {}), participants: participants })}
              >
                Erkundung beginnen
              </button>
            </div>
            {gameState.encounter && <p className="hinweis">Erst die laufende Begegnung beenden.</p>}
          </>
        )}
      </section>
    )
  }

  const map = content.maps.get(gameState.exploration.map)
  const areas = map?.zones.filter((z) => z.kind === 'area') ?? []
  const free = exploredFree(gameState)
  const encountersHere = [...content.encounters.values()].filter((b) => b.map === gameState.exploration!.map)
  const markers = Object.values(gameState.units).filter((e) => e.active && (e.side === 'enemy' || !e.playerId))
  const missing = [...c.characters.values()].filter((f) => !gameState.units[`figur:${f.id}`])
  const add = missing.find((f) => f.id === characterToAdd) ?? missing[0]
  return (
    <>
      <section className="panel">
        <h2>Erkundung: {map?.name ?? gameState.exploration.map}</h2>
        {!free && <p className="hinweis">Es wird gekämpft. Nach dem Kampf („Runde“ → Abschließen bzw. Abbrechen) geht die Erkundung hier weiter.</p>}
        <label className="check" title="Spieler können ihre Figuren nicht mehr ziehen; du schon">
          <input type="checkbox" checked={gameState.exploration.locked} onChange={(e) => execute({ type: 'lock_exploration', on: e.target.checked })} />{' '}
          Bewegung anhalten
        </label>
        <h3>Bereiche</h3>
        {areas.length === 0 ? (
          <p className="hinweis">Die Karte hat keine verdeckten Bereiche – alles ist sichtbar.</p>
        ) : (
          <ul className="liste klein">
            {areas.map((z) => (
              <li key={z.id}>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={gameState.exploration!.revealed.includes(z.id)}
                    onChange={(e) => execute({ type: 'reveal_area', area: z.id, revealed: e.target.checked })}
                  />
                  {z.name} <span className="hinweis">({z.tiles.length} Felder)</span>
                </label>
                {z.hint && <div className="hinweis">{z.hint}</div>}
              </li>
            ))}
          </ul>
        )}
      </section>
      {free && (
        <section className="panel">
          <h2>Marken und Figuren</h2>
          <p className="hinweis">Gegner spontan aus einer Vorlage setzen. Verdeckte Felder sehen die Spieler nicht – auch keine Marken darauf.</p>
          <div className="raster-2">
            <label>
              Vorlage
              <select value={template} onChange={(e) => setTemplate(e.target.value)}>
                {[...content.enemies.values()].map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Stufe
              <input type="number" min={1} max={50} value={level} onChange={(e) => setLevel(Number(e.target.value) || 1)} />
            </label>
          </div>
          <label>
            Name (optional)
            <input value={markerName} maxLength={40} onChange={(e) => setMarkerName(e.target.value)} />
          </label>
          <div className="knopf-reihe">
            <button
              className={placing ? 'aktiv' : ''}
              aria-pressed={!!placing}
              onClick={() =>
                setPlacing(
                  placing
                    ? null
                    : (x: number, y: number) =>
                        void execute({
                          type: 'place_marker',
                          template: template,
                          level: level,
                          x,
                          y,
                          ...(markerName.trim() ? { name: markerName.trim() } : {}),
                        }),
                )
              }
            >
              {placing ? 'Feld auf der Karte anklicken … (abbrechen)' : 'Marke setzen'}
            </button>
          </div>
          {add && (
            <div className="zeile">
              <label className="wachsen">
                Figur dazunehmen (Begleiter, Nachzügler)
                <select value={add.id} onChange={(e) => setCharacterToAdd(e.target.value)}>
                  {missing.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </label>
              <button
                disabled={!!placing}
                onClick={() =>
                  setPlacing((x: number, y: number) => {
                    void execute({ type: 'place_marker', character: add.id, x, y })
                    setPlacing(null)
                  })
                }
              >
                Aufs Feld …
              </button>
            </div>
          )}
          {markers.length > 0 && (
            <ul className="liste klein">
              {markers.map((e) => (
                <li key={e.id} className="zeile">
                  <span className="wachsen">
                    {e.name}{' '}
                    <span className="hinweis">
                      [{e.x}, {e.y}]
                    </span>
                  </span>
                  <button className="leise" onClick={() => execute({ type: 'remove_marker', id: e.id })}>
                    Entfernen
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      {free && (
        <section className="panel">
          <h2>Kampf hier beginnen</h2>
          <p className="hinweis">Alle bleiben, wo sie stehen. Eine vorbereitete Begegnung dieser Karte bringt ihre Gegner mit; die Marken kämpfen immer mit.</p>
          <label>
            Gegner
            <select value={combat} onChange={(e) => setCombat(e.target.value)}>
              <option value={SPONTANEOUS}>Nur die Marken auf der Karte</option>
              {encountersHere.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
          <fieldset className="teilnehmer">
            <legend>Wer beginnt?</legend>
            <label className="check">
              <input type="radio" name="beginnt" checked={whoStarts === 'player'} onChange={() => setWhoStarts('player')} /> Die Spieler (Spielerphase)
            </label>
            <label className="check">
              <input type="radio" name="beginnt" checked={whoStarts === 'enemy'} onChange={() => setWhoStarts('enemy')} /> Hinterhalt: die Gegner
            </label>
          </fieldset>
          <div className="knopf-reihe">
            <button
              className="primaer"
              onClick={() => execute({ type: 'combat_here', ...(combat !== SPONTANEOUS ? { encounter: combat } : {}), starts: whoStarts })}
            >
              Kampf beginnen
            </button>
          </div>
        </section>
      )}
      {free && (
        <section className="panel">
          <div className="knopf-reihe">
            <button onClick={() => execute({ type: 'end_exploration' })}>Erkundung beenden</button>
          </div>
          <p className="hinweis">HP und Wunden der Spielerfiguren bleiben im Kapitel bis zum Lager.</p>
        </section>
      )}
    </>
  )
}

function LinkBox({ url }: { url: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="link-kasten">
      <input readOnly value={url} onFocus={(e) => e.target.select()} aria-label="Einladungslink" />
      <button
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url)
            setCopied(true)
            setTimeout(() => setCopied(false), 1500)
          } catch {
            /* Feld ist markierbar */
          }
        }}
      >
        {copied ? 'Kopiert' : 'Kopieren'}
      </button>
    </div>
  )
}

/** SL: einer Einheit in der Begegnung einen Gegenstand geben (z. B. den Erben im One-Shot). */
function GiveItem({ id, execute: execute }: { id: string; execute: (b: Command) => void }) {
  const [g, setG] = useState('heiltrank')
  return (
    <form
      className="zeile"
      onSubmit={(e) => {
        e.preventDefault()
        execute({ type: 'unit_item', id, item: g })
      }}
    >
      <select value={g} onChange={(e) => setG(e.target.value)} aria-label="Gegenstand geben">
        {[...content.items.values()].map((x) => (
          <option key={x.id} value={x.id}>
            {x.name}
          </option>
        ))}
      </select>
      <button type="submit">Geben</button>
    </form>
  )
}

/** Szenen zeigen (E-102): Szene wählen, an alle oder einzelne Spieler, ggf. mit Musik. */
function SceneControls({
  state: gameState,
  presence: presence,
  execute: execute,
  musicCommand: musicCommand,
}: {
  state: GameState
  presence: Presence
  execute: (b: Command) => Promise<void>
  musicCommand?: (a: MusicAction) => Promise<string | null>
}) {
  const ids = [...content.scenes.keys()]
  const [scene, setScene] = useState(gameState.scene?.id ?? ids[0] ?? '')
  const [an, setAn] = useState<string[]>([])
  const s = content.scenes.get(scene)
  if (ids.length === 0)
    return (
      <section className="panel leer-hinweis">
        <p className="hinweis">Noch keine Szenen. In der Werkstatt unter „Szenen“ anlegen.</p>
      </section>
    )
  return (
    <section className="panel">
      <h2>Szene zeigen</h2>
      {gameState.scene && (
        <div className="victory">
          <p>
            Gezeigt: <strong>{content.scenes.get(gameState.scene.id)?.title ?? gameState.scene.id}</strong>
            {gameState.scene.on ? ` (nur ${gameState.scene.on.map((x) => presence.player.find((p) => p.id === x)?.name ?? x).join(', ')})` : ' (alle)'}
          </p>
          <div className="knopf-reihe">
            <button onClick={() => execute({ type: 'end_scene' })}>Szene beenden</button>
          </div>
        </div>
      )}
      <label>
        Szene
        <select value={scene} onChange={(e) => setScene(e.target.value)}>
          {ids.map((x) => (
            <option key={x} value={x}>
              {content.scenes.get(x)?.title ?? x}
            </option>
          ))}
        </select>
      </label>
      {s?.note && <p className="hinweis">Notiz: {s.note}</p>}
      <fieldset className="zustaende-wahl">
        <legend>An wen? (keiner angekreuzt = alle)</legend>
        {presence.player
          .filter((p) => !p.revoked)
          .map((p) => (
            <label key={p.id} className="check">
              <input type="checkbox" checked={an.includes(p.id)} onChange={(e) => setAn(e.target.checked ? [...an, p.id] : an.filter((x) => x !== p.id))} />
              {p.name}
            </label>
          ))}
      </fieldset>
      <div className="knopf-reihe">
        <button
          className="primaer"
          onClick={async () => {
            await execute({ type: 'show_scene', scene: scene, ...(an.length ? { on: an } : {}) })
            if (s?.music && musicCommand) await musicCommand({ kind: 'play', title: s.music })
          }}
        >
          Zeigen{s?.music ? ' (mit Musik)' : ''}
        </button>
      </div>
    </section>
  )
}
