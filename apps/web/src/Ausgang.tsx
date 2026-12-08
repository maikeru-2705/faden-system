/**
 * Einblendung „Sieg“ / „Niederlage“ über der Karte (E-138), wie in Fire Emblem: ein Band fährt über die Karte,
 * der Schriftzug baut sich auf. Solange sie steht, ist die Karte gesperrt. Nur die SL schließt sie: Klick auf die
 * Einblendung oder „Abschließen“ im SL-Reiter beendet die Begegnung.
 */
import type { Ausgang } from '@faden/game'

export function AusgangEinblendung({ ausgang, istSl, abschliessen }: { ausgang: Ausgang; istSl: boolean; abschliessen: () => void }) {
  const sieg = ausgang.art === 'sieg'
  const titel = sieg ? 'Sieg' : 'Niederlage'
  return (
    <div
      className={`ausgang ${sieg ? 'sieg' : 'niederlage'} ${istSl ? 'sl' : ''}`}
      role={istSl ? 'button' : 'status'}
      aria-label={istSl ? `${titel} – klicken, um die Begegnung abzuschließen` : titel}
      tabIndex={istSl ? 0 : undefined}
      onClick={istSl ? abschliessen : undefined}
      onKeyDown={istSl ? (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), abschliessen()) : undefined}
      // Klicks und Mausrad nicht an die Karte durchreichen
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      <div className="ausgang-band">
        <div className="ausgang-glanz" aria-hidden="true" />
        <h2 className="ausgang-titel" aria-hidden="true">
          {[...titel].map((b, i) => (
            <span key={i} style={{ animationDelay: `${420 + i * 70}ms` }}>
              {b}
            </span>
          ))}
        </h2>
        {ausgang.grund && <p className="ausgang-grund">{ausgang.grund}</p>}
      </div>
      <p className="ausgang-fuss">{istSl ? 'Klicken, um die Begegnung abzuschließen' : 'Die Spielleitung schließt die Begegnung ab.'}</p>
    </div>
  )
}
