/** Die Kachelkarte als SVG (E-63): Gelände, Einheiten, Bereiche. */
import type { EinheitState, Spielstand } from '@faden/game'
import { content } from './inhalt.ts'
import { GelaendeFelder, MusterDefs, Raster, Z } from './KartenGrafik.tsx'

export interface Bereiche {
  bewegung: Set<string>
  angriff: Set<string>
  bedrohung: Set<string>
  ziele: Set<string>
}

interface Props {
  stand: Spielstand
  auswahl: string | null
  bereiche: Bereiche
  steuerbar: (e: EinheitState) => boolean
  onFeld: (x: number, y: number) => void
  onEinheit: (id: string) => void
}

export function Karte({ stand, auswahl, bereiche, steuerbar, onFeld, onEinheit }: Props) {
  const karte = stand.karte ? content.karten.get(stand.karte) : undefined
  if (!karte) {
    return (
      <div className="karte-leer">
        <p>Noch keine Begegnung. Die Spielleitung startet sie im Reiter „SL“.</p>
      </div>
    )
  }
  const breite = karte.zeilen[0]!.length
  const hoehe = karte.zeilen.length
  const einheiten = Object.values(stand.einheiten).filter((e) => e.aktiv)
  const zielZonen = karte.zonen.filter((z) => z.art === 'ziel')

  return (
    <div className="karte-rahmen">
      <svg
        className="karte"
        viewBox={`0 0 ${breite * Z} ${hoehe * Z}`}
        role="img"
        aria-label={`Karte ${karte.name}, ${breite} mal ${hoehe} Felder`}
      >
        <MusterDefs />
        <GelaendeFelder karte={karte} onFeld={onFeld} />
        <Raster breite={breite} hoehe={hoehe} />

        {/* Zielzonen */}
        {zielZonen.flatMap((z) =>
          z.felder.map(([x, y]) => <rect key={`z${z.id}${x},${y}`} className="zone-ziel" x={x * Z + 2} y={y * Z + 2} width={Z - 4} height={Z - 4} pointerEvents="none" />),
        )}

        {/* Bereiche */}
        {[...bereiche.bedrohung].map((k) => overlay(k, 'bereich-bedrohung', onFeld))}
        {[...bereiche.angriff].filter((k) => !bereiche.bewegung.has(k)).map((k) => overlay(k, 'bereich-angriff', onFeld))}
        {[...bereiche.bewegung].map((k) => overlay(k, 'bereich-bewegung', onFeld))}
        {[...bereiche.ziele].map((k) => overlay(k, 'bereich-ziel', onFeld))}

        {/* Einheiten */}
        {einheiten.map((e) => (
          <Marke key={e.id} e={e} gewaehlt={e.id === auswahl} steuerbar={steuerbar(e)} onClick={() => onEinheit(e.id)} />
        ))}
      </svg>
    </div>
  )
}

function overlay(k: string, klasse: string, onFeld: (x: number, y: number) => void) {
  const [x, y] = k.split(',').map(Number) as [number, number]
  return <rect key={`${klasse}${k}`} className={klasse} x={x * Z} y={y * Z} width={Z} height={Z} onClick={() => onFeld(x, y)} />
}

function Marke({ e, gewaehlt, steuerbar, onClick }: { e: EinheitState; gewaehlt: boolean; steuerbar: boolean; onClick: () => void }) {
  const cx = e.x * Z + Z / 2
  const cy = e.y * Z + Z / 2
  const anteil = Math.max(0, Math.min(1, e.hp / e.maxHp))
  const klasse = ['marke', e.seite, e.hatGehandelt ? 'fertig' : '', e.amBoden ? 'am-boden' : '', gewaehlt ? 'gewaehlt' : '', steuerbar ? 'steuerbar' : ''].join(' ')
  return (
    <g className={klasse} onClick={(ev) => (ev.stopPropagation(), onClick())} role="button" aria-label={`${e.name}, ${e.hp} von ${e.maxHp} HP`}>
      <title>{`${e.name} – ${e.hp}/${e.maxHp} HP${e.erstarrung ? ` · Erstarrung ${e.erstarrung}` : ''}`}</title>
      <circle cx={cx} cy={cy - 2} r={15} className="marke-kreis" />
      <text x={cx} y={cy + 2} className="marke-text">
        {e.kuerzel}
      </text>
      <rect x={e.x * Z + 5} y={e.y * Z + Z - 7} width={Z - 10} height={4} className="hp-hinten" />
      <rect x={e.x * Z + 5} y={e.y * Z + Z - 7} width={(Z - 10) * anteil} height={4} className="hp-vorn" />
      {Array.from({ length: e.erstarrung }, (_, i) => (
        <circle key={i} cx={e.x * Z + 6 + i * 6} cy={e.y * Z + 6} r={2.5} className="erstarrung-punkt" />
      ))}
      {e.amBoden?.kind === 'countdown' && (
        <text x={e.x * Z + Z - 7} y={e.y * Z + 12} className="countdown">
          {e.amBoden.remaining}
        </text>
      )}
    </g>
  )
}
