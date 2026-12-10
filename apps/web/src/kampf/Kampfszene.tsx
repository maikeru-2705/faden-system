/**
 * Kampfszene (2c-2, E-81, E-82): erscheint bei jedem live eintreffenden Schlagabtausch.
 * Links steht die Seite, deren Phase läuft (Spielerphase: Verbündete links, Gegnerphase: Gegner links), E-91. Jeder Schlag: Anlauf, Waffeneffekt, Treffer/Ausweichen, Schaden, HP-Leiste.
 * Die Würfe stehen schon im Ereignis – die Szene spielt sie nur ab. Überspringen per Klick, Leertaste oder Esc.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { sfx } from '../klang/sfx.ts'
import type { Strike, WeaponType } from '@faden/rules'
import type { Ausschnitt, EinheitState, GespeichertesEreignis, Spielstand } from '@faden/game'
import type { KritAnimationenAntwort, KritPreset } from '@faden/shared'
import { content, trefferZustand } from '../inhalt.ts'
import { ausschnittStil, kritBild } from '../Ausschnitt.tsx'
import { KRIT_AUFLADEN_MS, KRIT_CUTIN_MS, kritAblaufZeiten, useKampfszeneEinstellungen } from './kampfszeneEinstellungen.ts'
import { FERN_STILE, Geschoss, wirdGeworfen, KritEinschlag, WaffeInHand, kritAngriffKlasse, presetVon, useKritBilderVorladen } from './KritAnimationEffekt.tsx'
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
  /** Bild und Ausschnitt für die Krit-Einblendung (E-107). */
  krit: { url: string; ausschnitt: Ausschnitt | null } | null
  hpStart: number
  maxHp: number
  waffe: string
  waffenId: string
  art: WeaponType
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
  /** Abstand der Kämpfer in Feldern: ab 2 wird eine Nahkampfwaffe geworfen. */
  distanz: number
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
  schaden_plus_30: 'Wucht',
  ueberleben: 'Knapp davon',
}

const bildSchluessel = (e: EinheitState) => (e.quelle.kind === 'figur' ? `figur_${e.quelle.id}` : `gegner_${e.quelle.vorlage}`)
const istBoss = (e: EinheitState) => e.quelle.kind === 'gegner' && content.gegner.get(e.quelle.vorlage)?.rolle === 'boss'

/** Aus dem Ereignis und dem Stand danach eine abspielbare Szene bauen. */
export function szeneAus(
  ev: Extract<GespeichertesEreignis['ereignis'], { typ: 'kampf' }>,
  seq: number,
  stand: Spielstand,
  bilder: Record<string, number>,
): Szene | null {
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
      krit: kritBild(bildSchluessel(u), bilder, stand),
      hpStart: Math.min(u.maxHp, vorher(wer, u)),
      maxHp: u.maxHp,
      waffe: w?.name ?? waffeId,
      waffenId: waffeId,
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
    distanz: ev.distanz,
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
/** Auftakt (E-106): Zoom aus der Karte, Speedlines, Auftritt der Kämpfer. */
const INTRO_MS = 1000
/** Krit ohne eigenen Krit-Move (Einschlag aus): nach dem Treffer etwas länger stehen lassen. */
const KRIT_NACH_MS = 250
/** Nach dem letzten Schlag kurz stehen lassen, dann zurück in die Karte (E-106). */
const ENDE_MS = 520
const RAUS_MS = 340

export function Kampfszene({
  protokoll,
  stand,
  bilder,
  kritAnimationen,
  pausiert = false,
  gezeigtBis,
}: {
  protokoll: GespeichertesEreignis[]
  stand: Spielstand
  bilder: Record<string, number>
  kritAnimationen: KritAnimationenAntwort
  /** Wartet, solange ein Kampfgespräch läuft (E-133). */
  pausiert?: boolean
  /** Alles bis zu dieser Protokollnummer ist gezeigt (keine Szene mehr offen); die Karte zieht dann nach (E-137). */
  gezeigtBis?: (seq: number) => void
}) {
  const gesehen = useRef<number | null>(null)
  const [schlange, setSchlange] = useState<Szene[]>([])
  const leer = useRef(true)
  leer.current = schlange.length === 0
  const melden = useRef(gezeigtBis)
  melden.current = gezeigtBis
  const [einstellung, setEinstellung] = useState<SzenenEinstellung>(leseSzenenEinstellung)
  const animationen = useKampfszeneEinstellungen()
  useKritBilderVorladen([...Object.values(kritAnimationen.typen), ...Object.values(kritAnimationen.waffen)], kritAnimationen.bilder)

  useEffect(() => {
    const letzte = protokoll.at(-1)?.seq ?? 0
    if (gesehen.current === null) {
      gesehen.current = letzte // nur, was ab jetzt live passiert
      melden.current?.(letzte)
      return
    }
    // Nach „Zurücknehmen“ ist das Protokoll kürzer: dort weiterzählen
    if (letzte < gesehen.current) gesehen.current = letzte
    const neu = protokoll.filter((e) => e.seq > gesehen.current! && e.ereignis.typ === 'kampf')
    gesehen.current = Math.max(gesehen.current, letzte)
    const aktuell = leseSzenenEinstellung()
    const szenen =
      aktuell === 'aus'
        ? []
        : neu
            .map((e) => szeneAus(e.ereignis as Extract<typeof e.ereignis, { typ: 'kampf' }>, e.seq, stand, bilder))
            .filter((s): s is Szene => !!s && (aktuell === 'an' || s.boss))
    if (szenen.length) setSchlange((s) => [...s, ...szenen])
    else if (leer.current) melden.current?.(gesehen.current)
  }, [protokoll, stand, bilder])
  // Letzte Szene vorbei (oder abgeschaltet): die Karte darf nachziehen
  useEffect(() => {
    if (schlange.length === 0 && gesehen.current !== null) melden.current?.(gesehen.current)
  }, [schlange])

  const weiter = useCallback(() => setSchlange((s) => s.slice(1)), [])
  const szene = schlange[0]
  if (!szene || pausiert) return null
  return (
    <Buehne
      key={szene.seq}
      szene={szene}
      fertig={weiter}
      mehr={schlange.length - 1}
      einstellung={einstellung}
      animationen={animationen}
      kritAnimationen={kritAnimationen}
      setEinstellung={(v) => {
        schreibSzenenEinstellung(v)
        setEinstellung(v)
        if (v === 'aus') setSchlange([])
      }}
    />
  )
}

/** Waffen-Move des Kämpfers (für jeden Schlag, beim Krit größer). */
const movePreset = (k: Kaempfer, p: KritAnimationenAntwort): KritPreset => presetVon(k.waffenId, k.art, p)

type Phase = { i: number; teil: 'start' | 'cutin' | 'aufladen' | 'anlauf' | 'krit-animation' | 'treffer' | 'ende' | 'raus' }

function Buehne({
  szene,
  fertig,
  mehr,
  einstellung,
  animationen,
  kritAnimationen,
  setEinstellung,
}: {
  szene: Szene
  fertig: () => void
  mehr: number
  einstellung: SzenenEinstellung
  animationen: ReturnType<typeof useKampfszeneEinstellungen>
  kritAnimationen: KritAnimationenAntwort
  setEinstellung: (v: SzenenEinstellung) => void
}) {
  const [phase, setPhase] = useState<Phase>({ i: 0, teil: 'start' })
  const ruhig = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches

  // Ablauf: Auftakt, dann je Schlag (ggf. Krit-Einblendung →) Anlauf → Treffer, am Ende kurz stehen bleiben
  useEffect(() => {
    const n = szene.schlaege.length
    const timer: Array<ReturnType<typeof setTimeout>> = []
    let t = (ruhig ? 350 : INTRO_MS) / animationen.angriffTempo
    szene.schlaege.forEach((s, i) => {
      if (s.krit && s.treffer && !ruhig && animationen.kritTeile.cutin) {
        timer.push(setTimeout(() => setPhase({ i, teil: 'cutin' }), t))
        t += KRIT_CUTIN_MS / animationen.kritTempo
      }
      if (s.krit && s.treffer && !ruhig && animationen.kritTeile.aufladen) {
        timer.push(setTimeout(() => setPhase({ i, teil: 'aufladen' }), t))
        t += KRIT_AUFLADEN_MS / animationen.kritTempo
      }
      const preset = s.krit && s.treffer && !ruhig && animationen.kritTeile.einschlag ? movePreset(szene[s.von], kritAnimationen) : undefined
      if (preset) {
        const ablauf = kritAblaufZeiten(t, animationen.kritTempo)
        timer.push(setTimeout(() => setPhase({ i, teil: 'krit-animation' }), ablauf.animationStart))
        timer.push(setTimeout(() => setPhase({ i, teil: 'treffer' }), ablauf.treffer))
        t = ablauf.naechsterSchlag
      } else {
        const anlauf = t
        timer.push(setTimeout(() => setPhase({ i, teil: 'anlauf' }), anlauf))
        timer.push(setTimeout(() => setPhase({ i, teil: 'treffer' }), anlauf + 330 / animationen.angriffTempo))
        const hatKritEffekt = animationen.kritTeile.cutin || animationen.kritTeile.aufladen
        t += SCHLAG_MS / animationen.angriffTempo + (s.krit && s.treffer && !ruhig && hatKritEffekt ? KRIT_NACH_MS / animationen.kritTempo : 0)
      }
    })
    timer.push(setTimeout(() => setPhase({ i: n, teil: 'ende' }), t))
    const raus = t + (ENDE_MS + (n === 0 ? 600 : 0)) / animationen.angriffTempo
    if (!ruhig) timer.push(setTimeout(() => setPhase({ i: n, teil: 'raus' }), raus))
    timer.push(setTimeout(fertig, raus + (ruhig ? 0 : RAUS_MS / animationen.angriffTempo)))
    return () => timer.forEach(clearTimeout)
  }, [szene, fertig, ruhig, animationen, kritAnimationen])

  // Zoom aus der Karte (E-106): Die Szene wächst aus der Marke des Angreifers
  const huelle = useRef<HTMLDivElement>(null)
  const buehne = useRef<HTMLDivElement>(null)
  // Tempo (Einstellungen): jede Animation bekommt ihr Tempo genau einmal, sobald sie entsteht.
  // Laufende Animationen werden nicht angefasst (sonst springen sie bei jedem Phasenwechsel).
  const tempoGesetzt = useRef(new WeakSet<Animation>())
  const tempoSetzen = useCallback(() => {
    const root = buehne.current
    if (!root) return
    for (const animation of root.getAnimations({ subtree: true })) {
      if (tempoGesetzt.current.has(animation)) continue
      tempoGesetzt.current.add(animation)
      const effect = animation.effect
      if (!(effect instanceof KeyframeEffect) || !(effect.target instanceof Element)) continue
      const istKrit = !!effect.target.closest(
        '.krit-cutin, .krit-glanz, .krit-strahlen, .krit-welle, .krit-explosion, .krit-schnitt, .krit-geschoss, .krit-waffe, .krit-angriff, .krit-sturm-linien, .kamera-krit-sturm, .kamera-krit, .krit-blitz, .laedt-auf, .krit-getroffen, .zahl-pop.krit',
      )
      animation.playbackRate = istKrit ? animationen.kritTempo : animationen.angriffTempo
    }
  }, [animationen.angriffTempo, animationen.kritTempo])
  useLayoutEffect(() => {
    tempoGesetzt.current = new WeakSet()
  }, [tempoSetzen])
  useLayoutEffect(tempoSetzen, [phase, tempoSetzen])
  useLayoutEffect(() => {
    const angreifer = szene[szene.schlaege[0]?.von ?? 'links'].id
    const marke = document.querySelector(`.marke[data-id="${CSS.escape(angreifer)}"]`)
    // Ungedrehte Lage messen: getBoundingClientRect wäre schon durch die Zoom-Animation verkleinert
    const el = buehne.current
    if (!el || !huelle.current) return
    const b = { left: el.offsetLeft, top: el.offsetTop }
    const m = marke?.getBoundingClientRect()
    const ox = m && m.width ? m.left + m.width / 2 : window.innerWidth / 2
    const oy = m && m.height ? m.top + m.height / 2 : window.innerHeight / 2
    el.style.transformOrigin = `${ox - b.left}px ${oy - b.top}px`
    el.style.setProperty('--cx', `${ox - b.left}px`)
    el.style.setProperty('--cy', `${oy - b.top}px`)
  }, [szene])

  // Klänge: Auftakt, je Schlag Waffe + Einschlag, am Ende Fallen
  useEffect(() => sfx('kampf_start'), [szene])
  useEffect(() => {
    if (phase.teil === 'anlauf' || phase.teil === 'krit-animation') {
      const s = szene.schlaege[phase.i]
      // Schwung setzt ein, wenn die Figur nach dem Ausholen losstürmt
      if (s)
        sfx(
          `schlag_${szene[s.von].art}` as Parameters<typeof sfx>[0],
          phase.teil === 'krit-animation' ? 0.06 / animationen.kritTempo : 0.18 / animationen.angriffTempo,
        )
    } else if (phase.teil === 'treffer') {
      const s = szene.schlaege[phase.i]
      if (s) sfx(s.treffer ? (s.krit ? 'krit' : 'treffer') : 'verfehlt')
    } else if (phase.teil === 'cutin') {
      sfx('krit_ansage')
    } else if (phase.teil === 'aufladen') {
      sfx('krit_aufladen')
    } else if (phase.teil === 'ende') {
      const letzte = szene.schlaege.at(-1)
      if (letzte && letzte.hpDanach <= 0) sfx('faellt')
    }
  }, [phase, szene, animationen.angriffTempo, animationen.kritTempo])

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
    const aufgeloest = i < phase.i || (i === phase.i && (phase.teil === 'treffer' || phase.teil === 'ende' || phase.teil === 'raus'))
    if (aufgeloest) hp[s.von === 'links' ? 'rechts' : 'links'] = s.hpDanach
  })
  const aktuell = phase.teil === 'anlauf' || phase.teil === 'krit-animation' || phase.teil === 'treffer' ? szene.schlaege[phase.i] : undefined
  const ziel = aktuell ? (aktuell.von === 'links' ? 'rechts' : 'links') : null
  const krit = aktuell?.krit && aktuell.treffer && phase.teil === 'treffer'
  const kritEinschlag = !!krit && animationen.kritTeile.einschlag
  const customKrit: KritPreset | undefined =
    !ruhig && aktuell?.krit && aktuell.treffer && animationen.kritTeile.einschlag ? movePreset(szene[aktuell.von], kritAnimationen) : undefined
  const fernKrit = !!customKrit && FERN_STILE.has(customKrit.stil)
  // Nahkampfwaffe auf Abstand (Wurfspeer, Handaxt …): wird geworfen, der Kämpfer bleibt stehen
  const wirft = (p: KritPreset) => wirdGeworfen(p.stil, szene.distanz)
  const intro = phase.teil === 'start'
  // Angriffseffekt beim Treffer; fliegt schon ein Pfeil (Geschoss), zeigt der Standard nur den Einschlag
  const effektVon = (von: 'links' | 'rechts') => {
    const fx = animationen.angriffseffekte[szene[von].art]
    return fx === 'waffenart' && movePreset(szene[von], kritAnimationen).stil === 'pfeil' ? 'impuls' : fx
  }
  // Kamera (E-106): beim Treffer zum Ziel, beim Krit näher; sonst ruhig
  const laedt = phase.teil === 'aufladen' ? szene.schlaege[phase.i] : undefined
  // Krit-Move: Die Kamera startet beim Angreifer (Aufladen) und zieht mit dem Sturm bzw. Geschoss beschleunigt zum Ziel;
  // beim Einschlag ein kurzer Zoom-Stoß (kamera-krit)
  const kamera = laedt
    ? `kamera-auf-${laedt.von}`
    : !aktuell
      ? ''
      : phase.teil === 'krit-animation'
        ? `kamera-krit-sturm sturm-zu-${ziel}`
        : phase.teil === 'treffer' && aktuell.treffer
          ? aktuell.krit && animationen.kritTeile.einschlag
            ? `kamera-krit kamera-zu-${ziel}`
            : `kamera-zu-${ziel}`
          : phase.teil === 'anlauf'
            ? 'kamera-nah'
            : ''
  const cutin = phase.teil === 'cutin' ? szene.schlaege[phase.i] : undefined

  const zustand = (s: 'links' | 'rechts') => {
    if (laedt) return laedt.von === s ? 'laedt-auf' : ''
    if (!aktuell) return (phase.teil === 'ende' || phase.teil === 'raus') && hp[s] <= 0 ? 'faellt' : ''
    if (aktuell.von === s)
      return customKrit ? (wirft(customKrit) ? 'krit-angriff stil-wurf' : kritAngriffKlasse(customKrit.stil)) : `angreift-${phase.i % 2 ? 'b' : 'a'}`
    if (ziel === s && phase.teil === 'treffer')
      return aktuell.treffer ? (aktuell.krit && animationen.kritTeile.einschlag ? 'krit-getroffen' : 'getroffen') : 'ausweichen'
    return ''
  }

  return (
    <div
      ref={huelle}
      className={`szene-hintergrund ${ruhig ? 'ruhig' : ''} ${intro ? 'intro' : ''} ${phase.teil === 'raus' ? 'raus' : ''}`}
      onClick={fertig}
      role="dialog"
      aria-modal="true"
      aria-label={`Kampf: ${szene.rechts.name} gegen ${szene.links.name}`}
    >
      <div
        ref={buehne}
        className={`szene ${kritEinschlag ? 'krit-blitz' : ''} ${intro ? 'intro' : ''} ${phase.teil === 'raus' ? 'raus' : ''}`}
        data-schlaege={szene.schlaege.length}
        data-phase={`${phase.i}:${phase.teil}`}
      >
        {intro && !ruhig && <div className="speed-linien" />}
        {intro && !ruhig && <div className="intro-schnitt" />}
        {intro && !ruhig && <div className="intro-blitz" />}
        <div className={`szene-kamera ${kamera}`}>
          <div className="szene-boden" />
          {(['links', 'rechts'] as const).map((s) => {
            const k = szene[s]
            const kritMove = !!customKrit && aktuell?.von === s
            const schlaegt = aktuell?.von === s && (phase.teil === 'anlauf' || phase.teil === 'krit-animation' || phase.teil === 'treffer')
            const preset = movePreset(k, kritAnimationen)
            // Eigener Schlüssel je Krit-Move: zwei Krits derselben Seite hintereinander starten die Bewegung neu
            return (
              <div
                key={kritMove ? `${s}-krit${phase.i}` : s}
                className={`kaempfer ${s} ${k.seite} ${FERN_STILE.has(preset.stil) || wirft(preset) ? 'fern' : 'nah'} ${zustand(s)} ${intro ? 'kommt' : ''}`}
              >
                {k.bild ? <img src={k.bild} alt="" draggable={false} /> : <div className="silhouette">{k.kuerzel}</div>}
                {schlaegt && !ruhig && (
                  <WaffeInHand
                    key={`w${phase.i}`}
                    preset={preset}
                    art={k.art}
                    bilder={kritAnimationen.bilder}
                    modus={kritMove ? 'krit' : 'normal'}
                    wurf={wirft(preset)}
                  />
                )}
              </div>
            )
          })}
          {aktuell && phase.teil === 'treffer' && !fernKrit && (
            <div
              className={`effekt ${aktuell.von === 'links' ? 'nach-rechts' : 'nach-links'} art-${szene[aktuell.von].art} fx-${effektVon(aktuell.von)} ${aktuell.treffer ? '' : 'daneben'}`}
              key={`fx${phase.i}`}
            />
          )}
          {aktuell && phase.teil === 'treffer' && (
            <div className={`zahl-pop ${ziel} ${aktuell.treffer ? (aktuell.krit ? 'krit' : 'treffer') : 'verfehlt'}`} key={`z${phase.i}`}>
              {aktuell.treffer ? (aktuell.krit ? `Kritisch! −${aktuell.schaden}` : `−${aktuell.schaden}`) : 'Verfehlt'}
              {aktuell.zustaende.length > 0 && <span className="zustand-pop">{aktuell.zustaende.join(' · ')}</span>}
            </div>
          )}
          {laedt && <div className={`krit-glanz ${laedt.von}`} key={`g${phase.i}`} />}
          {kritEinschlag && ziel && (
            <>
              <div className={`krit-strahlen ${ziel}`} key={`s${phase.i}`} />
              <div className={`krit-welle ${ziel}`} key={`w${phase.i}`} />
            </>
          )}
          {aktuell && !ruhig && (phase.teil === 'anlauf' || phase.teil === 'krit-animation') && (
            <Geschoss
              key={`g${phase.i}`}
              stil={movePreset(szene[aktuell.von], kritAnimationen).stil}
              von={aktuell.von}
              art={szene[aktuell.von].art}
              krit={phase.teil === 'krit-animation'}
            />
          )}
          {customKrit && aktuell && ziel && phase.teil === 'treffer' && (
            <KritEinschlag key={`x${phase.i}`} stil={customKrit.stil} ziel={ziel} art={szene[aktuell.von].art} />
          )}
          {aktuell && (phase.teil === 'anlauf' || phase.teil === 'krit-animation') && (aktuell.nachsetzen || aktuell.procs.length > 0) && (
            <div className={`ansage ${aktuell.von}`} key={`a${phase.i}`}>
              {[aktuell.nachsetzen ? 'Nachsetzen!' : '', ...aktuell.procs].filter(Boolean).join(' · ')}
            </div>
          )}
        </div>
        {customKrit && aktuell && phase.teil === 'krit-animation' && <div className={`krit-sturm-linien von-${aktuell.von}`} key={`l${phase.i}`} />}
        {cutin && (
          <div className={`krit-cutin von-${cutin.von}`} key={`c${phase.i}`}>
            <div className={`cutin-streifen oben ${szene[cutin.von].seite}`} />
            <div className={`cutin-streifen unten ${szene[cutin.von].seite}`} />
            <div className={`cutin-band ${szene[cutin.von].seite}`}>
              <div className="cutin-linien" />
              {szene[cutin.von].krit ? (
                <div
                  className={`cutin-gesicht ${szene[cutin.von].krit!.ausschnitt?.form ?? 'kreis'}`}
                  style={ausschnittStil(szene[cutin.von].krit!.url, szene[cutin.von].krit!.ausschnitt)}
                >
                  <div className="cutin-glanz" />
                </div>
              ) : (
                <div className="cutin-gesicht kreis ohne-bild">
                  {szene[cutin.von].kuerzel}
                  <div className="cutin-glanz" />
                </div>
              )}
              <span className="cutin-text">Kritisch!</span>
            </div>
            <div className="cutin-weiss" />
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
                  <div
                    className="hp-balken"
                    role="meter"
                    aria-label={`HP ${k.name}`}
                    aria-valuemin={0}
                    aria-valuemax={k.maxHp}
                    aria-valuenow={Math.max(0, hp[s])}
                  >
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

/**
 * Vorwärmen (E-106): Beim ersten Kampf richtet der Browser Verläufe, Masken, Iris und Leuchten erst ein
 * (Shader, Ebenen) – das kostete im Test fast eine Sekunde ohne einen einzigen Frame, der Auftakt „hing“.
 * Deshalb kurz nach dem Laden einmal eine unsichtbare Mini-Szene mit allen Effekten zeichnen.
 */
const ARTEN = ['schwert', 'lanze', 'axt', 'bogen', 'faust', 'wunschmagie', 'willensmagie', 'stab'] as const
export function SzenenVorwaermen({ bild }: { bild?: string | null }) {
  const [an, setAn] = useState(false)
  useEffect(() => {
    if (typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const start = setTimeout(() => setAn(true), 700)
    const ende = setTimeout(() => setAn(false), 2200)
    return () => (clearTimeout(start), clearTimeout(ende))
  }, [])
  if (!an) return null
  return (
    <div className="szene-hintergrund intro szene-vorwaermen" aria-hidden="true">
      <div className="szene intro" style={{ ['--cx' as string]: '20px', ['--cy' as string]: '20px' }}>
        <div className="speed-linien" />
        <div className="intro-schnitt" />
        <div className="intro-blitz" />
        <div className="szene-kamera kamera-krit kamera-zu-rechts">
          <div className="szene-boden" />
          <div className="krit-glanz links" />
          <div className="krit-strahlen rechts" />
          <div className="krit-welle rechts" />
          <div className="kaempfer links spieler nah kommt laedt-auf">{bild ? <img src={bild} alt="" /> : <div className="silhouette">A</div>}</div>
          <div className="kaempfer rechts gegner fern krit-getroffen">
            <div className="silhouette">B</div>
          </div>
          {ARTEN.map((a) => (
            <div key={a} className={`effekt nach-rechts art-${a}`} />
          ))}
          <div className="zahl-pop rechts krit">Kritisch! −9</div>
        </div>
        <div className="krit-cutin von-links">
          <div className="cutin-streifen oben spieler" />
          <div className="cutin-band spieler">
            <div className="cutin-linien" />
            <div className="cutin-gesicht kreis" style={bild ? ausschnittStil(bild, null) : undefined}>
              <div className="cutin-glanz" />
            </div>
            <span className="cutin-text">Kritisch!</span>
          </div>
        </div>
        <div className="szene-leisten">
          <div className="leiste links spieler">
            <div className="hp-zeile">
              <div className="hp-balken">
                <div style={{ width: '50%' }} />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
