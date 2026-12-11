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

type Area = 'runde' | 'erkundung' | 'eingreifen' | 'begegnung' | 'szene' | 'spieler'

interface Props {
  /** Musik der Szene starten (E-102). */
  musikBefehl?: (a: MusicAction) => Promise<string | null>
  stand: GameState
  anwesenheit: Presence
  auswahl: UnitState | null
  befehl: (b: Command) => Promise<string | null>
  rueckgaengig: () => void
  meldung: (t: string | null) => void
  versetzen: boolean
  setVersetzen: (v: boolean) => void
  /** Nächster Klick auf ein Kartenfeld setzt eine Marke (E-132); null = aus. */
  platzieren: ((x: number, y: number) => void) | null
  setPlatzieren: (f: ((x: number, y: number) => void) | null) => void
}

export function GmPanel({
  stand: gameState,
  anwesenheit: presence,
  auswahl: selection,
  befehl: command,
  rueckgaengig: undoStep,
  meldung: message,
  versetzen: relocate,
  setVersetzen: setRelocate,
  musikBefehl: musicCommand,
  platzieren: placing,
  setPlatzieren: setPlacing,
}: Props) {
  const [name, setName] = useState('')
  const [left, setLeft] = useState<Record<string, string>>({})
  const [encounter, setEncounter] = useState([...content.begegnungen.keys()][0] ?? '')
  const b = content.begegnungen.get(encounter)
  const [startZone, setStartZone] = useState('')
  const zones = b ? b.startzonen : []
  const zone = zones.includes(startZone) ? startZone : (zones[0] ?? '')
  const c = contentFor(gameState)
  const [participantChoice, setParticipants] = useState<string[] | null>(null)
  const [withDeployment, setWithDeployment] = useState(true)
  const participants = (participantChoice ?? defaultParticipants(c, gameState)).filter((id) => c.figuren.has(id))
  const zoneTiles = b ? (content.karten.get(b.karte)?.zonen.find((z) => z.id === zone)?.felder.length ?? 0) : 0

  // Unterreiter (E-88): während der Runde zuerst „Runde“, sonst „Begegnung“ bzw. „Spieler“, solange niemand eingeladen ist
  const [area, setArea] = useState<Area>(() =>
    gameState.begegnung ? 'runde' : gameState.erkundung ? 'erkundung' : presence.spieler.length ? 'begegnung' : 'spieler',
  )
  const explorationRunning = !!gameState.erkundung
  useEffect(() => {
    if (gameState.begegnung) setArea('runde')
    else if (explorationRunning) setArea('erkundung')
  }, [gameState.begegnung, explorationRunning])

  const execute = async (x: Command) => message(await command(x))
  const showLink = (id: string, path: string) => setLeft((l) => ({ ...l, [id]: `${location.origin}${path}` }))

  return (
    <div className="sl-panel">
      <nav className="unterreiter" aria-label="Bereiche der Spielleitung">
        {(
          [
            ['runde', 'Runde'],
            ['erkundung', 'Erkundung'],
            ['eingreifen', 'Eingreifen'],
            ['begegnung', 'Begegnung'],
            ['szene', 'Szene'],
            ['spieler', 'Spieler'],
          ] as Array<[Area, string]>
        ).map(([k, t]) => (
          <button key={k} aria-pressed={area === k} onClick={() => setArea(k)}>
            {t}
          </button>
        ))}
      </nav>
      {area === 'runde' && !gameState.begegnung && (
        <section className="panel leer-hinweis">
          <p className="hinweis">Kein Kampf läuft. Unter „Begegnung“ einen starten oder unter „Erkundung“ auf der Karte beginnen.</p>
        </section>
      )}
      {area === 'runde' && gameState.begegnung && (gameState.ankuendigungen?.length ?? 0) > 0 && (
        <section className="panel">
          <Announcements stand={gameState} ausfuehren={execute} />
        </section>
      )}
      {area === 'runde' && gameState.begegnung && gameState.phase === 'gegner' && (
        <section className="panel">
          <EnemyTurn stand={gameState} ausfuehren={execute} />
        </section>
      )}
      {area === 'erkundung' && (
        <ExplorationControls
          stand={gameState}
          ausfuehren={execute}
          teilnehmer={participants}
          setTeilnehmer={setParticipants}
          platzieren={placing}
          setPlatzieren={setPlacing}
        />
      )}
      {area === 'szene' && <SceneControls stand={gameState} anwesenheit={presence} ausfuehren={execute} musikBefehl={musicCommand} />}
      {area === 'spieler' && (
        <>
          <section className="panel">
            <h2>Spieler einladen</h2>
            <form
              className="zeile"
              onSubmit={async (ev) => {
                ev.preventDefault()
                if (!name.trim()) return
                try {
                  const r = await api.spielerEinladen(name.trim())
                  showLink(r.id, r.pfad)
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
              {presence.spieler.map((s) => {
                const online = presence.online.some((o) => o.id === s.id)
                return (
                  <li key={s.id}>
                    <div className="zeile">
                      <span className={online ? 'punkt online' : 'punkt'} aria-label={online ? 'online' : 'offline'} />
                      <strong>{s.name}</strong>
                      {s.widerrufen && <span className="warn">widerrufen</span>}
                      <span className="wachsen" />
                      <button
                        className="leise"
                        onClick={async () => {
                          try {
                            const r = await api.neuerLink(s.id)
                            showLink(s.id, r.pfad)
                          } catch (err) {
                            message((err as Error).message)
                          }
                        }}
                      >
                        Neuer Link
                      </button>
                      {!s.widerrufen && (
                        <button className="leise" onClick={() => api.spielerWiderrufen(s.id).catch((e: Error) => message(e.message))}>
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
              {[...content.figuren.values()].map((f) => (
                <label key={f.id}>
                  {f.name.split(' ')[0]}
                  <select
                    value={gameState.zuteilung[f.id] ?? ''}
                    onChange={(ev) => {
                      const sp = presence.spieler.find((s) => s.id === ev.target.value)
                      execute({ typ: 'zuteilen', figur: f.id, spieler: ev.target.value || null, ...(sp ? { spielerName: sp.name } : {}) })
                    }}
                  >
                    <option value="">Spielleitung</option>
                    {presence.spieler
                      .filter((s) => !s.widerrufen)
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

      {area === 'begegnung' && !gameState.begegnung && Object.values(gameState.figuren).some((f) => f.status === 'freigegeben') && (
        <section className="panel">
          <h2>Kapitel und Lager</h2>
          <p className="hinweis">
            HP, Haltbarkeit und Wunden bleiben zwischen den Begegnungen; Erstarrung endet mit dem Kampf. Das Lager (etwa einmal pro Session) stellt alles wieder
            her.
          </p>
          <ul className="liste klein">
            {Object.values(gameState.figuren)
              .filter((f) => f.status === 'freigegeben')
              .map((f) => (
                <li key={f.id}>
                  <strong>{f.erschaffung.name}</strong>{' '}
                  {f.kapitel ? (
                    <span className="hinweis">
                      HP {f.kapitel.hp}
                      {f.kapitel.wunden ? ` · ${f.kapitel.wunden} ${f.kapitel.wunden === 1 ? 'Wunde' : 'Wunden'}` : ''}
                      {f.kapitel.erstarrung ? ` · Erstarrung ${f.kapitel.erstarrung}` : ''}
                    </span>
                  ) : (
                    <span className="hinweis">ausgeruht</span>
                  )}
                </li>
              ))}
          </ul>
          <div className="knopf-reihe">
            <button
              onClick={() => execute({ typ: 'lager_aufschlagen' })}
              disabled={
                !Object.values(gameState.figuren).some((f) => f.kapitel) &&
                !Object.values(gameState.einheiten).some((e) => e.seite === 'spieler' && e.hp < e.maxHp)
              }
            >
              Lager aufschlagen
            </button>
          </div>
        </section>
      )}
      {area === 'begegnung' && (
        <section className="panel">
          <h2>Begegnung</h2>
          <label>
            Begegnung
            <select id="sl-begegnung" value={encounter} onChange={(e) => setEncounter(e.target.value)}>
              {[...content.begegnungen.values()].map((x) => (
                <option key={x.id} value={x.id}>
                  {x.ort} – {x.name}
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
                    {content.karten.get(b!.karte)!.zonen.find((x) => x.id === z)?.name ?? z}
                  </option>
                ))}
              </select>
            </label>
          )}
          {b && (
            <details>
              <summary>Sonderregeln ({b.regeln.length})</summary>
              <ul className="regeln">
                {b.regeln.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
                <li>
                  <strong>Sieg:</strong> {b.siegbedingung}
                </li>
              </ul>
            </details>
          )}
          <fieldset className="teilnehmer">
            <legend>
              Es kämpfen mit ({participants.length}/{zoneTiles} Startfelder)
            </legend>
            {[...c.figuren.values()].map((f) => (
              <label key={f.id} className="check">
                <input
                  type="checkbox"
                  checked={participants.includes(f.id)}
                  disabled={(gameState.figuren[f.id]?.kapitel?.wunden ?? 0) >= WOUND_LIMIT}
                  onChange={(e) => setParticipants(e.target.checked ? [...participants, f.id] : participants.filter((x) => x !== f.id))}
                />
                {f.name.split(' ')[0]}
                {gameState.figuren[f.id] ? ' (Spielerfigur)' : f.begleiter ? ' (Begleiter)' : ''}
                {(gameState.figuren[f.id]?.kapitel?.wunden ?? 0) >= WOUND_LIMIT && (
                  <span className="warn"> – {WOUND_LIMIT} Wunden, bis zum Lager nicht einsetzbar</span>
                )}
              </label>
            ))}
          </fieldset>
          <div className="knopf-reihe">
            <label className="check" title="Die Spieler stellen ihre Einheiten in der Startzone um; du beginnst dann den Kampf">
              <input type="checkbox" checked={withDeployment} onChange={(e) => setWithDeployment(e.target.checked)} /> Aufstellung vor dem Kampf
            </label>
            {gameState.erkundung && (
              <p className="hinweis">Während der Erkundung beginnt der Kampf auf der Karte: Reiter „Erkundung“, „Kampf hier beginnen“.</p>
            )}
            <button
              className="primaer"
              disabled={!!gameState.erkundung}
              onClick={() =>
                execute({ typ: 'begegnung_starten', begegnung: encounter, startzone: zone, teilnehmer: participants, aufstellung: withDeployment })
              }
            >
              {gameState.begegnung ? 'Neu starten' : 'Starten'}
            </button>
            {gameState.begegnung && (
              <button title="Abrupt beenden, ohne Sieg oder Niederlage" onClick={() => execute({ typ: 'begegnung_beenden' })}>
                {gameState.ausgang ? 'Abschließen' : gameState.erkundung ? 'Kampf abbrechen' : 'Abbrechen'}
              </button>
            )}
          </div>
        </section>
      )}

      {area === 'runde' && gameState.begegnung && (
        <section className="panel">
          <h2>
            {gameState.runde === 0 ? 'Hinterhalt' : `Runde ${gameState.runde}`} · {gameState.phase === 'spieler' ? 'Spielerphase' : 'Gegnerphase'}
          </h2>
          {gameState.erkundung && <p className="hinweis">Kampf auf der Erkundungskarte: Nach dem Abschließen geht die Erkundung hier weiter.</p>}
          <OutcomeControls stand={gameState} ausfuehren={execute} />
          <Victory stand={gameState} ausfuehren={execute} />
          <div className="knopf-reihe">
            <button className="primaer" onClick={() => execute({ typ: 'phase_beenden' })}>
              {gameState.phase === 'spieler' ? 'Spielerphase beenden' : 'Gegnerphase beenden'}
            </button>
            <button onClick={undoStep}>
              <Symbol name="zurueck" /> Letzten Schritt zurücknehmen
            </button>
          </div>
          <Reinforcement stand={gameState} ausfuehren={execute} />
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
          {selection.barriere && <BarrierTool e={selection} stand={gameState} ausfuehren={execute} />}
          <Announce e={selection} stand={gameState} ausfuehren={execute} />
          <GiveItem id={selection.id} ausfuehren={execute} />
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
                onBlur={(e) => execute({ typ: 'sl_einheit', id: selection.id, patch: { hp: Math.max(0, Math.min(selection.maxHp, Number(e.target.value))) } })}
              />
            </label>
            <label>
              Erstarrung
              <select
                id="sl-erstarrung"
                value={selection.erstarrung}
                onChange={(e) => execute({ typ: 'sl_einheit', id: selection.id, patch: { erstarrung: Number(e.target.value) } })}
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
            {(['festgesetzt', 'handlungsunfaehig', 'beschwert', 'markiert', 'gestaerkt'] as StatusKind[]).map((kind) => (
              <label key={kind} className="check" title={kind === 'gestaerkt' ? 'bis Ende dieser Phase' : 'bis Ende der nächsten eigenen Phase'}>
                <input
                  type="checkbox"
                  checked={hasStatus(selection, kind)}
                  onChange={(ev) =>
                    execute({
                      typ: 'sl_einheit',
                      id: selection.id,
                      patch: {
                        zustaende: ev.target.checked
                          ? withStatus(selection.zustaende, {
                              art: kind,
                              quelle: 'SL',
                              bis: kind === 'gestaerkt' ? thisPhaseEnd(gameState) : nextPhaseEnd(gameState, selection.seite),
                            })
                          : (selection.zustaende ?? []).filter((z) => z.art !== kind),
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
            <button onClick={() => execute({ typ: 'sl_einheit', id: selection.id, patch: { hatBewegt: false, hatGehandelt: false } })}>Zug zurückgeben</button>
            {selection.amBoden ? (
              <button onClick={() => execute({ typ: 'sl_einheit', id: selection.id, patch: { amBoden: null, hp: Math.max(1, selection.hp) } })}>
                Aufstehen lassen
              </button>
            ) : (
              selection.seite === 'spieler' && (
                <button
                  onClick={() =>
                    execute({ typ: 'sl_einheit', id: selection.id, patch: { hp: 0, amBoden: { kind: 'countdown', remaining: 2, carried: false } } })
                  }
                >
                  Zu Boden
                </button>
              )
            )}
            <button
              onClick={() =>
                execute({ typ: 'sl_einheit', id: selection.id, patch: { aktiv: !selection.aktiv, status: selection.aktiv ? 'zurueckgezogen' : 'kampfbereit' } })
              }
            >
              {selection.aktiv ? 'Vom Feld nehmen' : 'Aufs Feld'}
            </button>
          </div>
        </section>
      )}
    </div>
  )
}

/** Kreise einer Barriere (E-124): Anzeige, Siegel lösen (die Wende), Kreis brechen (ein gesprochener Satz). */
function BarrierTool({ e, stand: gameState, ausfuehren: execute }: { e: UnitState; stand: GameState; ausfuehren: (b: Command) => Promise<void> | void }) {
  const b = e.barriere!
  const total = content.gegner.get(e.quelle.kind === 'gegner' ? e.quelle.vorlage : '')?.barriere?.kreise ?? b.kreise
  const heirs = Object.values(gameState.einheiten).filter((u) => u.seite === 'spieler' && u.aktiv)
  const [who, setWho] = useState('')
  return (
    <fieldset>
      <legend>Kreise (Barriere)</legend>
      <div className="barriere-anzeige" aria-label={`${b.kreise} von ${total} Kreisen`}>
        {Array.from({ length: total }, (_, i) => (
          <span key={i} className={`kreis ${i >= b.kreise ? 'gebrochen' : b.versiegelt ? 'versiegelt' : ''}`} />
        ))}
        <span className="hinweis klein">{b.versiegelt ? 'versiegelt – Treffer bewirken nichts' : `äußerer Kreis ${b.punkte}/${b.max}`}</span>
      </div>
      <div className="knopf-reihe">
        {b.versiegelt && <button onClick={() => execute({ typ: 'barriere_oeffnen', id: e.id })}>Siegel lösen (die Wende)</button>}
        <select value={who} onChange={(x) => setWho(x.target.value)} aria-label="Wer spricht den Satz?">
          <option value="">ohne Grund</option>
          {heirs.map((u) => (
            <option key={u.id} value={u.name}>
              {u.name} spricht den Satz
            </option>
          ))}
        </select>
        <button disabled={b.kreise <= 0} onClick={() => execute({ typ: 'kreis_brechen', id: e.id, ...(who ? { grund: `${who} spricht den Satz` } : {}) })}>
          Kreis brechen
        </button>
      </div>
    </fieldset>
  )
}

/** Gambit ankündigen (E-124): Die Felder leuchten für alle, bis die SL die Seite ausführt. */
function Announce({ e, stand: gameState, ausfuehren: execute }: { e: UnitState; stand: GameState; ausfuehren: (b: Command) => Promise<void> | void }) {
  const c = contentFor(gameState)
  const gambits = [...c.faehigkeiten.values()]
    .filter((f) => f.effekte.some((x) => x.typ === 'gambit'))
    .filter(
      (f) =>
        gambitAnnounceable(c, gameState, e, f.id).length > 0 &&
        (e.quelle.kind === 'gegner' ? c.gegner.get(e.quelle.vorlage)?.faehigkeiten.includes(f.id) : false),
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
              <button key={o.id} onClick={() => execute({ typ: 'ankuendigen', id: e.id, faehigkeit: f.id, option: o.id })}>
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
function Announcements({ stand: gameState, ausfuehren: execute }: { stand: GameState; ausfuehren: (b: Command) => Promise<void> | void }) {
  return (
    <>
      <h2>Angekündigt</h2>
      <ul className="ankuendigungen">
        {(gameState.ankuendigungen ?? []).map((a) => {
          const from = gameState.einheiten[a.von]
          const turnOf = from && from.seite === gameState.phase && !from.hatGehandelt
          return (
            <li key={a.id}>
              <span>
                {from?.name}: <strong>{content.faehigkeiten.get(a.faehigkeit)?.name ?? a.faehigkeit}</strong> · {a.felder.length} Felder
              </span>
              <button
                className="primaer"
                disabled={!turnOf}
                title={turnOf ? '' : 'In der Phase der Einheit, solange sie handeln kann'}
                onClick={() => execute({ typ: 'angekuendigtes_ausfuehren', ankuendigung: a.id })}
              >
                Ausführen
              </button>
              <button className="leise" onClick={() => execute({ typ: 'ankuendigung_verwerfen', ankuendigung: a.id })}>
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
function EnemyTurn({ stand: gameState, ausfuehren: execute }: { stand: GameState; ausfuehren: (b: Command) => Promise<void> | void }) {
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
        <button className="primaer" disabled={running} onClick={() => go({ typ: 'gegner_zug' })}>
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
                {v && (v.feld[0] !== e.x || v.feld[1] !== e.y) ? ` → [${v.feld[0]}, ${v.feld[1]}]` : ''}
                <br />
                <span className="hinweis">{v?.text ?? '–'}</span>
              </span>
              <button disabled={running || !v} onClick={() => go({ typ: 'gegner_zug', id: e.id })}>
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
function OutcomeControls({ stand: gameState, ausfuehren: execute }: { stand: GameState; ausfuehren: (b: Command) => void }) {
  const a = gameState.ausgang
  if (a)
    return (
      <div className={`ausgang-steuerung ${a.art}`} role="status">
        <p>
          <strong>{a.art === 'sieg' ? 'Sieg' : 'Niederlage'}</strong>
          {a.auto ? ' – von selbst erkannt' : ''}
          {a.grund ? `: ${a.grund}` : ''}. Alle sehen die Einblendung; die Karte ist gesperrt.
        </p>
        <div className="knopf-reihe">
          <button className="primaer" onClick={() => execute({ typ: 'begegnung_beenden' })}>
            Abschließen
          </button>
          <button
            className="leise"
            title="Ausgang zurücknehmen; in dieser Begegnung dann nicht mehr von selbst"
            onClick={() => execute({ typ: 'begegnung_ausgang', art: null })}
          >
            Zurücknehmen, weiterkämpfen
          </button>
        </div>
      </div>
    )
  return (
    <div className="knopf-reihe">
      <button title="Sieg ausrufen: Einblendung für alle, dann abschließen" onClick={() => execute({ typ: 'begegnung_ausgang', art: 'sieg' })}>
        Gewonnen
      </button>
      <button title="Niederlage ausrufen: Einblendung für alle, dann abschließen" onClick={() => execute({ typ: 'begegnung_ausgang', art: 'niederlage' })}>
        Verloren
      </button>
      <button className="leise" title="Abrupt beenden, ohne Sieg oder Niederlage" onClick={() => execute({ typ: 'begegnung_beenden' })}>
        Begegnung abbrechen
      </button>
    </div>
  )
}

/** Sieg-Hinweis (E-80): Bedingung erfüllt, aber kein Ausgang (die SL hat ihn zurückgenommen, E-138). */
function Victory({ stand: gameState, ausfuehren: execute }: { stand: GameState; ausfuehren: (b: Command) => void }) {
  const s = victoryState(contentFor(gameState), gameState)
  if (!s?.erfuellt || gameState.ausgang) return null
  const b = gameState.begegnung ? content.begegnungen.get(gameState.begegnung) : undefined
  return (
    <div className="sieg" role="status">
      <strong>
        Sieg?{' '}
        {s.zeilen
          .filter((z) => z.erfuellt)
          .map((z) => z.text)
          .join(' · ')}{' '}
        – erfüllt.
      </strong>
      {b && <p className="hinweis">Siegbedingung: {b.siegbedingung}</p>}
      <button
        className="primaer"
        onClick={() =>
          execute({
            typ: 'begegnung_ausgang',
            art: 'sieg',
            grund: s.zeilen
              .filter((z) => z.erfuellt)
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

function Reinforcement({ stand: gameState, ausfuehren: execute }: { stand: GameState; ausfuehren: (b: Command) => void }) {
  const waitingOnes = Object.values(gameState.einheiten).filter((e) => !e.aktiv && e.status === 'wartet_auf_einsatz')
  if (waitingOnes.length === 0) return null
  return (
    <div>
      <p className="hinweis">Verstärkung: ohne Bedingung kommt sie von selbst zu Beginn der Gegnerphase ihrer Runde; mit Bedingung lässt du sie erscheinen.</p>
      <ul className="liste klein">
        {waitingOnes.map((e) => (
          <li key={e.id} className="gegnerzug-zeile">
            <span>
              {e.name}{' '}
              <span className="hinweis">
                {e.einsatz ? `Runde ${e.einsatz.runde}${e.einsatz.bedingung ? ` · Bedingung: ${e.einsatz.bedingung}` : ' · automatisch'}` : ''}
              </span>
            </span>
            <button onClick={() => execute({ typ: 'sl_einheit', id: e.id, patch: { aktiv: true, status: 'kampfbereit' } })}>Jetzt</button>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Erkundung (E-132): beginnen, Bereiche aufdecken, Bewegung anhalten, Marken, Kampf hier beginnen, beenden. */
function ExplorationControls({
  stand: gameState,
  ausfuehren: execute,
  teilnehmer: participants,
  setTeilnehmer: setParticipants,
  platzieren: placing,
  setPlatzieren: setPlacing,
}: {
  stand: GameState
  ausfuehren: (b: Command) => Promise<void> | void
  teilnehmer: string[]
  setTeilnehmer: (t: string[]) => void
  platzieren: ((x: number, y: number) => void) | null
  setPlatzieren: (f: ((x: number, y: number) => void) | null) => void
}) {
  const c = contentFor(gameState)
  const maps = [...content.karten.values()].filter((k) => k.art === 'erkundung')
  const [mapId, setMapId] = useState(maps[0]?.id ?? '')
  const selectedMap = content.karten.get(mapId)
  const starts = selectedMap?.zonen.filter((z) => z.art === 'start') ?? []
  const [startZone, setStartZone] = useState('')
  const zone = starts.find((z) => z.id === startZone) ?? starts[0]
  const [template, setTemplate] = useState([...content.gegner.keys()][0] ?? '')
  const [level, setLevel] = useState(5)
  const [markerName, setMarkerName] = useState('')
  const [combat, setCombat] = useState<string>(SPONTANEOUS)
  const [characterToAdd, setCharacterToAdd] = useState('')
  const [whoStarts, setWhoStarts] = useState<'spieler' | 'gegner'>('spieler')
  // Platzieren beim Verlassen des Reiters beenden
  useEffect(() => () => setPlacing(null), [setPlacing])

  if (!gameState.erkundung) {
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
                Dabei ({participants.length}/{zone?.felder.length ?? 0} Startfelder)
              </legend>
              {[...c.figuren.values()].map((f) => (
                <label key={f.id} className="check">
                  <input
                    type="checkbox"
                    checked={participants.includes(f.id)}
                    onChange={(e) => setParticipants(e.target.checked ? [...participants, f.id] : participants.filter((x) => x !== f.id))}
                  />
                  {f.name.split(' ')[0]}
                  {gameState.figuren[f.id] ? ' (Spielerfigur)' : f.begleiter ? ' (Begleiter)' : ''}
                </label>
              ))}
            </fieldset>
            <div className="knopf-reihe">
              <button
                className="primaer"
                disabled={!!gameState.begegnung || !zone}
                onClick={() => execute({ typ: 'erkundung_starten', karte: mapId, ...(zone ? { startzone: zone.id } : {}), teilnehmer: participants })}
              >
                Erkundung beginnen
              </button>
            </div>
            {gameState.begegnung && <p className="hinweis">Erst die laufende Begegnung beenden.</p>}
          </>
        )}
      </section>
    )
  }

  const map = content.karten.get(gameState.erkundung.karte)
  const areas = map?.zonen.filter((z) => z.art === 'bereich') ?? []
  const free = exploredFree(gameState)
  const encountersHere = [...content.begegnungen.values()].filter((b) => b.karte === gameState.erkundung!.karte)
  const markers = Object.values(gameState.einheiten).filter((e) => e.aktiv && (e.seite === 'gegner' || !e.spielerId))
  const missing = [...c.figuren.values()].filter((f) => !gameState.einheiten[`figur:${f.id}`])
  const add = missing.find((f) => f.id === characterToAdd) ?? missing[0]
  return (
    <>
      <section className="panel">
        <h2>Erkundung: {map?.name ?? gameState.erkundung.karte}</h2>
        {!free && <p className="hinweis">Es wird gekämpft. Nach dem Kampf („Runde“ → Abschließen bzw. Abbrechen) geht die Erkundung hier weiter.</p>}
        <label className="check" title="Spieler können ihre Figuren nicht mehr ziehen; du schon">
          <input type="checkbox" checked={gameState.erkundung.gesperrt} onChange={(e) => execute({ typ: 'erkundung_sperren', an: e.target.checked })} />{' '}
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
                    checked={gameState.erkundung!.aufgedeckt.includes(z.id)}
                    onChange={(e) => execute({ typ: 'bereich_aufdecken', bereich: z.id, aufgedeckt: e.target.checked })}
                  />
                  {z.name} <span className="hinweis">({z.felder.length} Felder)</span>
                </label>
                {z.hinweis && <div className="hinweis">{z.hinweis}</div>}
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
                {[...content.gegner.values()].map((g) => (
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
                        void execute({ typ: 'marke_setzen', vorlage: template, stufe: level, x, y, ...(markerName.trim() ? { name: markerName.trim() } : {}) }),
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
                    void execute({ typ: 'marke_setzen', figur: add.id, x, y })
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
                  <button className="leise" onClick={() => execute({ typ: 'marke_entfernen', id: e.id })}>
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
              <input type="radio" name="beginnt" checked={whoStarts === 'spieler'} onChange={() => setWhoStarts('spieler')} /> Die Spieler (Spielerphase)
            </label>
            <label className="check">
              <input type="radio" name="beginnt" checked={whoStarts === 'gegner'} onChange={() => setWhoStarts('gegner')} /> Hinterhalt: die Gegner
            </label>
          </fieldset>
          <div className="knopf-reihe">
            <button
              className="primaer"
              onClick={() => execute({ typ: 'kampf_hier', ...(combat !== SPONTANEOUS ? { begegnung: combat } : {}), beginnt: whoStarts })}
            >
              Kampf beginnen
            </button>
          </div>
        </section>
      )}
      {free && (
        <section className="panel">
          <div className="knopf-reihe">
            <button onClick={() => execute({ typ: 'erkundung_beenden' })}>Erkundung beenden</button>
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
function GiveItem({ id, ausfuehren: execute }: { id: string; ausfuehren: (b: Command) => void }) {
  const [g, setG] = useState('heiltrank')
  return (
    <form
      className="zeile"
      onSubmit={(e) => {
        e.preventDefault()
        execute({ typ: 'einheit_gegenstand', id, gegenstand: g })
      }}
    >
      <select value={g} onChange={(e) => setG(e.target.value)} aria-label="Gegenstand geben">
        {[...content.gegenstaende.values()].map((x) => (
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
  stand: gameState,
  anwesenheit: presence,
  ausfuehren: execute,
  musikBefehl: musicCommand,
}: {
  stand: GameState
  anwesenheit: Presence
  ausfuehren: (b: Command) => Promise<void>
  musikBefehl?: (a: MusicAction) => Promise<string | null>
}) {
  const ids = [...content.szenen.keys()]
  const [scene, setScene] = useState(gameState.szene?.id ?? ids[0] ?? '')
  const [an, setAn] = useState<string[]>([])
  const s = content.szenen.get(scene)
  if (ids.length === 0)
    return (
      <section className="panel leer-hinweis">
        <p className="hinweis">Noch keine Szenen. In der Werkstatt unter „Szenen“ anlegen.</p>
      </section>
    )
  return (
    <section className="panel">
      <h2>Szene zeigen</h2>
      {gameState.szene && (
        <div className="sieg">
          <p>
            Gezeigt: <strong>{content.szenen.get(gameState.szene.id)?.titel ?? gameState.szene.id}</strong>
            {gameState.szene.an ? ` (nur ${gameState.szene.an.map((x) => presence.spieler.find((p) => p.id === x)?.name ?? x).join(', ')})` : ' (alle)'}
          </p>
          <div className="knopf-reihe">
            <button onClick={() => execute({ typ: 'szene_beenden' })}>Szene beenden</button>
          </div>
        </div>
      )}
      <label>
        Szene
        <select value={scene} onChange={(e) => setScene(e.target.value)}>
          {ids.map((x) => (
            <option key={x} value={x}>
              {content.szenen.get(x)?.titel ?? x}
            </option>
          ))}
        </select>
      </label>
      {s?.notiz && <p className="hinweis">Notiz: {s.notiz}</p>}
      <fieldset className="zustaende-wahl">
        <legend>An wen? (keiner angekreuzt = alle)</legend>
        {presence.spieler
          .filter((p) => !p.widerrufen)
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
            await execute({ typ: 'szene_zeigen', szene: scene, ...(an.length ? { an } : {}) })
            if (s?.musik && musicCommand) await musicCommand({ art: 'spielen', titel: s.musik })
          }}
        >
          Zeigen{s?.musik ? ' (mit Musik)' : ''}
        </button>
      </div>
    </section>
  )
}
