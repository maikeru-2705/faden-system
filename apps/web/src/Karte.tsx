/** Die Kachelkarte als SVG (E-63): Gelände, Einheiten, Bereiche. */
import { terrainAt } from '@faden/content'
import type { EinheitState, Spielstand } from '@faden/game'
import { content, GELAENDE_STIL } from './inhalt.ts'

const Z = 40 // Pixel pro Feld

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
        <defs>
          <pattern id="schraffur" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="8" stroke="var(--t-schraffur)" strokeWidth="3" />
          </pattern>
          <pattern id="punkte" width="8" height="8" patternUnits="userSpaceOnUse">
            <circle cx="4" cy="4" r="1.3" fill="var(--t-schraffur)" />
          </pattern>
        </defs>

        {karte.zeilen.map((zeile, y) =>
          [...zeile].map((_, x) => {
            const g = terrainAt(content, karte, x, y)
            const stil = GELAENDE_STIL[g?.id ?? 'ebene'] ?? GELAENDE_STIL.ebene!
            const schwer = g && (g.kosten.infanterie ?? 0) >= 2
            const deckung = g && g.bonus.ausweichen > 0
            return (
              <g key={`${x},${y}`} onClick={() => onFeld(x, y)}>
                <rect x={x * Z} y={y * Z} width={Z} height={Z} fill={stil.fill} className="feld">
                  <title>{`${g?.name ?? '?'} [${x}, ${y}]${g && g.bonus.ausweichen ? ` · Ausweichen ${g.bonus.ausweichen > 0 ? '+' : ''}${g.bonus.ausweichen}` : ''}`}</title>
                </rect>
                {deckung && <rect x={x * Z} y={y * Z} width={Z} height={Z} fill="url(#schraffur)" pointerEvents="none" />}
                {schwer && !deckung && g?.id !== 'treppe' && <rect x={x * Z} y={y * Z} width={Z} height={Z} fill="url(#punkte)" pointerEvents="none" />}
                {g?.id === 'treppe' && (
                  <g pointerEvents="none" stroke="var(--t-schraffur)" strokeWidth="2">
                    {[0.25, 0.5, 0.75].map((f) => (
                      <line key={f} x1={x * Z + 6} x2={x * Z + Z - 6} y1={y * Z + f * Z} y2={y * Z + f * Z} />
                    ))}
                  </g>
                )}
              </g>
            )
          }),
        )}

        {/* Rasterlinien */}
        <g className="raster" pointerEvents="none">
          {Array.from({ length: breite + 1 }, (_, i) => (
            <line key={`v${i}`} x1={i * Z} x2={i * Z} y1={0} y2={hoehe * Z} />
          ))}
          {Array.from({ length: hoehe + 1 }, (_, i) => (
            <line key={`h${i}`} y1={i * Z} y2={i * Z} x1={0} x2={breite * Z} />
          ))}
        </g>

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
