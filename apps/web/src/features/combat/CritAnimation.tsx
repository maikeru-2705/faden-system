/**
 * Weapon moves (presets from the workshop) for every strike of the combat scene:
 * The fighter steps forward, the weapon performs the slash, thrust or shot. Bow and magic send a projectile
 * from its position to the target. On a crit the same move bigger: wide swing with light trail, charge, camera move.
 * The impact lands exactly on the hit of the scene so that number, flash and motion match.
 * Everything in percent of the stage or the fighter and only via transform/opacity.
 */
import { useEffect, useState, type CSSProperties } from 'react'
import type { WeaponType } from '@faden/rules'
import { CRIT_IMAGE_PLACEMENT_DEFAULT, CRIT_DEFAULTS, type CritAnimationImage, type CritPreset, type CritStyle } from '@faden/shared'
import { CRIT_CHARGE_MS, CRIT_STRIKE_MS, CRIT_HIT_MS } from './combatSceneSettings.ts'
import './combatScene.css'

export function critImageUrl(id: string, images: CritAnimationImage[]) {
  const image = images.find((x) => x.id === id)
  return image ? `/api/crit-animations/images/${encodeURIComponent(id)}?v=${image.v}` : ''
}

/** Styles in which a projectile flies; the fighter stays in place. */
export const RANGED_STYLES: ReadonlySet<CritStyle> = new Set(['arrow', 'projectile', 'beam', 'explosion'])

/** Melee moves that become a throw at a distance (from 2 tiles); fists are not thrown. */
const THROW_STYLES: ReadonlySet<CritStyle> = new Set(['slash', 'thrust', 'quick'])

export function isThrown(style: CritStyle, dist: number) {
  return dist >= 2 && THROW_STYLES.has(style)
}

/** Move of the fighter: the weapon's own preset, otherwise that of the weapon type, otherwise the default. */
export function presetOf(
  weaponIdOf: string,
  kind: WeaponType,
  p: { types: Partial<Record<string, CritPreset>>; weapons: Record<string, CritPreset> },
): CritPreset {
  return p.weapons[weaponIdOf] ?? p.types[kind] ?? CRIT_DEFAULTS[kind] ?? { style: 'slash' }
}

/** Classes for the body on a crit: charge or leap to the target, the weapon takes over the strike. */
export function critAttackClass(style: CritStyle) {
  return `crit-attack style-${style}`
}

/** Built-in weapon when no image is uploaded. Handle at (0, 0), blade pointing up. */
function WeaponIcon({ kind: kind }: { kind: WeaponType }) {
  switch (kind) {
    case 'sword':
      return (
        <svg viewBox="-50 -95 100 100">
          <path d="M0 -92 7 -78 6 -22 -6 -22 -7 -78Z" fill="#dfe8f2" stroke="#fff" strokeWidth="2" />
          <path d="M0 -88V-26" stroke="#9fb4c8" strokeWidth="2" />
          <path d="M-20 -22H20" stroke="#d3a856" strokeWidth="7" strokeLinecap="round" />
          <path d="M0 -18V-2" stroke="#6b4428" strokeWidth="7" strokeLinecap="round" />
          <circle cy="1" r="4.5" fill="#d3a856" />
        </svg>
      )
    case 'axe':
      return (
        <svg viewBox="-50 -95 100 100">
          <path d="M0 2V-86" stroke="#7a5230" strokeWidth="7" strokeLinecap="round" />
          <path d="M2 -84C30 -92 40 -70 38 -52 36 -40 30 -36 2 -46Z" fill="#dfe8f2" stroke="#fff" strokeWidth="2" />
          <path d="M-2 -80C-14 -76 -16 -62 -2 -56" fill="#b9c6d4" />
        </svg>
      )
    case 'lance':
      return (
        <svg viewBox="-50 -95 100 100">
          <path d="M0 4V-74" stroke="#a37a46" strokeWidth="6" strokeLinecap="round" />
          <path d="M0 -94 8 -74 0 -68 -8 -74Z" fill="#e6eef6" stroke="#fff" strokeWidth="2" />
          <path d="M-7 -66H7" stroke="#d3a856" strokeWidth="4" strokeLinecap="round" />
        </svg>
      )
    case 'staff':
      return (
        <svg viewBox="-50 -95 100 100">
          <path d="M0 3V-74" stroke="#c9a46a" strokeWidth="6" strokeLinecap="round" />
          <circle cy="-82" r="10" fill="#bff5d0" stroke="#fff" strokeWidth="2" />
          <circle cy="-82" r="16" fill="none" stroke="#6fe0a0" strokeWidth="2" opacity="0.7" />
        </svg>
      )
    case 'fist':
      return (
        <svg viewBox="-50 -95 100 100">
          <path d="M-16 -2V-30Q-16 -42 -6 -42H12Q20 -42 20 -32V-10Q20 -2 12 -2Z" fill="#c9d3de" stroke="#fff" strokeWidth="2" />
          <path d="M-16 -32H20M-16 -22H20" stroke="#8796a6" strokeWidth="2" />
        </svg>
      )
    case 'bow':
      return (
        <svg viewBox="-50 -50 100 100" className="center">
          <path d="M-6 -46C26 -30 26 30 -6 46" fill="none" stroke="#c8965a" strokeWidth="6" strokeLinecap="round" />
          <path d="M-6 -46V46" stroke="#f3efe3" strokeWidth="1.5" />
          <path d="M14 -6V6" stroke="#6b4428" strokeWidth="8" strokeLinecap="round" />
        </svg>
      )
    default:
      // Spell book
      return (
        <svg viewBox="-50 -50 100 100" className="center">
          <path
            d="M0 -20Q-14 -28 -30 -24V22Q-14 18 0 26Q14 18 30 22V-24Q14 -28 0 -20Z"
            fill={kind === 'will_magic' ? '#7a2a1e' : '#3c4f8a'}
            stroke="#f3dca0"
            strokeWidth="2.5"
          />
          <path d="M0 -20V26" stroke="#f3dca0" strokeWidth="2" />
          <circle cy="-36" r="8" fill={kind === 'will_magic' ? '#ffb070' : '#ffe9a6'} opacity="0.9" />
        </svg>
      )
  }
}

export type WeaponMode = 'normal' | 'crit' | 'rest'

/** Weapon in the fighter's hand; the image can be rotated, moved and scaled in the workshop. */
export function WeaponInHand({
  preset,
  kind: kind,
  images: images,
  mode: mode,
  roll: roll = false,
}: {
  preset: CritPreset
  kind: WeaponType
  images: CritAnimationImage[]
  mode: WeaponMode
  roll?: boolean
}) {
  const url = preset.imageId ? critImageUrl(preset.imageId, images) : ''
  const placement = url ? { ...CRIT_IMAGE_PLACEMENT_DEFAULT, ...preset.imagePlacement } : CRIT_IMAGE_PLACEMENT_DEFAULT
  const style = {
    '--w-spin': `${placement.rotation}deg`,
    '--w-x': `${placement.x}%`,
    '--w-y': `${placement.y}%`,
    '--w-size': placement.size / 100,
  } as CSSProperties
  return (
    <div
      className={`weapon ${mode === 'crit' ? 'crit-weapon' : mode === 'rest' ? 'idle' : mode} style-${preset.style} ${roll ? 'throw' : ''}`}
      aria-hidden="true"
    >
      <div className="weapon-swing">
        <div className={`weapon-image ${url ? 'own' : `icon kind-${kind}`}`} style={style}>
          {url ? <img src={url} alt="" draggable={false} /> : <WeaponIcon kind={kind} />}
        </div>
      </div>
    </div>
  )
}

/** Projectile from fighter to target (arrow, orb, beam, fireball); flies exactly up to the hit. */
export function Projectile({
  style: style,
  from: from,
  kind: kind,
  crit: crit,
}: {
  style: CritStyle
  from: 'left' | 'right'
  kind: WeaponType
  crit: boolean
}) {
  if (!RANGED_STYLES.has(style)) return null
  return (
    <div className={`missile ${crit ? 'crit-missile' : ''} style-${style} from-${from} kind-color-${kind}`} aria-hidden="true">
      <div className="missile-core" />
    </div>
  )
}

/** Crit impact on the target: explosion (fireball) or big slash (melee). */
export function CritImpact({ style: style, target: target, kind: kind }: { style: CritStyle; target: 'left' | 'right'; kind: WeaponType }) {
  if (style === 'explosion') return <div className={`crit-explosion ${target} kind-color-${kind}`} aria-hidden="true" />
  if (RANGED_STYLES.has(style)) return null
  return <div className={`crit-cut ${target} style-${style}`} aria-hidden="true" />
}

/** Preloaded weapon images; the reference keeps them in the browser cache. */
const preloaded = new Map<string, HTMLImageElement>()

/** Preload the preset images so the first strike does not wait for the image. */
export function usePreloadCritImages(presets: Array<CritPreset | undefined>, images: CritAnimationImage[]) {
  const key = [...new Set(presets.map((p) => (p?.imageId ? critImageUrl(p.imageId, images) : '')).filter(Boolean))].sort().join('|')
  useEffect(() => {
    if (!key) return
    for (const url of key.split('|')) {
      if (preloaded.has(url)) continue
      const img = new Image()
      img.decoding = 'async'
      img.src = url
      preloaded.set(url, img)
    }
  }, [key])
}

type PreviewPart = 'ready' | 'windup' | 'hits' | 'charge' | 'crit' | 'critHit'

/**
 * Preview in the workshop: the same mini stage with the same classes as the combat scene.
 * At rest the fighter holds the weapon (position adjustable live); “Abspielen” shows a normal strike, then the crit.
 */
export function CritPreview({
  preset,
  kind: kind,
  images: images,
  start,
  roll: roll = false,
}: {
  preset: CritPreset
  kind: WeaponType
  images: CritAnimationImage[]
  start: number
  roll?: boolean
}) {
  const [part, setPart] = useState<PreviewPart>('ready')
  useEffect(() => {
    if (!start) return
    const crit = 1450
    const t = [
      setTimeout(() => setPart('windup'), 0),
      setTimeout(() => setPart('hits'), 330),
      setTimeout(() => setPart('charge'), crit),
      setTimeout(() => setPart('crit'), crit + CRIT_CHARGE_MS),
      setTimeout(() => setPart('critHit'), crit + CRIT_CHARGE_MS + CRIT_HIT_MS),
      setTimeout(() => setPart('ready'), crit + CRIT_CHARGE_MS + CRIT_STRIKE_MS + 150),
    ]
    return () => t.forEach(clearTimeout)
  }, [start])
  const throws = roll && isThrown(preset.style, 2)
  const ranged = RANGED_STYLES.has(preset.style) || throws
  const isCrit = part === 'crit' || part === 'critHit'
  const normal = part === 'windup' || part === 'hits'
  const attacker = part === 'charge' ? 'charging' : isCrit ? (throws ? 'crit-attack style-throw' : critAttackClass(preset.style)) : normal ? 'attacking-a' : ''
  const camera =
    part === 'charge'
      ? 'camera-on-left'
      : part === 'crit'
        ? 'camera-crit-storm storm-to-right'
        : part === 'critHit'
          ? 'camera-crit camera-to-right'
          : part === 'hits'
            ? 'camera-to-right'
            : ''
  return (
    <div className={`scene crit-preview-scene ${part === 'critHit' ? 'crit-flash' : ''}`}>
      <div className={`scene-camera ${camera}`}>
        <div className="scene-ground" />
        <div className={`fighter left player ${ranged ? 'far' : 'near'} ${attacker}`}>
          <div className="silhouette">A</div>
          {part !== 'charge' && (
            <WeaponInHand
              key={part === 'ready' ? 'r' : isCrit ? 'k' : 'n'}
              preset={preset}
              kind={kind}
              images={images}
              mode={isCrit ? 'crit' : normal ? 'normal' : 'rest'}
              roll={throws}
            />
          )}
        </div>
        <div className={`fighter right enemy far ${part === 'critHit' ? 'crit-struck' : part === 'hits' ? 'struck' : ''}`}>
          <div className="silhouette">Z</div>
        </div>
        {part === 'windup' && <Projectile style={preset.style} from="left" kind={kind} crit={false} />}
        {part === 'crit' && <Projectile style={preset.style} from="left" kind={kind} crit />}
        {part === 'hits' && <div className="number-pop right hit">−9</div>}
        {part === 'critHit' && (
          <>
            <div className="crit-rays right" />
            <div className="crit-wave right" />
            <CritImpact style={preset.style} target="right" kind={kind} />
            <div className="number-pop right crit">Kritisch!</div>
          </>
        )}
      </div>
      {part === 'crit' && <div className="crit-storm-lines from-left" />}
    </div>
  )
}
