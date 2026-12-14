/**
 * Combat scene (2c-2, E-81, E-82): appears for every exchange of blows arriving live.
 * On the left is the side whose phase is running (player phase: allies left, enemy phase: enemies left), E-91. Each strike: run-up, weapon effect, hit/dodge, damage, HP bar.
 * The rolls are already in the event – the scene only plays them back. Skip with click, Space or Esc.
 */
import { useImages } from '../../lib/gameContext.tsx'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { sfx } from '../audio/sfx.ts'
import type { Strike, WeaponType } from '@faden/rules'
import type { Crop, UnitState, StoredEvent, GameState } from '@faden/game'
import type { CritAnimationsResponse, CritPreset } from '@faden/shared'
import { content, hitStatus } from '../../lib/content.ts'
import { critImage, cropStyle, dialogueImage } from '../../components/Crop.tsx'
import { cutout, prepareCutouts, readyCutout, type Cutout } from '../../lib/cutout.ts'
import { CRIT_CHARGE_MS, CRIT_CUTIN_MS, critTimings, useCombatSceneSettings } from './combatSceneSettings.ts'
import { RANGED_STYLES, Projectile, isThrown, CritImpact, WeaponInHand, critAttackClass, presetOf, usePreloadCritImages } from './CritAnimation.tsx'
import { useKeyLayer } from '../../hooks/useKeyLayer.ts'
import { unitImageKey } from '@faden/shared'
import './combatScene.css'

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
const sceneListeners = new Set<(v: SceneSetting) => void>()
export function writeSceneSetting(v: SceneSetting) {
  try {
    localStorage.setItem(KEY, v)
  } catch {
    /* does not matter */
  }
  for (const l of sceneListeners) l(v)
}
/** When fight scenes are shown; follows changes from the settings dialog and from the scene itself. */
export function useSceneSetting(): SceneSetting {
  const [v, setV] = useState<SceneSetting>(readSceneSetting)
  useEffect(() => {
    sceneListeners.add(setV)
    return () => void sceneListeners.delete(setV)
  }, [])
  return v
}

interface Fighter {
  id: string
  name: string
  abbreviation: string
  side: UnitState['side']
  /** Face in the round token: the same as in the combat dialogue (E-137). */
  face: { url: string; crop: Crop | null } | null
  /** Close-up in the crit bar: the own crit image, otherwise the portrait, with its crit crop. */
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
  /** Distance between the fighters in tiles: from 2 on, a melee weapon is thrown. */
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

/** Elements whose animations run at the crit speed (settings); all others run at the attack speed. */
export const CRIT_ANIMATION_SELECTOR = [
  '.crit-cutin',
  '.crit-gleam',
  '.crit-rays',
  '.crit-wave',
  '.crit-explosion',
  '.crit-cut',
  '.crit-missile',
  '.crit-weapon',
  '.crit-attack',
  '.crit-storm-lines',
  '.camera-crit-storm',
  '.camera-crit',
  '.crit-flash',
  '.charging',
  '.crit-struck',
  '.number-pop.crit',
].join(', ')

const imageKey = (e: UnitState) => unitImageKey(e.source)
const isBoss = (e: UnitState) => e.source.kind === 'enemy' && content.enemies.get(e.source.template)?.role === 'boss'

/** Build a playable scene from the event and the state after it. */
export function sceneOff(
  ev: Extract<StoredEvent['event'], { type: 'combat' }>,
  seq: number,
  gameState: GameState,
  images: Record<string, number>,
): Scene | null {
  const a = gameState.units[ev.attacker]
  const d = gameState.units[ev.defender]
  if (!a || !d) return null
  // HP before the fight: work back from the first strike against the unit (otherwise unchanged = HP after)
  const before = (who: 'attacker' | 'defender', u: UnitState) => {
    const firstOne = ev.strikes.find((s: Strike) => s.by !== who)
    if (!firstOne) return u.hp
    return firstOne.targetHpAfter + (firstOne.hit ? firstOne.damage : 0)
  }
  const fighter = (u: UnitState, who: 'attacker' | 'defender', weaponId: string): Fighter => {
    const w = content.weapons.get(weaponId)
    return {
      id: u.id,
      name: u.name,
      abbreviation: u.abbreviation,
      side: u.side,
      face: dialogueImage(imageKey(u), images, gameState),
      crit: critImage(imageKey(u), images, gameState),
      hpStart: Math.min(u.maxHp, before(who, u)),
      maxHp: u.maxHp,
      weapon: w?.name ?? weaponId,
      weaponId,
      kind: w?.kind ?? 'fist',
    }
  }
  const ka = fighter(a, 'attacker', ev.weapon)
  const kd = fighter(d, 'defender', d.weapon)
  // Whoever's phase is running stands on the left; if two of the same side fight, the attacker stands on the left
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
/** Opening (E-106): zoom from the map, speed lines, entrance of the fighters. */
const INTRO_MS = 1000
/** Crit without its own crit move (impact off): hold a little longer after the hit. */
const CRIT_AFTER_MS = 250
/** Hold briefly after the last strike, then back to the map (E-106). */
const END_MS = 520
const OUT_MS = 340

export function CombatScene({
  log,
  state: gameState,
  critAnimations,
  paused = false,
  shownUntil,
}: {
  log: StoredEvent[]
  state: GameState
  critAnimations: CritAnimationsResponse
  /** Waits while a combat dialogue is running (E-133). */
  paused?: boolean
  /** Everything up to this log number has been shown (no scene left open); the map then catches up (E-137). */
  shownUntil?: (seq: number) => void
}) {
  const images = useImages()
  const seen = useRef<number | null>(null)
  const [queue, setQueue] = useState<Scene[]>([])
  const empty = useRef(true)
  empty.current = queue.length === 0
  const report = useRef(shownUntil)
  report.current = shownUntil
  const setting = useSceneSetting()
  // Switched off in the settings: drop the scenes still waiting
  useEffect(() => {
    if (setting === 'off') setQueue([])
  }, [setting])
  const animations = useCombatSceneSettings()
  usePreloadCritImages([...Object.values(critAnimations.types), ...Object.values(critAnimations.weapons)], critAnimations.images)
  // Cut-outs for the crit bar, prepared while idle so a crit never waits
  const critUrls = Object.values(gameState.units)
    .map((u) => critImage(imageKey(u), images, gameState)?.url)
    .filter((u): u is string => !!u)
    .sort()
    .join('|')
  useEffect(() => {
    if (critUrls) prepareCutouts(critUrls.split('|'))
  }, [critUrls])

  useEffect(() => {
    const last = log.at(-1)?.seq ?? 0
    if (seen.current === null) {
      seen.current = last // only what happens live from now on
      report.current?.(last)
      return
    }
    // After “Undo” the log is shorter: continue counting from there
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
  // Last scene over (or turned off): the map may catch up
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
        if (v === 'off') setQueue([])
      }}
    />
  )
}

/** Weapon move of the fighter (for every strike, bigger on a crit). */
const movePreset = (k: Fighter, p: CritAnimationsResponse): CritPreset => presetOf(k.weaponId, k.kind, p)

type Phase = { i: number; part: 'start' | 'cutin' | 'charge' | 'windup' | 'critMove' | 'hits' | 'end' | 'exit' }

function Stage({
  scene,
  done,
  more,
  setting,
  animations,
  critAnimations,
  setSetting,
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

  // Sequence: opening, then per strike (optionally crit overlay →) run-up → hit, hold briefly at the end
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

  // Zoom from the map (E-106): the scene grows out of the attacker's token
  const shell = useRef<HTMLDivElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  // Tempo (settings): every animation gets its tempo exactly once, as soon as it is created.
  // Running animations are not touched (otherwise they jump on every phase change).
  const speedSet = useRef(new WeakSet<Animation>())
  const setSpeedValue = useCallback(() => {
    const root = stage.current
    if (!root) return
    for (const animation of root.getAnimations({ subtree: true })) {
      if (speedSet.current.has(animation)) continue
      speedSet.current.add(animation)
      const effect = animation.effect
      if (!(effect instanceof KeyframeEffect) || !(effect.target instanceof Element)) continue
      const isCrit = !!effect.target.closest(CRIT_ANIMATION_SELECTOR)
      animation.playbackRate = isCrit ? animations.critSpeed : animations.attackSpeed
    }
  }, [animations.attackSpeed, animations.critSpeed])
  useLayoutEffect(() => {
    speedSet.current = new WeakSet()
  }, [setSpeedValue])
  useLayoutEffect(setSpeedValue, [phase, setSpeedValue])
  useLayoutEffect(() => {
    const attacker = scene[scene.strikes[0]?.from ?? 'left'].id
    const marker = document.querySelector(`.marker[data-id="${CSS.escape(attacker)}"]`)
    // Measure the unrotated position: getBoundingClientRect would already be shrunk by the zoom animation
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

  // Sounds: opening, per strike weapon + impact, falling at the end
  useEffect(() => sfx('combat_start'), [scene])
  useEffect(() => {
    if (phase.part === 'windup' || phase.part === 'critMove') {
      const s = scene.strikes[phase.i]
      // Momentum sets in when the character charges off after winding up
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

  // Skipping
  useKeyLayer(
    (e) => {
      if (e.key !== 'Escape' && e.key !== ' ' && e.key !== 'Enter') return false
      done()
      return true
    },
    { level: 'scene' },
  )

  // HP after all strikes resolved so far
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
  // Melee weapon at a distance (javelin, hand axe …): it is thrown, the fighter stays in place
  const throws = (p: CritPreset) => isThrown(p.style, scene.dist)
  const intro = phase.part === 'start'
  // Attack effect on hit; if an arrow (projectile) is already flying, the default shows only the impact
  const effectOf = (from: 'left' | 'right') => {
    const fx = animations.attackEffects[scene[from].kind]
    return fx === 'weapon' && movePreset(scene[from], critAnimations).style === 'arrow' ? 'pulse' : fx
  }
  // Camera (E-106): on a hit toward the target, closer on a crit; otherwise still
  const loading = phase.part === 'charge' ? scene.strikes[phase.i] : undefined
  // Crit move: the camera starts at the attacker (charging) and accelerates to the target along with the charge or projectile;
  // on impact a short zoom punch (kamera-krit)
  const camera = loading
    ? `camera-on-${loading.from}`
    : !current
      ? ''
      : phase.part === 'critMove'
        ? `camera-crit-storm storm-to-${target}`
        : phase.part === 'hits' && current.hits
          ? current.crit && animations.critParts.impact
            ? `camera-crit camera-to-${target}`
            : `camera-to-${target}`
          : phase.part === 'windup'
            ? 'camera-near'
            : ''
  const cutin = phase.part === 'cutin' ? scene.strikes[phase.i] : undefined

  const status = (s: 'left' | 'right') => {
    if (loading) return loading.from === s ? 'charging' : ''
    if (!current) return (phase.part === 'end' || phase.part === 'exit') && hp[s] <= 0 ? 'falling' : ''
    if (current.from === s)
      return customCrit ? (throws(customCrit) ? 'crit-attack style-throw' : critAttackClass(customCrit.style)) : `attacking-${phase.i % 2 ? 'b' : 'a'}`
    if (target === s && phase.part === 'hits') return current.hits ? (current.crit && animations.critParts.impact ? 'crit-struck' : 'struck') : 'avoid'
    return ''
  }

  return (
    <div
      ref={shell}
      className={`scene-backdrop ${calm ? 'calm' : ''} ${intro ? 'intro' : ''} ${phase.part === 'exit' ? 'out' : ''}`}
      onClick={done}
      role="dialog"
      aria-modal="true"
      aria-label={`Kampf: ${scene.right.name} gegen ${scene.left.name}`}
    >
      <div
        ref={stage}
        className={`scene ${critImpact ? 'crit-flash' : ''} ${intro ? 'intro' : ''} ${phase.part === 'exit' ? 'out' : ''}`}
        data-schlaege={scene.strikes.length}
        data-phase={`${phase.i}:${phase.part}`}
      >
        {intro && !calm && <div className="speed-lines" />}
        {intro && !calm && <div className="intro-cut" />}
        {intro && !calm && <div className="intro-flash" />}
        <div className={`scene-camera ${camera}`}>
          <div className="scene-ground" />
          {(['left', 'right'] as const).map((s) => {
            const k = scene[s]
            const critMove = !!customCrit && current?.from === s
            const strikes = current?.from === s && (phase.part === 'windup' || phase.part === 'critMove' || phase.part === 'hits')
            const preset = movePreset(k, critAnimations)
            // Own key per crit move: two crits of the same side in a row restart the motion
            return (
              <div
                key={critMove ? `${s}-krit${phase.i}` : s}
                className={`fighter ${s} ${k.side} ${RANGED_STYLES.has(preset.style) || throws(preset) ? 'far' : 'near'} ${status(s)} ${intro ? 'incoming' : ''}`}
              >
                <Token face={k.face} abbreviation={k.abbreviation} />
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
              className={`effect ${current.from === 'left' ? 'to-right' : 'to-left'} kind-${scene[current.from].kind} fx-${effectOf(current.from)} ${current.hits ? '' : 'miss'}`}
              key={`fx${phase.i}`}
            />
          )}
          {current && phase.part === 'hits' && (
            <div className={`number-pop ${target} ${current.hits ? (current.crit ? 'crit' : 'hit') : 'missed'}`} key={`z${phase.i}`}>
              {current.hits ? (current.crit ? `Kritisch! −${current.damage}` : `−${current.damage}`) : 'Verfehlt'}
              {current.statuses.length > 0 && <span className="state-pop">{current.statuses.join(' · ')}</span>}
            </div>
          )}
          {loading && <div className={`crit-gleam ${loading.from}`} key={`g${phase.i}`} />}
          {critImpact && target && (
            <>
              <div className={`crit-rays ${target}`} key={`s${phase.i}`} />
              <div className={`crit-wave ${target}`} key={`w${phase.i}`} />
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
            <div className={`announcement ${current.from}`} key={`a${phase.i}`}>
              {[current.followUp ? 'Nachsetzen!' : '', ...current.procs].filter(Boolean).join(' · ')}
            </div>
          )}
        </div>
        {customCrit && current && phase.part === 'critMove' && <div className={`crit-storm-lines from-${current.from}`} key={`l${phase.i}`} />}
        {cutin && (
          <div className={`crit-cutin from-${cutin.from}`} key={`c${phase.i}`}>
            <div className={`cutin-stripe top ${scene[cutin.from].side}`} />
            <div className={`cutin-stripe bottom ${scene[cutin.from].side}`} />
            <div className={`cutin-band ${scene[cutin.from].side}`}>
              <div className="cutin-lines" />
              <CritArt crit={scene[cutin.from].crit} abbreviation={scene[cutin.from].abbreviation} />
              <span className="cutin-text">Kritisch!</span>
            </div>
            <div className="cutin-white" />
          </div>
        )}
        <div className="scene-strips">
          {(['left', 'right'] as const).map((s) => {
            const k = scene[s]
            return (
              <div key={s} className={`strip ${s} ${k.side}`}>
                <div className="strip-header">
                  <strong>{k.name}</strong>
                  <span>{k.weapon}</span>
                </div>
                <div className="hp-line-row">
                  <span className="hp-number">{Math.max(0, hp[s])}</span>
                  <div className="hp-bar" role="meter" aria-label={`HP ${k.name}`} aria-valuemin={0} aria-valuemax={k.maxHp} aria-valuenow={Math.max(0, hp[s])}>
                    <div style={{ width: `${Math.max(0, (hp[s] / k.maxHp) * 100)}%` }} />
                  </div>
                </div>
              </div>
            )
          })}
        </div>
        <div className="scene-footer" onClick={(e) => e.stopPropagation()}>
          <span>Klick, Leertaste oder Esc: überspringen{more > 0 ? ` · noch ${more} Kampf${more > 1 ? 'e' : ''}` : ''}</span>
          <label>
            Kampfszenen{' '}
            <select value={setting} onChange={(e) => setSetting(e.target.value as SceneSetting)} aria-label="Kampfszenen">
              <option value="on">immer</option>
              <option value="bosses">nur Bosse</option>
              <option value="off">aus</option>
            </select>
          </label>
        </div>
      </div>
    </div>
  )
}

/** Round token of a fighter: the face from the combat dialogue, otherwise the abbreviation. */
function Token({ face, abbreviation }: { face: Fighter['face']; abbreviation: string }) {
  return face ? <div className="silhouette with-image" style={cropStyle(face.url, face.crop)} /> : <div className="silhouette">{abbreviation}</div>
}

/** Without a crit crop the face is assumed near the top of the image (full-body portraits), like cropStyle. */
const AUTO_FACE = { cx: 0.5, cy: 0.15, h: 0.25 }

/**
 * The attacker in the crit bar (E-107, E-108): a zoomed close-up of the face, cut out of its background,
 * in front of a blurred, tinted aura of the same figure. The crit crop says where the face is.
 */
function CritArt({ crit, abbreviation }: { crit: Fighter['crit']; abbreviation: string }) {
  const [art, setArt] = useState<Cutout | undefined>(() => (crit ? readyCutout(crit.url) : undefined))
  useEffect(() => {
    if (!crit || art) return
    let current = true
    void cutout(crit.url).then((c) => current && setArt(c))
    return () => {
      current = false
    }
  }, [crit, art])
  if (!crit)
    return (
      <div className="cutin-face circle without-image">
        {abbreviation}
        <div className="cutin-gleam" />
      </div>
    )
  const a = crit.crop
  const face = a ? { cx: a.x + a.w / 2, cy: a.y + a.h / 2, h: a.h } : AUTO_FACE
  const style = { '--cx': face.cx, '--cy': face.cy, '--ch': face.h } as CSSProperties
  // Until the cut-out is ready (it is prepared in advance), the original with a soft fade
  const src = art?.url ?? crit.url
  const cut = art?.cut ?? false
  return (
    <div className={`cutin-portrait${cut ? '' : ' uncut'}`} style={style}>
      <div className="cutin-aura">
        <img src={src} alt="" draggable={false} />
      </div>
      <div className="cutin-closeup">
        <img src={src} alt="" draggable={false} />
        <div className="cutin-gleam" />
      </div>
      <div className="cutin-flare" />
      <div className="cutin-rim" />
    </div>
  )
}

/**
 * Warm-up (E-106): on the first fight the browser only sets up gradients, masks, iris and glows
 * (shaders, layers) – in testing this cost almost a second without a single frame, the opening “hung”.
 * So shortly after loading, draw an invisible mini scene with all effects once.
 */
const KINDS = ['sword', 'lance', 'axe', 'bow', 'fist', 'white_magic', 'black_magic', 'staff'] as const
export function ScenePrewarm({ image }: { image?: string | null }) {
  const [an, setAn] = useState(false)
  useEffect(() => {
    if (typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const start = setTimeout(() => setAn(true), 700)
    const end = setTimeout(() => setAn(false), 2200)
    return () => (clearTimeout(start), clearTimeout(end))
  }, [])
  if (!an) return null
  return (
    <div className="scene-backdrop intro scene-prewarm" aria-hidden="true">
      <div className="scene intro" style={{ ['--cx' as string]: '20px', ['--cy' as string]: '20px' }}>
        <div className="speed-lines" />
        <div className="intro-cut" />
        <div className="intro-flash" />
        <div className="scene-camera camera-crit camera-to-right">
          <div className="scene-ground" />
          <div className="crit-gleam left" />
          <div className="crit-rays right" />
          <div className="crit-wave right" />
          <div className="fighter left player near incoming charging">
            <Token face={image ? { url: image, crop: null } : null} abbreviation="A" />
          </div>
          <div className="fighter right enemy far crit-struck">
            <div className="silhouette">B</div>
          </div>
          {KINDS.map((a) => (
            <div key={a} className={`effect to-right kind-${a}`} />
          ))}
          <div className="number-pop right crit">Kritisch! −9</div>
        </div>
        <div className="crit-cutin from-left">
          <div className="cutin-stripe top player" />
          <div className="cutin-band player">
            <div className="cutin-lines" />
            <CritArt crit={image ? { url: image, crop: null } : null} abbreviation="A" />
            <span className="cutin-text">Kritisch!</span>
          </div>
        </div>
        <div className="scene-strips">
          <div className="strip left player">
            <div className="hp-line-row">
              <div className="hp-bar">
                <div style={{ width: '50%' }} />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
