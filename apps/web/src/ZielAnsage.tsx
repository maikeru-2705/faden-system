/**
 * Zielansage zu Kampfbeginn (E-125): Sieg und Niederlage für alle,
 * sobald die Aufstellung vorbei ist. Wer sie schließt, schließt sie für alle; danach startet die Musik der Begegnung.
 */
import { useRef, useState } from 'react'
import { victoryState, type Command, type GameState } from '@faden/game'
import { contentFor } from './inhalt.ts'
import { useKeyLayer } from './hooks/useKeyLayer.ts'
import { useDialogFocus } from './hooks/useDialogFocus.ts'

const DEFEAT_DEFAULT = 'Alle eure Figuren fallen.'

export function TargetAnnouncement({ stand: gameState, befehl: command }: { stand: GameState; befehl: (b: Command) => Promise<string | null> }) {
  const c = contentFor(gameState)
  const enc = gameState.begegnung ? c.begegnungen.get(gameState.begegnung) : undefined
  const victory = victoryState(c, gameState)
  const [waiting, setWaiting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const close = async () => {
    if (waiting) return
    setWaiting(true)
    const f = await command({ typ: 'ziel_ansage_schliessen' })
    // Hat schon jemand anderes geschlossen, ist das kein Fehler
    if (f && !f.startsWith('Gerade gibt es keine')) setError(f)
    setWaiting(false)
  }

  const dialogRef = useRef<HTMLDivElement>(null)
  useDialogFocus(dialogRef, !!enc)
  useKeyLayer(
    (e) => {
      if (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Escape') return false
      void close()
      return true
    },
    { level: 'scene', active: !!enc },
  )

  if (!enc) return null
  const defeat = enc.niederlage.length ? enc.niederlage : [DEFEAT_DEFAULT]

  return (
    <div className="zielansage-hintergrund">
      <div className="zielansage" ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="zielansage-titel">
        <p className="zielansage-ort">{enc.ort}</p>
        <h2 id="zielansage-titel">{enc.name}</h2>
        <div className="zielansage-zeile sieg">
          <span className="zielansage-marke">Sieg</span>
          <ul>
            {!victory || victory.nurSl ? (
              <li>Die Spielleitung sagt das Ziel an.</li>
            ) : (
              victory.zeilen.map((z, i) => (
                <li key={i}>
                  {i > 0 && <span className="oder">oder </span>}
                  {z.text}
                </li>
              ))
            )}
          </ul>
        </div>
        <div className="zielansage-zeile niederlage">
          <span className="zielansage-marke">Niederlage</span>
          <ul>
            {defeat.map((n, i) => (
              <li key={i}>{n}</li>
            ))}
          </ul>
        </div>
        {error && <p className="warn">{error}</p>}
        <button className="primaer" autoFocus disabled={waiting} onClick={() => void close()}>
          Los!
        </button>
      </div>
    </div>
  )
}
