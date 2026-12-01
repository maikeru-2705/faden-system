/**
 * Rückmeldung durch Bewegung (E-90): Phasenbanner und Randhinweise für das, was gerade passiert.
 */
import { useEffect, useRef, useState } from 'react'
import type { GespeichertesEreignis, Spielstand } from '@faden/game'
import { beschreibe } from './inhalt.ts'

/** „Spielerphase“ / „Gegnerphase“ fegt über den Bildschirm, wenn die Phase wechselt. */
export function PhasenBanner({ stand }: { stand: Spielstand }) {
  const vorher = useRef<string | null | undefined>(undefined)
  const [banner, setBanner] = useState<{ phase: string; runde: number; n: number } | null>(null)
  useEffect(() => {
    const jetzt = stand.begegnung ? `${stand.begegnung}:${stand.runde}:${stand.phase}` : null
    if (vorher.current !== undefined && jetzt && jetzt !== vorher.current) setBanner((b) => ({ phase: stand.phase, runde: stand.runde, n: (b?.n ?? 0) + 1 }))
    vorher.current = jetzt
  }, [stand.begegnung, stand.runde, stand.phase])
  useEffect(() => {
    if (!banner) return
    const t = setTimeout(() => setBanner(null), 1700)
    return () => clearTimeout(t)
  }, [banner])
  if (!banner) return null
  return (
    <div className={`phasen-banner ${banner.phase}`} key={banner.n} role="status" aria-live="polite">
      <div className="phasen-band">
        <span className="phasen-titel">{banner.phase === 'spieler' ? 'Spielerphase' : 'Gegnerphase'}</span>
        <span className="phasen-runde">Runde {banner.runde}</span>
      </div>
    </div>
  )
}

/** Ereignisse, die als Randhinweis erscheinen (Kämpfe zeigt die Szene, Bewegung sieht man auf der Karte). */
const HINWEIS_TYPEN = new Set([
  'begegnung/gestartet',
  'begegnung/beendet',
  'heilung',
  'wachgeruettelt',
  'gegenstand/benutzt',
  'einheit/gerettet',
  'einheit/abgesetzt',
  'objekt/geoeffnet',
  'aktion/eingesetzt',
  'verstaerkung/eingetroffen',
  'phase/effekte',
  'probe',
  'chat',
  'figur/freigegeben',
  'figur/eingereicht',
])

interface Hinweis {
  seq: number
  text: string
  art: string
}

/** Randhinweise oben rechts: kommen herein, bleiben ein paar Sekunden, gleiten hinaus. */
export function Randhinweise({ protokoll, stand, ichName }: { protokoll: GespeichertesEreignis[]; stand: Spielstand; ichName: string | undefined }) {
  const gesehen = useRef<number | null>(null)
  const [liste, setListe] = useState<Hinweis[]>([])
  useEffect(() => {
    const letzte = protokoll.at(-1)?.seq ?? 0
    if (gesehen.current === null) {
      gesehen.current = letzte
      return
    }
    const neu = protokoll.filter((e) => e.seq > gesehen.current! && HINWEIS_TYPEN.has(e.ereignis.typ) && !(e.ereignis.typ === 'chat' && e.von === ichName))
    gesehen.current = Math.max(gesehen.current, letzte)
    if (neu.length === 0) return
    setListe((l) => [...l, ...neu.map((e) => ({ seq: e.seq, text: beschreibe(e, stand), art: e.ereignis.typ.split('/')[0]! }))].slice(-4))
    // stand absichtlich nicht als Abhängigkeit: Texte mit dem Stand beim Eintreffen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [protokoll])
  useEffect(() => {
    if (liste.length === 0) return
    const t = setTimeout(() => setListe((l) => l.slice(1)), 4500)
    return () => clearTimeout(t)
  }, [liste])
  if (liste.length === 0) return null
  return (
    <div className="randhinweise" aria-live="polite">
      {liste.map((h) => (
        <div key={h.seq} className={`randhinweis art-${h.art}`} onClick={() => setListe((l) => l.filter((x) => x.seq !== h.seq))}>
          {h.text}
        </div>
      ))}
    </div>
  )
}
