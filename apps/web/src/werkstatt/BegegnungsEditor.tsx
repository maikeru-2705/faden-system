/** Begegnungs-Editor der Werkstatt (06 M4): Karte, Gegner, Verstärkung, Startzonen, Budget. */
import { useEffect, useMemo, useState, type PointerEvent as RPointerEvent } from 'react'
import { budgetVon, SCHWIERIGKEIT_ZIEL, VERHALTEN, type Begegnung, type Sieg } from '@faden/content'
import { kuerzelVon, type Spielstand } from '@faden/game'
import type { MusikDaten } from '../verbindung.ts'
import { api, ApiFehler } from '../api.ts'
import { content, heldenAuswahl } from '../inhalt.ts'
import { GespraecheEditor } from './GespraecheEditor.tsx'
import { GelaendeFelder, kartenBildUrl, MusterDefs, Raster, Z } from '../KartenGrafik.tsx'
import { ZONEN_FARBE } from './KartenEditor.tsx'
import { useVerlauf } from './verlauf.ts'
import { useKartenAnsicht } from '../kartenAnsicht.ts'
import { Symbol } from '../Symbol.tsx'
import { breiteVon, hoeheVon, idAusName, imFeld, type Feld } from './werkzeuge.ts'

type Gegner = Begegnung['gegner'][number]
type Verstaerkung = Begegnung['verstaerkung'][number]

const SCHWIERIGKEITEN: Array<[Begegnung['schwierigkeit'], string]> = [
  ['leicht', 'leicht'],
  ['mittel', 'mittel'],
  ['schwer', 'schwer'],
  ['boss', 'Bosskampf'],
  ['besonders', 'besonders (kein Budget)'],
]
const VERHALTEN_NAME: Record<(typeof VERHALTEN)[number], string> = {
  angreifen: 'greift an',
  halten: 'hält die Stellung',
  bereich_bewachen: 'bewacht einen Bereich',
  ignoriert: 'greift nicht ein',
}

const gegnerName = (g: Pick<Gegner, 'vorlage' | 'name'>) => g.name || content.gegner.get(g.vorlage)?.name || g.vorlage

function leereBegegnung(id: string, name: string, karte: string): Begegnung {
  const k = content.karten.get(karte)
  const start = k?.zonen.filter((z) => z.art === 'start').map((z) => z.id) ?? []
  return {
    id,
    name,
    ort: '',
    karte,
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

export function BegegnungsEditor({
  inhaltVersion,
  imSpielStarten,
  bilder,
  musik,
  stand,
}: {
  inhaltVersion: number
  imSpielStarten: (id: string) => void
  bilder: Record<string, number>
  musik: MusikDaten | null
  stand: Spielstand
}) {
  const ids = useMemo(() => [...content.begegnungen.keys()], [inhaltVersion])
  const [id, setId] = useState<string | null>(ids[0] ?? null)
  const [neu, setNeu] = useState(false)
  const verlauf = useVerlauf<Begegnung | null>(null)
  const [gespeichertJson, setGespeichertJson] = useState('')
  const b = verlauf.wert
  const geaendert = !!b && (neu || JSON.stringify(b) !== gespeichertJson)
  const karte = b ? content.karten.get(b.karte) : undefined

  const [gewaehlt, setGewaehlt] = useState<number | null>(null)
  const [vorlage, setVorlage] = useState(() => [...content.gegner.keys()][0] ?? '')
  const [stufe, setStufe] = useState(10)
  const [verhalten, setVerhalten] = useState<Gegner['verhalten']>('angreifen')
  const [heldenText, setHeldenText] = useState('38, 38, 38, 38')
  const [meldung, setMeldung] = useState<{ text: string; probleme?: string[]; gut?: boolean } | null>(null)
  const [hover, setHover] = useState<Feld | null>(null)

  useEffect(() => {
    if (neu) return
    if (verlauf.wert?.id === id) return
    const x = id ? content.begegnungen.get(id) : undefined
    if (!x) return verlauf.zuruecksetzen(null)
    const kopie = structuredClone(x) as Begegnung
    verlauf.zuruecksetzen(kopie)
    setGespeichertJson(JSON.stringify(kopie))
    setGewaehlt(null)
    setMeldung(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, neu])

  useEffect(() => {
    const taste = (ev: KeyboardEvent) => {
      if ((ev.target as HTMLElement | null)?.closest?.('input, textarea, select')) return
      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z') {
        ev.preventDefault()
        if (ev.shiftKey) verlauf.wiederholen()
        else verlauf.rueckgaengig()
      } else if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'y') {
        ev.preventDefault()
        verlauf.wiederholen()
      } else if (ev.key === 'Delete' && gewaehlt !== null) {
        verlauf.setzen((x) => (x ? { ...x, gegner: x.gegner.filter((_, i) => i !== gewaehlt) } : x))
        setGewaehlt(null)
      } else if (ev.key === 'Escape') setGewaehlt(null)
    }
    window.addEventListener('keydown', taste)
    return () => window.removeEventListener('keydown', taste)
  }, [verlauf.rueckgaengig, verlauf.wiederholen, verlauf.setzen, gewaehlt])

  const aendern = (f: (b: Begegnung) => Begegnung, schritt = true) => {
    const fn = (x: Begegnung | null) => (x ? f(x) : x)
    if (schritt) verlauf.setzen(fn)
    else verlauf.ersetzen(fn)
  }

  const heldenStufen = heldenText
    .split(/[ ,;]+/)
    .map(Number)
    .filter((n) => Number.isFinite(n) && n > 0)
  const budget = b ? budgetVon(content, b, heldenStufen) : null
  const ziel = b && b.schwierigkeit !== 'besonders' ? SCHWIERIGKEIT_ZIEL[b.schwierigkeit] : null

  const ansicht = useKartenAnsicht(karte ? breiteVon(karte) * Z : Z, karte ? hoeheVon(karte) * Z : Z, {
    ziehenMit: 'mitte',
    einFingerZiehen: false,
    minBreite: 6 * Z,
  })
  const klick = (ev: RPointerEvent<SVGSVGElement>) => {
    ansicht.handler.onPointerDown(ev)
    if (ansicht.zeigerAnzahl() > 1) return
    if (!b || !karte || ev.button !== 0) return
    const svg = ev.currentTarget
    const pt = svg.createSVGPoint()
    pt.x = ev.clientX
    pt.y = ev.clientY
    const p = pt.matrixTransform(svg.getScreenCTM()!.inverse())
    const f: Feld = [Math.floor(p.x / Z), Math.floor(p.y / Z)]
    if (!imFeld(karte, f)) return
    const da = b.gegner.findIndex((g) => g.feld[0] === f[0] && g.feld[1] === f[1])
    if (da >= 0) {
      // Gegner anklicken = auswählen (nochmal = abwählen)
      setGewaehlt(da === gewaehlt ? null : da)
      return
    }
    if (gewaehlt !== null) {
      aendern((x) => ({ ...x, gegner: x.gegner.map((g, i) => (i === gewaehlt ? { ...g, feld: f } : g)) }))
      return
    }
    aendern((x) => ({ ...x, gegner: [...x.gegner, { vorlage, stufe, feld: f, verhalten }] }))
  }

  const speichern = async () => {
    if (!b) return
    try {
      await api.inhalteSpeichern([{ art: 'begegnungen', id: b.id, daten: b }])
      setNeu(false)
      setId(b.id)
      setGespeichertJson(JSON.stringify(b))
      verlauf.zuruecksetzen(b)
      setMeldung({ text: `Gespeichert: Begegnung „${b.id}“.`, gut: true })
    } catch (err) {
      setMeldung({ text: (err as Error).message, probleme: err instanceof ApiFehler ? err.probleme : undefined })
    }
  }
  const verwerfen = () => {
    if (neu || !id) {
      setNeu(false)
      setId(ids[0] ?? null)
      verlauf.zuruecksetzen(null)
    } else {
      const x = content.begegnungen.get(id)
      if (x) verlauf.zuruecksetzen(structuredClone(x) as Begegnung)
    }
    setGewaehlt(null)
    setMeldung(null)
  }

  const gw = gewaehlt !== null ? b?.gegner[gewaehlt] : undefined

  return (
    <main className="buehne">
      <div className="karte-rahmen">
        {b && karte && (
          <div className="werkstatt-werkzeuge" role="toolbar" aria-label="Werkzeuge">
            <button className="symbol" onClick={verlauf.rueckgaengig} disabled={!verlauf.kannZurueck} title="Rückgängig (Strg+Z)" aria-label="Rückgängig">
              <Symbol name="zurueck" />
            </button>
            <button className="symbol" onClick={verlauf.wiederholen} disabled={!verlauf.kannVor} title="Wiederholen (Strg+Y)" aria-label="Wiederholen">
              <Symbol name="vor" />
            </button>
            <span className="werkzeug-trenner" />
            <button className="symbol" onClick={ansicht.zoomRein} title="Hineinzoomen (Mausrad)" aria-label="Hineinzoomen">
              <Symbol name="plus" />
            </button>
            <button className="symbol" onClick={ansicht.zoomRaus} title="Herauszoomen (Mausrad)" aria-label="Herauszoomen">
              <Symbol name="minus" />
            </button>
            <button
              className="symbol"
              onClick={ansicht.einpassen}
              disabled={!ansicht.gezoomt}
              title="Ganze Karte; mittlere Maustaste verschiebt"
              aria-label="Ganze Karte zeigen"
            >
              <Symbol name="einpassen" />
            </button>
          </div>
        )}
        {b && karte ? (
          <svg
            ref={ansicht.svgRef}
            className="karte werkstatt-flaeche"
            viewBox={ansicht.viewBox}
            onPointerDown={klick}
            onPointerUp={ansicht.handler.onPointerUp}
            onPointerCancel={ansicht.handler.onPointerCancel}
            onAuxClick={(e) => e.preventDefault()}
            onPointerMove={(ev) => {
              ansicht.handler.onPointerMove(ev)
              const svg = ev.currentTarget
              const pt = svg.createSVGPoint()
              pt.x = ev.clientX
              pt.y = ev.clientY
              const p = pt.matrixTransform(svg.getScreenCTM()!.inverse())
              const f: Feld = [Math.floor(p.x / Z), Math.floor(p.y / Z)]
              setHover(imFeld(karte, f) ? f : null)
            }}
            onPointerLeave={() => setHover(null)}
            role="application"
            aria-label={`Begegnung ${b.name} auf ${karte.name} bearbeiten`}
          >
            <MusterDefs />
            <GelaendeFelder karte={karte} bild={kartenBildUrl(karte, bilder)} />
            <Raster breite={breiteVon(karte)} hoehe={hoeheVon(karte)} />
            <g pointerEvents="none">
              {karte.zonen
                .filter((z) => z.art === 'start' || z.art === 'verstaerkung' || z.art === 'ziel')
                .map((z) => (
                  <g key={z.id} className={`zone ${b.startzonen.includes(z.id) ? 'aktiv' : ''}`} style={{ color: ZONEN_FARBE[z.art] }}>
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
              <g key={i} className={`marke gegner ${i === gewaehlt ? 'gewaehlt' : ''}`} pointerEvents="none">
                <circle cx={g.feld[0] * Z + Z / 2} cy={g.feld[1] * Z + Z / 2} r={15} className="marke-kreis" />
                <text x={g.feld[0] * Z + Z / 2} y={g.feld[1] * Z + Z / 2 + 1} className="marke-text">
                  {kuerzelVon(g.vorlage)}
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
            <select value={neu ? '' : (id ?? '')} disabled={geaendert} onChange={(e) => setId(e.target.value)}>
              {neu && <option value="">(neu, ungespeichert)</option>}
              {ids.map((x) => (
                <option key={x} value={x}>
                  {content.begegnungen.get(x)?.name ?? x}
                </option>
              ))}
            </select>
          </label>
          {geaendert ? (
            <p className="hinweis">Ungespeicherte Änderungen: erst speichern oder verwerfen, dann wechseln.</p>
          ) : (
            <NeueBegegnung
              ids={ids}
              onAnlegen={(x) => {
                setNeu(true)
                verlauf.zuruecksetzen(x)
                setGewaehlt(null)
                setMeldung(null)
              }}
            />
          )}
        </section>

        {b && (
          <>
            <section className="panel">
              <div className="knopf-reihe">
                <button className="primaer" onClick={speichern} disabled={!geaendert}>
                  Speichern
                </button>
                <button onClick={verwerfen} disabled={!geaendert}>
                  Verwerfen
                </button>
                {geaendert && <span className="abzeichen gold">ungespeichert</span>}
                <button onClick={() => imSpielStarten(b.id)} disabled={geaendert || neu} title={geaendert ? 'Erst speichern' : undefined}>
                  Im Spiel starten
                </button>
              </div>
              {meldung && (
                <div className={meldung.gut ? 'hinweis' : 'warn'} role="status">
                  {meldung.text}
                  {meldung.probleme && meldung.probleme.length > 0 && (
                    <ul className="regeln">
                      {meldung.probleme.map((p) => (
                        <li key={p}>{p}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
              <p className="hinweis">
                ID <code>{b.id}</code>
                {hover && karte && ` · Feld [${hover[0]}, ${hover[1]}]`}
              </p>
              <div className="raster-2">
                <label>
                  Name
                  <input value={b.name} onChange={(e) => aendern((x) => ({ ...x, name: e.target.value }), false)} />
                </label>
                <label>
                  Ort im Abenteuer
                  <input value={b.ort} placeholder="z. B. Arc 1, Session 3" onChange={(e) => aendern((x) => ({ ...x, ort: e.target.value }), false)} />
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
                      aendern((x) => ({ ...x, karte: k, startzonen: start.slice(0, 1), gegner: [], verstaerkung: [], sieg: [{ art: 'alle_besiegen' }] }))
                      setGewaehlt(null)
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
                  <select value={b.schwierigkeit} onChange={(e) => aendern((x) => ({ ...x, schwierigkeit: e.target.value as Begegnung['schwierigkeit'] }))}>
                    {SCHWIERIGKEITEN.map(([s, n]) => (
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
                    <input value={heldenText} onChange={(e) => setHeldenText(e.target.value)} />
                  </label>
                  <p>
                    Gegnerkraft {Math.round(budget.gegnerkraft)} ÷ Gruppenkraft {Math.round(budget.gruppenkraft)} ={' '}
                    <strong className={ziel && Math.abs(budget.verhaeltnis - ziel) > 0.25 ? 'warn' : ''}>
                      {Number.isFinite(budget.verhaeltnis) ? budget.verhaeltnis.toFixed(2) : '–'}
                    </strong>
                    {ziel && ` (Ziel ${b.schwierigkeit}: ≈ ${ziel.toFixed(1)})`}
                  </p>
                </div>
              )}
            </section>

            <section className="panel">
              <h2>Gegner</h2>
              {gw ? (
                <div className="aktionen">
                  <p className="hinweis">Ausgewählt. Freies Feld anklicken = versetzen, Entf = löschen, Esc = abwählen.</p>
                  <GegnerFelder
                    stand={stand}
                    g={gw}
                    setzen={(neuG) => aendern((x) => ({ ...x, gegner: x.gegner.map((g, i) => (i === gewaehlt ? neuG : g)) }), false)}
                  />
                  <div className="knopf-reihe">
                    <button
                      onClick={() => {
                        aendern((x) => ({ ...x, gegner: x.gegner.filter((_, i) => i !== gewaehlt) }))
                        setGewaehlt(null)
                      }}
                    >
                      Löschen
                    </button>
                    <button className="leise" onClick={() => setGewaehlt(null)}>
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
                      <select value={vorlage} onChange={(e) => setVorlage(e.target.value)}>
                        {[...content.gegner.values()].map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.name} ({g.rolle})
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Stufe
                      <input type="number" min={1} max={60} value={stufe} onChange={(e) => setStufe(Math.max(1, Number(e.target.value) || 1))} />
                    </label>
                    <label>
                      Verhalten
                      <select value={verhalten} onChange={(e) => setVerhalten(e.target.value as Gegner['verhalten'])}>
                        {VERHALTEN.map((v) => (
                          <option key={v} value={v}>
                            {VERHALTEN_NAME[v]}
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
                      <button className={`zonen-knopf ${i === gewaehlt ? 'gewaehlt' : ''}`} onClick={() => setGewaehlt(i === gewaehlt ? null : i)}>
                        {gegnerName(g)} · Stufe {g.stufe} · [{g.feld[0]}, {g.feld[1]}]{g.verhalten !== 'angreifen' ? ` · ${VERHALTEN_NAME[g.verhalten]}` : ''}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="panel">
              <h2>Startzonen der Helden</h2>
              {karte && karte.zonen.length > 0 ? (
                <div className="aktionen">
                  {karte.zonen
                    .filter((z) => z.art === 'start' || b.startzonen.includes(z.id))
                    .map((z) => (
                      <label key={z.id} className="check">
                        <input
                          type="checkbox"
                          checked={b.startzonen.includes(z.id)}
                          onChange={(e) =>
                            aendern((x) => ({ ...x, startzonen: e.target.checked ? [...x.startzonen, z.id] : x.startzonen.filter((s) => s !== z.id) }))
                          }
                        />
                        {z.name}
                      </label>
                    ))}
                  {b.startzonen.some((id) => (karte.zonen.find((z) => z.id === id)?.felder.length ?? 0) < 4) && (
                    <p className="warn">Eine Startzone hat weniger als 4 Felder – nicht alle Erben finden dort Platz.</p>
                  )}
                  {!karte.zonen.some((z) => z.art === 'start') && (
                    <p className="warn">Die Karte hat keine Startzone. Im Karten-Editor eine Zone der Art „Start der Helden“ anlegen.</p>
                  )}
                </div>
              ) : (
                <p className="warn">Die Karte hat keine Zonen. Im Karten-Editor eine Startzone anlegen.</p>
              )}
            </section>

            <VerstaerkungListe b={b} aendern={aendern} />
            <SiegEditor b={b} aendern={aendern} />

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
                  onChange={(e) => aendern((x) => ({ ...x, niederlage: e.target.value.split('\n') }), false)}
                  onBlur={() => aendern((x) => ({ ...x, niederlage: x.niederlage.map((r) => r.trim()).filter(Boolean) }), false)}
                />
              </label>
              <label>
                Musik
                <select
                  value={b.musik?.titel ? `t:${b.musik.titel}` : b.musik?.liste ? `l:${b.musik.liste}` : ''}
                  onChange={(e) => {
                    const v = e.target.value
                    aendern((x) => {
                      const { musik: _weg, ...rest } = x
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
                    {[...new Set((musik?.titel ?? []).map((t) => t.liste))].map((l) => (
                      <option key={l} value={`l:${l}`}>
                        {l} ({(musik?.titel ?? []).filter((t) => t.liste === l).length} Titel)
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Ein Titel (in Schleife)">
                    {(musik?.titel ?? []).map((t) => (
                      <option key={t.id} value={`t:${t.id}`}>
                        {t.name} · {t.liste}
                      </option>
                    ))}
                  </optgroup>
                  {b.musik?.titel && !(musik?.titel ?? []).some((t) => t.id === b.musik!.titel) && (
                    <option value={`t:${b.musik.titel}`}>(Titel gelöscht)</option>
                  )}
                </select>
              </label>
            </section>

            <section className="panel">
              <label>
                Siegbedingung als Text (nur SL, darf Spoiler enthalten)
                <input value={b.siegbedingung} onChange={(e) => aendern((x) => ({ ...x, siegbedingung: e.target.value }), false)} />
              </label>
              <label>
                Sonderregeln (eine pro Zeile, nur die SL sieht sie)
                <textarea
                  rows={4}
                  value={b.regeln.join('\n')}
                  onChange={(e) => aendern((x) => ({ ...x, regeln: e.target.value.split('\n') }), false)}
                  onBlur={() => aendern((x) => ({ ...x, regeln: x.regeln.map((r) => r.trim()).filter(Boolean) }), false)}
                />
              </label>
              {!neu && (
                <BegegnungLoeschen
                  id={b.id}
                  onGeloescht={() => {
                    setId(ids.find((x) => x !== b.id) ?? null)
                    verlauf.zuruecksetzen(null)
                  }}
                  setMeldung={setMeldung}
                />
              )}
            </section>
          </>
        )}
      </aside>
    </main>
  )
}

function GegnerFelder({ g, setzen, stand }: { g: Gegner; setzen: (g: Gegner) => void; stand: Spielstand }) {
  const vorlage = content.gegner.get(g.vorlage)
  const eigeneName = g.name ?? vorlage?.name ?? g.vorlage
  return (
    <>
      <div className="raster-2">
        <label>
          Vorlage
          <select value={g.vorlage} onChange={(e) => setzen({ ...g, vorlage: e.target.value })}>
            {[...content.gegner.values()].map((x) => (
              <option key={x.id} value={x.id}>
                {x.name} ({x.rolle})
              </option>
            ))}
          </select>
        </label>
        <label>
          Stufe
          <input type="number" min={1} max={60} value={g.stufe} onChange={(e) => setzen({ ...g, stufe: Math.max(1, Number(e.target.value) || 1) })} />
        </label>
        <label>
          Eigener Name
          <input value={g.name ?? ''} placeholder="leer = Name der Vorlage" onChange={(e) => setzen({ ...g, name: e.target.value || undefined })} />
        </label>
        <label>
          Verhalten
          <select value={g.verhalten} onChange={(e) => setzen({ ...g, verhalten: e.target.value as Gegner['verhalten'] })}>
            {VERHALTEN.map((v) => (
              <option key={v} value={v}>
                {VERHALTEN_NAME[v]}
              </option>
            ))}
          </select>
        </label>
        <label className="ganz">
          Notiz (nur SL)
          <input value={g.notiz ?? ''} onChange={(e) => setzen({ ...g, notiz: e.target.value || undefined })} />
        </label>
      </div>
      <details className="klappe" open={(g.gespraeche?.length ?? 0) > 0 || undefined}>
        <summary>
          Kampfgespräche ({g.gespraeche?.length ?? 0} eigene, {vorlage?.gespraeche.length ?? 0} aus der Vorlage)
        </summary>
        <GespraecheEditor
          wert={g.gespraeche ?? []}
          setze={(gs) => setzen({ ...g, gespraeche: gs.length ? gs : undefined })}
          figuren={heldenAuswahl(stand)}
          gegnerName={eigeneName}
          hinweis={`Nur in dieser Begegnung. Ersetzt das Gespräch der Vorlage mit demselben Helden (bzw. das allgemeine); die übrigen der Vorlage gelten weiter.${vorlage?.gespraeche.length ? ` Vorlage: ${vorlage.gespraeche.map((x) => (x.mit ? (content.figuren.get(x.mit)?.name ?? x.mit) : 'allgemein')).join(', ')}.` : ''}`}
        />
      </details>
    </>
  )
}

function VerstaerkungListe({ b, aendern }: { b: Begegnung; aendern: (f: (b: Begegnung) => Begegnung, schritt?: boolean) => void }) {
  const karte = content.karten.get(b.karte)
  const zonen = karte?.zonen ?? []
  const setzen = (i: number, v: Verstaerkung, schritt = false) =>
    aendern((x) => ({ ...x, verstaerkung: x.verstaerkung.map((y, j) => (j === i ? v : y)) }), schritt)
  return (
    <details className="panel klappe" open={b.verstaerkung.length > 0 || undefined}>
      <summary>Verstärkung ({b.verstaerkung.length})</summary>
      {b.verstaerkung.map((v, i) => (
        <div key={i} className="verstaerkung-zeile">
          <div className="raster-2">
            <label>
              Runde
              <input type="number" min={1} value={v.runde} onChange={(e) => setzen(i, { ...v, runde: Math.max(1, Number(e.target.value) || 1) })} />
            </label>
            <label>
              Anzahl
              <input type="number" min={1} value={v.anzahl} onChange={(e) => setzen(i, { ...v, anzahl: Math.max(1, Number(e.target.value) || 1) })} />
            </label>
            <label>
              Vorlage
              <select value={v.vorlage} onChange={(e) => setzen(i, { ...v, vorlage: e.target.value })}>
                {[...content.gegner.values()].map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Stufe
              <input type="number" min={1} max={60} value={v.stufe} onChange={(e) => setzen(i, { ...v, stufe: Math.max(1, Number(e.target.value) || 1) })} />
            </label>
            <label>
              Zone
              <select value={v.zone ?? ''} onChange={(e) => setzen(i, { ...v, zone: e.target.value || undefined }, true)}>
                <option value="">(keine)</option>
                {zonen.map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Bedingung (nur SL)
              <input value={v.bedingung ?? ''} onChange={(e) => setzen(i, { ...v, bedingung: e.target.value || undefined })} />
            </label>
          </div>
          <button className="leise" onClick={() => aendern((x) => ({ ...x, verstaerkung: x.verstaerkung.filter((_, j) => j !== i) }))}>
            Welle entfernen
          </button>
        </div>
      ))}
      <button
        onClick={() =>
          aendern((x) => ({
            ...x,
            verstaerkung: [
              ...x.verstaerkung,
              {
                runde: 2,
                vorlage: x.gegner[0]?.vorlage ?? [...content.gegner.keys()][0]!,
                stufe: x.gegner[0]?.stufe ?? 10,
                anzahl: 1,
                felder: [],
                zone: zonen.find((z) => z.art === 'verstaerkung')?.id,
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

function NeueBegegnung({ ids, onAnlegen }: { ids: string[]; onAnlegen: (b: Begegnung) => void }) {
  const [offen, setOffen] = useState(false)
  const [name, setName] = useState('')
  const [karte, setKarte] = useState(() => [...content.karten.keys()][0] ?? '')
  if (!offen) return <button onClick={() => setOffen(true)}>Neue Begegnung …</button>
  const id = idAusName(name || 'neue begegnung', ids)
  return (
    <form
      className="aktionen"
      onSubmit={(e) => {
        e.preventDefault()
        onAnlegen(leereBegegnung(id, name.trim() || 'Neue Begegnung', karte))
        setOffen(false)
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
        <select value={karte} onChange={(e) => setKarte(e.target.value)}>
          {[...content.karten.values()].map((k) => (
            <option key={k.id} value={k.id}>
              {k.name}
            </option>
          ))}
        </select>
      </label>
      <div className="knopf-reihe">
        <button className="primaer" type="submit" disabled={!karte}>
          Anlegen
        </button>
        <button type="button" className="leise" onClick={() => setOffen(false)}>
          Abbrechen
        </button>
      </div>
    </form>
  )
}

function BegegnungLoeschen({ id, onGeloescht, setMeldung }: { id: string; onGeloescht: () => void; setMeldung: (m: { text: string }) => void }) {
  const [sicher, setSicher] = useState(false)
  if (!sicher)
    return (
      <button className="leise" onClick={() => setSicher(true)}>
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
            onGeloescht()
          } catch (err) {
            setMeldung({ text: (err as Error).message })
          }
          setSicher(false)
        }}
      >
        Ja, löschen
      </button>
      <button className="leise" onClick={() => setSicher(false)}>
        Abbrechen
      </button>
    </div>
  )
}

const SIEG_ARTEN: Array<[Sieg['art'], string]> = [
  ['alle_besiegen', 'Alle Gegner besiegen'],
  ['besiegen', 'Bestimmte Gegner besiegen'],
  ['feld_erreichen', 'Zone erreichen'],
  ['ueberleben', 'Runden überleben'],
]

/** Ziel der Begegnung (E-84): für alle sichtbar, automatisch geprüft; eine erfüllte Bedingung genügt. */
function SiegEditor({ b, aendern }: { b: Begegnung; aendern: (f: (b: Begegnung) => Begegnung, schritt?: boolean) => void }) {
  const karte = content.karten.get(b.karte)
  const vorlagen = [...new Set([...b.gegner, ...b.verstaerkung].map((g) => g.vorlage))]
  const neu = (art: Sieg['art']): Sieg =>
    art === 'besiegen'
      ? { art, vorlage: vorlagen[0] ?? '' }
      : art === 'feld_erreichen'
        ? { art, zone: karte?.zonen.find((z) => z.art === 'ziel')?.id ?? karte?.zonen[0]?.id ?? '', wer: 'einer' }
        : art === 'ueberleben'
          ? { art, runden: 5 }
          : { art: 'alle_besiegen' }
  const setzen = (i: number, s: Sieg) => aendern((x) => ({ ...x, sieg: x.sieg.map((y, j) => (j === i ? s : y)) }))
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
              <select value={s.art} onChange={(e) => setzen(i, neu(e.target.value as Sieg['art']))}>
                {SIEG_ARTEN.map(([a, n]) => (
                  <option key={a} value={a}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            {s.art === 'besiegen' && (
              <label>
                Gegnervorlage
                <select value={s.vorlage} onChange={(e) => setzen(i, { ...s, vorlage: e.target.value })}>
                  {vorlagen.map((v) => (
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
                  <select value={s.zone} onChange={(e) => setzen(i, { ...s, zone: e.target.value })}>
                    {(karte?.zonen ?? []).map((z) => (
                      <option key={z.id} value={z.id}>
                        {z.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Wer
                  <select value={s.wer} onChange={(e) => setzen(i, { ...s, wer: e.target.value as 'einer' | 'alle' })}>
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
                      const { bisRunde: _alt, ...rest } = s
                      setzen(i, e.target.value ? { ...rest, bisRunde: Math.max(1, Number(e.target.value)) } : rest)
                    }}
                  />
                </label>
              </>
            )}
            {s.art === 'ueberleben' && (
              <label>
                Bis zum Ende von Runde
                <input type="number" min={1} value={s.runden} onChange={(e) => setzen(i, { ...s, runden: Math.max(1, Number(e.target.value) || 1) })} />
              </label>
            )}
          </div>
          <button className="leise" onClick={() => aendern((x) => ({ ...x, sieg: x.sieg.filter((_, j) => j !== i) }))}>
            Bedingung entfernen
          </button>
        </div>
      ))}
      <button onClick={() => aendern((x) => ({ ...x, sieg: [...x.sieg, neu('alle_besiegen')] }))}>Bedingung hinzufügen</button>
    </section>
  )
}
