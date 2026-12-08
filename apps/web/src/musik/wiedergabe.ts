/**
 * Wiedergabe im Browser (E-77): ein <audio>, das dem Serverzustand folgt.
 * Position = (Serverzeit − Start) / 1000; weicht sie um mehr als 0,75 s ab, wird nachgesprungen.
 * Titelwechsel blendet über. Lautstärke und Stumm speichert jeder Browser für sich.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { musikPosition } from '@faden/game'
import type { MusikDaten } from '../verbindung.ts'

const ABWEICHUNG = 0.75
const UEBERBLENDEN_MS = 1500
const RUHE_MS = 700

/**
 * Musik im Browser kurz verstummen lassen (E-140), z. B. während der Sieg-Einblendung: Die Musik läuft auf dem
 * Server weiter (alle bleiben im Takt), hier wird sie nur ausgeblendet und später wieder eingeblendet.
 */
const ruheHoerer = new Set<(an: boolean) => void>()
let ruhe = false
export function musikRuhe(an: boolean) {
  if (ruhe === an) return
  ruhe = an
  for (const h of ruheHoerer) h(an)
}

function lies<T>(schluessel: string, standard: T): T {
  try {
    const v = localStorage.getItem(schluessel)
    return v === null ? standard : (JSON.parse(v) as T)
  } catch {
    return standard
  }
}
function schreib(schluessel: string, wert: unknown) {
  try {
    localStorage.setItem(schluessel, JSON.stringify(wert))
  } catch {
    /* privates Fenster o. Ä. – dann eben nicht merken */
  }
}

export function useMusikWiedergabe(musik: MusikDaten | null, uhrVersatz: number) {
  const audio = useRef<HTMLAudioElement | null>(null)
  if (!audio.current && typeof Audio !== 'undefined') {
    audio.current = new Audio()
    audio.current.preload = 'auto'
    // Unsichtbar ins Dokument hängen: hilft beim Nachsehen (DevTools) und in Tests
    audio.current.id = 'faden-musik'
    audio.current.hidden = true
    document.body.appendChild(audio.current)
  }
  const [lautstaerke, setLautstaerkeRoh] = useState(() => lies('faden_lautstaerke', 0.6))
  const [stumm, setStummRoh] = useState(() => lies('faden_stumm', false))
  const [blockiert, setBlockiert] = useState(false)
  const blende = useRef(1)
  const blendTimer = useRef<ReturnType<typeof setInterval>>()
  // Ruhe (E-140): eigener Faktor mit eigener Blende, unabhängig vom Titelwechsel
  const still = useRef(ruhe ? 0 : 1)
  const stillTimer = useRef<ReturnType<typeof setInterval>>()
  const einstellung = useRef({ lautstaerke, stumm })
  einstellung.current = { lautstaerke, stumm }

  const lautAnwenden = useCallback(() => {
    const a = audio.current
    if (!a) return
    const { lautstaerke: l, stumm: s } = einstellung.current
    a.volume = Math.max(0, Math.min(1, (s ? 0 : l) * blende.current * still.current))
  }, [])

  useEffect(() => {
    const h = (an: boolean) => {
      clearInterval(stillTimer.current)
      const von = still.current
      const nach = an ? 0 : 1
      const t0 = performance.now()
      stillTimer.current = setInterval(() => {
        const f = Math.min(1, (performance.now() - t0) / RUHE_MS)
        still.current = von + (nach - von) * f
        lautAnwenden()
        if (f >= 1) clearInterval(stillTimer.current)
      }, 40)
    }
    ruheHoerer.add(h)
    return () => {
      ruheHoerer.delete(h)
      clearInterval(stillTimer.current)
    }
  }, [lautAnwenden])

  const blenden = useCallback(
    (nach: 0 | 1, ms: number, danach?: () => void) => {
      clearInterval(blendTimer.current)
      const von = blende.current
      const t0 = performance.now()
      blendTimer.current = setInterval(() => {
        const f = Math.min(1, (performance.now() - t0) / ms)
        blende.current = von + (nach - von) * f
        lautAnwenden()
        if (f >= 1) {
          clearInterval(blendTimer.current)
          danach?.()
        }
      }, 40)
    },
    [lautAnwenden],
  )

  const abspielen = useCallback(() => {
    const a = audio.current
    if (!a) return
    a.play()
      .then(() => setBlockiert(false))
      .catch((e: Error) => {
        // Browser spielen Ton erst nach einem Klick auf der Seite
        if (e.name === 'NotAllowedError') setBlockiert(true)
      })
  }, [])

  const zustand = musik?.zustand
  const titel = zustand?.titel ? musik?.titel.find((t) => t.id === zustand.titel) : undefined

  // Dem Serverzustand folgen
  useEffect(() => {
    const a = audio.current
    if (!a) return
    const soll = () => (zustand ? musikPosition(zustand, Date.now() + uhrVersatz) : 0)
    if (!zustand || !titel) {
      if (a.dataset.titel) {
        blenden(0, 800, () => {
          a.pause()
          a.removeAttribute('src')
          a.load()
          a.dataset.titel = ''
        })
      }
      return
    }
    const laeuft = zustand.start !== null
    const anStelle = () => {
      try {
        a.currentTime = titel.dauer > 0 ? Math.min(soll(), titel.dauer) : soll()
      } catch {
        /* noch nicht ladebereit */
      }
      if (laeuft) {
        abspielen()
        blenden(1, UEBERBLENDEN_MS)
      } else a.pause()
    }
    if (a.dataset.titel !== titel.id) {
      const wechseln = () => {
        a.src = `/api/musik/${titel.id}`
        a.dataset.titel = titel.id
        blende.current = 0
        lautAnwenden()
        if (a.readyState >= 1) anStelle()
        else a.addEventListener('loadedmetadata', anStelle, { once: true })
      }
      if (!a.paused && a.dataset.titel) blenden(0, UEBERBLENDEN_MS, wechseln)
      else wechseln()
      return
    }
    if (!laeuft) {
      blenden(0, 300, () => a.pause())
      try {
        a.currentTime = zustand.position
      } catch {
        /* egal */
      }
      return
    }
    if (Math.abs(a.currentTime - soll()) > ABWEICHUNG) a.currentTime = soll()
    if (a.paused) {
      abspielen()
      blenden(1, 600)
    }
  }, [zustand, titel, uhrVersatz, abspielen, blenden, lautAnwenden])

  // Nachziehen gegen Drift (Tab im Hintergrund, Netz, Pufferpausen)
  useEffect(() => {
    if (!zustand || zustand.start === null || !titel) return
    const t = setInterval(() => {
      const a = audio.current
      if (!a || a.paused || a.dataset.titel !== titel.id) return
      const soll = musikPosition(zustand, Date.now() + uhrVersatz)
      if (titel.dauer > 0 && soll > titel.dauer) return // der Server schaltet gleich weiter
      if (Math.abs(a.currentTime - soll) > ABWEICHUNG) a.currentTime = soll
    }, 3000)
    return () => clearInterval(t)
  }, [zustand, titel, uhrVersatz])

  useEffect(() => {
    lautAnwenden()
    schreib('faden_lautstaerke', lautstaerke)
    schreib('faden_stumm', stumm)
  }, [lautstaerke, stumm, lautAnwenden])

  useEffect(
    () => () => {
      clearInterval(blendTimer.current)
      audio.current?.pause()
      audio.current?.remove()
    },
    [],
  )

  return {
    titel,
    laeuft: !!zustand && zustand.start !== null && !!titel,
    blockiert,
    /** „Ton an“: braucht einen Klick, danach darf der Browser abspielen. */
    tonAn: abspielen,
    lautstaerke,
    setLautstaerke: (v: number) => setLautstaerkeRoh(Math.max(0, Math.min(1, v))),
    stumm,
    setStumm: setStummRoh,
    /** Aktuelle Sollposition in Sekunden. */
    position: () => (zustand ? musikPosition(zustand, Date.now() + uhrVersatz) : 0),
  }
}

export const mmss = (s: number) => {
  if (!Number.isFinite(s) || s < 0) return '–'
  const m = Math.floor(s / 60)
  return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`
}
