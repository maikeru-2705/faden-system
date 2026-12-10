/**
 * Aufstiegsanzeige für alle am Tisch (06 M2): erscheint, wenn ein `figur/aufstieg` live eintrifft.
 * Neu Gelerntes (E-112) steht mit im Aufstieg derselben Figur oder bekommt eine eigene Anzeige (z. B. nach Training).
 */
import { useEffect, useRef, useState } from 'react'
import { STAT_KEYS, type Stats } from '@faden/rules'
import type { GespeichertesEreignis, Spielstand } from '@faden/game'
import { content, kunstName } from '../inhalt.ts'
import { WERT_NAME } from './bogen.ts'
import { useDialogFocus } from '../hooks/useDialogFocus.ts'
import { useKeyLayer } from '../hooks/useKeyLayer.ts'

interface Anzeige {
  seq: number
  figur: string
  name: string
  stufe: number
  klasse: string
  /** Fehlt bei reinem Lernen (ohne Aufstieg). */
  gewinne?: Stats
  werte?: Stats
  gelernt: string[]
}

type Ev<T extends string> = Extract<GespeichertesEreignis['ereignis'], { typ: T }>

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
    const neu = protokoll.filter((e) => e.seq > gesehen.current! && (e.ereignis.typ === 'figur/aufstieg' || e.ereignis.typ === 'figur/gelernt'))
    gesehen.current = Math.max(gesehen.current, letzte)
    if (neu.length === 0) return
    const anzeigen: Anzeige[] = []
    for (const e of neu) {
      const id = (e.ereignis as Ev<'figur/aufstieg' | 'figur/gelernt'>).figur
      const f = stand.figuren[id]
      const erbe = f ? undefined : content.figuren.get(id)
      const basis = {
        seq: e.seq,
        figur: id,
        name: f?.erschaffung.name ?? erbe?.name ?? id,
        stufe: f?.stufe ?? erbe?.stufe ?? 0,
        klasse: content.klassen.get(f?.klasse ?? erbe?.pfad.at(-1) ?? '')?.name ?? '',
      }
      if (e.ereignis.typ === 'figur/gelernt') {
        const ev = e.ereignis as Ev<'figur/gelernt'>
        const namen = [...ev.faehigkeiten.map((id) => content.faehigkeiten.get(id)?.name ?? id), ...ev.kuenste.map((id) => `Technik: ${kunstName(id)}`)]
        // Gehört zum letzten Aufstieg derselben Figur in diesem Schub
        const dazu = [...anzeigen].reverse().find((a) => a.figur === ev.figur && a.gewinne)
        if (dazu) dazu.gelernt.push(...namen)
        else anzeigen.push({ ...basis, gelernt: namen })
        continue
      }
      const ev = e.ereignis as Ev<'figur/aufstieg'>
      // Werte zum Zeitpunkt dieses Aufstiegs: aktueller Stand minus alle späteren Aufstiege derselben Figur
      const werte = { ...(f?.werte ?? ev.gewinne) }
      for (const spaeter of protokoll) {
        const x = spaeter.ereignis
        if (spaeter.seq <= e.seq || x.typ !== 'figur/aufstieg' || x.figur !== ev.figur) continue
        for (const k of STAT_KEYS) werte[k] -= x.gewinne[k]
      }
      anzeigen.push({ ...basis, stufe: ev.stufe, gewinne: ev.gewinne, werte, gelernt: [] })
    }
    setSchlange((s) => [...s, ...anzeigen])
  }, [protokoll, stand])

  const a = schlange[0]
  const dialogRef = useRef<HTMLDivElement>(null)
  useDialogFocus(dialogRef, !!a)
  useKeyLayer(
    (e) => {
      if (e.key !== 'Escape') return false
      setSchlange((q) => q.slice(1))
      return true
    },
    { level: 'dialog', active: !!a },
  )
  if (!a) return null
  const schliessen = () => setSchlange((s) => s.slice(1))
  return (
    <div className="aufstieg-hintergrund" ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="aufstieg-titel" onClick={schliessen}>
      <div className="aufstieg" onClick={(e) => e.stopPropagation()}>
        <p className="aufstieg-oben">{a.gewinne ? 'Stufenaufstieg!' : 'Neu gelernt!'}</p>
        <h2 id="aufstieg-titel">
          {a.name}{' '}
          <span>
            · {a.klasse}
            {a.gewinne ? ` · Stufe ${a.stufe}` : ''}
          </span>
        </h2>
        {a.gewinne && a.werte && (
          <ul className="aufstieg-werte">
            {STAT_KEYS.map((k, i) => (
              <li key={k} className={a.gewinne![k] > 0 ? 'gestiegen' : ''} style={{ animationDelay: `${200 + i * 120}ms` }}>
                <span>{WERT_NAME[k]}</span>
                <strong>{a.werte![k]}</strong>
                <em>{a.gewinne![k] > 0 ? `+${a.gewinne![k]}` : ''}</em>
              </li>
            ))}
          </ul>
        )}
        {a.gelernt.length > 0 && (
          <div className="aufstieg-gelernt">
            {a.gewinne && <p className="aufstieg-oben">Neu gelernt</p>}
            <ul>
              {a.gelernt.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
            <p className="hinweis">Ausrüsten im Lager auf dem Figurenbogen.</p>
          </div>
        )}
        <button className="primaer" onClick={schliessen} autoFocus>
          Weiter{schlange.length > 1 ? ` (${schlange.length - 1} mehr)` : ''}
        </button>
      </div>
    </div>
  )
}
