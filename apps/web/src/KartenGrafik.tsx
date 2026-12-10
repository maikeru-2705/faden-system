/** Gemeinsame SVG-Bausteine für Spielkarte und Werkstatt: Muster, Gelände, Raster. */
import { memo } from 'react'
import { terrainAt, type Karte } from '@faden/content'
import { content, GELAENDE_STIL } from './inhalt.ts'

/** Pixel pro Feld. */
export const Z = 40

export function MusterDefs() {
  return (
    <defs>
      <pattern id="schraffur" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <line x1="0" y1="0" x2="0" y2="8" stroke="var(--t-schraffur)" strokeWidth="3" />
      </pattern>
      <pattern id="punkte" width="8" height="8" patternUnits="userSpaceOnUse">
        <circle cx="4" cy="4" r="1.3" fill="var(--t-schraffur)" />
      </pattern>
    </defs>
  )
}

/** Ein Feld mit Farbe und Muster seines Geländes. */
function Feld({ x, y, gelaende, onFeld }: { x: number; y: number; gelaende: string; onFeld?: (x: number, y: number) => void }) {
  const g = content.gelaende.get(gelaende)
  const stil = GELAENDE_STIL[g?.id ?? 'ebene'] ?? GELAENDE_STIL.ebene!
  const schwer = g && (g.kosten.infanterie ?? 0) >= 2
  const deckung = g && g.bonus.ausweichen > 0
  return (
    <g onClick={onFeld ? () => onFeld(x, y) : undefined}>
      <rect x={x * Z} y={y * Z} width={Z} height={Z} fill={stil.fill} className={onFeld ? 'feld' : undefined}>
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
}
const FeldMemo = memo(Feld)

/** Bild-Adresse des Kartenbilds (E-105), wenn hochgeladen und eingeschaltet. */
export const kartenBildUrl = (karte: Karte, bilder: Record<string, number>) =>
  karte.bild && bilder[`karte_${karte.id}`] ? `/api/bilder/karte_${karte.id}?v=${bilder[`karte_${karte.id}`]}` : null

/**
 * Alle Felder einer Karte. Ein Feld zeichnet nur neu, wenn sich sein Gelände ändert (wichtig beim Malen);
 * the whole layer is skipped when map, handler and image are unchanged (pass a stable `onFeld`).
 */
export const GelaendeFelder = memo(function GelaendeFelder({
  karte,
  onFeld,
  bild,
}: {
  karte: Karte
  onFeld?: (x: number, y: number) => void
  bild?: string | null
}) {
  const breite = karte.zeilen[0]!.length
  const felder = karte.zeilen.map((zeile, y) =>
    [...zeile].map((_, x) => <FeldMemo key={`${x},${y}`} x={x} y={y} gelaende={terrainAt(content, karte, x, y)?.id ?? 'ebene'} onFeld={onFeld} />),
  )
  if (!bild) return <>{felder}</>
  return (
    <>
      <image href={bild} x={0} y={0} width={breite * Z} height={karte.zeilen.length * Z} preserveAspectRatio="none" pointerEvents="none" />
      <g opacity={karte.bild?.gelaende ?? 0.25}>{felder}</g>
    </>
  )
})

export const Raster = memo(function Raster({ breite, hoehe }: { breite: number; hoehe: number }) {
  return (
    <g className="raster" pointerEvents="none">
      {Array.from({ length: breite + 1 }, (_, i) => (
        <line key={`v${i}`} x1={i * Z} x2={i * Z} y1={0} y2={hoehe * Z} />
      ))}
      {Array.from({ length: hoehe + 1 }, (_, i) => (
        <line key={`h${i}`} y1={i * Z} y2={i * Z} x1={0} x2={breite * Z} />
      ))}
    </g>
  )
})
