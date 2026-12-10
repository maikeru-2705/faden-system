/**
 * Kampfgespräch (E-133): Vor dem ersten Kampf eines Helden mit einem Gegner spricht man – wie in Fire Emblem.
 * Gesicht neben der Sprechblase: Helden links, Gegner rechts; mit jedem Sprecher wechselt die Seite.
 * Klick, Enter oder Leertaste: Text ganz zeigen bzw. weiter; Esc überspringt das Gespräch.
 * Die Kampfszene wartet, bis das Gespräch vorbei ist. Gesicht = Porträt wie auf der Marke (E-137);
 * spricht dieselbe Figur weiter, bleibt die Blase stehen und nur der Text wechselt.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { EinheitState, GespeichertesEreignis, Spielstand } from '@faden/game'
import { ausschnittStil, gespraechBild } from '../Ausschnitt.tsx'
import { sfx } from '../klang/sfx.ts'
import { useKeyLayer } from '../hooks/useKeyLayer.ts'
import { useDialogFocus } from '../hooks/useDialogFocus.ts'

type GespraechEreignis = Extract<GespeichertesEreignis['ereignis'], { typ: 'gespraech/gezeigt' }>
interface Sprecher {
  name: string
  kuerzel: string
  seite: 'spieler' | 'gegner'
  bild: ReturnType<typeof gespraechBild>
}
export interface LaufendesGespraech {
  seq: number
  zeilen: Array<{ wer: Sprecher; text: string }>
}

const bildSchluessel = (e: EinheitState) => (e.quelle.kind === 'figur' ? `figur_${e.quelle.id}` : `gegner_${e.quelle.vorlage}`)

function sprecher(e: EinheitState | undefined, bilder: Record<string, number>, stand: Spielstand, ersatz: string): Sprecher {
  if (!e) return { name: ersatz, kuerzel: ersatz.slice(0, 2), seite: 'gegner', bild: null }
  return { name: e.name, kuerzel: e.kuerzel, seite: e.seite, bild: gespraechBild(bildSchluessel(e), bilder, stand) }
}

/** Neue Gespräche aus dem Protokoll in eine Schlange (nur was ab jetzt live passiert). */
export function useKampfgespraeche(protokoll: GespeichertesEreignis[], stand: Spielstand, bilder: Record<string, number>) {
  const gesehen = useRef<number | null>(null)
  const [schlange, setSchlange] = useState<LaufendesGespraech[]>([])
  useEffect(() => {
    const letzte = protokoll.at(-1)?.seq ?? 0
    if (gesehen.current === null) {
      gesehen.current = letzte
      return
    }
    if (letzte < gesehen.current) gesehen.current = letzte
    const neu = protokoll.filter((e) => e.seq > gesehen.current! && e.ereignis.typ === 'gespraech/gezeigt')
    gesehen.current = Math.max(gesehen.current, letzte)
    if (!neu.length) return
    const gespraeche = neu.map((e) => {
      const ev = e.ereignis as GespraechEreignis
      const g = sprecher(stand.einheiten[ev.gegner], bilder, stand, 'Gegner')
      const h = sprecher(stand.einheiten[ev.held], bilder, stand, 'Held')
      return { seq: e.seq, zeilen: ev.zeilen.map((z) => ({ wer: z.sprecher === 'gegner' ? g : h, text: z.text })) }
    })
    setSchlange((s) => [...s, ...gespraeche])
  }, [protokoll, stand, bilder])
  const weiter = useCallback(() => setSchlange((s) => s.slice(1)), [])
  return { aktuell: schlange[0] ?? null, weiter }
}

const reduziert = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

export function Kampfgespraech({ gespraech, fertig }: { gespraech: LaufendesGespraech; fertig: () => void }) {
  const [i, setI] = useState(0)
  const [sichtbar, setSichtbar] = useState(0)
  const zeile = gespraech.zeilen[i]!
  const ganz = sichtbar >= zeile.text.length

  // Schreibmaschine: Buchstabe für Buchstabe (ohne Bewegung: sofort ganz)
  useEffect(() => {
    if (reduziert()) return setSichtbar(zeile.text.length)
    setSichtbar(0)
    const t = setInterval(() => setSichtbar((n) => (n >= zeile.text.length ? (clearInterval(t), n) : n + 1)), 22)
    return () => clearInterval(t)
  }, [zeile])
  useEffect(() => {
    sfx('zielansage')
  }, [i])

  const weiter = useCallback(() => {
    if (!ganz) return setSichtbar(zeile.text.length)
    if (i + 1 < gespraech.zeilen.length) setI(i + 1)
    else fertig()
  }, [ganz, i, gespraech.zeilen.length, zeile.text.length, fertig])

  const dialogRef = useRef<HTMLDivElement>(null)
  useDialogFocus(dialogRef)
  useKeyLayer(
    (e) => {
      if (e.key === 'Escape') fertig()
      else if (e.key === 'Enter' || e.key === ' ') weiter()
      else return false
      return true
    },
    { level: 'scene' },
  )

  const seite = zeile.wer.seite === 'spieler' ? 'links' : 'rechts'
  // Erste Zeile dieses Sprechers in Folge: solange er spricht, bleibt die Blase (kein neues Hereinfahren)
  let lauf = i
  while (lauf > 0 && gespraech.zeilen[lauf - 1]!.wer === zeile.wer) lauf--
  return (
    <div className="gespraech-hintergrund" ref={dialogRef} role="dialog" aria-modal="true" aria-label={`Gespräch: ${zeile.wer.name}`} onClick={weiter}>
      <div className={`gespraech ${seite} ${zeile.wer.seite}`} key={lauf}>
        <div
          className={`gespraech-gesicht ${zeile.wer.bild?.ausschnitt?.form ?? 'quadrat'} ${zeile.wer.bild ? '' : 'ohne-bild'}`}
          style={zeile.wer.bild ? ausschnittStil(zeile.wer.bild.url, zeile.wer.bild.ausschnitt) : undefined}
        >
          {!zeile.wer.bild && zeile.wer.kuerzel}
        </div>
        <div className="gespraech-blase">
          <div className="gespraech-name">{zeile.wer.name}</div>
          <p className="gespraech-text" aria-live="polite">
            {zeile.text.slice(0, sichtbar)}
            <span className="gespraech-rest" aria-hidden="true">
              {zeile.text.slice(sichtbar)}
            </span>
          </p>
          <div className="gespraech-fuss">
            <span className="hinweis">Esc überspringt</span>
            <span className={`gespraech-weiter ${ganz ? 'bereit' : ''}`} aria-hidden="true">
              ▶
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}
