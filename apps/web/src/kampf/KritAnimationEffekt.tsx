/**
 * Waffen-Moves (Presets aus der Werkstatt) für jeden Schlag der Kampfszene:
 * Der Kämpfer tritt vor, die Waffe führt den Hieb, Stoß oder Schuss aus. Bogen und Magie schicken ein Geschoss
 * von seiner Position zum Ziel. Beim Krit derselbe Move größer: weiter Schwung mit Leuchtspur, Sturm, Kamerafahrt.
 * Der Einschlag fällt genau auf den Treffer der Szene, damit Zahl, Blitz und Bewegung zusammenpassen.
 * Alles in Prozent der Bühne bzw. des Kämpfers und nur über transform/opacity.
 */
import { useEffect, useState, type CSSProperties } from 'react'
import type { WeaponType } from '@faden/rules'
import { CRIT_IMAGE_PLACEMENT_DEFAULT, CRIT_DEFAULTS, type CritAnimationImage, type CritPreset, type CritStyle } from '@faden/shared'
import { CRIT_CHARGE_MS, CRIT_STRIKE_MS, CRIT_HIT_MS } from './kampfszeneEinstellungen.ts'
import './kampfszene.css'

export function critImageUrl(id: string, images: CritAnimationImage[]) {
  const image = images.find((x) => x.id === id)
  return image ? `/api/krit-animationen/bilder/${encodeURIComponent(id)}?v=${image.v}` : ''
}

/** Stile, bei denen ein Geschoss fliegt; der Kämpfer bleibt dabei stehen. */
export const RANGED_STYLES: ReadonlySet<CritStyle> = new Set(['pfeil', 'projektil', 'strahl', 'explosion'])

/** Nahkampf-Moves, die auf Abstand (ab 2 Feldern) zum Wurf werden; Fäuste wirft man nicht. */
const THROW_STYLES: ReadonlySet<CritStyle> = new Set(['schlag', 'stoss', 'schnell'])

export function isThrown(style: CritStyle, dist: number) {
  return dist >= 2 && THROW_STYLES.has(style)
}

/** Move des Kämpfers: eigenes Preset der Waffe, sonst das der Waffenart, sonst der Standard. */
export function presetOf(
  weaponIdOf: string,
  kind: WeaponType,
  p: { typen: Partial<Record<string, CritPreset>>; waffen: Record<string, CritPreset> },
): CritPreset {
  return p.waffen[weaponIdOf] ?? p.typen[kind] ?? CRIT_DEFAULTS[kind] ?? { stil: 'schlag' }
}

/** Klassen für den Körper beim Krit: Sturm bzw. Sprung zum Ziel, die Waffe übernimmt den Hieb. */
export function critAttackClass(style: CritStyle) {
  return `krit-angriff stil-${style}`
}

/** Eingebaute Waffe, wenn kein Bild hochgeladen ist. Griff bei (0, 0), Klinge nach oben. */
function WeaponIcon({ art: kind }: { art: WeaponType }) {
  switch (kind) {
    case 'schwert':
      return (
        <svg viewBox="-50 -95 100 100">
          <path d="M0 -92 7 -78 6 -22 -6 -22 -7 -78Z" fill="#dfe8f2" stroke="#fff" strokeWidth="2" />
          <path d="M0 -88V-26" stroke="#9fb4c8" strokeWidth="2" />
          <path d="M-20 -22H20" stroke="#d3a856" strokeWidth="7" strokeLinecap="round" />
          <path d="M0 -18V-2" stroke="#6b4428" strokeWidth="7" strokeLinecap="round" />
          <circle cy="1" r="4.5" fill="#d3a856" />
        </svg>
      )
    case 'axt':
      return (
        <svg viewBox="-50 -95 100 100">
          <path d="M0 2V-86" stroke="#7a5230" strokeWidth="7" strokeLinecap="round" />
          <path d="M2 -84C30 -92 40 -70 38 -52 36 -40 30 -36 2 -46Z" fill="#dfe8f2" stroke="#fff" strokeWidth="2" />
          <path d="M-2 -80C-14 -76 -16 -62 -2 -56" fill="#b9c6d4" />
        </svg>
      )
    case 'lanze':
      return (
        <svg viewBox="-50 -95 100 100">
          <path d="M0 4V-74" stroke="#a37a46" strokeWidth="6" strokeLinecap="round" />
          <path d="M0 -94 8 -74 0 -68 -8 -74Z" fill="#e6eef6" stroke="#fff" strokeWidth="2" />
          <path d="M-7 -66H7" stroke="#d3a856" strokeWidth="4" strokeLinecap="round" />
        </svg>
      )
    case 'stab':
      return (
        <svg viewBox="-50 -95 100 100">
          <path d="M0 3V-74" stroke="#c9a46a" strokeWidth="6" strokeLinecap="round" />
          <circle cy="-82" r="10" fill="#bff5d0" stroke="#fff" strokeWidth="2" />
          <circle cy="-82" r="16" fill="none" stroke="#6fe0a0" strokeWidth="2" opacity="0.7" />
        </svg>
      )
    case 'faust':
      return (
        <svg viewBox="-50 -95 100 100">
          <path d="M-16 -2V-30Q-16 -42 -6 -42H12Q20 -42 20 -32V-10Q20 -2 12 -2Z" fill="#c9d3de" stroke="#fff" strokeWidth="2" />
          <path d="M-16 -32H20M-16 -22H20" stroke="#8796a6" strokeWidth="2" />
        </svg>
      )
    case 'bogen':
      return (
        <svg viewBox="-50 -50 100 100" className="mitte">
          <path d="M-6 -46C26 -30 26 30 -6 46" fill="none" stroke="#c8965a" strokeWidth="6" strokeLinecap="round" />
          <path d="M-6 -46V46" stroke="#f3efe3" strokeWidth="1.5" />
          <path d="M14 -6V6" stroke="#6b4428" strokeWidth="8" strokeLinecap="round" />
        </svg>
      )
    default:
      // Zauberbuch
      return (
        <svg viewBox="-50 -50 100 100" className="mitte">
          <path
            d="M0 -20Q-14 -28 -30 -24V22Q-14 18 0 26Q14 18 30 22V-24Q14 -28 0 -20Z"
            fill={kind === 'willensmagie' ? '#7a2a1e' : '#3c4f8a'}
            stroke="#f3dca0"
            strokeWidth="2.5"
          />
          <path d="M0 -20V26" stroke="#f3dca0" strokeWidth="2" />
          <circle cy="-36" r="8" fill={kind === 'willensmagie' ? '#ffb070' : '#ffe9a6'} opacity="0.9" />
        </svg>
      )
  }
}

export type WeaponMode = 'normal' | 'krit' | 'ruhe'

/** Waffe in der Hand des Kämpfers; das Bild lässt sich in der Werkstatt drehen, verschieben und skalieren. */
export function WeaponInHand({
  preset,
  art: kind,
  bilder: images,
  modus: mode,
  wurf: roll = false,
}: {
  preset: CritPreset
  art: WeaponType
  bilder: CritAnimationImage[]
  modus: WeaponMode
  wurf?: boolean
}) {
  const url = preset.bildId ? critImageUrl(preset.bildId, images) : ''
  const placement = url ? { ...CRIT_IMAGE_PLACEMENT_DEFAULT, ...preset.bildLage } : CRIT_IMAGE_PLACEMENT_DEFAULT
  const style = {
    '--w-dreh': `${placement.drehung}deg`,
    '--w-x': `${placement.x}%`,
    '--w-y': `${placement.y}%`,
    '--w-groesse': placement.groesse / 100,
  } as CSSProperties
  return (
    <div className={`waffe ${mode === 'krit' ? 'krit-waffe' : mode} stil-${preset.stil} ${roll ? 'wurf' : ''}`} aria-hidden="true">
      <div className="waffe-schwung">
        <div className={`waffe-bild ${url ? 'eigen' : `icon art-${kind}`}`} style={style}>
          {url ? <img src={url} alt="" draggable={false} /> : <WeaponIcon art={kind} />}
        </div>
      </div>
    </div>
  )
}

/** Geschoss von Kämpfer zu Ziel (Pfeil, Kugel, Strahl, Feuerball); fliegt genau bis zum Treffer. */
export function Projectile({ stil: style, von: from, art: kind, krit: crit }: { stil: CritStyle; von: 'links' | 'rechts'; art: WeaponType; krit: boolean }) {
  if (!RANGED_STYLES.has(style)) return null
  return (
    <div className={`geschoss ${crit ? 'krit-geschoss' : ''} stil-${style} von-${from} art-farbe-${kind}`} aria-hidden="true">
      <div className="geschoss-kern" />
    </div>
  )
}

/** Krit-Einschlag am Ziel: Explosion (Feuerball) bzw. großer Schnitt (Nahkampf). */
export function CritImpact({ stil: style, ziel: target, art: kind }: { stil: CritStyle; ziel: 'links' | 'rechts'; art: WeaponType }) {
  if (style === 'explosion') return <div className={`krit-explosion ${target} art-farbe-${kind}`} aria-hidden="true" />
  if (RANGED_STYLES.has(style)) return null
  return <div className={`krit-schnitt ${target} stil-${style}`} aria-hidden="true" />
}

/** Vorgeladene Waffenbilder; die Referenz hält sie im Cache des Browsers. */
const preloaded = new Map<string, HTMLImageElement>()

/** Bilder der Presets vorladen, damit der erste Schlag nicht auf das Bild wartet. */
export function usePreloadCritImages(presets: Array<CritPreset | undefined>, images: CritAnimationImage[]) {
  const key = [...new Set(presets.map((p) => (p?.bildId ? critImageUrl(p.bildId, images) : '')).filter(Boolean))].sort().join('|')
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

type PreviewPart = 'bereit' | 'anlauf' | 'treffer' | 'aufladen' | 'krit' | 'krit-treffer'

/**
 * Vorschau in der Werkstatt: dieselbe Mini-Bühne mit denselben Klassen wie die Kampfszene.
 * In Ruhe hält der Kämpfer die Waffe (Lage live einstellbar); „Abspielen“ zeigt einen normalen Schlag, dann den Krit.
 */
export function CritPreview({
  preset,
  art: kind,
  bilder: images,
  start,
  wurf: roll = false,
}: {
  preset: CritPreset
  art: WeaponType
  bilder: CritAnimationImage[]
  start: number
  wurf?: boolean
}) {
  const [part, setPart] = useState<PreviewPart>('bereit')
  useEffect(() => {
    if (!start) return
    const crit = 1450
    const t = [
      setTimeout(() => setPart('anlauf'), 0),
      setTimeout(() => setPart('treffer'), 330),
      setTimeout(() => setPart('aufladen'), crit),
      setTimeout(() => setPart('krit'), crit + CRIT_CHARGE_MS),
      setTimeout(() => setPart('krit-treffer'), crit + CRIT_CHARGE_MS + CRIT_HIT_MS),
      setTimeout(() => setPart('bereit'), crit + CRIT_CHARGE_MS + CRIT_STRIKE_MS + 150),
    ]
    return () => t.forEach(clearTimeout)
  }, [start])
  const throws = roll && isThrown(preset.stil, 2)
  const ranged = RANGED_STYLES.has(preset.stil) || throws
  const isCrit = part === 'krit' || part === 'krit-treffer'
  const normal = part === 'anlauf' || part === 'treffer'
  const attacker = part === 'aufladen' ? 'laedt-auf' : isCrit ? (throws ? 'krit-angriff stil-wurf' : critAttackClass(preset.stil)) : normal ? 'angreift-a' : ''
  const camera =
    part === 'aufladen'
      ? 'kamera-auf-links'
      : part === 'krit'
        ? 'kamera-krit-sturm sturm-zu-rechts'
        : part === 'krit-treffer'
          ? 'kamera-krit kamera-zu-rechts'
          : part === 'treffer'
            ? 'kamera-zu-rechts'
            : ''
  return (
    <div className={`szene krit-vorschau-szene ${part === 'krit-treffer' ? 'krit-blitz' : ''}`}>
      <div className={`szene-kamera ${camera}`}>
        <div className="szene-boden" />
        <div className={`kaempfer links spieler ${ranged ? 'fern' : 'nah'} ${attacker}`}>
          <div className="silhouette">A</div>
          {part !== 'aufladen' && (
            <WeaponInHand
              key={part === 'bereit' ? 'r' : isCrit ? 'k' : 'n'}
              preset={preset}
              art={kind}
              bilder={images}
              modus={isCrit ? 'krit' : normal ? 'normal' : 'ruhe'}
              wurf={throws}
            />
          )}
        </div>
        <div className={`kaempfer rechts gegner fern ${part === 'krit-treffer' ? 'krit-getroffen' : part === 'treffer' ? 'getroffen' : ''}`}>
          <div className="silhouette">Z</div>
        </div>
        {part === 'anlauf' && <Projectile stil={preset.stil} von="links" art={kind} krit={false} />}
        {part === 'krit' && <Projectile stil={preset.stil} von="links" art={kind} krit />}
        {part === 'treffer' && <div className="zahl-pop rechts treffer">−9</div>}
        {part === 'krit-treffer' && (
          <>
            <div className="krit-strahlen rechts" />
            <div className="krit-welle rechts" />
            <CritImpact stil={preset.stil} ziel="rechts" art={kind} />
            <div className="zahl-pop rechts krit">Kritisch!</div>
          </>
        )}
      </div>
      {part === 'krit' && <div className="krit-sturm-linien von-links" />}
    </div>
  )
}
