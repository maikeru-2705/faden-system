/** Begegnungs-Editor der Werkstatt (06 M4): Karte, Gegner, Verstärkung, Startzonen, Budget. */
import { useEffect, useMemo, useState, type PointerEvent as RPointerEvent } from 'react'
import { budgetOf, DIFFICULTY_TARGET, BEHAVIORS, type Encounter, type Victory } from '@faden/content'
import { abbreviationOf, type GameState } from '@faden/game'
import type { MusicData } from '../verbindung.ts'
import { api, ApiError } from '../api.ts'
import { content, heroOptions } from '../inhalt.ts'
import { DialoguesEditor } from './GespraecheEditor.tsx'
import { TerrainTiles, mapImageUrl, PatternDefs, Grid, Z } from '../KartenGrafik.tsx'
import { ZONE_COLOR } from './KartenEditor.tsx'
import { useHistory } from './verlauf.ts'
import { useMapView } from '../kartenAnsicht.ts'
import { Symbol } from '../Symbol.tsx'
import { widthOf, heightOf, idFromName, onField, type Tile } from './werkzeuge.ts'
import { inFormField, useKeyLayer } from '../hooks/useKeyLayer.ts'

type Enemy = Encounter['gegner'][number]
type Reinforcement = Encounter['verstaerkung'][number]

const DIFFICULTIES: Array<[Encounter['schwierigkeit'], string]> = [
  ['leicht', 'leicht'],
  ['mittel', 'mittel'],
  ['schwer', 'schwer'],
  ['boss', 'Bosskampf'],
  ['besonders', 'besonders (kein Budget)'],
]
const BEHAVIOR_NAME: Record<(typeof BEHAVIORS)[number], string> = {
  angreifen: 'greift an',
  halten: 'hält die Stellung',
  bereich_bewachen: 'bewacht einen Bereich',
  ignoriert: 'greift nicht ein',
}

const enemyName = (g: Pick<Enemy, 'vorlage' | 'name'>) => g.name || content.gegner.get(g.vorlage)?.name || g.vorlage

function emptyEncounter(id: string, name: string, map: string): Encounter {
  const k = content.karten.get(map)
  const start = k?.zonen.filter((z) => z.art === 'start').map((z) => z.id) ?? []
  return {
    id,
    name,
    ort: '',
    karte: map,
    schwierigkeit: 'mittel',
    startzonen: start.slice(0, 1),
    gegner: [],
    verstaerkung: [],
    siegbedingung: 'Alle Gegner sind besiegt.',
    sieg: [{ art: 'alle_besiegen' }],
    niederlage: [],
    regeln: [],
  }
}

export function EncounterEditor({
  imSpielStarten: startInGame,
  bilder: images,
  musik: music,
  stand: gameState,
}: {
  inhaltVersion: number
  imSpielStarten: (id: string) => void
  bilder: Record<string, number>
  musik: MusicData | null
  stand: GameState
}) {
  // The content object is replaced as a whole when new content arrives (the inhaltVersion prop re-renders us)
  const current = content
  const ids = useMemo(() => [...current.begegnungen.keys()], [current])
  const [id, setId] = useState<string | null>(ids[0] ?? null)
  const [isNew, setIsNew] = useState(false)
  const history = useHistory<Encounter | null>(null)
  const [savedJson, setSavedJson] = useState('')
  const b = history.wert
  const changed = !!b && (isNew || JSON.stringify(b) !== savedJson)
  const map = b ? content.karten.get(b.karte) : undefined

  const [selected, setSelected] = useState<number | null>(null)
  const [template, setTemplate] = useState(() => [...content.gegner.keys()][0] ?? '')
  const [level, setLevel] = useState(10)
  const [behavior, setBehavior] = useState<Enemy['verhalten']>('angreifen')
  const [heroText, setHeroText] = useState('38, 38, 38, 38')
  const [message, setMessage] = useState<{ text: string; probleme?: string[]; gut?: boolean } | null>(null)
  const [hover, setHover] = useState<Tile | null>(null)

  useEffect(() => {
    if (isNew) return
    if (history.wert?.id === id) return
    const x = id ? content.begegnungen.get(id) : undefined
    if (!x) return history.zuruecksetzen(null)
    const copy = structuredClone(x) as Encounter
    history.zuruecksetzen(copy)
    setSavedJson(JSON.stringify(copy))
    setSelected(null)
    setMessage(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, isNew])

  useKeyLayer(
    (ev) => {
      if (inFormField(ev)) return false
      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z') {
        if (ev.shiftKey) history.wiederholen()
        else history.rueckgaengig()
      } else if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'y') {
        history.wiederholen()
      } else if (ev.key === 'Delete' && selected !== null) {
        history.setzen((x) => (x ? { ...x, gegner: x.gegner.filter((_, i) => i !== selected) } : x))
        setSelected(null)
      } else if (ev.key === 'Escape') setSelected(null)
      else return false
      return true
    },
    { level: 'screen' },
  )

  const change = (f: (b: Encounter) => Encounter, step = true) => {
    const fn = (x: Encounter | null) => (x ? f(x) : x)
    if (step) history.setzen(fn)
    else history.ersetzen(fn)
  }

  const heroLevels = heroText
    .split(/[ ,;]+/)
    .map(Number)
    .filter((n) => Number.isFinite(n) && n > 0)
  const budget = b ? budgetOf(content, b, heroLevels) : null
  const target = b && b.schwierigkeit !== 'besonders' ? DIFFICULTY_TARGET[b.schwierigkeit] : null

  const view = useMapView(map ? widthOf(map) * Z : Z, map ? heightOf(map) * Z : Z, {
    ziehenMit: 'mitte',
    einFingerZiehen: false,
    minBreite: 6 * Z,
  })
  const click = (ev: RPointerEvent<SVGSVGElement>) => {
    view.handler.onPointerDown(ev)
    if (view.zeigerAnzahl() > 1) return
    if (!b || !map || ev.button !== 0) return
    const svg = ev.currentTarget
    const pt = svg.createSVGPoint()
    pt.x = ev.clientX
    pt.y = ev.clientY
    const p = pt.matrixTransform(svg.getScreenCTM()!.inverse())
    const f: Tile = [Math.floor(p.x / Z), Math.floor(p.y / Z)]
    if (!onField(map, f)) return
    const here = b.gegner.findIndex((g) => g.feld[0] === f[0] && g.feld[1] === f[1])
    if (here >= 0) {
      // Gegner anklicken = auswählen (nochmal = abwählen)
      setSelected(here === selected ? null : here)
      return
    }
    if (selected !== null) {
      change((x) => ({ ...x, gegner: x.gegner.map((g, i) => (i === selected ? { ...g, feld: f } : g)) }))
      return
    }
    change((x) => ({ ...x, gegner: [...x.gegner, { vorlage: template, stufe: level, feld: f, verhalten: behavior }] }))
  }

  const save = async () => {
    if (!b) return
    try {
      await api.inhalteSpeichern([{ art: 'begegnungen', id: b.id, daten: b }])
      setIsNew(false)
      setId(b.id)
      setSavedJson(JSON.stringify(b))
      history.zuruecksetzen(b)
      setMessage({ text: `Gespeichert: Begegnung „${b.id}“.`, gut: true })
    } catch (err) {
      setMessage({ text: (err as Error).message, probleme: err instanceof ApiError ? err.problemList : undefined })
    }
  }
  const discard = () => {
    if (isNew || !id) {
      setIsNew(false)
      setId(ids[0] ?? null)
      history.zuruecksetzen(null)
    } else {
      const x = content.begegnungen.get(id)
      if (x) history.zuruecksetzen(structuredClone(x) as Encounter)
    }
    setSelected(null)
    setMessage(null)
  }

  const gw = selected !== null ? b?.gegner[selected] : undefined

  return (
    <main className="buehne">
      <div className="karte-rahmen">
        {b && map && (
          <div className="werkstatt-werkzeuge" role="toolbar" aria-label="Werkzeuge">
            <button className="symbol" onClick={history.rueckgaengig} disabled={!history.kannZurueck} title="Rückgängig (Strg+Z)" aria-label="Rückgängig">
              <Symbol name="zurueck" />
            </button>
            <button className="symbol" onClick={history.wiederholen} disabled={!history.kannVor} title="Wiederholen (Strg+Y)" aria-label="Wiederholen">
              <Symbol name="vor" />
            </button>
            <span className="werkzeug-trenner" />
            <button className="symbol" onClick={view.zoomRein} title="Hineinzoomen (Mausrad)" aria-label="Hineinzoomen">
              <Symbol name="plus" />
            </button>
            <button className="symbol" onClick={view.zoomRaus} title="Herauszoomen (Mausrad)" aria-label="Herauszoomen">
              <Symbol name="minus" />
            </button>
            <button
              className="symbol"
              onClick={view.einpassen}
              disabled={!view.gezoomt}
              title="Ganze Karte; mittlere Maustaste verschiebt"
              aria-label="Ganze Karte zeigen"
            >
              <Symbol name="einpassen" />
            </button>
          </div>
        )}
        {b && map ? (
          <svg
            ref={view.svgRef}
            className="karte werkstatt-flaeche"
            viewBox={view.viewBox}
            onPointerDown={click}
            onPointerUp={view.handler.onPointerUp}
            onPointerCancel={view.handler.onPointerCancel}
            onAuxClick={(e) => e.preventDefault()}
            onPointerMove={(ev) => {
              view.handler.onPointerMove(ev)
              const svg = ev.currentTarget
              const pt = svg.createSVGPoint()
              pt.x = ev.clientX
              pt.y = ev.clientY
              const p = pt.matrixTransform(svg.getScreenCTM()!.inverse())
              const f: Tile = [Math.floor(p.x / Z), Math.floor(p.y / Z)]
              setHover(onField(map, f) ? f : null)
            }}
            onPointerLeave={() => setHover(null)}
            role="application"
            aria-label={`Begegnung ${b.name} auf ${map.name} bearbeiten`}
          >
            <PatternDefs />
            <TerrainTiles karte={map} bild={mapImageUrl(map, images)} />
            <Grid breite={widthOf(map)} hoehe={heightOf(map)} />
            <g pointerEvents="none">
              {map.zonen
                .filter((z) => z.art === 'start' || z.art === 'verstaerkung' || z.art === 'ziel')
                .map((z) => (
                  <g key={z.id} className={`zone ${b.startzonen.includes(z.id) ? 'aktiv' : ''}`} style={{ color: ZONE_COLOR[z.art] }}>
                    {z.felder.map(([x, y]) => (
                      <rect key={`${x},${y}`} x={x * Z + 3} y={y * Z + 3} width={Z - 6} height={Z - 6} className="zone-feld" />
                    ))}
                    {z.felder[0] && (
                      <text x={z.felder[0][0] * Z + 4} y={z.felder[0][1] * Z + 13} className="zone-text">
                        {z.name.length > 15 ? `${z.name.slice(0, 14)}…` : z.name}
                      </text>
                    )}
                  </g>
                ))}
              {b.verstaerkung.flatMap((v, i) =>
                v.felder.map(([x, y]) => (
                  <g key={`v${i}-${x},${y}`}>
                    <circle cx={x * Z + Z / 2} cy={y * Z + Z / 2} r={13} className="verstaerkung-marke" />
                    <text x={x * Z + Z / 2} y={y * Z + Z / 2 + 1} className="verstaerkung-text">
                      R{v.runde}
                    </text>
                  </g>
                )),
              )}
            </g>
            {b.gegner.map((g, i) => (
              <g key={i} className={`marke gegner ${i === selected ? 'gewaehlt' : ''}`} pointerEvents="none">
                <circle cx={g.feld[0] * Z + Z / 2} cy={g.feld[1] * Z + Z / 2} r={15} className="marke-kreis" />
                <text x={g.feld[0] * Z + Z / 2} y={g.feld[1] * Z + Z / 2 + 1} className="marke-text">
                  {abbreviationOf(g.vorlage)}
                </text>
                <text x={g.feld[0] * Z + Z - 3} y={g.feld[1] * Z + Z - 3} className="stufe-text">
                  {g.stufe}
                </text>
              </g>
            ))}
            {hover && <rect x={hover[0] * Z} y={hover[1] * Z} width={Z} height={Z} className="werkstatt-zeiger" pointerEvents="none" />}
          </svg>
        ) : (
          <div className="karte-leer">
            <p>{b ? `Die Karte „${b.karte}“ gibt es nicht.` : 'Keine Begegnung gewählt. Rechts eine wählen oder eine neue anlegen.'}</p>
          </div>
        )}
      </div>

      <aside className="seite werkstatt-seite">
        <section className="panel">
          <label>
            Begegnung
            <select value={isNew ? '' : (id ?? '')} disabled={changed} onChange={(e) => setId(e.target.value)}>
              {isNew && <option value="">(neu, ungespeichert)</option>}
              {ids.map((x) => (
                <option key={x} value={x}>
                  {content.begegnungen.get(x)?.name ?? x}
                </option>
              ))}
            </select>
          </label>
          {changed ? (
            <p className="hinweis">Ungespeicherte Änderungen: erst speichern oder verwerfen, dann wechseln.</p>
          ) : (
            <NewEncounter
              ids={ids}
              onAnlegen={(x) => {
                setIsNew(true)
                history.zuruecksetzen(x)
                setSelected(null)
                setMessage(null)
              }}
            />
          )}
        </section>

        {b && (
          <>
            <section className="panel">
              <div className="knopf-reihe">
                <button className="primaer" onClick={save} disabled={!changed}>
                  Speichern
                </button>
                <button onClick={discard} disabled={!changed}>
                  Verwerfen
                </button>
                {changed && <span className="abzeichen gold">ungespeichert</span>}
                <button onClick={() => startInGame(b.id)} disabled={changed || isNew} title={changed ? 'Erst speichern' : undefined}>
                  Im Spiel starten
                </button>
              </div>
              {message && (
                <div className={message.gut ? 'hinweis' : 'warn'} role="status">
                  {message.text}
                  {message.probleme && message.probleme.length > 0 && (
                    <ul className="regeln">
                      {message.probleme.map((p) => (
                        <li key={p}>{p}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
              <p className="hinweis">
                ID <code>{b.id}</code>
                {hover && map && ` · Feld [${hover[0]}, ${hover[1]}]`}
              </p>
              <div className="raster-2">
                <label>
                  Name
                  <input value={b.name} onChange={(e) => change((x) => ({ ...x, name: e.target.value }), false)} />
                </label>
                <label>
                  Ort im Abenteuer
                  <input value={b.ort} placeholder="z. B. Arc 1, Session 3" onChange={(e) => change((x) => ({ ...x, ort: e.target.value }), false)} />
                </label>
                <label>
                  Karte
                  <select
                    value={b.karte}
                    onChange={(e) => {
                      const k = e.target.value
                      const start =
                        content.karten
                          .get(k)
                          ?.zonen.filter((z) => z.art === 'start')
                          .map((z) => z.id) ?? []
                      change((x) => ({ ...x, karte: k, startzonen: start.slice(0, 1), gegner: [], verstaerkung: [], sieg: [{ art: 'alle_besiegen' }] }))
                      setSelected(null)
                    }}
                  >
                    {[...content.karten.values()].map((k) => (
                      <option key={k.id} value={k.id}>
                        {k.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Schwierigkeit
                  <select value={b.schwierigkeit} onChange={(e) => change((x) => ({ ...x, schwierigkeit: e.target.value as Encounter['schwierigkeit'] }))}>
                    {DIFFICULTIES.map(([s, n]) => (
                      <option key={s} value={s}>
                        {n}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              {budget && (
                <div className="budget">
                  <label>
                    Stufen der Helden
                    <input value={heroText} onChange={(e) => setHeroText(e.target.value)} />
                  </label>
                  <p>
                    Gegnerkraft {Math.round(budget.gegnerkraft)} ÷ Gruppenkraft {Math.round(budget.gruppenkraft)} ={' '}
                    <strong className={target && Math.abs(budget.verhaeltnis - target) > 0.25 ? 'warn' : ''}>
                      {Number.isFinite(budget.verhaeltnis) ? budget.verhaeltnis.toFixed(2) : '–'}
                    </strong>
                    {target && ` (Ziel ${b.schwierigkeit}: ≈ ${target.toFixed(1)})`}
                  </p>
                </div>
              )}
            </section>

            <section className="panel">
              <h2>Gegner</h2>
              {gw ? (
                <div className="aktionen">
                  <p className="hinweis">Ausgewählt. Freies Feld anklicken = versetzen, Entf = löschen, Esc = abwählen.</p>
                  <EnemyFields
                    stand={gameState}
                    g={gw}
                    setzen={(newEnemy) => change((x) => ({ ...x, gegner: x.gegner.map((g, i) => (i === selected ? newEnemy : g)) }), false)}
                  />
                  <div className="knopf-reihe">
                    <button
                      onClick={() => {
                        change((x) => ({ ...x, gegner: x.gegner.filter((_, i) => i !== selected) }))
                        setSelected(null)
                      }}
                    >
                      Löschen
                    </button>
                    <button className="leise" onClick={() => setSelected(null)}>
                      Fertig
                    </button>
                  </div>
                </div>
              ) : (
                <div className="aktionen">
                  <p className="hinweis">Freies Feld anklicken setzt einen Gegner. Gegner anklicken wählt ihn aus.</p>
                  <div className="raster-2">
                    <label>
                      Vorlage
                      <select value={template} onChange={(e) => setTemplate(e.target.value)}>
                        {[...content.gegner.values()].map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.name} ({g.rolle})
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Stufe
                      <input type="number" min={1} max={60} value={level} onChange={(e) => setLevel(Math.max(1, Number(e.target.value) || 1))} />
                    </label>
                    <label>
                      Verhalten
                      <select value={behavior} onChange={(e) => setBehavior(e.target.value as Enemy['verhalten'])}>
                        {BEHAVIORS.map((v) => (
                          <option key={v} value={v}>
                            {BEHAVIOR_NAME[v]}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                </div>
              )}
              {b.gegner.length > 0 && (
                <ul className="liste klein">
                  {b.gegner.map((g, i) => (
                    <li key={i}>
                      <button className={`zonen-knopf ${i === selected ? 'gewaehlt' : ''}`} onClick={() => setSelected(i === selected ? null : i)}>
                        {enemyName(g)} · Stufe {g.stufe} · [{g.feld[0]}, {g.feld[1]}]{g.verhalten !== 'angreifen' ? ` · ${BEHAVIOR_NAME[g.verhalten]}` : ''}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="panel">
              <h2>Startzonen der Helden</h2>
              {map && map.zonen.length > 0 ? (
                <div className="aktionen">
                  {map.zonen
                    .filter((z) => z.art === 'start' || b.startzonen.includes(z.id))
                    .map((z) => (
                      <label key={z.id} className="check">
                        <input
                          type="checkbox"
                          checked={b.startzonen.includes(z.id)}
                          onChange={(e) =>
                            change((x) => ({ ...x, startzonen: e.target.checked ? [...x.startzonen, z.id] : x.startzonen.filter((s) => s !== z.id) }))
                          }
                        />
                        {z.name}
                      </label>
                    ))}
                  {b.startzonen.some((id) => (map.zonen.find((z) => z.id === id)?.felder.length ?? 0) < 4) && (
                    <p className="warn">Eine Startzone hat weniger als 4 Felder – nicht alle Erben finden dort Platz.</p>
                  )}
                  {!map.zonen.some((z) => z.art === 'start') && (
                    <p className="warn">Die Karte hat keine Startzone. Im Karten-Editor eine Zone der Art „Start der Helden“ anlegen.</p>
                  )}
                </div>
              ) : (
                <p className="warn">Die Karte hat keine Zonen. Im Karten-Editor eine Startzone anlegen.</p>
              )}
            </section>

            <ReinforcementList b={b} aendern={change} />
            <VictoryEditor b={b} aendern={change} />

            <section className="panel">
              <h2>Zielansage und Musik</h2>
              <p className="hinweis klein">
                Nach der Aufstellung sehen alle eine Ansage mit Sieg (aus den Bedingungen oben) und Niederlage. Wer sie schließt, startet die Musik.
              </p>
              <label>
                Niederlage (eine pro Zeile; leer = „Alle eure Figuren fallen.“)
                <textarea
                  rows={2}
                  value={b.niederlage.join('\n')}
                  onChange={(e) => change((x) => ({ ...x, niederlage: e.target.value.split('\n') }), false)}
                  onBlur={() => change((x) => ({ ...x, niederlage: x.niederlage.map((r) => r.trim()).filter(Boolean) }), false)}
                />
              </label>
              <label>
                Musik
                <select
                  value={b.musik?.titel ? `t:${b.musik.titel}` : b.musik?.liste ? `l:${b.musik.liste}` : ''}
                  onChange={(e) => {
                    const v = e.target.value
                    change((x) => {
                      const { musik: _gone, ...rest } = x
                      return v.startsWith('t:')
                        ? { ...rest, musik: { titel: v.slice(2) } }
                        : v.startsWith('l:')
                          ? { ...rest, musik: { liste: v.slice(2) } }
                          : rest
                    }, false)
                  }}
                >
                  <option value="">keine (Musik bleibt, wie sie ist)</option>
                  <optgroup label="Ganze Liste">
                    {[...new Set((music?.titel ?? []).map((t) => t.liste))].map((l) => (
                      <option key={l} value={`l:${l}`}>
                        {l} ({(music?.titel ?? []).filter((t) => t.liste === l).length} Titel)
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Ein Titel (in Schleife)">
                    {(music?.titel ?? []).map((t) => (
                      <option key={t.id} value={`t:${t.id}`}>
                        {t.name} · {t.liste}
                      </option>
                    ))}
                  </optgroup>
                  {b.musik?.titel && !(music?.titel ?? []).some((t) => t.id === b.musik!.titel) && (
                    <option value={`t:${b.musik.titel}`}>(Titel gelöscht)</option>
                  )}
                </select>
              </label>
            </section>

            <section className="panel">
              <label>
                Siegbedingung als Text (nur SL, darf Spoiler enthalten)
                <input value={b.siegbedingung} onChange={(e) => change((x) => ({ ...x, siegbedingung: e.target.value }), false)} />
              </label>
              <label>
                Sonderregeln (eine pro Zeile, nur die SL sieht sie)
                <textarea
                  rows={4}
                  value={b.regeln.join('\n')}
                  onChange={(e) => change((x) => ({ ...x, regeln: e.target.value.split('\n') }), false)}
                  onBlur={() => change((x) => ({ ...x, regeln: x.regeln.map((r) => r.trim()).filter(Boolean) }), false)}
                />
              </label>
              {!isNew && (
                <EncounterDelete
                  id={b.id}
                  onGeloescht={() => {
                    setId(ids.find((x) => x !== b.id) ?? null)
                    history.zuruecksetzen(null)
                  }}
                  setMeldung={setMessage}
                />
              )}
            </section>
          </>
        )}
      </aside>
    </main>
  )
}

function EnemyFields({ g, setzen: set, stand: gameState }: { g: Enemy; setzen: (g: Enemy) => void; stand: GameState }) {
  const template = content.gegner.get(g.vorlage)
  const ownName = g.name ?? template?.name ?? g.vorlage
  return (
    <>
      <div className="raster-2">
        <label>
          Vorlage
          <select value={g.vorlage} onChange={(e) => set({ ...g, vorlage: e.target.value })}>
            {[...content.gegner.values()].map((x) => (
              <option key={x.id} value={x.id}>
                {x.name} ({x.rolle})
              </option>
            ))}
          </select>
        </label>
        <label>
          Stufe
          <input type="number" min={1} max={60} value={g.stufe} onChange={(e) => set({ ...g, stufe: Math.max(1, Number(e.target.value) || 1) })} />
        </label>
        <label>
          Eigener Name
          <input value={g.name ?? ''} placeholder="leer = Name der Vorlage" onChange={(e) => set({ ...g, name: e.target.value || undefined })} />
        </label>
        <label>
          Verhalten
          <select value={g.verhalten} onChange={(e) => set({ ...g, verhalten: e.target.value as Enemy['verhalten'] })}>
            {BEHAVIORS.map((v) => (
              <option key={v} value={v}>
                {BEHAVIOR_NAME[v]}
              </option>
            ))}
          </select>
        </label>
        <label className="ganz">
          Notiz (nur SL)
          <input value={g.notiz ?? ''} onChange={(e) => set({ ...g, notiz: e.target.value || undefined })} />
        </label>
      </div>
      <details className="klappe" open={(g.gespraeche?.length ?? 0) > 0 || undefined}>
        <summary>
          Kampfgespräche ({g.gespraeche?.length ?? 0} eigene, {template?.gespraeche.length ?? 0} aus der Vorlage)
        </summary>
        <DialoguesEditor
          wert={g.gespraeche ?? []}
          setze={(gs) => set({ ...g, gespraeche: gs.length ? gs : undefined })}
          figuren={heroOptions(gameState)}
          gegnerName={ownName}
          hinweis={`Nur in dieser Begegnung. Ersetzt das Gespräch der Vorlage mit demselben Helden (bzw. das allgemeine); die übrigen der Vorlage gelten weiter.${template?.gespraeche.length ? ` Vorlage: ${template.gespraeche.map((x) => (x.mit ? (content.figuren.get(x.mit)?.name ?? x.mit) : 'allgemein')).join(', ')}.` : ''}`}
        />
      </details>
    </>
  )
}

function ReinforcementList({ b, aendern: change }: { b: Encounter; aendern: (f: (b: Encounter) => Encounter, step?: boolean) => void }) {
  const map = content.karten.get(b.karte)
  const zones = map?.zonen ?? []
  const set = (i: number, v: Reinforcement, step = false) => change((x) => ({ ...x, verstaerkung: x.verstaerkung.map((y, j) => (j === i ? v : y)) }), step)
  return (
    <details className="panel klappe" open={b.verstaerkung.length > 0 || undefined}>
      <summary>Verstärkung ({b.verstaerkung.length})</summary>
      {b.verstaerkung.map((v, i) => (
        <div key={i} className="verstaerkung-zeile">
          <div className="raster-2">
            <label>
              Runde
              <input type="number" min={1} value={v.runde} onChange={(e) => set(i, { ...v, runde: Math.max(1, Number(e.target.value) || 1) })} />
            </label>
            <label>
              Anzahl
              <input type="number" min={1} value={v.anzahl} onChange={(e) => set(i, { ...v, anzahl: Math.max(1, Number(e.target.value) || 1) })} />
            </label>
            <label>
              Vorlage
              <select value={v.vorlage} onChange={(e) => set(i, { ...v, vorlage: e.target.value })}>
                {[...content.gegner.values()].map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Stufe
              <input type="number" min={1} max={60} value={v.stufe} onChange={(e) => set(i, { ...v, stufe: Math.max(1, Number(e.target.value) || 1) })} />
            </label>
            <label>
              Zone
              <select value={v.zone ?? ''} onChange={(e) => set(i, { ...v, zone: e.target.value || undefined }, true)}>
                <option value="">(keine)</option>
                {zones.map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Bedingung (nur SL)
              <input value={v.bedingung ?? ''} onChange={(e) => set(i, { ...v, bedingung: e.target.value || undefined })} />
            </label>
          </div>
          <button className="leise" onClick={() => change((x) => ({ ...x, verstaerkung: x.verstaerkung.filter((_, j) => j !== i) }))}>
            Welle entfernen
          </button>
        </div>
      ))}
      <button
        onClick={() =>
          change((x) => ({
            ...x,
            verstaerkung: [
              ...x.verstaerkung,
              {
                runde: 2,
                vorlage: x.gegner[0]?.vorlage ?? [...content.gegner.keys()][0]!,
                stufe: x.gegner[0]?.stufe ?? 10,
                anzahl: 1,
                felder: [],
                zone: zones.find((z) => z.art === 'verstaerkung')?.id,
              },
            ],
          }))
        }
      >
        Welle hinzufügen
      </button>
      {b.verstaerkung.some((v) => !v.zone && v.felder.length === 0) && <p className="warn">Jede Welle braucht eine Zone (oder Felder).</p>}
    </details>
  )
}

function NewEncounter({ ids, onAnlegen: onCreate }: { ids: string[]; onAnlegen: (b: Encounter) => void }) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [map, setMap] = useState(() => [...content.karten.keys()][0] ?? '')
  if (!open) return <button onClick={() => setOpen(true)}>Neue Begegnung …</button>
  const id = idFromName(name || 'neue begegnung', ids)
  return (
    <form
      className="aktionen"
      onSubmit={(e) => {
        e.preventDefault()
        onCreate(emptyEncounter(id, name.trim() || 'Neue Begegnung', map))
        setOpen(false)
      }}
    >
      <label>
        Name
        <input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      </label>
      <p className="hinweis">
        ID: <code>{id}</code>
      </p>
      <label>
        Karte
        <select value={map} onChange={(e) => setMap(e.target.value)}>
          {[...content.karten.values()].map((k) => (
            <option key={k.id} value={k.id}>
              {k.name}
            </option>
          ))}
        </select>
      </label>
      <div className="knopf-reihe">
        <button className="primaer" type="submit" disabled={!map}>
          Anlegen
        </button>
        <button type="button" className="leise" onClick={() => setOpen(false)}>
          Abbrechen
        </button>
      </div>
    </form>
  )
}

function EncounterDelete({
  id,
  onGeloescht: onDeleted,
  setMeldung: setMessage,
}: {
  id: string
  onGeloescht: () => void
  setMeldung: (m: { text: string }) => void
}) {
  const [secure, setSecure] = useState(false)
  if (!secure)
    return (
      <button className="leise" onClick={() => setSecure(true)}>
        Begegnung löschen …
      </button>
    )
  return (
    <div className="knopf-reihe">
      <span className="warn">Begegnung „{id}“ löschen? (Nicht rückgängig zu machen – vorher ggf. unter „Austausch“ exportieren.)</span>
      <button
        onClick={async () => {
          try {
            await api.begegnungLoeschen(id)
            onDeleted()
          } catch (err) {
            setMessage({ text: (err as Error).message })
          }
          setSecure(false)
        }}
      >
        Ja, löschen
      </button>
      <button className="leise" onClick={() => setSecure(false)}>
        Abbrechen
      </button>
    </div>
  )
}

const VICTORY_KINDS: Array<[Victory['art'], string]> = [
  ['alle_besiegen', 'Alle Gegner besiegen'],
  ['besiegen', 'Bestimmte Gegner besiegen'],
  ['feld_erreichen', 'Zone erreichen'],
  ['ueberleben', 'Runden überleben'],
]

/** Ziel der Begegnung (E-84): für alle sichtbar, automatisch geprüft; eine erfüllte Bedingung genügt. */
function VictoryEditor({ b, aendern: change }: { b: Encounter; aendern: (f: (b: Encounter) => Encounter, step?: boolean) => void }) {
  const map = content.karten.get(b.karte)
  const templates = [...new Set([...b.gegner, ...b.verstaerkung].map((g) => g.vorlage))]
  const isNew = (kind: Victory['art']): Victory =>
    kind === 'besiegen'
      ? { art: kind, vorlage: templates[0] ?? '' }
      : kind === 'feld_erreichen'
        ? { art: kind, zone: map?.zonen.find((z) => z.art === 'ziel')?.id ?? map?.zonen[0]?.id ?? '', wer: 'einer' }
        : kind === 'ueberleben'
          ? { art: kind, runden: 5 }
          : { art: 'alle_besiegen' }
  const set = (i: number, s: Victory) => change((x) => ({ ...x, sieg: x.sieg.map((y, j) => (j === i ? s : y)) }))
  return (
    <section className="panel">
      <h2>Ziel (für alle sichtbar)</h2>
      <p className="hinweis">
        Die Spieler sehen das Ziel mit Fortschritt über der Karte. Eine erfüllte Bedingung genügt; ohne Bedingung sagst du das Ziel selbst an.
      </p>
      {b.sieg.map((s, i) => (
        <div key={i} className="verstaerkung-zeile">
          {i > 0 && <span className="hinweis">oder</span>}
          <div className="raster-2">
            <label>
              Bedingung
              <select value={s.art} onChange={(e) => set(i, isNew(e.target.value as Victory['art']))}>
                {VICTORY_KINDS.map(([a, n]) => (
                  <option key={a} value={a}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            {s.art === 'besiegen' && (
              <label>
                Gegnervorlage
                <select value={s.vorlage} onChange={(e) => set(i, { ...s, vorlage: e.target.value })}>
                  {templates.map((v) => (
                    <option key={v} value={v}>
                      {content.gegner.get(v)?.name ?? v}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {s.art === 'feld_erreichen' && (
              <>
                <label>
                  Zone
                  <select value={s.zone} onChange={(e) => set(i, { ...s, zone: e.target.value })}>
                    {(map?.zonen ?? []).map((z) => (
                      <option key={z.id} value={z.id}>
                        {z.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Wer
                  <select value={s.wer} onChange={(e) => set(i, { ...s, wer: e.target.value as 'einer' | 'alle' })}>
                    <option value="einer">eine Figur</option>
                    <option value="alle">alle Figuren</option>
                  </select>
                </label>
                <label>
                  Bis Runde (leer = ohne Frist)
                  <input
                    type="number"
                    min={1}
                    value={s.bisRunde ?? ''}
                    onChange={(e) => {
                      const { bisRunde: _old, ...rest } = s
                      set(i, e.target.value ? { ...rest, bisRunde: Math.max(1, Number(e.target.value)) } : rest)
                    }}
                  />
                </label>
              </>
            )}
            {s.art === 'ueberleben' && (
              <label>
                Bis zum Ende von Runde
                <input type="number" min={1} value={s.runden} onChange={(e) => set(i, { ...s, runden: Math.max(1, Number(e.target.value) || 1) })} />
              </label>
            )}
          </div>
          <button className="leise" onClick={() => change((x) => ({ ...x, sieg: x.sieg.filter((_, j) => j !== i) }))}>
            Bedingung entfernen
          </button>
        </div>
      ))}
      <button onClick={() => change((x) => ({ ...x, sieg: [...x.sieg, isNew('alle_besiegen')] }))}>Bedingung hinzufügen</button>
    </section>
  )
}
