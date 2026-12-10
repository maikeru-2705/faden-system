/** Karten-Editor der Werkstatt (E-67, Spezifikation 07 §2). */
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import type { Karte } from '@faden/content'
import { api, ApiFehler } from '../api.ts'
import { content, GELAENDE_STIL } from '../inhalt.ts'
import { GelaendeFelder, kartenBildUrl, MusterDefs, Raster, Z } from '../KartenGrafik.tsx'
import { useVerlauf } from './verlauf.ts'
import { useKartenAnsicht } from '../kartenAnsicht.ts'
import { Symbol, type SymbolName } from '../Symbol.tsx'
import {
  begegnungVerschieben,
  breiteVon,
  fuellFelder,
  gelaendeAuf,
  groesseAendern,
  hoeheVon,
  idAusName,
  imFeld,
  leereKarte,
  malen,
  objektUmschalten,
  rechteckFelder,
  zoneFeldUmschalten,
  type Feld,
  type Raender,
  type Zone,
} from './werkzeuge.ts'

type Werkzeug = 'pinsel' | 'rechteck' | 'fuellen' | 'pipette' | 'radierer' | 'zone' | 'objekt'
const WERKZEUGE: Array<[Werkzeug, string, string, SymbolName]> = [
  ['pinsel', 'Pinsel', 'B', 'pinsel'],
  ['rechteck', 'Rechteck', 'R', 'rechteck'],
  ['fuellen', 'Füllen', 'F', 'fuellen'],
  ['pipette', 'Pipette', 'I', 'pipette'],
  ['radierer', 'Radierer', 'E', 'radierer'],
  ['zone', 'Zone', 'Z', 'zone'],
  ['objekt', 'Objekt', 'O', 'objekt'],
]
const ZONEN_ARTEN: Array<[Zone['art'], string]> = [
  ['start', 'Start der Helden'],
  ['verstaerkung', 'Verstärkung'],
  ['ziel', 'Ziel'],
  ['ausloeser', 'Auslöser'],
  ['stille', 'Stille'],
  ['kristallwolke', 'Kristallwolke'],
  ['riss', 'Riss'],
  ['notiz', 'Notiz (nur SL)'],
  ['bereich', 'Bereich (Erkundung: verdeckt, bis die SL ihn aufdeckt)'],
]
const OBJEKT_ARTEN: Array<[Karte['objekte'][number]['art'], string]> = [
  ['tuer', 'Tür/Tor'],
  ['truhe', 'Truhe'],
  ['hebel', 'Hebel'],
  ['treppe', 'Treppe'],
  ['luke', 'Luke'],
  ['gegenstand', 'Gegenstand'],
  ['markierung', 'Markierung'],
  ['linie', 'Linie'],
]
export const ZONEN_FARBE: Record<Zone['art'], string> = {
  start: 'var(--spieler)',
  verstaerkung: 'var(--gegner)',
  ziel: 'var(--gold)',
  ausloeser: '#b06ad0',
  stille: '#e8dcc0',
  kristallwolke: '#7fc8e8',
  riss: '#e0a030',
  notiz: 'var(--muted)',
  bereich: '#6a7388',
}

/** Radierer = Ebene. */
const RADIERER = 'ebene'

interface Stand {
  karte: Karte
  /** Verschiebung seit dem letzten Speichern (Größe oben/links geändert) – Begegnungen ziehen beim Speichern mit. */
  versatz: { dx: number; dy: number }
}

export function KartenEditor({ inhaltVersion, bilder }: { inhaltVersion: number; bilder: Record<string, number> }) {
  const ids = useMemo(() => [...content.karten.keys()], [inhaltVersion])
  const [id, setId] = useState<string | null>(ids[0] ?? null)
  const [neu, setNeu] = useState(false)
  const verlauf = useVerlauf<Stand | null>(null)
  const [gespeichertJson, setGespeichertJson] = useState('')
  const stand = verlauf.wert
  const karte = stand?.karte ?? null
  const geaendert = !!karte && (neu || JSON.stringify(karte) !== gespeichertJson)

  const [werkzeug, setWerkzeug] = useState<Werkzeug>('pinsel')
  const [gelaende, setGelaende] = useState('mauer')
  const [zoneAktiv, setZoneAktiv] = useState<string | null>(null)
  const [objektVorlage, setObjektVorlage] = useState<{
    name: string
    art: Karte['objekte'][number]['art']
    geschlossen: boolean
    verschlossen: boolean
    inhalt: string
  }>({ name: 'Tür', art: 'tuer', geschlossen: true, verschlossen: false, inhalt: '' })
  const [meldung, setMeldung] = useState<{ text: string; probleme?: string[]; gut?: boolean } | null>(null)
  const [vorlageUrl, setVorlageUrl] = useState<string | null>(null)
  const [seitenverhaeltnis, setSeitenverhaeltnis] = useState(1)
  const [hover, setHover] = useState<Feld | null>(null)
  const ziehen = useRef<{ start: Feld; zoneRein?: boolean } | null>(null)
  // Zoomen: Mausrad, mittlere Maustaste verschiebt, zwei Finger zoomen/verschieben (links malt)
  const ansicht = useKartenAnsicht(karte ? breiteVon(karte) * Z : Z, karte ? hoeheVon(karte) * Z : Z, {
    ziehenMit: 'mitte',
    einFingerZiehen: false,
    minBreite: 6 * Z,
  })

  // Karte laden, wenn die Auswahl wechselt
  useEffect(() => {
    if (neu) return
    // Schon geladen (z. B. direkt nach dem Speichern, bevor der neue Stand vom Server da ist)
    if (verlauf.wert?.karte.id === id) return
    const k = id ? content.karten.get(id) : undefined
    if (!k) {
      verlauf.zuruecksetzen(null)
      return
    }
    const kopie = structuredClone(k) as Karte
    verlauf.zuruecksetzen({ karte: kopie, versatz: { dx: 0, dy: 0 } })
    setGespeichertJson(JSON.stringify(kopie))
    setZoneAktiv(kopie.zonen[0]?.id ?? null)
    setMeldung(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, neu])

  // Vorlagebild-URL freigeben
  useEffect(() => () => void (vorlageUrl && URL.revokeObjectURL(vorlageUrl)), [vorlageUrl])

  // Tastatur: Strg+Z / Strg+Y, Werkzeug-Kürzel
  useEffect(() => {
    const taste = (ev: KeyboardEvent) => {
      const ziel = ev.target as HTMLElement
      if (ziel?.closest?.('input, textarea, select')) return
      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z') {
        ev.preventDefault()
        if (ev.shiftKey) verlauf.wiederholen()
        else verlauf.rueckgaengig()
        return
      }
      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'y') {
        ev.preventDefault()
        verlauf.wiederholen()
        return
      }
      if (ev.ctrlKey || ev.metaKey || ev.altKey) return
      if (ev.key === '+' || ev.key === '=') return ansicht.zoomRein()
      if (ev.key === '-') return ansicht.zoomRaus()
      if (ev.key === '0') return ansicht.einpassen()
      const w = WERKZEUGE.find(([, , k]) => k.toLowerCase() === ev.key.toLowerCase())
      if (w) setWerkzeug(w[0])
    }
    window.addEventListener('keydown', taste)
    return () => window.removeEventListener('keydown', taste)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [verlauf.rueckgaengig, verlauf.wiederholen])

  const aendern = (f: (k: Karte) => Karte, schritt = true) => {
    const fn = (s: Stand | null) => {
      if (!s) return s
      const k = f(s.karte)
      return k === s.karte ? s : { ...s, karte: k }
    }
    if (schritt) verlauf.setzen(fn)
    else verlauf.ersetzen(fn)
  }

  const feldAus = (ev: RPointerEvent<SVGSVGElement>): Feld => {
    const svg = ev.currentTarget
    const pt = svg.createSVGPoint()
    pt.x = ev.clientX
    pt.y = ev.clientY
    const p = pt.matrixTransform(svg.getScreenCTM()!.inverse())
    return [Math.floor(p.x / Z), Math.floor(p.y / Z)]
  }

  const zoneSetzen = (k: Karte, f: Feld, rein: boolean) => {
    const z = k.zonen.find((z) => z.id === zoneAktiv)
    if (!z) return k
    const drin = z.felder.some(([x, y]) => x === f[0] && y === f[1])
    return drin === rein ? k : zoneFeldUmschalten(k, z.id, f)
  }

  const runter = (ev: RPointerEvent<SVGSVGElement>) => {
    ansicht.handler.onPointerDown(ev)
    // Zweiter Finger: Zoomen statt Malen
    if (ansicht.zeigerAnzahl() > 1) {
      ziehen.current = null
      return
    }
    if (!karte || ev.button !== 0) return
    const f = feldAus(ev)
    if (!imFeld(karte, f)) return
    ev.currentTarget.setPointerCapture(ev.pointerId)
    switch (werkzeug) {
      case 'pinsel':
      case 'radierer':
        ziehen.current = { start: f }
        aendern((k) => malen(k, [f], werkzeug === 'radierer' ? RADIERER : gelaende))
        break
      case 'rechteck':
        ziehen.current = { start: f }
        break
      case 'fuellen':
        aendern((k) => malen(k, fuellFelder(k, f), gelaende))
        break
      case 'pipette': {
        const g = gelaendeAuf(karte, f)
        if (g) setGelaende(g)
        setWerkzeug('pinsel')
        break
      }
      case 'zone': {
        const z = karte.zonen.find((z) => z.id === zoneAktiv)
        if (!z) return setMeldung({ text: 'Erst eine Zone anlegen oder auswählen.' })
        const rein = !z.felder.some(([x, y]) => x === f[0] && y === f[1])
        ziehen.current = { start: f, zoneRein: rein }
        aendern((k) => zoneSetzen(k, f, rein))
        break
      }
      case 'objekt':
        aendern((k) =>
          objektUmschalten(k, f, {
            name: objektVorlage.name.trim() || 'Objekt',
            art: objektVorlage.art,
            ...(objektVorlage.art === 'tuer' && objektVorlage.geschlossen ? { geschlossen: true } : {}),
            ...((objektVorlage.art === 'tuer' || objektVorlage.art === 'truhe') && objektVorlage.verschlossen ? { verschlossen: true } : {}),
            ...(objektVorlage.art === 'truhe' && objektVorlage.inhalt ? { inhalt: objektVorlage.inhalt } : {}),
          }),
        )
        break
    }
  }
  const bewegen = (ev: RPointerEvent<SVGSVGElement>) => {
    ansicht.handler.onPointerMove(ev)
    if (!karte || ansicht.zeigerAnzahl() > 1) return
    const f = feldAus(ev)
    setHover(imFeld(karte, f) ? f : null)
    const z = ziehen.current
    if (!z || !imFeld(karte, f)) return
    if (werkzeug === 'pinsel' || werkzeug === 'radierer') aendern((k) => malen(k, [f], werkzeug === 'radierer' ? RADIERER : gelaende), false)
    if (werkzeug === 'zone' && z.zoneRein !== undefined) aendern((k) => zoneSetzen(k, f, z.zoneRein!), false)
  }
  const hoch = (ev: RPointerEvent<SVGSVGElement>) => {
    ansicht.handler.onPointerUp(ev)
    const z = ziehen.current
    ziehen.current = null
    if (!karte || !z || werkzeug !== 'rechteck') return
    const f = feldAus(ev)
    aendern((k) =>
      malen(
        k,
        rechteckFelder(z.start, f).filter((x) => imFeld(k, x)),
        gelaende,
      ),
    )
  }

  const speichern = async () => {
    if (!stand || !karte) return
    const aenderungen: Array<{ art: 'karten' | 'begegnungen'; id: string; daten: unknown }> = [{ art: 'karten', id: karte.id, daten: karte }]
    const entfernt: string[] = []
    const { dx, dy } = stand.versatz
    if (!neu) {
      // Begegnungen dieser Karte mitverschieben; Gegner, die danach außerhalb liegen, fallen weg
      for (const b of content.begegnungen.values()) {
        if (b.karte !== karte.id) continue
        const v = begegnungVerschieben(b, dx, dy, breiteVon(karte), hoeheVon(karte))
        if (dx !== 0 || dy !== 0 || v.entfernt.length > 0) {
          aenderungen.push({ art: 'begegnungen', id: b.id, daten: v.begegnung })
          entfernt.push(...v.entfernt.map((n) => `${n} (${b.name})`))
        }
      }
    }
    try {
      await api.inhalteSpeichern(aenderungen)
      setNeu(false)
      setId(karte.id)
      setGespeichertJson(JSON.stringify(karte))
      verlauf.zuruecksetzen({ karte, versatz: { dx: 0, dy: 0 } })
      setMeldung({
        text: `Gespeichert: Karte „${karte.id}“${aenderungen.length > 1 ? ` und ${aenderungen.length - 1} Begegnung(en)` : ''}.`,
        probleme: entfernt.length ? entfernt.map((e) => `entfernt, lag außerhalb: ${e}`) : undefined,
        gut: true,
      })
    } catch (err) {
      setMeldung({ text: (err as Error).message, probleme: err instanceof ApiFehler ? err.probleme : undefined })
    }
  }

  const verwerfen = () => {
    setNeu(false)
    const k = id ? content.karten.get(id) : undefined
    if (k && !neu) {
      verlauf.zuruecksetzen({ karte: structuredClone(k) as Karte, versatz: { dx: 0, dy: 0 } })
    } else {
      setId(ids[0] ?? null)
    }
    setMeldung(null)
  }

  return (
    <main className="buehne">
      <div className="karte-rahmen">
        {karte && (
          <div className="werkstatt-werkzeuge" role="toolbar" aria-label="Werkzeuge">
            <div role="radiogroup" aria-label="Werkzeug" className="werkzeug-gruppe">
              {WERKZEUGE.map(([w, name, k, sym]) => (
                <button
                  key={w}
                  role="radio"
                  aria-checked={werkzeug === w}
                  aria-label={name}
                  className={`symbol ${werkzeug === w ? 'aktiv' : ''}`}
                  onClick={() => setWerkzeug(w)}
                  title={`${name} (Taste ${k})`}
                >
                  <Symbol name={sym} />
                </button>
              ))}
            </div>
            <span className="werkzeug-trenner" />
            <button className="symbol" onClick={verlauf.rueckgaengig} disabled={!verlauf.kannZurueck} title="Rückgängig (Strg+Z)" aria-label="Rückgängig">
              <Symbol name="zurueck" />
            </button>
            <button className="symbol" onClick={verlauf.wiederholen} disabled={!verlauf.kannVor} title="Wiederholen (Strg+Y)" aria-label="Wiederholen">
              <Symbol name="vor" />
            </button>
            <span className="werkzeug-trenner" />
            <button className="symbol" onClick={ansicht.zoomRein} title="Hineinzoomen (+, Mausrad)" aria-label="Hineinzoomen">
              <Symbol name="plus" />
            </button>
            <button className="symbol" onClick={ansicht.zoomRaus} title="Herauszoomen (−, Mausrad)" aria-label="Herauszoomen">
              <Symbol name="minus" />
            </button>
            <button
              className="symbol"
              onClick={ansicht.einpassen}
              disabled={!ansicht.gezoomt}
              title="Ganze Karte (0); mittlere Maustaste verschiebt"
              aria-label="Ganze Karte zeigen"
            >
              <Symbol name="einpassen" />
            </button>
          </div>
        )}
        {karte && hover && (
          <div className="werkstatt-feldinfo" role="status">
            [{hover[0]}, {hover[1]}] {content.gelaende.get(gelaendeAuf(karte, hover) ?? '')?.name ?? ''}
          </div>
        )}
        {karte ? (
          <svg
            ref={ansicht.svgRef}
            className={`karte werkstatt-flaeche werkzeug-${werkzeug}`}
            viewBox={ansicht.viewBox}
            onPointerDown={runter}
            onPointerMove={bewegen}
            onPointerUp={hoch}
            onPointerCancel={ansicht.handler.onPointerCancel}
            onAuxClick={(e) => e.preventDefault()}
            onPointerLeave={() => setHover(null)}
            role="application"
            aria-label={`Karte ${karte.name} bearbeiten, ${breiteVon(karte)} mal ${hoeheVon(karte)} Felder`}
          >
            <MusterDefs />
            <GelaendeFelder karte={karte} bild={kartenBildUrl(karte, bilder)} />
            <Raster breite={breiteVon(karte)} hoehe={hoeheVon(karte)} />
            {vorlageUrl && karte.vorlageAusrichtung && (
              <image
                href={vorlageUrl}
                x={karte.vorlageAusrichtung.x * Z}
                y={karte.vorlageAusrichtung.y * Z}
                width={karte.vorlageAusrichtung.breite * Z}
                height={karte.vorlageAusrichtung.breite * Z * seitenverhaeltnis}
                opacity={karte.vorlageAusrichtung.deckkraft}
                preserveAspectRatio="none"
                pointerEvents="none"
              />
            )}
            <ZonenSchicht karte={karte} aktiv={zoneAktiv} />
            {karte.objekte.map((o) => (
              <g key={`${o.feld[0]},${o.feld[1]}`} pointerEvents="none">
                <rect
                  x={o.feld[0] * Z + 10}
                  y={o.feld[1] * Z + 10}
                  width={Z - 20}
                  height={Z - 20}
                  transform={`rotate(45 ${o.feld[0] * Z + Z / 2} ${o.feld[1] * Z + Z / 2})`}
                  className="objekt-marke"
                />
                <text x={o.feld[0] * Z + Z / 2} y={o.feld[1] * Z + Z / 2 + 1} className="objekt-text">
                  {o.name.slice(0, 1)}
                </text>
                <title>{o.name}</title>
              </g>
            ))}
            {hover && <rect x={hover[0] * Z} y={hover[1] * Z} width={Z} height={Z} className="werkstatt-zeiger" pointerEvents="none" />}
          </svg>
        ) : (
          <div className="karte-leer">
            <p>Keine Karte gewählt. Rechts eine Karte wählen oder eine neue anlegen.</p>
          </div>
        )}
      </div>

      <aside className="seite werkstatt-seite">
        <section className="panel">
          <div className="zeile">
            <label className="wachsen">
              Karte
              <select value={neu ? '' : (id ?? '')} disabled={geaendert} onChange={(e) => setId(e.target.value)}>
                {neu && <option value="">(neu, ungespeichert)</option>}
                {ids.map((k) => (
                  <option key={k} value={k}>
                    {content.karten.get(k)?.name ?? k}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {geaendert && <p className="hinweis">Ungespeicherte Änderungen: erst speichern oder verwerfen, dann wechseln.</p>}
          {!geaendert && (
            <NeueKarte
              ids={ids}
              onAnlegen={(k) => {
                setNeu(true)
                verlauf.zuruecksetzen({ karte: k, versatz: { dx: 0, dy: 0 } })
                setZoneAktiv(null)
                setMeldung(null)
              }}
            />
          )}
        </section>

        {karte && (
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
              <label>
                Name
                <input value={karte.name} onChange={(e) => aendern((k) => ({ ...k, name: e.target.value }), false)} />
              </label>
              <label title="Kampfkarte: nur für Begegnungen. Erkundungskarte: die Gruppe zieht frei, die SL deckt Bereiche auf und beginnt Kämpfe auf der Karte (E-132).">
                Art
                <select value={karte.art ?? 'kampf'} onChange={(e) => aendern((k) => ({ ...k, art: e.target.value as 'kampf' | 'erkundung' }), false)}>
                  <option value="kampf">Kampfkarte</option>
                  <option value="erkundung">Erkundungskarte</option>
                </select>
              </label>
              {karte.art === 'erkundung' && (
                <p className="hinweis">
                  Erkundung: eine Startzone und Zonen der Art „Bereich“ für alles, was die Spieler erst sehen, wenn du es aufdeckst. Begegnungen auf dieser
                  Karte startest du im Spiel mit „Kampf hier beginnen“.
                </p>
              )}
              <p className="hinweis">
                ID <code>{karte.id}</code> · {breiteVon(karte)} × {hoeheVon(karte)} Felder ({breiteVon(karte) * 3} × {hoeheVon(karte) * 3} m)
              </p>
            </section>

            <section className="panel">
              <h2 className="werkzeug-titel">
                <Symbol name={WERKZEUGE.find(([w]) => w === werkzeug)![3]} /> {WERKZEUGE.find(([w]) => w === werkzeug)![1]}
              </h2>
              {(werkzeug === 'pinsel' || werkzeug === 'rechteck' || werkzeug === 'fuellen' || werkzeug === 'pipette') && (
                <div className="palette" role="radiogroup" aria-label="Gelände">
                  {[...content.gelaende.values()].map((g) => (
                    <button
                      key={g.id}
                      role="radio"
                      aria-checked={gelaende === g.id}
                      className={`farbfeld ${gelaende === g.id ? 'gewaehlt' : ''}`}
                      onClick={() => setGelaende(g.id)}
                      title={g.name}
                    >
                      <span className="farbprobe" style={{ background: GELAENDE_STIL[g.id]?.fill }} />
                      {g.name}
                    </button>
                  ))}
                </div>
              )}
              {werkzeug === 'radierer' && <p className="hinweis">Der Radierer setzt Felder auf Ebene zurück.</p>}
              {werkzeug === 'zone' && <ZonenListe karte={karte} aktiv={zoneAktiv} setAktiv={setZoneAktiv} aendern={(f) => aendern(f)} />}
              {werkzeug === 'objekt' && (
                <>
                  <div className="raster-2">
                    <label>
                      Name
                      <input value={objektVorlage.name} onChange={(e) => setObjektVorlage({ ...objektVorlage, name: e.target.value })} />
                    </label>
                    <label>
                      Art
                      <select
                        value={objektVorlage.art}
                        onChange={(e) => setObjektVorlage({ ...objektVorlage, art: e.target.value as typeof objektVorlage.art })}
                      >
                        {OBJEKT_ARTEN.map(([a, n]) => (
                          <option key={a} value={a}>
                            {n}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  {objektVorlage.art === 'tuer' && (
                    <label className="check">
                      <input
                        type="checkbox"
                        checked={objektVorlage.geschlossen}
                        onChange={(e) => setObjektVorlage({ ...objektVorlage, geschlossen: e.target.checked })}
                      />{' '}
                      geschlossen (sperrt das Feld, bis jemand sie öffnet)
                    </label>
                  )}
                  {(objektVorlage.art === 'tuer' || objektVorlage.art === 'truhe') && (
                    <label className="check">
                      <input
                        type="checkbox"
                        checked={objektVorlage.verschlossen}
                        onChange={(e) => setObjektVorlage({ ...objektVorlage, verschlossen: e.target.checked })}
                      />{' '}
                      verschlossen (Schlüssel, Dietrich oder „Schlösser öffnen“)
                    </label>
                  )}
                  {objektVorlage.art === 'truhe' && (
                    <label>
                      Inhalt
                      <select value={objektVorlage.inhalt} onChange={(e) => setObjektVorlage({ ...objektVorlage, inhalt: e.target.value })}>
                        <option value="">leer</option>
                        <optgroup label="Gegenstände">
                          {[...content.gegenstaende.values()].map((g) => (
                            <option key={g.id} value={g.id}>
                              {g.name}
                            </option>
                          ))}
                        </optgroup>
                        <optgroup label="Waffen">
                          {[...content.waffen.values()]
                            .filter((w) => !w.natuerlich)
                            .map((w) => (
                              <option key={w.id} value={w.id}>
                                {w.name}
                              </option>
                            ))}
                        </optgroup>
                      </select>
                    </label>
                  )}
                  {objektVorlage.art === 'hebel' && <p className="hinweis">Spieler können den Hebel umlegen; was er bewirkt, bestimmst du am Tisch.</p>}
                  <p className="hinweis">Feld anklicken setzt das Objekt; ein Klick auf ein vorhandenes Objekt entfernt es.</p>
                  {karte.objekte.length > 0 && (
                    <ul className="liste klein">
                      {karte.objekte.map((o) => (
                        <li key={`${o.feld}`}>
                          {o.name} [{o.feld[0]}, {o.feld[1]}]{o.geschlossen ? ' · geschlossen' : ''}
                          {o.verschlossen ? ' · verschlossen' : ''}
                          {o.inhalt ? ` · enthält ${content.gegenstaende.get(o.inhalt)?.name ?? content.waffen.get(o.inhalt)?.name ?? o.inhalt}` : ''}
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}
            </section>

            <GroesseAendern
              key={karte.id}
              onAnwenden={(r, fuell) => {
                try {
                  verlauf.setzen((s) =>
                    s ? { karte: groesseAendern(s.karte, r, fuell), versatz: { dx: s.versatz.dx + r.links, dy: s.versatz.dy + r.oben } } : s,
                  )
                  setMeldung(null)
                } catch (err) {
                  setMeldung({ text: (err as Error).message })
                }
              }}
            />

            <KartenBild karte={karte} bilder={bilder} neu={neu} aendern={(f) => aendern(f)} setMeldung={(t) => setMeldung(t ? { text: t } : null)} />

            <details className="panel klappe" open={!!vorlageUrl || undefined}>
              <summary>Vorlagebild (zum Abpausen)</summary>
              <p className="hinweis">
                Ein Bild zum Abpausen, z. B. das SVG aus dem Vault{karte.vorlage ? ` (${karte.vorlage})` : ''}. Es bleibt in deinem Browser; gespeichert wird
                nur die Ausrichtung.
              </p>
              <input
                type="file"
                accept="image/svg+xml,image/png,image/jpeg,image/webp"
                aria-label="Vorlagebild wählen"
                onChange={(e) => {
                  const datei = e.target.files?.[0]
                  if (!datei) return
                  const url = URL.createObjectURL(datei)
                  const bild = new Image()
                  bild.onload = () => {
                    setSeitenverhaeltnis(bild.naturalHeight / bild.naturalWidth || 1)
                    setVorlageUrl(url)
                    if (!karte.vorlageAusrichtung) aendern((k) => ({ ...k, vorlageAusrichtung: { x: 0, y: 0, breite: breiteVon(k), deckkraft: 0.5 } }))
                    if (!karte.vorlage) aendern((k) => ({ ...k, vorlage: `Art/Karten/Kampfkarten/${datei.name}` }), false)
                  }
                  bild.src = url
                }}
              />
              {karte.vorlageAusrichtung && (
                <VorlageRegler
                  a={karte.vorlageAusrichtung}
                  setzen={(a) => aendern((k) => ({ ...k, vorlageAusrichtung: a }), false)}
                  einpassen={() => aendern((k) => ({ ...k, vorlageAusrichtung: { ...k.vorlageAusrichtung!, x: 0, y: 0, breite: breiteVon(k) } }))}
                />
              )}
            </details>

            <details className="panel klappe">
              <summary>Beschreibung und Löschen</summary>
              <label>
                Beschreibung (für die SL)
                <textarea rows={3} value={karte.beschreibung} onChange={(e) => aendern((k) => ({ ...k, beschreibung: e.target.value }), false)} />
              </label>
              {!neu && <KarteLoeschen id={karte.id} onGeloescht={() => setId(ids.find((x) => x !== karte.id) ?? null)} setMeldung={setMeldung} />}
            </details>
          </>
        )}
      </aside>
    </main>
  )
}

function ZonenSchicht({ karte, aktiv }: { karte: Karte; aktiv: string | null }) {
  return (
    <g pointerEvents="none">
      {karte.zonen.map((z) => (
        <g key={z.id} className={`zone ${z.id === aktiv ? 'aktiv' : ''}`} style={{ color: ZONEN_FARBE[z.art] }}>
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
    </g>
  )
}

function ZonenListe({
  karte,
  aktiv,
  setAktiv,
  aendern,
}: {
  karte: Karte
  aktiv: string | null
  setAktiv: (id: string | null) => void
  aendern: (f: (k: Karte) => Karte) => void
}) {
  const [name, setName] = useState('')
  const [art, setArt] = useState<Zone['art']>('start')
  const z = karte.zonen.find((z) => z.id === aktiv)
  return (
    <div className="aktionen">
      <p className="hinweis">Zone wählen, dann Felder anklicken oder überstreichen (an/aus).</p>
      <ul className="liste klein" role="radiogroup" aria-label="Zonen">
        {karte.zonen.map((zz) => (
          <li key={zz.id}>
            <button role="radio" aria-checked={zz.id === aktiv} className={`zonen-knopf ${zz.id === aktiv ? 'gewaehlt' : ''}`} onClick={() => setAktiv(zz.id)}>
              <span className="farbprobe" style={{ background: ZONEN_FARBE[zz.art] }} />
              {zz.name}{' '}
              <span className="hinweis">
                ({ZONEN_ARTEN.find(([a]) => a === zz.art)?.[1]}, {zz.felder.length} Felder)
              </span>
            </button>
          </li>
        ))}
      </ul>
      {z && (
        <div className="raster-2">
          <label>
            Name
            <input
              value={z.name}
              onChange={(e) => aendern((k) => ({ ...k, zonen: k.zonen.map((x) => (x.id === z.id ? { ...x, name: e.target.value } : x)) }))}
            />
          </label>
          <label>
            Art
            <select
              value={z.art}
              onChange={(e) => aendern((k) => ({ ...k, zonen: k.zonen.map((x) => (x.id === z.id ? { ...x, art: e.target.value as Zone['art'] } : x)) }))}
            >
              {ZONEN_ARTEN.map(([a, n]) => (
                <option key={a} value={a}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <button
            className="leise"
            onClick={() => {
              aendern((k) => ({ ...k, zonen: k.zonen.filter((x) => x.id !== z.id) }))
              setAktiv(null)
            }}
          >
            Zone löschen
          </button>
        </div>
      )}
      <form
        className="zeile"
        onSubmit={(e) => {
          e.preventDefault()
          if (!name.trim()) return
          const id = idAusName(
            name,
            karte.zonen.map((z) => z.id),
          )
          aendern((k) => ({ ...k, zonen: [...k.zonen, { id, name: name.trim(), art, felder: [] }] }))
          setAktiv(id)
          setName('')
        }}
      >
        <input placeholder="Neue Zone" value={name} onChange={(e) => setName(e.target.value)} aria-label="Name der neuen Zone" />
        <select value={art} onChange={(e) => setArt(e.target.value as Zone['art'])} aria-label="Art der neuen Zone">
          {ZONEN_ARTEN.map(([a, n]) => (
            <option key={a} value={a}>
              {n}
            </option>
          ))}
        </select>
        <button type="submit">Anlegen</button>
      </form>
      {karte.zonen.some((z) => z.felder.length === 0) && <p className="warn">Zonen ohne Felder lassen sich nicht speichern.</p>}
    </div>
  )
}

function NeueKarte({ ids, onAnlegen }: { ids: string[]; onAnlegen: (k: Karte) => void }) {
  const [offen, setOffen] = useState(false)
  const [name, setName] = useState('')
  const [breite, setBreite] = useState(20)
  const [hoehe, setHoehe] = useState(15)
  const [grund, setGrund] = useState('ebene')
  if (!offen) return <button onClick={() => setOffen(true)}>Neue Karte …</button>
  const id = idAusName(name || 'neue karte', ids)
  return (
    <form
      className="aktionen"
      onSubmit={(e) => {
        e.preventDefault()
        onAnlegen(leereKarte(id, name.trim() || 'Neue Karte', Math.max(1, Math.min(80, breite)), Math.max(1, Math.min(80, hoehe)), grund))
        setOffen(false)
      }}
    >
      <label>
        Name
        <input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      </label>
      <p className="hinweis">
        ID: <code>{id}</code> (Dateiname, später nicht änderbar)
      </p>
      <div className="raster-2">
        <label>
          Breite (Felder)
          <input type="number" min={1} max={80} value={breite} onChange={(e) => setBreite(Number(e.target.value))} />
        </label>
        <label>
          Höhe (Felder)
          <input type="number" min={1} max={80} value={hoehe} onChange={(e) => setHoehe(Number(e.target.value))} />
        </label>
      </div>
      <label>
        Grundgelände
        <select value={grund} onChange={(e) => setGrund(e.target.value)}>
          {[...content.gelaende.values()].map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
      </label>
      <div className="knopf-reihe">
        <button className="primaer" type="submit">
          Anlegen
        </button>
        <button type="button" className="leise" onClick={() => setOffen(false)}>
          Abbrechen
        </button>
      </div>
    </form>
  )
}

function GroesseAendern({ onAnwenden }: { onAnwenden: (r: Raender, fuell: string) => void }) {
  const [r, setR] = useState<Raender>({ oben: 0, unten: 0, links: 0, rechts: 0 })
  const [fuell, setFuell] = useState('abgrund')
  const feld = (k: keyof Raender, label: string) => (
    <label>
      {label}
      <input type="number" min={-40} max={40} value={r[k]} onChange={(e) => setR({ ...r, [k]: Number(e.target.value) || 0 })} />
    </label>
  )
  return (
    <details className="panel klappe">
      <summary>Größe ändern</summary>
      <div className="aktionen">
        <p className="hinweis">
          Positiv = Reihen/Spalten anfügen, negativ = abschneiden. Zonen, Objekte und die Gegner der Begegnungen auf dieser Karte wandern mit.
        </p>
        <div className="raster-2">
          {feld('oben', 'Oben')}
          {feld('unten', 'Unten')}
          {feld('links', 'Links')}
          {feld('rechts', 'Rechts')}
        </div>
        <label>
          Neue Felder
          <select value={fuell} onChange={(e) => setFuell(e.target.value)}>
            {[...content.gelaende.values()].map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </label>
        <button
          disabled={!r.oben && !r.unten && !r.links && !r.rechts}
          onClick={() => {
            onAnwenden(r, fuell)
            setR({ oben: 0, unten: 0, links: 0, rechts: 0 })
          }}
        >
          Anwenden
        </button>
      </div>
    </details>
  )
}

function VorlageRegler({
  a,
  setzen,
  einpassen,
}: {
  a: NonNullable<Karte['vorlageAusrichtung']>
  setzen: (a: NonNullable<Karte['vorlageAusrichtung']>) => void
  einpassen: () => void
}) {
  const zahl = (k: 'x' | 'y' | 'breite', label: string, schritt: number) => (
    <label>
      {label}
      <input
        type="number"
        step={schritt}
        value={Math.round(a[k] * 100) / 100}
        onChange={(e) => setzen({ ...a, [k]: k === 'breite' ? Math.max(0.5, Number(e.target.value)) : Number(e.target.value) })}
      />
    </label>
  )
  return (
    <div className="aktionen">
      <div className="raster-2">
        {zahl('x', 'Versatz x (Felder)', 0.25)}
        {zahl('y', 'Versatz y (Felder)', 0.25)}
        {zahl('breite', 'Breite (Felder)', 0.25)}
        <label>
          Deckkraft
          <input type="range" min={0} max={1} step={0.05} value={a.deckkraft} onChange={(e) => setzen({ ...a, deckkraft: Number(e.target.value) })} />
        </label>
      </div>
      <button onClick={einpassen}>Auf Kartenbreite einpassen</button>
    </div>
  )
}

function KarteLoeschen({ id, onGeloescht, setMeldung }: { id: string; onGeloescht: () => void; setMeldung: (m: { text: string }) => void }) {
  const [sicher, setSicher] = useState(false)
  if (!sicher)
    return (
      <button className="leise" onClick={() => setSicher(true)}>
        Karte löschen …
      </button>
    )
  return (
    <div className="knopf-reihe">
      <span className="warn">Karte „{id}“ löschen? (Nicht rückgängig zu machen – vorher ggf. unter „Austausch“ exportieren.)</span>
      <button
        onClick={async () => {
          try {
            await api.karteLoeschen(id)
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

/** Gemaltes Kartenbild (E-105): liegt im Spiel unter dem Raster; die Geländefarben werden darüber abgeschwächt. */
function KartenBild({
  karte,
  bilder,
  neu,
  aendern,
  setMeldung,
}: {
  karte: Karte
  bilder: Record<string, number>
  neu: boolean
  aendern: (f: (k: Karte) => Karte) => void
  setMeldung: (t: string | null) => void
}) {
  const schluessel = `karte_${karte.id}`
  const da = !!bilder[schluessel]
  return (
    <details className="panel klappe" open={!!karte.bild || undefined}>
      <summary>Kartenbild{karte.bild && da ? ' (an)' : ''}</summary>
      <p className="hinweis">
        Ein gemaltes Bild der Karte (PNG, JPEG, WebP), z. B. aus einem Kartenprogramm. Es wird auf {breiteVon(karte)} × {hoeheVon(karte)} Felder gestreckt, am
        besten hat es dasselbe Seitenverhältnis. Alle sehen es im Spiel; die Felder und ihre Regeln bleiben die aus dem Raster.
      </p>
      {neu ? (
        <p className="hinweis">Erst speichern, dann ein Bild hochladen.</p>
      ) : (
        <div className="zeile">
          <label className="knopf-datei">
            {da ? 'Bild ersetzen' : 'Bild hochladen'}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={async (ev) => {
                const datei = ev.target.files?.[0]
                ev.target.value = ''
                if (!datei) return
                try {
                  await api.bildHochladen(schluessel, datei)
                  if (!karte.bild) aendern((k) => ({ ...k, bild: { gelaende: 0.25 } }))
                  setMeldung(null)
                } catch (err) {
                  setMeldung((err as Error).message)
                }
              }}
            />
          </label>
          {da && (
            <button
              className="leise"
              onClick={() =>
                api
                  .bildLoeschen(schluessel)
                  .then(() =>
                    aendern((k) => {
                      const { bild: _b, ...rest } = k
                      return rest as Karte
                    }),
                  )
                  .catch((err: Error) => setMeldung(err.message))
              }
            >
              Entfernen
            </button>
          )}
        </div>
      )}
      {karte.bild && (
        <label>
          Geländefarben darüber: {Math.round((karte.bild.gelaende ?? 0.25) * 100)} %
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={karte.bild.gelaende ?? 0.25}
            onChange={(e) => aendern((k) => ({ ...k, bild: { gelaende: Number(e.target.value) } }))}
          />
        </label>
      )}
      {karte.bild && !da && <p className="warn">Das Bild fehlt in daten/bilder/ – neu hochladen.</p>}
    </details>
  )
}
