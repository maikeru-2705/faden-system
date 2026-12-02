/**
 * Kampfszene im Stil von Fire Emblem (2c-2, E-81, E-82): erscheint bei jedem live eintreffenden Schlagabtausch.
 * Links steht die Seite, deren Phase läuft (Spielerphase: Verbündete links, Gegnerphase: Gegner links), E-91. Jeder Schlag: Anlauf, Waffeneffekt, Treffer/Ausweichen, Schaden, HP-Leiste.
 * Die Würfe stehen schon im Ereignis – die Szene spielt sie nur ab. Überspringen per Klick, Leertaste oder Esc.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { sfx } from '../klang/sfx.ts'
import type { Strike } from '@faden/rules'
import type { EinheitState, GespeichertesEreignis, Spielstand } from '@faden/game'
import { content, trefferZustand } from '../inhalt.ts'
import './kampfszene.css'

export type SzenenEinstellung = 'an' | 'bosse' | 'aus'
const SCHLUESSEL = 'faden_kampfszene'

export function leseSzenenEinstellung(): SzenenEinstellung {
  try {
    const v = localStorage.getItem(SCHLUESSEL)
    return v === 'bosse' || v === 'aus' ? v : 'an'
  } catch {
    return 'an'
  }
}
export function schreibSzenenEinstellung(v: SzenenEinstellung) {
  try {
    localStorage.setItem(SCHLUESSEL, v)
  } catch {
    /* egal */
  }
}

interface Kaempfer {
  id: string
  name: string
  kuerzel: string
  seite: EinheitState['seite']
  bild: string | null
  hpStart: number
  maxHp: number
  waffe: string
  art: string
}
interface Schlag {
  von: 'links' | 'rechts'
  treffer: boolean
  krit: boolean
  schaden: number
  hpDanach: number
  nachsetzen: boolean
  zustaende: string[]
  procs: string[]
}
interface Szene {
  seq: number
  links: Kaempfer
  rechts: Kaempfer
  schlaege: Schlag[]
  boss: boolean
}

const PROC_NAME: Record<string, string> = {
  zweiter_schlag: 'Zweiter Schlag',
  schaden_halbieren: 'Schaden halbiert',
  verteidigung_halbieren: 'Abwehr durchbrochen',
  schaden_plus_50: 'Wucht',
  krit_garantiert: 'Sicherer Krit',
  heilen_schaden: 'Lebensraub',
}

const bildSchluessel = (e: EinheitState) => (e.quelle.kind === 'figur' ? `figur_${e.quelle.id}` : `gegner_${e.quelle.vorlage}`)
const istBoss = (e: EinheitState) => e.quelle.kind === 'gegner' && content.gegner.get(e.quelle.vorlage)?.rolle === 'boss'

/** Aus dem Ereignis und dem Stand danach eine abspielbare Szene bauen. */
export function szeneAus(ev: Extract<GespeichertesEreignis['ereignis'], { typ: 'kampf' }>, seq: number, stand: Spielstand, bilder: Record<string, number>): Szene | null {
  const a = stand.einheiten[ev.angreifer]
  const d = stand.einheiten[ev.verteidiger]
  if (!a || !d) return null
  // HP vor dem Kampf: aus dem ersten Schlag gegen die Einheit zurückrechnen (sonst unverändert = HP danach)
  const vorher = (wer: 'attacker' | 'defender', u: EinheitState) => {
    const erster = ev.schlaege.find((s: Strike) => s.by !== wer)
    if (!erster) return u.hp
    return erster.targetHpAfter + (erster.hit ? erster.damage : 0)
  }
  const kaempfer = (u: EinheitState, wer: 'attacker' | 'defender', waffeId: string): Kaempfer => {
    const w = content.waffen.get(waffeId)
    const v = bilder[bildSchluessel(u)]
    return {
      id: u.id,
      name: u.name,
      kuerzel: u.kuerzel,
      seite: u.seite,
      bild: v ? `/api/bilder/${bildSchluessel(u)}?v=${v}` : null,
      hpStart: Math.min(u.maxHp, vorher(wer, u)),
      maxHp: u.maxHp,
      waffe: w?.name ?? waffeId,
      art: w?.art ?? 'faust',
    }
  }
  const ka = kaempfer(a, 'attacker', ev.waffe)
  const kd = kaempfer(d, 'defender', d.waffe)
  // Wessen Phase läuft, steht links; kämpfen ausnahmsweise zwei derselben Seite, steht der Angreifer links
  const angreiferLinks = a.seite === stand.phase || d.seite !== stand.phase
  const seiteVon = (by: Strike['by']): 'links' | 'rechts' => ((by === 'attacker') === angreiferLinks ? 'links' : 'rechts')
  return {
    seq,
    links: angreiferLinks ? ka : kd,
    rechts: angreiferLinks ? kd : ka,
    schlaege: ev.schlaege.map((s: Strike) => ({
      von: seiteVon(s.by),
      treffer: s.hit,
      krit: s.crit,
      schaden: s.damage,
      hpDanach: s.targetHpAfter,
      nachsetzen: s.followUp,
      zustaende: (s.status ?? []).map(trefferZustand),
      procs: s.procs.map((p) => PROC_NAME[p] ?? p),
    })),
    boss: istBoss(a) || istBoss(d),
  }
}

const SCHLAG_MS = 1150
/** Waffen, mit denen man bis zum Gegner vorstürmt; Bogen, Magie und Stab bleiben auf Abstand. */
const NAH = new Set(['schwert', 'lanze', 'axt', 'faust'])
const ENDE_MS = 900

export function Kampfszene({ protokoll, stand, bilder }: { protokoll: GespeichertesEreignis[]; stand: Spielstand; bilder: Record<string, number> }) {
  const gesehen = useRef<number | null>(null)
  const [schlange, setSchlange] = useState<Szene[]>([])
  const [einstellung, setEinstellung] = useState<SzenenEinstellung>(leseSzenenEinstellung)

  useEffect(() => {
    const letzte = protokoll.at(-1)?.seq ?? 0
    if (gesehen.current === null) {
      gesehen.current = letzte // nur, was ab jetzt live passiert
      return
    }
    // Nach „Zurücknehmen“ ist das Protokoll kürzer: dort weiterzählen
    if (letzte < gesehen.current) gesehen.current = letzte
    const neu = protokoll.filter((e) => e.seq > gesehen.current! && e.ereignis.typ === 'kampf')
    gesehen.current = Math.max(gesehen.current, letzte)
    const aktuell = leseSzenenEinstellung()
    if (aktuell === 'aus' || neu.length === 0) return
    const szenen = neu
      .map((e) => szeneAus(e.ereignis as Extract<typeof e.ereignis, { typ: 'kampf' }>, e.seq, stand, bilder))
      .filter((s): s is Szene => !!s && (aktuell === 'an' || s.boss))
    if (szenen.length) setSchlange((s) => [...s, ...szenen])
  }, [protokoll, stand, bilder])

  const weiter = useCallback(() => setSchlange((s) => s.slice(1)), [])
  const szene = schlange[0]
  if (!szene) return null
  return (
    <Buehne
      key={szene.seq}
      szene={szene}
      fertig={weiter}
      mehr={schlange.length - 1}
      einstellung={einstellung}
      setEinstellung={(v) => {
        schreibSzenenEinstellung(v)
        setEinstellung(v)
        if (v === 'aus') setSchlange([])
      }}
    />
  )
}

type Phase = { i: number; teil: 'start' | 'anlauf' | 'treffer' | 'ende' }

function Buehne({
  szene,
  fertig,
  mehr,
  einstellung,
  setEinstellung,
}: {
  szene: Szene
  fertig: () => void
  mehr: number
  einstellung: SzenenEinstellung
  setEinstellung: (v: SzenenEinstellung) => void
}) {
  const [phase, setPhase] = useState<Phase>({ i: 0, teil: 'start' })
  const ruhig = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches

  // Ablauf: je Schlag Anlauf → Treffer, am Ende kurz stehen bleiben
  useEffect(() => {
    const n = szene.schlaege.length
    const timer: Array<ReturnType<typeof setTimeout>> = []
    szene.schlaege.forEach((_, i) => {
      timer.push(setTimeout(() => setPhase({ i, teil: 'anlauf' }), 350 + i * SCHLAG_MS))
      timer.push(setTimeout(() => setPhase({ i, teil: 'treffer' }), 350 + i * SCHLAG_MS + 330))
    })
    timer.push(setTimeout(() => setPhase({ i: n, teil: 'ende' }), 350 + n * SCHLAG_MS))
    timer.push(setTimeout(fertig, 350 + n * SCHLAG_MS + ENDE_MS + (n === 0 ? 600 : 0)))
    return () => timer.forEach(clearTimeout)
  }, [szene, fertig])

  // Klänge: Auftakt, je Schlag Waffe + Einschlag, am Ende Fallen
  useEffect(() => sfx('kampf_start'), [szene])
  useEffect(() => {
    if (phase.teil === 'anlauf') {
      const s = szene.schlaege[phase.i]
      // Schwung setzt ein, wenn die Figur nach dem Ausholen losstürmt
      if (s) sfx(`schlag_${szene[s.von].art}` as Parameters<typeof sfx>[0], 0.18)
    } else if (phase.teil === 'treffer') {
      const s = szene.schlaege[phase.i]
      if (s) sfx(s.treffer ? (s.krit ? 'krit' : 'treffer') : 'verfehlt')
    } else if (phase.teil === 'ende') {
      const letzte = szene.schlaege.at(-1)
      if (letzte && letzte.hpDanach <= 0) sfx('faellt')
    }
  }, [phase, szene])

  // Überspringen
  useEffect(() => {
    const taste = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === ' ' || e.key === 'Enter') {
        e.preventDefault()
        fertig()
      }
    }
    window.addEventListener('keydown', taste)
    return () => window.removeEventListener('keydown', taste)
  }, [fertig])

  // HP nach allen bisher aufgelösten Schlägen
  const hp = { links: szene.links.hpStart, rechts: szene.rechts.hpStart }
  szene.schlaege.forEach((s, i) => {
    const aufgeloest = i < phase.i || (i === phase.i && (phase.teil === 'treffer' || phase.teil === 'ende'))
    if (aufgeloest) hp[s.von === 'links' ? 'rechts' : 'links'] = s.hpDanach
  })
  const aktuell = phase.teil === 'anlauf' || phase.teil === 'treffer' ? szene.schlaege[phase.i] : undefined
  const ziel = aktuell ? (aktuell.von === 'links' ? 'rechts' : 'links') : null
  const krit = aktuell?.krit && aktuell.treffer && phase.teil === 'treffer'

  const zustand = (s: 'links' | 'rechts') => {
    if (!aktuell) return phase.teil === 'ende' && hp[s] <= 0 ? 'faellt' : ''
    if (aktuell.von === s) return `angreift-${phase.i % 2 ? 'b' : 'a'}`
    if (ziel === s && phase.teil === 'treffer') return aktuell.treffer ? (aktuell.krit ? 'krit-getroffen' : 'getroffen') : 'ausweichen'
    return ''
  }

  return (
    <div className={`szene-hintergrund ${ruhig ? 'ruhig' : ''}`} onClick={fertig} role="dialog" aria-modal="true" aria-label={`Kampf: ${szene.rechts.name} gegen ${szene.links.name}`}>
      <div className={`szene ${krit ? 'krit-blitz' : ''}`} data-schlaege={szene.schlaege.length} data-phase={`${phase.i}:${phase.teil}`}>
        <div className="szene-boden" />
        {(['links', 'rechts'] as const).map((s) => {
          const k = szene[s]
          return (
            <div key={s} className={`kaempfer ${s} ${k.seite} ${NAH.has(k.art) ? 'nah' : 'fern'} ${zustand(s)}`}>
              {k.bild ? <img src={k.bild} alt="" draggable={false} /> : <div className="silhouette">{k.kuerzel}</div>}
            </div>
          )
        })}
        {aktuell && phase.teil === 'treffer' && (
          <div className={`effekt ${aktuell.von === 'links' ? 'nach-rechts' : 'nach-links'} art-${szene[aktuell.von].art} ${aktuell.treffer ? '' : 'daneben'}`} key={`fx${phase.i}`} />
        )}
        {aktuell && phase.teil === 'treffer' && (
          <div className={`zahl-pop ${ziel} ${aktuell.treffer ? (aktuell.krit ? 'krit' : 'treffer') : 'verfehlt'}`} key={`z${phase.i}`}>
            {aktuell.treffer ? (aktuell.krit ? `Kritisch! −${aktuell.schaden}` : `−${aktuell.schaden}`) : 'Verfehlt'}
            {aktuell.zustaende.length > 0 && <span className="zustand-pop">{aktuell.zustaende.join(' · ')}</span>}
          </div>
        )}
        {aktuell && phase.teil === 'anlauf' && (aktuell.nachsetzen || aktuell.procs.length > 0) && (
          <div className={`ansage ${aktuell.von}`} key={`a${phase.i}`}>
            {[aktuell.nachsetzen ? 'Nachsetzen!' : '', ...aktuell.procs].filter(Boolean).join(' · ')}
          </div>
        )}
        <div className="szene-leisten">
          {(['links', 'rechts'] as const).map((s) => {
            const k = szene[s]
            return (
              <div key={s} className={`leiste ${s} ${k.seite}`}>
                <div className="leiste-kopf">
                  <strong>{k.name}</strong>
                  <span>{k.waffe}</span>
                </div>
                <div className="hp-zeile">
                  <span className="hp-zahl">{Math.max(0, hp[s])}</span>
                  <div className="hp-balken" role="meter" aria-label={`HP ${k.name}`} aria-valuemin={0} aria-valuemax={k.maxHp} aria-valuenow={Math.max(0, hp[s])}>
                    <div style={{ width: `${Math.max(0, (hp[s] / k.maxHp) * 100)}%` }} />
                  </div>
                </div>
              </div>
            )
          })}
        </div>
        <div className="szene-fuss" onClick={(e) => e.stopPropagation()}>
          <span>Klick, Leertaste oder Esc: überspringen{mehr > 0 ? ` · noch ${mehr} Kampf${mehr > 1 ? 'e' : ''}` : ''}</span>
          <label>
            Kampfszenen{' '}
            <select value={einstellung} onChange={(e) => setEinstellung(e.target.value as SzenenEinstellung)} aria-label="Kampfszenen">
              <option value="an">immer</option>
              <option value="bosse">nur Bosse</option>
              <option value="aus">aus</option>
            </select>
          </label>
        </div>
      </div>
    </div>
  )
}
