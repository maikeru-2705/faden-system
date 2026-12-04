/**
 * Zielansage zu Kampfbeginn (E-125), wie in Fire Emblem: Sieg und Niederlage für alle,
 * sobald die Aufstellung vorbei ist. Wer sie schließt, schließt sie für alle; danach startet die Musik der Begegnung.
 */
import { useEffect, useState } from 'react'
import { siegStand, type Befehl, type MusikTitel, type Spielstand } from '@faden/game'
import { inhaltFuer } from './inhalt.ts'

const NIEDERLAGE_STANDARD = 'Alle eure Figuren fallen.'

export function ZielAnsage({ stand, titel, befehl }: { stand: Spielstand; titel: MusikTitel[]; befehl: (b: Befehl) => Promise<string | null> }) {
  const c = inhaltFuer(stand)
  const beg = stand.begegnung ? c.begegnungen.get(stand.begegnung) : undefined
  const sieg = siegStand(c, stand)
  const [warte, setWarte] = useState(false)
  const [fehler, setFehler] = useState<string | null>(null)

  const schliessen = async () => {
    if (warte) return
    setWarte(true)
    const f = await befehl({ typ: 'ziel_ansage_schliessen' })
    // Hat schon jemand anderes geschlossen, ist das kein Fehler
    if (f && !f.startsWith('Gerade gibt es keine')) setFehler(f)
    setWarte(false)
  }

  useEffect(() => {
    const taste = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        void schliessen()
      }
    }
    window.addEventListener('keydown', taste, true)
    return () => window.removeEventListener('keydown', taste, true)
  })

  if (!beg) return null
  const niederlage = beg.niederlage.length ? beg.niederlage : [NIEDERLAGE_STANDARD]
  const musik = beg.musik?.titel ? titel.find((t) => t.id === beg.musik!.titel)?.name : beg.musik?.liste

  return (
    <div className="zielansage-hintergrund">
      <div className="zielansage" role="dialog" aria-modal="true" aria-labelledby="zielansage-titel">
        <p className="zielansage-ort">{beg.ort}</p>
        <h2 id="zielansage-titel">{beg.name}</h2>
        <div className="zielansage-zeile sieg">
          <span className="zielansage-marke">Sieg</span>
          <ul>
            {!sieg || sieg.nurSl ? (
              <li>Die Spielleitung sagt das Ziel an.</li>
            ) : (
              sieg.zeilen.map((z, i) => (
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
            {niederlage.map((n, i) => (
              <li key={i}>{n}</li>
            ))}
          </ul>
        </div>
        {fehler && <p className="warn">{fehler}</p>}
        <button className="primaer" autoFocus disabled={warte} onClick={() => void schliessen()}>
          Los!{musik ? ` ♪ ${musik}` : ''}
        </button>
      </div>
    </div>
  )
}
