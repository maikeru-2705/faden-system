/**
 * Kampfszene (2c-2, E-81, E-82): erscheint bei jedem live eintreffenden Schlagabtausch.
 * Links steht die Seite, deren Phase läuft (Spielerphase: Verbündete links, Gegnerphase: Gegner links), E-91. Jeder Schlag: Anlauf, Waffeneffekt, Treffer/Ausweichen, Schaden, HP-Leiste.
 * Die Würfe stehen schon im Ereignis – die Szene spielt sie nur ab. Überspringen per Klick, Leertaste oder Esc.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { sfx } from '../klang/sfx.ts'
import type { Strike, WeaponType } from '@faden/rules'
import type { Crop, UnitState, StoredEvent, GameState } from '@faden/game'
import type { CritAnimationsResponse, CritPreset } from '@faden/shared'
import { content, hitStatus } from '../inhalt.ts'
import { cropStyle, critImage } from '../Ausschnitt.tsx'
import { CRIT_CHARGE_MS, CRIT_CUTIN_MS, critTimings, useCombatSceneSettings } from './kampfszeneEinstellungen.ts'
import { RANGED_STYLES, Projectile, isThrown, CritImpact, WeaponInHand, critAttackClass, presetOf, usePreloadCritImages } from './KritAnimationEffekt.tsx'
import { useKeyLayer } from '../hooks/useKeyLayer.ts'
import './kampfszene.css'

export type SceneSetting = 'an' | 'bosse' | 'aus'
const KEY = 'faden_kampfszene'

export function readSceneSetting(): SceneSetting {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'bosse' || v === 'aus' ? v : 'an'
  } catch {
    return 'an'
  }
}
export function writeSceneSetting(v: SceneSetting) {
  try {
    localStorage.setItem(KEY, v)
  } catch {
    /* egal */
  }
}

interface Fighter {
  id: string
  name: string
  kuerzel: string
  seite: UnitState['seite']
  bild: string | null
  /** Bild und Ausschnitt für die Krit-Einblendung (E-107). */
  krit: { url: string; ausschnitt: Crop | null } | null
  hpStart: number
  maxHp: number
  waffe: string
  waffenId: string
  art: WeaponType
}
interface StrikeStep {
  von: 'links' | 'rechts'
  treffer: boolean
  krit: boolean
  schaden: number
  hpDanach: number
  nachsetzen: boolean
  zustaende: string[]
  procs: string[]
}
interface Scene {
  seq: number
  /** Abstand der Kämpfer in Feldern: ab 2 wird eine Nahkampfwaffe geworfen. */
  distanz: number
  links: Fighter
  rechts: Fighter
  schlaege: StrikeStep[]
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

const imageKey = (e: UnitState) => (e.quelle.kind === 'figur' ? `figur_${e.quelle.id}` : `gegner_${e.quelle.vorlage}`)
const isBoss = (e: UnitState) => e.quelle.kind === 'gegner' && content.gegner.get(e.quelle.vorlage)?.rolle === 'boss'

/** Aus dem Ereignis und dem Stand danach eine abspielbare Szene bauen. */
export function sceneOff(
  ev: Extract<StoredEvent['ereignis'], { typ: 'kampf' }>,
  seq: number,
  gameState: GameState,
  images: Record<string, number>,
): Scene | null {
  const a = gameState.einheiten[ev.angreifer]
  const d = gameState.einheiten[ev.verteidiger]
  if (!a || !d) return null
  // HP vor dem Kampf: aus dem ersten Schlag gegen die Einheit zurückrechnen (sonst unverändert = HP danach)
  const before = (who: 'attacker' | 'defender', u: UnitState) => {
    const firstOne = ev.schlaege.find((s: Strike) => s.by !== who)
    if (!firstOne) return u.hp
    return firstOne.targetHpAfter + (firstOne.hit ? firstOne.damage : 0)
  }
  const fighter = (u: UnitState, who: 'attacker' | 'defender', weaponId: string): Fighter => {
    const w = content.waffen.get(weaponId)
    const v = images[imageKey(u)]
    return {
      id: u.id,
      name: u.name,
      kuerzel: u.kuerzel,
      seite: u.seite,
      bild: v ? `/api/bilder/${imageKey(u)}?v=${v}` : null,
      krit: critImage(imageKey(u), images, gameState),
      hpStart: Math.min(u.maxHp, before(who, u)),
      maxHp: u.maxHp,
      waffe: w?.name ?? weaponId,
      waffenId: weaponId,
      art: w?.art ?? 'faust',
    }
  }
  const ka = fighter(a, 'attacker', ev.waffe)
  const kd = fighter(d, 'defender', d.waffe)
  // Wessen Phase läuft, steht links; kämpfen ausnahmsweise zwei derselben Seite, steht der Angreifer links
  const attackerLeft = a.seite === gameState.phase || d.seite !== gameState.phase
  const sideOf = (by: Strike['by']): 'links' | 'rechts' => ((by === 'attacker') === attackerLeft ? 'links' : 'rechts')
  return {
    seq,
    distanz: ev.distanz,
    links: attackerLeft ? ka : kd,
    rechts: attackerLeft ? kd : ka,
    schlaege: ev.schlaege.map((s: Strike) => ({
      von: sideOf(s.by),
      treffer: s.hit,
      krit: s.crit,
      schaden: s.damage,
      hpDanach: s.targetHpAfter,
      nachsetzen: s.followUp,
      zustaende: (s.status ?? []).map(hitStatus),
      procs: s.procs.map((p) => PROC_NAME[p] ?? p),
    })),
    boss: isBoss(a) || isBoss(d),
  }
}

const STRIKE_MS = 1150
/** Auftakt (E-106): Zoom aus der Karte, Speedlines, Auftritt der Kämpfer. */
const INTRO_MS = 1000
/** Krit ohne eigenen Krit-Move (Einschlag aus): nach dem Treffer etwas länger stehen lassen. */
const CRIT_AFTER_MS = 250
/** Nach dem letzten Schlag kurz stehen lassen, dann zurück in die Karte (E-106). */
const END_MS = 520
const OUT_MS = 340

export function CombatScene({
  protokoll: log,
  stand: gameState,
  bilder: images,
  kritAnimationen: critAnimations,
  pausiert: paused = false,
  gezeigtBis: shownUntil,
}: {
  protokoll: StoredEvent[]
  stand: GameState
  bilder: Record<string, number>
  kritAnimationen: CritAnimationsResponse
  /** Wartet, solange ein Kampfgespräch läuft (E-133). */
  pausiert?: boolean
  /** Alles bis zu dieser Protokollnummer ist gezeigt (keine Szene mehr offen); die Karte zieht dann nach (E-137). */
  gezeigtBis?: (seq: number) => void
}) {
  const seen = useRef<number | null>(null)
  const [queue, setQueue] = useState<Scene[]>([])
  const empty = useRef(true)
  empty.current = queue.length === 0
  const report = useRef(shownUntil)
  report.current = shownUntil
  const [setting, setSetting] = useState<SceneSetting>(readSceneSetting)
  const animations = useCombatSceneSettings()
  usePreloadCritImages([...Object.values(critAnimations.typen), ...Object.values(critAnimations.waffen)], critAnimations.bilder)

  useEffect(() => {
    const last = log.at(-1)?.seq ?? 0
    if (seen.current === null) {
      seen.current = last // nur, was ab jetzt live passiert
      report.current?.(last)
      return
    }
    // Nach „Zurücknehmen“ ist das Protokoll kürzer: dort weiterzählen
    if (last < seen.current) seen.current = last
    const isNew = log.filter((e) => e.seq > seen.current! && e.ereignis.typ === 'kampf')
    seen.current = Math.max(seen.current, last)
    const current = readSceneSetting()
    const scenes =
      current === 'aus'
        ? []
        : isNew
            .map((e) => sceneOff(e.ereignis as Extract<typeof e.ereignis, { typ: 'kampf' }>, e.seq, gameState, images))
            .filter((s): s is Scene => !!s && (current === 'an' || s.boss))
    if (scenes.length) setQueue((s) => [...s, ...scenes])
    else if (empty.current) report.current?.(seen.current)
  }, [log, gameState, images])
  // Letzte Szene vorbei (oder abgeschaltet): die Karte darf nachziehen
  useEffect(() => {
    if (queue.length === 0 && seen.current !== null) report.current?.(seen.current)
  }, [queue])

  const further = useCallback(() => setQueue((s) => s.slice(1)), [])
  const scene = queue[0]
  if (!scene || paused) return null
  return (
    <Stage
      key={scene.seq}
      szene={scene}
      fertig={further}
      mehr={queue.length - 1}
      einstellung={setting}
      animationen={animations}
      kritAnimationen={critAnimations}
      setEinstellung={(v) => {
        writeSceneSetting(v)
        setSetting(v)
        if (v === 'aus') setQueue([])
      }}
    />
  )
}

/** Waffen-Move des Kämpfers (für jeden Schlag, beim Krit größer). */
const movePreset = (k: Fighter, p: CritAnimationsResponse): CritPreset => presetOf(k.waffenId, k.art, p)

type Phase = { i: number; teil: 'start' | 'cutin' | 'aufladen' | 'anlauf' | 'krit-animation' | 'treffer' | 'ende' | 'raus' }

function Stage({
  szene: scene,
  fertig: done,
  mehr: more,
  einstellung: setting,
  animationen: animations,
  kritAnimationen: critAnimations,
  setEinstellung: setSetting,
}: {
  szene: Scene
  fertig: () => void
  mehr: number
  einstellung: SceneSetting
  animationen: ReturnType<typeof useCombatSceneSettings>
  kritAnimationen: CritAnimationsResponse
  setEinstellung: (v: SceneSetting) => void
}) {
  const [phase, setPhase] = useState<Phase>({ i: 0, teil: 'start' })
  const calm = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches

  // Ablauf: Auftakt, dann je Schlag (ggf. Krit-Einblendung →) Anlauf → Treffer, am Ende kurz stehen bleiben
  useEffect(() => {
    const n = scene.schlaege.length
    const timer: Array<ReturnType<typeof setTimeout>> = []
    let t = (calm ? 350 : INTRO_MS) / animations.angriffTempo
    scene.schlaege.forEach((s, i) => {
      if (s.krit && s.treffer && !calm && animations.kritTeile.cutin) {
        timer.push(setTimeout(() => setPhase({ i, teil: 'cutin' }), t))
        t += CRIT_CUTIN_MS / animations.kritTempo
      }
      if (s.krit && s.treffer && !calm && animations.kritTeile.aufladen) {
        timer.push(setTimeout(() => setPhase({ i, teil: 'aufladen' }), t))
        t += CRIT_CHARGE_MS / animations.kritTempo
      }
      const preset = s.krit && s.treffer && !calm && animations.kritTeile.einschlag ? movePreset(scene[s.von], critAnimations) : undefined
      if (preset) {
        const flow = critTimings(t, animations.kritTempo)
        timer.push(setTimeout(() => setPhase({ i, teil: 'krit-animation' }), flow.animationStart))
        timer.push(setTimeout(() => setPhase({ i, teil: 'treffer' }), flow.treffer))
        t = flow.naechsterSchlag
      } else {
        const windup = t
        timer.push(setTimeout(() => setPhase({ i, teil: 'anlauf' }), windup))
        timer.push(setTimeout(() => setPhase({ i, teil: 'treffer' }), windup + 330 / animations.angriffTempo))
        const hasCritEffect = animations.kritTeile.cutin || animations.kritTeile.aufladen
        t += STRIKE_MS / animations.angriffTempo + (s.krit && s.treffer && !calm && hasCritEffect ? CRIT_AFTER_MS / animations.kritTempo : 0)
      }
    })
    timer.push(setTimeout(() => setPhase({ i: n, teil: 'ende' }), t))
    const out = t + (END_MS + (n === 0 ? 600 : 0)) / animations.angriffTempo
    if (!calm) timer.push(setTimeout(() => setPhase({ i: n, teil: 'raus' }), out))
    timer.push(setTimeout(done, out + (calm ? 0 : OUT_MS / animations.angriffTempo)))
    return () => timer.forEach(clearTimeout)
  }, [scene, done, calm, animations, critAnimations])

  // Zoom aus der Karte (E-106): Die Szene wächst aus der Marke des Angreifers
  const shell = useRef<HTMLDivElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  // Tempo (Einstellungen): jede Animation bekommt ihr Tempo genau einmal, sobald sie entsteht.
  // Laufende Animationen werden nicht angefasst (sonst springen sie bei jedem Phasenwechsel).
  const speedSet = useRef(new WeakSet<Animation>())
  const setSpeedValue = useCallback(() => {
    const root = stage.current
    if (!root) return
    for (const animation of root.getAnimations({ subtree: true })) {
      if (speedSet.current.has(animation)) continue
      speedSet.current.add(animation)
      const effect = animation.effect
      if (!(effect instanceof KeyframeEffect) || !(effect.target instanceof Element)) continue
      const isCrit = !!effect.target.closest(
        '.krit-cutin, .krit-glanz, .krit-strahlen, .krit-welle, .krit-explosion, .krit-schnitt, .krit-geschoss, .krit-waffe, .krit-angriff, .krit-sturm-linien, .kamera-krit-sturm, .kamera-krit, .krit-blitz, .laedt-auf, .krit-getroffen, .zahl-pop.krit',
      )
      animation.playbackRate = isCrit ? animations.kritTempo : animations.angriffTempo
    }
  }, [animations.angriffTempo, animations.kritTempo])
  useLayoutEffect(() => {
    speedSet.current = new WeakSet()
  }, [setSpeedValue])
  useLayoutEffect(setSpeedValue, [phase, setSpeedValue])
  useLayoutEffect(() => {
    const attacker = scene[scene.schlaege[0]?.von ?? 'links'].id
    const marker = document.querySelector(`.marke[data-id="${CSS.escape(attacker)}"]`)
    // Ungedrehte Lage messen: getBoundingClientRect wäre schon durch die Zoom-Animation verkleinert
    const el = stage.current
    if (!el || !shell.current) return
    const b = { left: el.offsetLeft, top: el.offsetTop }
    const m = marker?.getBoundingClientRect()
    const ox = m && m.width ? m.left + m.width / 2 : window.innerWidth / 2
    const oy = m && m.height ? m.top + m.height / 2 : window.innerHeight / 2
    el.style.transformOrigin = `${ox - b.left}px ${oy - b.top}px`
    el.style.setProperty('--cx', `${ox - b.left}px`)
    el.style.setProperty('--cy', `${oy - b.top}px`)
  }, [scene])

  // Klänge: Auftakt, je Schlag Waffe + Einschlag, am Ende Fallen
  useEffect(() => sfx('kampf_start'), [scene])
  useEffect(() => {
    if (phase.teil === 'anlauf' || phase.teil === 'krit-animation') {
      const s = scene.schlaege[phase.i]
      // Schwung setzt ein, wenn die Figur nach dem Ausholen losstürmt
      if (s)
        sfx(
          `schlag_${scene[s.von].art}` as Parameters<typeof sfx>[0],
          phase.teil === 'krit-animation' ? 0.06 / animations.kritTempo : 0.18 / animations.angriffTempo,
        )
    } else if (phase.teil === 'treffer') {
      const s = scene.schlaege[phase.i]
      if (s) sfx(s.treffer ? (s.krit ? 'krit' : 'treffer') : 'verfehlt')
    } else if (phase.teil === 'cutin') {
      sfx('krit_ansage')
    } else if (phase.teil === 'aufladen') {
      sfx('krit_aufladen')
    } else if (phase.teil === 'ende') {
      const last = scene.schlaege.at(-1)
      if (last && last.hpDanach <= 0) sfx('faellt')
    }
  }, [phase, scene, animations.angriffTempo, animations.kritTempo])

  // Überspringen
  useKeyLayer(
    (e) => {
      if (e.key !== 'Escape' && e.key !== ' ' && e.key !== 'Enter') return false
      done()
      return true
    },
    { level: 'scene' },
  )

  // HP nach allen bisher aufgelösten Schlägen
  const hp = { links: scene.links.hpStart, rechts: scene.rechts.hpStart }
  scene.schlaege.forEach((s, i) => {
    const resolved = i < phase.i || (i === phase.i && (phase.teil === 'treffer' || phase.teil === 'ende' || phase.teil === 'raus'))
    if (resolved) hp[s.von === 'links' ? 'rechts' : 'links'] = s.hpDanach
  })
  const current = phase.teil === 'anlauf' || phase.teil === 'krit-animation' || phase.teil === 'treffer' ? scene.schlaege[phase.i] : undefined
  const target = current ? (current.von === 'links' ? 'rechts' : 'links') : null
  const crit = current?.krit && current.treffer && phase.teil === 'treffer'
  const critImpact = !!crit && animations.kritTeile.einschlag
  const customCrit: CritPreset | undefined =
    !calm && current?.krit && current.treffer && animations.kritTeile.einschlag ? movePreset(scene[current.von], critAnimations) : undefined
  const rangedCrit = !!customCrit && RANGED_STYLES.has(customCrit.stil)
  // Nahkampfwaffe auf Abstand (Wurfspeer, Handaxt …): wird geworfen, der Kämpfer bleibt stehen
  const throws = (p: CritPreset) => isThrown(p.stil, scene.distanz)
  const intro = phase.teil === 'start'
  // Angriffseffekt beim Treffer; fliegt schon ein Pfeil (Geschoss), zeigt der Standard nur den Einschlag
  const effectOf = (from: 'links' | 'rechts') => {
    const fx = animations.angriffseffekte[scene[from].art]
    return fx === 'waffenart' && movePreset(scene[from], critAnimations).stil === 'pfeil' ? 'impuls' : fx
  }
  // Kamera (E-106): beim Treffer zum Ziel, beim Krit näher; sonst ruhig
  const loading = phase.teil === 'aufladen' ? scene.schlaege[phase.i] : undefined
  // Krit-Move: Die Kamera startet beim Angreifer (Aufladen) und zieht mit dem Sturm bzw. Geschoss beschleunigt zum Ziel;
  // beim Einschlag ein kurzer Zoom-Stoß (kamera-krit)
  const camera = loading
    ? `kamera-auf-${loading.von}`
    : !current
      ? ''
      : phase.teil === 'krit-animation'
        ? `kamera-krit-sturm sturm-zu-${target}`
        : phase.teil === 'treffer' && current.treffer
          ? current.krit && animations.kritTeile.einschlag
            ? `kamera-krit kamera-zu-${target}`
            : `kamera-zu-${target}`
          : phase.teil === 'anlauf'
            ? 'kamera-nah'
            : ''
  const cutin = phase.teil === 'cutin' ? scene.schlaege[phase.i] : undefined

  const status = (s: 'links' | 'rechts') => {
    if (loading) return loading.von === s ? 'laedt-auf' : ''
    if (!current) return (phase.teil === 'ende' || phase.teil === 'raus') && hp[s] <= 0 ? 'faellt' : ''
    if (current.von === s)
      return customCrit ? (throws(customCrit) ? 'krit-angriff stil-wurf' : critAttackClass(customCrit.stil)) : `angreift-${phase.i % 2 ? 'b' : 'a'}`
    if (target === s && phase.teil === 'treffer')
      return current.treffer ? (current.krit && animations.kritTeile.einschlag ? 'krit-getroffen' : 'getroffen') : 'ausweichen'
    return ''
  }

  return (
    <div
      ref={shell}
      className={`szene-hintergrund ${calm ? 'ruhig' : ''} ${intro ? 'intro' : ''} ${phase.teil === 'raus' ? 'raus' : ''}`}
      onClick={done}
      role="dialog"
      aria-modal="true"
      aria-label={`Kampf: ${scene.rechts.name} gegen ${scene.links.name}`}
    >
      <div
        ref={stage}
        className={`szene ${critImpact ? 'krit-blitz' : ''} ${intro ? 'intro' : ''} ${phase.teil === 'raus' ? 'raus' : ''}`}
        data-schlaege={scene.schlaege.length}
        data-phase={`${phase.i}:${phase.teil}`}
      >
        {intro && !calm && <div className="speed-linien" />}
        {intro && !calm && <div className="intro-schnitt" />}
        {intro && !calm && <div className="intro-blitz" />}
        <div className={`szene-kamera ${camera}`}>
          <div className="szene-boden" />
          {(['links', 'rechts'] as const).map((s) => {
            const k = scene[s]
            const critMove = !!customCrit && current?.von === s
            const strikes = current?.von === s && (phase.teil === 'anlauf' || phase.teil === 'krit-animation' || phase.teil === 'treffer')
            const preset = movePreset(k, critAnimations)
            // Eigener Schlüssel je Krit-Move: zwei Krits derselben Seite hintereinander starten die Bewegung neu
            return (
              <div
                key={critMove ? `${s}-krit${phase.i}` : s}
                className={`kaempfer ${s} ${k.seite} ${RANGED_STYLES.has(preset.stil) || throws(preset) ? 'fern' : 'nah'} ${status(s)} ${intro ? 'kommt' : ''}`}
              >
                {k.bild ? <img src={k.bild} alt="" draggable={false} /> : <div className="silhouette">{k.kuerzel}</div>}
                {strikes && !calm && (
                  <WeaponInHand
                    key={`w${phase.i}`}
                    preset={preset}
                    art={k.art}
                    bilder={critAnimations.bilder}
                    modus={critMove ? 'krit' : 'normal'}
                    wurf={throws(preset)}
                  />
                )}
              </div>
            )
          })}
          {current && phase.teil === 'treffer' && !rangedCrit && (
            <div
              className={`effekt ${current.von === 'links' ? 'nach-rechts' : 'nach-links'} art-${scene[current.von].art} fx-${effectOf(current.von)} ${current.treffer ? '' : 'daneben'}`}
              key={`fx${phase.i}`}
            />
          )}
          {current && phase.teil === 'treffer' && (
            <div className={`zahl-pop ${target} ${current.treffer ? (current.krit ? 'krit' : 'treffer') : 'verfehlt'}`} key={`z${phase.i}`}>
              {current.treffer ? (current.krit ? `Kritisch! −${current.schaden}` : `−${current.schaden}`) : 'Verfehlt'}
              {current.zustaende.length > 0 && <span className="zustand-pop">{current.zustaende.join(' · ')}</span>}
            </div>
          )}
          {loading && <div className={`krit-glanz ${loading.von}`} key={`g${phase.i}`} />}
          {critImpact && target && (
            <>
              <div className={`krit-strahlen ${target}`} key={`s${phase.i}`} />
              <div className={`krit-welle ${target}`} key={`w${phase.i}`} />
            </>
          )}
          {current && !calm && (phase.teil === 'anlauf' || phase.teil === 'krit-animation') && (
            <Projectile
              key={`g${phase.i}`}
              stil={movePreset(scene[current.von], critAnimations).stil}
              von={current.von}
              art={scene[current.von].art}
              krit={phase.teil === 'krit-animation'}
            />
          )}
          {customCrit && current && target && phase.teil === 'treffer' && (
            <CritImpact key={`x${phase.i}`} stil={customCrit.stil} ziel={target} art={scene[current.von].art} />
          )}
          {current && (phase.teil === 'anlauf' || phase.teil === 'krit-animation') && (current.nachsetzen || current.procs.length > 0) && (
            <div className={`ansage ${current.von}`} key={`a${phase.i}`}>
              {[current.nachsetzen ? 'Nachsetzen!' : '', ...current.procs].filter(Boolean).join(' · ')}
            </div>
          )}
        </div>
        {customCrit && current && phase.teil === 'krit-animation' && <div className={`krit-sturm-linien von-${current.von}`} key={`l${phase.i}`} />}
        {cutin && (
          <div className={`krit-cutin von-${cutin.von}`} key={`c${phase.i}`}>
            <div className={`cutin-streifen oben ${scene[cutin.von].seite}`} />
            <div className={`cutin-streifen unten ${scene[cutin.von].seite}`} />
            <div className={`cutin-band ${scene[cutin.von].seite}`}>
              <div className="cutin-linien" />
              {scene[cutin.von].krit ? (
                <div
                  className={`cutin-gesicht ${scene[cutin.von].krit!.ausschnitt?.form ?? 'kreis'}`}
                  style={cropStyle(scene[cutin.von].krit!.url, scene[cutin.von].krit!.ausschnitt)}
                >
                  <div className="cutin-glanz" />
                </div>
              ) : (
                <div className="cutin-gesicht kreis ohne-bild">
                  {scene[cutin.von].kuerzel}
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
            const k = scene[s]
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
          <span>Klick, Leertaste oder Esc: überspringen{more > 0 ? ` · noch ${more} Kampf${more > 1 ? 'e' : ''}` : ''}</span>
          <label>
            Kampfszenen{' '}
            <select value={setting} onChange={(e) => setSetting(e.target.value as SceneSetting)} aria-label="Kampfszenen">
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
const KINDS = ['schwert', 'lanze', 'axt', 'bogen', 'faust', 'wunschmagie', 'willensmagie', 'stab'] as const
export function ScenePrewarm({ bild: image }: { bild?: string | null }) {
  const [an, setAn] = useState(false)
  useEffect(() => {
    if (typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const start = setTimeout(() => setAn(true), 700)
    const end = setTimeout(() => setAn(false), 2200)
    return () => (clearTimeout(start), clearTimeout(end))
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
          <div className="kaempfer links spieler nah kommt laedt-auf">{image ? <img src={image} alt="" /> : <div className="silhouette">A</div>}</div>
          <div className="kaempfer rechts gegner fern krit-getroffen">
            <div className="silhouette">B</div>
          </div>
          {KINDS.map((a) => (
            <div key={a} className={`effekt nach-rechts art-${a}`} />
          ))}
          <div className="zahl-pop rechts krit">Kritisch! −9</div>
        </div>
        <div className="krit-cutin von-links">
          <div className="cutin-streifen oben spieler" />
          <div className="cutin-band spieler">
            <div className="cutin-linien" />
            <div className="cutin-gesicht kreis" style={image ? cropStyle(image, null) : undefined}>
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
