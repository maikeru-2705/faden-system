/**
 * "Victory" / "Defeat" overlay above the map (E-138), as in Fire Emblem: a band sweeps across the map,
 * the lettering builds up. While it is shown, the map is locked. Only the GM closes it: clicking the
 * overlay or "Abschließen" in the GM tab ends the encounter.
 */
import type { Outcome } from '@faden/game'

export function OutcomeOverlay({ outcome: outcome, isGm: isGm, finish: finish }: { outcome: Outcome; isGm: boolean; finish: () => void }) {
  const victory = outcome.kind === 'victory'
  const trackTitle = victory ? 'Sieg' : 'Niederlage'
  return (
    <div
      className={`outcome ${victory ? 'victory' : 'defeat'} ${isGm ? 'gm' : ''}`}
      role={isGm ? 'button' : 'status'}
      aria-label={isGm ? `${trackTitle} – klicken, um die Begegnung abzuschließen` : trackTitle}
      tabIndex={isGm ? 0 : undefined}
      onClick={isGm ? finish : undefined}
      onKeyDown={isGm ? (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), finish()) : undefined}
      // Do not pass clicks and mouse wheel through to the map
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      <div className="outcome-band">
        <div className="outcome-gleam" aria-hidden="true" />
        <h2 className="outcome-title" aria-hidden="true">
          {[...trackTitle].map((b, i) => (
            <span key={i} style={{ animationDelay: `${420 + i * 70}ms` }}>
              {b}
            </span>
          ))}
        </h2>
        {outcome.reason && <p className="outcome-reason">{outcome.reason}</p>}
      </div>
      <p className="outcome-footer">{isGm ? 'Klicken, um die Begegnung abzuschließen' : 'Die Spielleitung schließt die Begegnung ab.'}</p>
    </div>
  )
}
