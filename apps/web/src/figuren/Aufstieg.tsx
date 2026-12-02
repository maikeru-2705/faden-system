/** Aufstiegsanzeige für alle am Tisch (06 M2): erscheint, wenn ein `figur/aufstieg` live eintrifft. */
import { useEffect, useRef, useState } from 'react'
import { STAT_KEYS, type Stats } from '@faden/rules'
import type { GespeichertesEreignis, Spielstand } from '@faden/game'
import { content } from '../inhalt.ts'
import { WERT_NAME } from './bogen.ts'

interface Anzeige {
  seq: number
  name: string
  stufe: number
  klasse: string
  gewinne: Stats
  werte: Stats
}

export function Aufstieg({ protokoll, stand }: { protokoll: GespeichertesEreignis[]; stand: Spielstand }) {
  const gesehen = useRef<number | null>(null)
  const [schlange, setSchlange] = useState<Anzeige[]>([])

  useEffect(() => {
    const letzte = protokoll.at(-1)?.seq ?? 0
    // Beim ersten Laden nichts zeigen: nur, was ab jetzt live passiert
    if (gesehen.current === null) {
      gesehen.current = letzte
      return
    }
    // Nach „Zurücknehmen“ ist das Protokoll kürzer: dort weiterzählen
    if (letzte < gesehen.current) gesehen.current = letzte
    const neu = protokoll.filter((e) => e.seq > gesehen.current! && e.ereignis.typ === 'figur/aufstieg')
    gesehen.current = Math.max(gesehen.current, letzte)
    if (neu.length === 0) return
    setSchlange((s) => [
      ...s,
      ...neu.map((e) => {
        const ev = e.ereignis as Extract<typeof e.ereignis, { typ: 'figur/aufstieg' }>
        const f = stand.figuren[ev.figur]
        // Werte zum Zeitpunkt dieses Aufstiegs: aktueller Stand minus alle späteren Aufstiege derselben Figur
        const werte = { ...(f?.werte ?? ev.gewinne) }
        for (const spaeter of protokoll) {
          const x = spaeter.ereignis
          if (spaeter.seq <= e.seq || x.typ !== 'figur/aufstieg' || x.figur !== ev.figur) continue
          for (const k of STAT_KEYS) werte[k] -= x.gewinne[k]
        }
        return {
          seq: e.seq,
          name: f?.erschaffung.name ?? ev.figur,
          stufe: ev.stufe,
          klasse: content.klassen.get(f?.klasse ?? '')?.name ?? '',
          gewinne: ev.gewinne,
          werte,
        }
      }),
    ])
  }, [protokoll, stand])

  const a = schlange[0]
  if (!a) return null
  const schliessen = () => setSchlange((s) => s.slice(1))
  return (
    <div className="aufstieg-hintergrund" role="dialog" aria-modal="true" aria-labelledby="aufstieg-titel" onClick={schliessen}>
      <div className="aufstieg" onClick={(e) => e.stopPropagation()}>
        <p className="aufstieg-oben">Stufenaufstieg!</p>
        <h2 id="aufstieg-titel">
          {a.name} <span>· {a.klasse} · Stufe {a.stufe}</span>
        </h2>
        <ul className="aufstieg-werte">
          {STAT_KEYS.map((k, i) => (
            <li key={k} className={a.gewinne[k] > 0 ? 'gestiegen' : ''} style={{ animationDelay: `${200 + i * 120}ms` }}>
              <span>{WERT_NAME[k]}</span>
              <strong>{a.werte[k]}</strong>
              <em>{a.gewinne[k] > 0 ? `+${a.gewinne[k]}` : ''}</em>
            </li>
          ))}
        </ul>
        <button className="primaer" onClick={schliessen} autoFocus>
          Weiter{schlange.length > 1 ? ` (${schlange.length - 1} mehr)` : ''}
        </button>
      </div>
    </div>
  )
}
