/**
 * Einblendung „Sieg“ / „Niederlage“ über der Karte (E-138), wie in Fire Emblem: ein Band fährt über die Karte,
 * der Schriftzug baut sich auf. Solange sie steht, ist die Karte gesperrt. Nur die SL schließt sie: Klick auf die
 * Einblendung oder „Abschließen“ im SL-Reiter beendet die Begegnung.
 */
import type { Outcome } from '@faden/game'

export function OutcomeOverlay({ ausgang: outcome, istSl: isGm, abschliessen: finish }: { ausgang: Outcome; istSl: boolean; abschliessen: () => void }) {
  const victory = outcome.art === 'sieg'
  const trackTitle = victory ? 'Sieg' : 'Niederlage'
  return (
    <div
      className={`ausgang ${victory ? 'sieg' : 'niederlage'} ${isGm ? 'sl' : ''}`}
      role={isGm ? 'button' : 'status'}
      aria-label={isGm ? `${trackTitle} – klicken, um die Begegnung abzuschließen` : trackTitle}
      tabIndex={isGm ? 0 : undefined}
      onClick={isGm ? finish : undefined}
      onKeyDown={isGm ? (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), finish()) : undefined}
      // Klicks und Mausrad nicht an die Karte durchreichen
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      <div className="ausgang-band">
        <div className="ausgang-glanz" aria-hidden="true" />
        <h2 className="ausgang-titel" aria-hidden="true">
          {[...trackTitle].map((b, i) => (
            <span key={i} style={{ animationDelay: `${420 + i * 70}ms` }}>
              {b}
            </span>
          ))}
        </h2>
        {outcome.grund && <p className="ausgang-grund">{outcome.grund}</p>}
      </div>
      <p className="ausgang-fuss">{isGm ? 'Klicken, um die Begegnung abzuschließen' : 'Die Spielleitung schließt die Begegnung ab.'}</p>
    </div>
  )
}
