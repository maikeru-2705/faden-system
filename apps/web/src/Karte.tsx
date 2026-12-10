/**
 * Die Kachelkarte als SVG (E-63, UI-Überarbeitung E-89/E-90): Gelände, Objekte, Bereiche, Einheiten.
 * Zoomen/Verschieben, Hinweiskarte beim Überfahren, gleitende Marken, Porträts, Werkzeugleiste,
 * Platz für das Befehlsmenü neben einer Einheit.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { terrainAt } from '@faden/content'
import { verdeckteFelder, ZUSTAND_NAME, ZUSTAND_TEXT, type EinheitState, type Spielstand, type ZustandArt } from '@faden/game'
import { erstarrungWirkung } from './erklaerungen.ts'
import { content, GELAENDE_STIL } from './inhalt.ts'
import { GelaendeFelder, kartenBildUrl, MusterDefs, Raster, Z } from './KartenGrafik.tsx'
import { useKartenAnsicht } from './kartenAnsicht.ts'
import { useStableCallback } from './hooks/useStableCallback.ts'
import { Symbol } from './Symbol.tsx'

export interface Bereiche {
  bewegung: Set<string>
  angriff: Set<string>
  /** Stabreichweite von allen erreichbaren Feldern (grün). */
  heilung?: Set<string>
  bedrohung: Set<string>
  ziele: Set<string>
  /** Erkundung (E-134): Zielfelder gelten, werden aber nicht eingefärbt; nur das Feld unter der Maus zeigt, ob es geht. */
  ohneFarbe?: boolean
}

interface Props {
  stand: Spielstand
  auswahl: string | null
  bereiche: Bereiche
  steuerbar: (e: EinheitState) => boolean
  onFeld: (x: number, y: number) => void
  onEinheit: (id: string) => void
  bilder: Record<string, number>
  bedrohungZeigen: boolean
  setBedrohungZeigen: (v: boolean) => void
  /** Eigene Einheiten als Schnellwahl oben links. */
  eigene: EinheitState[]
  /** Befehlsmenü oder Vorhersage neben einem Feld (E-90). */
  menue?: { x: number; y: number; inhalt: ReactNode } | null
  leerText: string
  /** Gambit-Vorschau: betroffene Felder (E-96). */
  vorschau?: string[] | null
  /** Kurz eingeblendete Treffer (Blitz + Zahl) je Einheit (E-90). */
  treffer?: Record<string, { text: string; krit: boolean; n: number }>
  /** SL sieht verdeckte Bereiche schraffiert und alles darauf; Spieler sehen dort nichts (E-132). */
  istSl?: boolean
  /** Liegt über der ganzen Karte und sperrt sie (Sieg/Niederlage, E-138). */
  ueberlagerung?: ReactNode
}

/** Wie lange eine besiegte Einheit auf der Karte vergeht (E-139), in ms. */
export const VERGEHEN_MS = 1300

/**
 * Besiegte vergehen (E-139), wie in Fire Emblem: Wer eben noch auf der Karte stand und jetzt vom Feld ist
 * (gefallen, zurückgezogen), bleibt kurz als Geist stehen, leuchtet auf und wird durchsichtig.
 * Nicht beim Kartenwechsel oder Ende der Begegnung (dann sind die Einheiten ganz weg).
 */
function useVergehende(stand: Spielstand, sichtbar: EinheitState[]) {
  const vorher = useRef({ karte: stand.karte, einheiten: new Map(sichtbar.map((e) => [e.id, e])) })
  // The visible units of the latest render; read when the state changes (not a reason to re-run by itself)
  const aktuell = useRef(sichtbar)
  aktuell.current = sichtbar
  const [geister, setGeister] = useState<EinheitState[]>([])
  const timer = useRef(new Set<ReturnType<typeof setTimeout>>())
  useEffect(() => {
    const alt = vorher.current
    vorher.current = { karte: stand.karte, einheiten: new Map(aktuell.current.map((e) => [e.id, e])) }
    if (alt.karte !== stand.karte) return
    const weg = [...alt.einheiten.values()].filter((e) => stand.einheiten[e.id] && !stand.einheiten[e.id]!.aktiv)
    if (!weg.length) return
    const ids = new Set(weg.map((e) => e.id))
    setGeister((g) => [...g.filter((x) => !ids.has(x.id)), ...weg.map((e) => ({ ...e, hp: 0 }))])
    const t = setTimeout(() => {
      timer.current.delete(t)
      setGeister((g) => g.filter((x) => !ids.has(x.id)))
    }, VERGEHEN_MS)
    timer.current.add(t)
  }, [stand.karte, stand.einheiten])
  useEffect(() => {
    const laufend = timer.current
    return () => laufend.forEach(clearTimeout)
  }, [])
  return geister
}

export const bildSchluessel = (e: EinheitState) => (e.quelle.kind === 'figur' ? `figur_${e.quelle.id}` : `gegner_${e.quelle.vorlage}`)

export function Karte(p: Props) {
  const karte = p.stand.karte ? content.karten.get(p.stand.karte) : undefined
  if (!karte) {
    return (
      <div className="karte-leer">
        <p>{p.leerText}</p>
      </div>
    )
  }
  return <KartenFlaeche {...p} karte={karte} />
}

function KartenFlaeche({
  stand,
  auswahl,
  bereiche,
  steuerbar,
  onFeld,
  onEinheit,
  bilder,
  bedrohungZeigen,
  setBedrohungZeigen,
  eigene,
  menue,
  treffer,
  vorschau,
  karte,
  istSl,
  ueberlagerung,
}: Props & { karte: NonNullable<ReturnType<typeof content.karten.get>> }) {
  const breite = karte.zeilen[0]!.length
  const hoehe = karte.zeilen.length
  const ansicht = useKartenAnsicht(breite * Z, hoehe * Z, { minBreite: 6 * Z })
  const rahmen = useRef<HTMLDivElement>(null)
  const [hover, setHover] = useState<{ x: number; y: number; px: number; py: number } | null>(null)
  const [menuePos, setMenuePos] = useState<{ top: number; rechts: boolean } | null>(null)
  // Erkundung (E-132): verdeckte Felder; Spieler sehen dort keine Einheiten
  const verdeckt = useMemo(() => verdeckteFelder(content, stand), [stand])
  // Tiles keep their memo only with a handler that does not change on every render of the game screen
  const onFeldStabil = useStableCallback(onFeld)
  const einheiten = Object.values(stand.einheiten).filter((e) => e.aktiv && (istSl || !verdeckt.has(`${e.x},${e.y}`)))
  const zielZonen = karte.zonen.filter((z) => z.art === 'ziel')

  // Befehlsmenü auf der Seite der Karte, die der Einheit gegenüberliegt (verdeckt keine Nachbarfelder), auf ihrer Höhe
  useLayoutEffect(() => {
    if (!menue || !ansicht.svgRef.current || !rahmen.current) return setMenuePos(null)
    const m = ansicht.svgRef.current.getScreenCTM()
    const r = rahmen.current.getBoundingClientRect()
    if (!m) return
    const pt = ansicht.svgRef.current.createSVGPoint()
    pt.x = (menue.x + 0.5) * Z
    pt.y = menue.y * Z
    const p = pt.matrixTransform(m)
    setMenuePos({ top: Math.max(60, Math.min(r.height - 260, p.y - r.top - 20)), rechts: p.x - r.left < r.width / 2 })
  }, [menue, ansicht.viewBox, ansicht.svgRef])

  const hoverEinheit = hover ? einheiten.find((e) => e.x === hover.x && e.y === hover.y) : undefined
  const geister = useVergehende(stand, einheiten)
  const hoverGelaende = hover ? terrainAt(content, karte, hover.x, hover.y) : undefined

  return (
    <div className="karte-rahmen" ref={rahmen}>
      <svg
        ref={ansicht.svgRef}
        className="karte"
        viewBox={ansicht.viewBox}
        role="img"
        aria-label={`Karte ${karte.name}, ${breite} mal ${hoehe} Felder`}
        {...ansicht.handler}
        onPointerMove={(e) => {
          ansicht.handler.onPointerMove(e)
          if (e.pointerType === 'touch') return
          const pt = ansicht.svgPunkt(e.clientX, e.clientY)
          const x = Math.floor(pt.x / Z)
          const y = Math.floor(pt.y / Z)
          const r = rahmen.current!.getBoundingClientRect()
          const drauf = x >= 0 && y >= 0 && x < breite && y < hoehe
          // Only a new tile is news: re-rendering the map on every pixel of mouse movement made it sluggish
          setHover((alt) => (!drauf ? null : alt && alt.x === x && alt.y === y ? alt : { x, y, px: e.clientX - r.left, py: e.clientY - r.top }))
        }}
        onPointerLeave={() => setHover(null)}
      >
        <MusterDefs />
        <GelaendeFelder karte={karte} onFeld={onFeldStabil} bild={kartenBildUrl(karte, bilder)} />
        <Raster breite={breite} hoehe={hoehe} />

        {istSl &&
          [...verdeckt].map((k) => {
            const [x, y] = k.split(',').map(Number) as [number, number]
            return <rect key={`n${k}`} className="nebel-sl" x={x * Z} y={y * Z} width={Z} height={Z} pointerEvents="none" />
          })}

        {zielZonen.flatMap((z) =>
          z.felder.map(([x, y]) => (
            <rect key={`z${z.id}${x},${y}`} className="zone-ziel" x={x * Z + 2} y={y * Z + 2} width={Z - 4} height={Z - 4} pointerEvents="none" />
          )),
        )}

        {/* Kristallwolken (E-98) */}
        {(stand.wolken ?? []).flatMap((w) =>
          w.felder.map((k) => {
            const [x, y] = k.split(',').map(Number) as [number, number]
            return (
              <rect key={`w${w.id}${k}`} className="wolke" x={x * Z} y={y * Z} width={Z} height={Z} pointerEvents="none">
                <title>{`Kristallwolke (${w.quelle}) bis Ende Runde ${w.bisRunde}: Erstarrung beim Betreten und zu Phasenbeginn, Treffer −10`}</title>
              </rect>
            )
          }),
        )}

        {/* Angekündigte Seiten (E-124): leuchten für alle bis zur Ausführung */}
        {(stand.ankuendigungen ?? []).flatMap((a) =>
          a.felder.map((k) => {
            const [x, y] = k.split(',').map(Number) as [number, number]
            return (
              <rect key={`a${a.id}${k}`} className="angekuendigt" x={x * Z + 1} y={y * Z + 1} width={Z - 2} height={Z - 2} pointerEvents="none">
                <title>{`Angekündigt: ${content.faehigkeiten.get(a.faehigkeit)?.name ?? a.faehigkeit} (${stand.einheiten[a.von]?.name ?? ''}) – trifft in der nächsten Gegnerphase`}</title>
              </rect>
            )
          }),
        )}

        {/* Türen, Truhen, Hebel (E-86) */}
        {karte.objekte
          .filter((o) => ['tuer', 'truhe', 'hebel'].includes(o.art))
          .map((o) => {
            const offen = stand.geoeffnet.includes(`${o.feld[0]},${o.feld[1]}`)
            const x = o.feld[0] * Z
            const y = o.feld[1] * Z
            const zu = o.art === 'tuer' ? o.geschlossen && !offen : !offen
            return (
              <g key={`o${o.feld}`} className={`objekt ${o.art} ${zu ? 'zu' : 'offen'}`} pointerEvents="none">
                {o.art === 'tuer' &&
                  (zu ? <rect x={x + 3} y={y + Z / 2 - 6} width={Z - 6} height={12} rx={2} /> : <rect x={x + 3} y={y + 3} width={6} height={Z - 6} rx={2} />)}
                {o.art === 'truhe' && <rect x={x + 9} y={y + 13} width={Z - 18} height={Z - 22} rx={3} />}
                {o.art === 'hebel' && <line x1={x + Z / 2} y1={y + Z - 8} x2={zu ? x + 10 : x + Z - 10} y2={y + 9} />}
                {o.verschlossen && zu && <circle cx={x + Z - 8} cy={y + 8} r={4} className="schloss-punkt" />}
              </g>
            )
          })}

        {[...bereiche.bedrohung].map((k) => overlay(k, 'bereich-bedrohung', onFeld))}
        {[...(bereiche.heilung ?? [])].filter((k) => !bereiche.bewegung.has(k) && !bereiche.angriff.has(k)).map((k) => overlay(k, 'bereich-heilung', onFeld))}
        {[...bereiche.angriff].filter((k) => !bereiche.bewegung.has(k)).map((k) => overlay(k, 'bereich-angriff', onFeld))}
        {!bereiche.ohneFarbe && [...bereiche.bewegung].map((k) => overlay(k, 'bereich-bewegung', onFeld))}
        {[...bereiche.ziele].map((k) => overlay(k, 'bereich-ziel', onFeld))}
        {(vorschau ?? []).map((k) => overlay(k, 'bereich-gambit', onFeld))}

        {geister.map((e) => (
          <Marke
            key={`geist-${e.id}`}
            e={e}
            gewaehlt={false}
            steuerbar={false}
            vergeht
            bild={bilder[bildSchluessel(e)]}
            treffer={treffer?.[e.id]}
            onClick={() => {}}
          />
        ))}
        {einheiten.map((e) => (
          <Marke
            key={e.id}
            e={e}
            gewaehlt={e.id === auswahl}
            steuerbar={steuerbar(e)}
            bild={bilder[bildSchluessel(e)]}
            treffer={treffer?.[e.id]}
            onClick={() => onEinheit(e.id)}
          />
        ))}
        {hover && (
          <rect
            className={`karte-zeiger ${bereiche.ohneFarbe ? (bereiche.bewegung.has(`${hover.x},${hover.y}`) ? 'ziel' : 'gesperrt') : ''}`}
            x={hover.x * Z}
            y={hover.y * Z}
            width={Z}
            height={Z}
            pointerEvents="none"
          />
        )}
      </svg>

      {/* Werkzeugleiste und Schnellwahl auf der Karte */}
      <div className="karte-werkzeuge" role="toolbar" aria-label="Kartenansicht">
        <button className="symbol" onClick={ansicht.zoomRein} aria-label="Hineinzoomen" title="Hineinzoomen (Mausrad)">
          <Symbol name="plus" />
        </button>
        <button className="symbol" onClick={ansicht.zoomRaus} aria-label="Herauszoomen" title="Herauszoomen (Mausrad)">
          <Symbol name="minus" />
        </button>
        <button className="symbol" onClick={ansicht.einpassen} aria-label="Ganze Karte zeigen" title="Ganze Karte zeigen" disabled={!ansicht.gezoomt}>
          <Symbol name="einpassen" />
        </button>
        <button
          className={`symbol ${bedrohungZeigen ? 'aktiv' : ''}`}
          aria-pressed={bedrohungZeigen}
          onClick={() => setBedrohungZeigen(!bedrohungZeigen)}
          aria-label="Bedrohung der Gegner zeigen"
          title="Bedrohung zeigen: wohin die Gegner kommen"
        >
          <Symbol name="auge" />
        </button>
      </div>
      {eigene.length > 0 && (
        <div className="karte-eigene" aria-label="Eigene Einheiten">
          {eigene.map((e) => (
            <button
              key={e.id}
              className={`chip-einheit ${e.id === auswahl ? 'gewaehlt' : ''} ${e.hatGehandelt ? 'fertig' : ''}`}
              onClick={() => onEinheit(e.id)}
            >
              <span className="chip-name">{e.name}</span>
              <span className="chip-hp">
                <span style={{ width: `${Math.max(0, (e.hp / e.maxHp) * 100)}%` }} />
              </span>
            </button>
          ))}
        </div>
      )}
      {hover && !menue && (
        <div className="karte-hinweis" style={{ left: hover.px + 14, top: hover.py + 14 }} role="tooltip">
          {hoverEinheit && (
            <div className={`hinweis-einheit ${hoverEinheit.seite}`}>
              <strong>{hoverEinheit.name}</strong> {hoverEinheit.hp}/{hoverEinheit.maxHp} HP
              {hoverEinheit.erstarrung > 0 && ` · Erstarrung ${hoverEinheit.erstarrung} (${erstarrungWirkung(hoverEinheit.erstarrung)})`}
              {hoverEinheit.amBoden && ' · am Boden'}
              {hoverEinheit.barriere &&
                ` · Kreise ${hoverEinheit.barriere.kreise}${hoverEinheit.barriere.versiegelt ? ' (versiegelt)' : ` · äußerer ${hoverEinheit.barriere.punkte}/${hoverEinheit.barriere.max}`}`}
              {(hoverEinheit.zustaende ?? []).map((z) => (
                <div key={z.art} className={`hinweis-zustand z-${z.art}`}>
                  {ZUSTAND_NAME[z.art]}: {ZUSTAND_TEXT[z.art]}
                  {z.bis ? ` (bis Ende ${z.bis.phase === 'spieler' ? 'Spieler' : 'Gegner'}phase R${z.bis.runde})` : ''}
                </div>
              ))}
              {(hoverEinheit.rest ?? 0) > 0 && hoverEinheit.hatGehandelt && <div className="hinweis">kann noch {hoverEinheit.rest} Felder ziehen</div>}
            </div>
          )}
          <div className="hinweis-gelaende">
            <span className="farbprobe" style={{ background: GELAENDE_STIL[hoverGelaende?.id ?? 'ebene']?.fill }} />
            {hoverGelaende?.name ?? '?'}{' '}
            <span className="hinweis">
              [{hover.x}, {hover.y}]
            </span>
            {istSl && verdeckt.has(`${hover.x},${hover.y}`) && <span className="hinweis"> · verdeckt</span>}
            {stand.wolken?.some((w) => w.felder.includes(`${hover.x},${hover.y}`)) && <span className="hinweis-zustand"> · Kristallwolke</span>}
          </div>
          {hoverGelaende && (hoverGelaende.bonus.ausweichen || hoverGelaende.bonus.def || hoverGelaende.bonus.res) ? (
            <div className="hinweis">
              {[
                hoverGelaende.bonus.ausweichen ? `Ausweichen ${plus(hoverGelaende.bonus.ausweichen)}` : '',
                hoverGelaende.bonus.def ? `Def ${plus(hoverGelaende.bonus.def)}` : '',
                hoverGelaende.bonus.res ? `Res ${plus(hoverGelaende.bonus.res)}` : '',
              ]
                .filter(Boolean)
                .join(' · ')}
            </div>
          ) : null}
        </div>
      )}
      {menue && menuePos && (
        <div className={`karte-menue ${menuePos.rechts ? 'rechts' : 'links'}`} style={{ top: menuePos.top }}>
          {menue.inhalt}
        </div>
      )}
      {ueberlagerung}
    </div>
  )
}

const plus = (n: number) => (n > 0 ? `+${n}` : `${n}`)
const ZUSTAND_KUERZEL: Record<ZustandArt, string> = { festgesetzt: 'F', handlungsunfaehig: 'H', beschwert: 'B', markiert: '!', gestaerkt: '+' }

function overlay(k: string, klasse: string, onFeld: (x: number, y: number) => void) {
  const [x, y] = k.split(',').map(Number) as [number, number]
  return <rect key={`${klasse}${k}`} className={klasse} x={x * Z} y={y * Z} width={Z} height={Z} onClick={() => onFeld(x, y)} />
}

/** Marke einer Einheit; gleitet beim Bewegen (CSS-Übergang auf transform). */
function Marke({
  e,
  gewaehlt,
  steuerbar,
  bild,
  treffer,
  onClick,
  vergeht = false,
}: {
  e: EinheitState
  gewaehlt: boolean
  steuerbar: boolean
  bild?: number
  treffer?: { text: string; krit: boolean; n: number }
  onClick: () => void
  vergeht?: boolean
}) {
  const anteil = Math.max(0, Math.min(1, e.hp / e.maxHp))
  const klasse = [
    'marke',
    e.seite,
    e.hatGehandelt ? 'fertig' : '',
    e.amBoden ? 'am-boden' : '',
    gewaehlt ? 'gewaehlt' : '',
    steuerbar ? 'steuerbar' : '',
    vergeht ? 'vergeht' : '',
  ].join(' ')
  const c = Z / 2
  const clipId = `clip-${vergeht ? 'g' : ''}${e.id.replace(/[^a-z0-9]/gi, '')}`
  return (
    <g
      className={klasse}
      data-id={e.id}
      style={{ transform: `translate(${e.x * Z}px, ${e.y * Z}px)` }}
      onClick={(ev) => (ev.stopPropagation(), onClick())}
      // Reachable with Tab and usable with Enter/Space, like the buttons around the map
      tabIndex={vergeht ? undefined : 0}
      onKeyDown={(ev) => {
        if (vergeht || (ev.key !== 'Enter' && ev.key !== ' ')) return
        ev.preventDefault()
        ev.stopPropagation()
        onClick()
      }}
      role={vergeht ? undefined : 'button'}
      aria-hidden={vergeht || undefined}
      aria-label={vergeht ? undefined : `${e.name}, ${e.hp} von ${e.maxHp} HP`}
    >
      <title>{`${e.name} – ${e.hp}/${e.maxHp} HP${e.erstarrung ? ` · Erstarrung ${e.erstarrung}` : ''}`}</title>
      <circle cx={c} cy={c - 2} r={15} className="marke-kreis" />
      {bild ? (
        <>
          <clipPath id={clipId}>
            <circle cx={c} cy={c - 2} r={13} />
          </clipPath>
          <image
            href={`/api/bilder/${bildSchluessel(e)}?v=${bild}`}
            x={c - 13}
            y={c - 15}
            width={26}
            height={30}
            preserveAspectRatio="xMidYMin slice"
            clipPath={`url(#${clipId})`}
          />
        </>
      ) : (
        <text x={c} y={c + 2} className="marke-text">
          {e.kuerzel}
        </text>
      )}
      <rect x={5} y={Z - 7} width={Z - 10} height={4} className="hp-hinten" />
      <rect x={5} y={Z - 7} width={(Z - 10) * anteil} height={4} className="hp-vorn" />
      {Array.from({ length: e.erstarrung }, (_, i) => (
        <circle key={i} cx={6 + i * 6} cy={6} r={2.5} className="erstarrung-punkt" />
      ))}
      {e.traegt && (
        <g className="traegt-marke">
          <title>trägt jemanden</title>
          <circle cx={Z - 7} cy={Z - 14} r={6} />
          <text x={Z - 7} y={Z - 13}>
            +
          </text>
        </g>
      )}
      {treffer && (
        <g key={treffer.n} className={`treffer ${treffer.krit ? 'krit' : ''} ${treffer.text === 'Verfehlt' ? 'verfehlt' : ''}`} pointerEvents="none">
          <circle cx={c} cy={c - 2} r={16} className="treffer-blitz" />
          <text x={c} y={4} className="treffer-zahl">
            {treffer.text}
          </text>
        </g>
      )}
      {(e.zustaende ?? []).slice(0, 3).map((z, i) => (
        <g key={z.art} className={`zustand-marke z-${z.art}`} transform={`translate(${Z - 8 - i * 11}, 8)`}>
          <title>{ZUSTAND_NAME[z.art]}</title>
          <circle r={5.5} />
          <text y={0.5}>{ZUSTAND_KUERZEL[z.art]}</text>
        </g>
      ))}
      {e.amBoden?.kind === 'countdown' && (
        <text x={Z - 7} y={12} className="countdown">
          {e.amBoden.remaining}
        </text>
      )}
    </g>
  )
}
