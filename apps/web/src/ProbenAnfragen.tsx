/** Angeforderte Proben (E-103): Der Spieler sieht die Chance und würfelt selbst. */
import { angeforderteProbe, type Befehl, type Spielstand } from '@faden/game'
import type { Ich } from './api.ts'
import { inhaltFuer } from './inhalt.ts'
import { Symbol } from './Symbol.tsx'

export function ProbenAnfragen({
  stand,
  ich,
  befehl,
  meldung,
}: {
  stand: Spielstand
  ich: Ich
  befehl: (b: Befehl) => Promise<string | null>
  meldung: (t: string | null) => void
}) {
  const offen = (stand.probenAnfragen ?? []).filter((a) => ich.rolle !== 'sl' && a.spieler === ich.id)
  if (offen.length === 0) return null
  const c = inhaltFuer(stand)
  return (
    <div className="proben-anfragen" role="alert">
      {offen.map((a) => {
        const p = angeforderteProbe(c, stand, a)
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
                meldung(await befehl({ typ: 'probe', anfrage: a.id, wer: p.wer, wert: p.wertName, zahl: p.zahl, schwierigkeit: a.schwierigkeit }))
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
