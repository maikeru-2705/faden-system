/** Angeforderte Proben (E-103): Der Spieler sieht die Chance und würfelt selbst. */
import { requestedCheck, type Command, type GameState } from '@faden/game'
import type { Me } from './api.ts'
import { contentFor } from './inhalt.ts'
import { Symbol } from './Symbol.tsx'

export function CheckRequests({
  stand: gameState,
  ich: me,
  befehl: command,
  meldung: message,
}: {
  stand: GameState
  ich: Me
  befehl: (b: Command) => Promise<string | null>
  meldung: (t: string | null) => void
}) {
  const open = (gameState.probenAnfragen ?? []).filter((a) => me.rolle !== 'sl' && a.spieler === me.id)
  if (open.length === 0) return null
  const c = contentFor(gameState)
  return (
    <div className="proben-anfragen" role="alert">
      {open.map((a) => {
        const p = requestedCheck(c, gameState, a)
        return (
          <div key={a.id} className="probe-anfrage">
            <p className="befehl-titel">Die SL fordert eine Probe</p>
            <p>
              <strong>{p.wer}</strong> – {p.wertName} ({p.zahl}), {a.schwierigkeit.replace('_', ' ')}
              {p.notiz ? ` · ${p.notiz}` : ''}
            </p>
            <p className="probe-chance">Chance {p.chance} %</p>
            <button
              className="primaer"
              onClick={async () =>
                message(await command({ typ: 'probe', anfrage: a.id, wer: p.wer, wert: p.wertName, zahl: p.zahl, schwierigkeit: a.schwierigkeit }))
              }
            >
              <Symbol name="stern" /> W100 würfeln
            </button>
          </div>
        )
      })}
    </div>
  )
}
