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

export type SceneSetting = 'on' | 'bosses' | 'off'
const KEY = 'faden_combat_scene'

export function readSceneSetting(): SceneSetting {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'bosses' || v === 'bosse' ? 'bosses' : v === 'off' || v === 'aus' ? 'off' : 'on'
  } catch {
    return 'on'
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
  abbreviation: string
  side: UnitState['side']
  image: string | null
  /** Bild und Ausschnitt für die Krit-Einblendung (E-107). */
  crit: { url: string; crop: Crop | null } | null
  hpStart: number
  maxHp: number
  weapon: string
  weaponId: string
  kind: WeaponType
}
interface StrikeStep {
  from: 'left' | 'right'
  hits: boolean
  crit: boolean
  damage: number
  hpAfter: number
  followUp: boolean
  statuses: string[]
  procs: string[]
}
interface Scene {
  seq: number
  /** Abstand der Kämpfer in Feldern: ab 2 wird eine Nahkampfwaffe geworfen. */
  dist: number
  left: Fighter
  right: Fighter
  strikes: StrikeStep[]
  boss: boolean
}

const PROC_NAME: Record<string, string> = {
  second_strike: 'Zweiter Schlag',
  halve_damage: 'Schaden halbiert',
  halve_defense: 'Abwehr durchbrochen',
  damage_plus_50: 'Wucht',
  guaranteed_crit: 'Sicherer Krit',
  heal_from_damage: 'Lebensraub',
  damage_plus_30: 'Wucht',
  survive: 'Knapp davon',
}

const imageKey = (e: UnitState) => (e.source.kind === 'character' ? `figur_${e.source.id}` : `gegner_${e.source.template}`)
const isBoss = (e: UnitState) => e.source.kind === 'enemy' && content.enemies.get(e.source.template)?.role === 'boss'

/** Aus dem Ereignis und dem Stand danach eine abspielbare Szene bauen. */
export function sceneOff(
  ev: Extract<StoredEvent['event'], { type: 'combat' }>,
  seq: number,
  gameState: GameState,
  images: Record<string, number>,
): Scene | null {
  const a = gameState.units[ev.attacker]
  const d = gameState.units[ev.defender]
  if (!a || !d) return null
  // HP vor dem Kampf: aus dem ersten Schlag gegen die Einheit zurückrechnen (sonst unverändert = HP danach)
  const before = (who: 'attacker' | 'defender', u: UnitState) => {
    const firstOne = ev.strikes.find((s: Strike) => s.by !== who)
    if (!firstOne) return u.hp
    return firstOne.targetHpAfter + (firstOne.hit ? firstOne.damage : 0)
  }
  const fighter = (u: UnitState, who: 'attacker' | 'defender', weaponId: string): Fighter => {
    const w = content.weapons.get(weaponId)
    const v = images[imageKey(u)]
    return {
      id: u.id,
      name: u.name,
      abbreviation: u.abbreviation,
      side: u.side,
      image: v ? `/api/images/${imageKey(u)}?v=${v}` : null,
      crit: critImage(imageKey(u), images, gameState),
      hpStart: Math.min(u.maxHp, before(who, u)),
      maxHp: u.maxHp,
      weapon: w?.name ?? weaponId,
      weaponId: weaponId,
      kind: w?.kind ?? 'fist',
    }
  }
  const ka = fighter(a, 'attacker', ev.weapon)
  const kd = fighter(d, 'defender', d.weapon)
  // Wessen Phase läuft, steht links; kämpfen ausnahmsweise zwei derselben Seite, steht der Angreifer links
  const attackerLeft = a.side === gameState.phase || d.side !== gameState.phase
  const sideOf = (by: Strike['by']): 'left' | 'right' => ((by === 'attacker') === attackerLeft ? 'left' : 'right')
  return {
    seq,
    dist: ev.dist,
    left: attackerLeft ? ka : kd,
    right: attackerLeft ? kd : ka,
    strikes: ev.strikes.map((s: Strike) => ({
      from: sideOf(s.by),
      hits: s.hit,
      crit: s.crit,
      damage: s.damage,
      hpAfter: s.targetHpAfter,
      followUp: s.followUp,
      statuses: (s.status ?? []).map(hitStatus),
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
  log: log,
  state: gameState,
  images: images,
  critAnimations: critAnimations,
  paused: paused = false,
  shownUntil: shownUntil,
}: {
  log: StoredEvent[]
  state: GameState
  images: Record<string, number>
  critAnimations: CritAnimationsResponse
  /** Wartet, solange ein Kampfgespräch läuft (E-133). */
  paused?: boolean
  /** Alles bis zu dieser Protokollnummer ist gezeigt (keine Szene mehr offen); die Karte zieht dann nach (E-137). */
  shownUntil?: (seq: number) => void
}) {
  const seen = useRef<number | null>(null)
  const [queue, setQueue] = useState<Scene[]>([])
  const empty = useRef(true)
  empty.current = queue.length === 0
  const report = useRef(shownUntil)
  report.current = shownUntil
  const [setting, setSetting] = useState<SceneSetting>(readSceneSetting)
  const animations = useCombatSceneSettings()
  usePreloadCritImages([...Object.values(critAnimations.types), ...Object.values(critAnimations.weapons)], critAnimations.images)

  useEffect(() => {
    const last = log.at(-1)?.seq ?? 0
    if (seen.current === null) {
      seen.current = last // nur, was ab jetzt live passiert
      report.current?.(last)
      return
    }
    // Nach „Zurücknehmen“ ist das Protokoll kürzer: dort weiterzählen
    if (last < seen.current) seen.current = last
    const isNew = log.filter((e) => e.seq > seen.current! && e.event.type === 'combat')
    seen.current = Math.max(seen.current, last)
    const current = readSceneSetting()
    const scenes =
      current === 'off'
        ? []
        : isNew
            .map((e) => sceneOff(e.event as Extract<typeof e.event, { type: 'combat' }>, e.seq, gameState, images))
            .filter((s): s is Scene => !!s && (current === 'on' || s.boss))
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
      scene={scene}
      done={further}
      more={queue.length - 1}
      setting={setting}
      animations={animations}
      critAnimations={critAnimations}
      setSetting={(v) => {
        writeSceneSetting(v)
        setSetting(v)
        if (v === 'off') setQueue([])
      }}
    />
  )
}

/** Waffen-Move des Kämpfers (für jeden Schlag, beim Krit größer). */
const movePreset = (k: Fighter, p: CritAnimationsResponse): CritPreset => presetOf(k.weaponId, k.kind, p)

type Phase = { i: number; part: 'start' | 'cutin' | 'charge' | 'windup' | 'critMove' | 'hits' | 'end' | 'exit' }

function Stage({
  scene: scene,
  done: done,
  more: more,
  setting: setting,
  animations: animations,
  critAnimations: critAnimations,
  setSetting: setSetting,
}: {
  scene: Scene
  done: () => void
  more: number
  setting: SceneSetting
  animations: ReturnType<typeof useCombatSceneSettings>
  critAnimations: CritAnimationsResponse
  setSetting: (v: SceneSetting) => void
}) {
  const [phase, setPhase] = useState<Phase>({ i: 0, part: 'start' })
  const calm = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches

  // Ablauf: Auftakt, dann je Schlag (ggf. Krit-Einblendung →) Anlauf → Treffer, am Ende kurz stehen bleiben
  useEffect(() => {
    const n = scene.strikes.length
    const timer: Array<ReturnType<typeof setTimeout>> = []
    let t = (calm ? 350 : INTRO_MS) / animations.attackSpeed
    scene.strikes.forEach((s, i) => {
      if (s.crit && s.hits && !calm && animations.critParts.cutin) {
        timer.push(setTimeout(() => setPhase({ i, part: 'cutin' }), t))
        t += CRIT_CUTIN_MS / animations.critSpeed
      }
      if (s.crit && s.hits && !calm && animations.critParts.charge) {
        timer.push(setTimeout(() => setPhase({ i, part: 'charge' }), t))
        t += CRIT_CHARGE_MS / animations.critSpeed
      }
      const preset = s.crit && s.hits && !calm && animations.critParts.impact ? movePreset(scene[s.from], critAnimations) : undefined
      if (preset) {
        const flow = critTimings(t, animations.critSpeed)
        timer.push(setTimeout(() => setPhase({ i, part: 'critMove' }), flow.animationStart))
        timer.push(setTimeout(() => setPhase({ i, part: 'hits' }), flow.hits))
        t = flow.nextStrike
      } else {
        const windup = t
        timer.push(setTimeout(() => setPhase({ i, part: 'windup' }), windup))
        timer.push(setTimeout(() => setPhase({ i, part: 'hits' }), windup + 330 / animations.attackSpeed))
        const hasCritEffect = animations.critParts.cutin || animations.critParts.charge
        t += STRIKE_MS / animations.attackSpeed + (s.crit && s.hits && !calm && hasCritEffect ? CRIT_AFTER_MS / animations.critSpeed : 0)
      }
    })
    timer.push(setTimeout(() => setPhase({ i: n, part: 'end' }), t))
    const out = t + (END_MS + (n === 0 ? 600 : 0)) / animations.attackSpeed
    if (!calm) timer.push(setTimeout(() => setPhase({ i: n, part: 'exit' }), out))
    timer.push(setTimeout(done, out + (calm ? 0 : OUT_MS / animations.attackSpeed)))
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
      animation.playbackRate = isCrit ? animations.critSpeed : animations.attackSpeed
    }
  }, [animations.attackSpeed, animations.critSpeed])
  useLayoutEffect(() => {
    speedSet.current = new WeakSet()
  }, [setSpeedValue])
  useLayoutEffect(setSpeedValue, [phase, setSpeedValue])
  useLayoutEffect(() => {
    const attacker = scene[scene.strikes[0]?.from ?? 'left'].id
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
  useEffect(() => sfx('combat_start'), [scene])
  useEffect(() => {
    if (phase.part === 'windup' || phase.part === 'critMove') {
      const s = scene.strikes[phase.i]
      // Schwung setzt ein, wenn die Figur nach dem Ausholen losstürmt
      if (s)
        sfx(
          `strike_${scene[s.from].kind}` as Parameters<typeof sfx>[0],
          phase.part === 'critMove' ? 0.06 / animations.critSpeed : 0.18 / animations.attackSpeed,
        )
    } else if (phase.part === 'hits') {
      const s = scene.strikes[phase.i]
      if (s) sfx(s.hits ? (s.crit ? 'crit' : 'hit') : 'miss')
    } else if (phase.part === 'cutin') {
      sfx('crit_callout')
    } else if (phase.part === 'charge') {
      sfx('crit_charge')
    } else if (phase.part === 'end') {
      const last = scene.strikes.at(-1)
      if (last && last.hpAfter <= 0) sfx('fall')
    }
  }, [phase, scene, animations.attackSpeed, animations.critSpeed])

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
  const hp = { left: scene.left.hpStart, right: scene.right.hpStart }
  scene.strikes.forEach((s, i) => {
    const resolved = i < phase.i || (i === phase.i && (phase.part === 'hits' || phase.part === 'end' || phase.part === 'exit'))
    if (resolved) hp[s.from === 'left' ? 'right' : 'left'] = s.hpAfter
  })
  const current = phase.part === 'windup' || phase.part === 'critMove' || phase.part === 'hits' ? scene.strikes[phase.i] : undefined
  const target = current ? (current.from === 'left' ? 'right' : 'left') : null
  const crit = current?.crit && current.hits && phase.part === 'hits'
  const critImpact = !!crit && animations.critParts.impact
  const customCrit: CritPreset | undefined =
    !calm && current?.crit && current.hits && animations.critParts.impact ? movePreset(scene[current.from], critAnimations) : undefined
  const rangedCrit = !!customCrit && RANGED_STYLES.has(customCrit.style)
  // Nahkampfwaffe auf Abstand (Wurfspeer, Handaxt …): wird geworfen, der Kämpfer bleibt stehen
  const throws = (p: CritPreset) => isThrown(p.style, scene.dist)
  const intro = phase.part === 'start'
  // Angriffseffekt beim Treffer; fliegt schon ein Pfeil (Geschoss), zeigt der Standard nur den Einschlag
  const effectOf = (from: 'left' | 'right') => {
    const fx = animations.attackEffects[scene[from].kind]
    return fx === 'weapon' && movePreset(scene[from], critAnimations).style === 'arrow' ? 'pulse' : fx
  }
  // Kamera (E-106): beim Treffer zum Ziel, beim Krit näher; sonst ruhig
  const loading = phase.part === 'charge' ? scene.strikes[phase.i] : undefined
  // Krit-Move: Die Kamera startet beim Angreifer (Aufladen) und zieht mit dem Sturm bzw. Geschoss beschleunigt zum Ziel;
  // beim Einschlag ein kurzer Zoom-Stoß (kamera-krit)
  const camera = loading
    ? `kamera-auf-${loading.from}`
    : !current
      ? ''
      : phase.part === 'critMove'
        ? `kamera-krit-sturm sturm-zu-${target}`
        : phase.part === 'hits' && current.hits
          ? current.crit && animations.critParts.impact
            ? `kamera-krit kamera-zu-${target}`
            : `kamera-zu-${target}`
          : phase.part === 'windup'
            ? 'kamera-nah'
            : ''
  const cutin = phase.part === 'cutin' ? scene.strikes[phase.i] : undefined

  const status = (s: 'left' | 'right') => {
    if (loading) return loading.from === s ? 'laedt-auf' : ''
    if (!current) return (phase.part === 'end' || phase.part === 'exit') && hp[s] <= 0 ? 'faellt' : ''
    if (current.from === s)
      return customCrit ? (throws(customCrit) ? 'krit-angriff stil-wurf' : critAttackClass(customCrit.style)) : `angreift-${phase.i % 2 ? 'b' : 'a'}`
    if (target === s && phase.part === 'hits')
      return current.hits ? (current.crit && animations.critParts.impact ? 'krit-getroffen' : 'getroffen') : 'ausweichen'
    return ''
  }

  return (
    <div
      ref={shell}
      className={`szene-hintergrund ${calm ? 'ruhig' : ''} ${intro ? 'intro' : ''} ${phase.part === 'exit' ? 'raus' : ''}`}
      onClick={done}
      role="dialog"
      aria-modal="true"
      aria-label={`Kampf: ${scene.right.name} gegen ${scene.left.name}`}
    >
      <div
        ref={stage}
        className={`szene ${critImpact ? 'krit-blitz' : ''} ${intro ? 'intro' : ''} ${phase.part === 'exit' ? 'raus' : ''}`}
        data-schlaege={scene.strikes.length}
        data-phase={`${phase.i}:${phase.part}`}
      >
        {intro && !calm && <div className="speed-linien" />}
        {intro && !calm && <div className="intro-schnitt" />}
        {intro && !calm && <div className="intro-blitz" />}
        <div className={`szene-kamera ${camera}`}>
          <div className="szene-boden" />
          {(['left', 'right'] as const).map((s) => {
            const k = scene[s]
            const critMove = !!customCrit && current?.from === s
            const strikes = current?.from === s && (phase.part === 'windup' || phase.part === 'critMove' || phase.part === 'hits')
            const preset = movePreset(k, critAnimations)
            // Eigener Schlüssel je Krit-Move: zwei Krits derselben Seite hintereinander starten die Bewegung neu
            return (
              <div
                key={critMove ? `${s}-krit${phase.i}` : s}
                className={`kaempfer ${s} ${k.side} ${RANGED_STYLES.has(preset.style) || throws(preset) ? 'fern' : 'nah'} ${status(s)} ${intro ? 'kommt' : ''}`}
              >
                {k.image ? <img src={k.image} alt="" draggable={false} /> : <div className="silhouette">{k.abbreviation}</div>}
                {strikes && !calm && (
                  <WeaponInHand
                    key={`w${phase.i}`}
                    preset={preset}
                    kind={k.kind}
                    images={critAnimations.images}
                    mode={critMove ? 'crit' : 'normal'}
                    roll={throws(preset)}
                  />
                )}
              </div>
            )
          })}
          {current && phase.part === 'hits' && !rangedCrit && (
            <div
              className={`effekt ${current.from === 'left' ? 'nach-right' : 'nach-left'} art-${scene[current.from].kind} fx-${effectOf(current.from)} ${current.hits ? '' : 'daneben'}`}
              key={`fx${phase.i}`}
            />
          )}
          {current && phase.part === 'hits' && (
            <div className={`zahl-pop ${target} ${current.hits ? (current.crit ? 'krit' : 'treffer') : 'verfehlt'}`} key={`z${phase.i}`}>
              {current.hits ? (current.crit ? `Kritisch! −${current.damage}` : `−${current.damage}`) : 'Verfehlt'}
              {current.statuses.length > 0 && <span className="zustand-pop">{current.statuses.join(' · ')}</span>}
            </div>
          )}
          {loading && <div className={`krit-glanz ${loading.from}`} key={`g${phase.i}`} />}
          {critImpact && target && (
            <>
              <div className={`krit-strahlen ${target}`} key={`s${phase.i}`} />
              <div className={`krit-welle ${target}`} key={`w${phase.i}`} />
            </>
          )}
          {current && !calm && (phase.part === 'windup' || phase.part === 'critMove') && (
            <Projectile
              key={`g${phase.i}`}
              style={movePreset(scene[current.from], critAnimations).style}
              from={current.from}
              kind={scene[current.from].kind}
              crit={phase.part === 'critMove'}
            />
          )}
          {customCrit && current && target && phase.part === 'hits' && (
            <CritImpact key={`x${phase.i}`} style={customCrit.style} target={target} kind={scene[current.from].kind} />
          )}
          {current && (phase.part === 'windup' || phase.part === 'critMove') && (current.followUp || current.procs.length > 0) && (
            <div className={`ansage ${current.from}`} key={`a${phase.i}`}>
              {[current.followUp ? 'Nachsetzen!' : '', ...current.procs].filter(Boolean).join(' · ')}
            </div>
          )}
        </div>
        {customCrit && current && phase.part === 'critMove' && <div className={`krit-sturm-linien von-${current.from}`} key={`l${phase.i}`} />}
        {cutin && (
          <div className={`krit-cutin von-${cutin.from}`} key={`c${phase.i}`}>
            <div className={`cutin-streifen oben ${scene[cutin.from].side}`} />
            <div className={`cutin-streifen unten ${scene[cutin.from].side}`} />
            <div className={`cutin-band ${scene[cutin.from].side}`}>
              <div className="cutin-linien" />
              {scene[cutin.from].crit ? (
                <div
                  className={`cutin-gesicht ${scene[cutin.from].crit!.crop?.form ?? 'circle'}`}
                  style={cropStyle(scene[cutin.from].crit!.url, scene[cutin.from].crit!.crop)}
                >
                  <div className="cutin-glanz" />
                </div>
              ) : (
                <div className="cutin-gesicht circle ohne-bild">
                  {scene[cutin.from].abbreviation}
                  <div className="cutin-glanz" />
                </div>
              )}
              <span className="cutin-text">Kritisch!</span>
            </div>
            <div className="cutin-weiss" />
          </div>
        )}
        <div className="szene-leisten">
          {(['left', 'right'] as const).map((s) => {
            const k = scene[s]
            return (
              <div key={s} className={`leiste ${s} ${k.side}`}>
                <div className="leiste-kopf">
                  <strong>{k.name}</strong>
                  <span>{k.weapon}</span>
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
const KINDS = ['sword', 'lance', 'axe', 'bow', 'fist', 'wish_magic', 'will_magic', 'staff'] as const
export function ScenePrewarm({ image: image }: { image?: string | null }) {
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
        <div className="szene-kamera kamera-krit kamera-zu-right">
          <div className="szene-boden" />
          <div className="krit-glanz left" />
          <div className="krit-strahlen right" />
          <div className="krit-welle right" />
          <div className="kaempfer left player nah kommt laedt-auf">{image ? <img src={image} alt="" /> : <div className="silhouette">A</div>}</div>
          <div className="kaempfer right enemy fern krit-getroffen">
            <div className="silhouette">B</div>
          </div>
          {KINDS.map((a) => (
            <div key={a} className={`effekt nach-right art-${a}`} />
          ))}
          <div className="zahl-pop right krit">Kritisch! −9</div>
        </div>
        <div className="krit-cutin von-left">
          <div className="cutin-streifen oben player" />
          <div className="cutin-band player">
            <div className="cutin-linien" />
            <div className="cutin-gesicht circle" style={image ? cropStyle(image, null) : undefined}>
              <div className="cutin-glanz" />
            </div>
            <span className="cutin-text">Kritisch!</span>
          </div>
        </div>
        <div className="szene-leisten">
          <div className="leiste left player">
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
