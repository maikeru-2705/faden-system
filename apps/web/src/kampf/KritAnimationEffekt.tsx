/**
 * Waffen-Moves (Presets aus der Werkstatt) für jeden Schlag der Kampfszene:
 * Der Kämpfer tritt vor, die Waffe führt den Hieb, Stoß oder Schuss aus. Bogen und Magie schicken ein Geschoss
 * von seiner Position zum Ziel. Beim Krit derselbe Move größer: weiter Schwung mit Leuchtspur, Sturm, Kamerafahrt.
 * Der Einschlag fällt genau auf den Treffer der Szene, damit Zahl, Blitz und Bewegung zusammenpassen.
 * Alles in Prozent der Bühne bzw. des Kämpfers und nur über transform/opacity.
 */
import { useEffect, useState, type CSSProperties } from 'react'
import type { WeaponType } from '@faden/rules'
import { KRIT_BILD_LAGE_STANDARD, KRIT_STANDARD, type KritAnimationsBild, type KritPreset, type KritStil } from '@faden/shared'
import { KRIT_AUFLADEN_MS, KRIT_SCHLAG_MS, KRIT_TREFFER_MS } from './kampfszeneEinstellungen.ts'
import './kampfszene.css'

export function kritBildUrl(id: string, bilder: KritAnimationsBild[]) {
  const bild = bilder.find((x) => x.id === id)
  return bild ? `/api/krit-animationen/bilder/${encodeURIComponent(id)}?v=${bild.v}` : ''
}

/** Stile, bei denen ein Geschoss fliegt; der Kämpfer bleibt dabei stehen. */
export const FERN_STILE: ReadonlySet<KritStil> = new Set(['pfeil', 'projektil', 'strahl', 'explosion'])

/** Nahkampf-Moves, die auf Abstand (ab 2 Feldern) zum Wurf werden; Fäuste wirft man nicht. */
const WURF_STILE: ReadonlySet<KritStil> = new Set(['schlag', 'stoss', 'schnell'])

export function wirdGeworfen(stil: KritStil, distanz: number) {
  return distanz >= 2 && WURF_STILE.has(stil)
}

/** Move des Kämpfers: eigenes Preset der Waffe, sonst das der Waffenart, sonst der Standard. */
export function presetVon(
  waffenId: string,
  art: WeaponType,
  p: { typen: Partial<Record<string, KritPreset>>; waffen: Record<string, KritPreset> },
): KritPreset {
  return p.waffen[waffenId] ?? p.typen[art] ?? KRIT_STANDARD[art] ?? { stil: 'schlag' }
}

/** Klassen für den Körper beim Krit: Sturm bzw. Sprung zum Ziel, die Waffe übernimmt den Hieb. */
export function kritAngriffKlasse(stil: KritStil) {
  return `krit-angriff stil-${stil}`
}

/** Eingebaute Waffe, wenn kein Bild hochgeladen ist. Griff bei (0, 0), Klinge nach oben. */
function WaffenIcon({ art }: { art: WeaponType }) {
  switch (art) {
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
            fill={art === 'willensmagie' ? '#7a2a1e' : '#3c4f8a'}
            stroke="#f3dca0"
            strokeWidth="2.5"
          />
          <path d="M0 -20V26" stroke="#f3dca0" strokeWidth="2" />
          <circle cy="-36" r="8" fill={art === 'willensmagie' ? '#ffb070' : '#ffe9a6'} opacity="0.9" />
        </svg>
      )
  }
}

export type WaffenModus = 'normal' | 'krit' | 'ruhe'

/** Waffe in der Hand des Kämpfers; das Bild lässt sich in der Werkstatt drehen, verschieben und skalieren. */
export function WaffeInHand({
  preset,
  art,
  bilder,
  modus,
  wurf = false,
}: {
  preset: KritPreset
  art: WeaponType
  bilder: KritAnimationsBild[]
  modus: WaffenModus
  wurf?: boolean
}) {
  const url = preset.bildId ? kritBildUrl(preset.bildId, bilder) : ''
  const lage = url ? { ...KRIT_BILD_LAGE_STANDARD, ...preset.bildLage } : KRIT_BILD_LAGE_STANDARD
  const stil = {
    '--w-dreh': `${lage.drehung}deg`,
    '--w-x': `${lage.x}%`,
    '--w-y': `${lage.y}%`,
    '--w-groesse': lage.groesse / 100,
  } as CSSProperties
  return (
    <div className={`waffe ${modus === 'krit' ? 'krit-waffe' : modus} stil-${preset.stil} ${wurf ? 'wurf' : ''}`} aria-hidden="true">
      <div className="waffe-schwung">
        <div className={`waffe-bild ${url ? 'eigen' : `icon art-${art}`}`} style={stil}>
          {url ? <img src={url} alt="" draggable={false} /> : <WaffenIcon art={art} />}
        </div>
      </div>
    </div>
  )
}

/** Geschoss von Kämpfer zu Ziel (Pfeil, Kugel, Strahl, Feuerball); fliegt genau bis zum Treffer. */
export function Geschoss({ stil, von, art, krit }: { stil: KritStil; von: 'links' | 'rechts'; art: WeaponType; krit: boolean }) {
  if (!FERN_STILE.has(stil)) return null
  return (
    <div className={`geschoss ${krit ? 'krit-geschoss' : ''} stil-${stil} von-${von} art-farbe-${art}`} aria-hidden="true">
      <div className="geschoss-kern" />
    </div>
  )
}

/** Krit-Einschlag am Ziel: Explosion (Feuerball) bzw. großer Schnitt (Nahkampf). */
export function KritEinschlag({ stil, ziel, art }: { stil: KritStil; ziel: 'links' | 'rechts'; art: WeaponType }) {
  if (stil === 'explosion') return <div className={`krit-explosion ${ziel} art-farbe-${art}`} aria-hidden="true" />
  if (FERN_STILE.has(stil)) return null
  return <div className={`krit-schnitt ${ziel} stil-${stil}`} aria-hidden="true" />
}

/** Vorgeladene Waffenbilder; die Referenz hält sie im Cache des Browsers. */
const vorgeladen = new Map<string, HTMLImageElement>()

/** Bilder der Presets vorladen, damit der erste Schlag nicht auf das Bild wartet. */
export function useKritBilderVorladen(presets: Array<KritPreset | undefined>, bilder: KritAnimationsBild[]) {
  const schluessel = [...new Set(presets.map((p) => (p?.bildId ? kritBildUrl(p.bildId, bilder) : '')).filter(Boolean))].sort().join('|')
  useEffect(() => {
    if (!schluessel) return
    for (const url of schluessel.split('|')) {
      if (vorgeladen.has(url)) continue
      const img = new Image()
      img.decoding = 'async'
      img.src = url
      vorgeladen.set(url, img)
    }
  }, [schluessel])
}

type VorschauTeil = 'bereit' | 'anlauf' | 'treffer' | 'aufladen' | 'krit' | 'krit-treffer'

/**
 * Vorschau in der Werkstatt: dieselbe Mini-Bühne mit denselben Klassen wie die Kampfszene.
 * In Ruhe hält der Kämpfer die Waffe (Lage live einstellbar); „Abspielen“ zeigt einen normalen Schlag, dann den Krit.
 */
export function KritVorschau({
  preset,
  art,
  bilder,
  start,
  wurf = false,
}: {
  preset: KritPreset
  art: WeaponType
  bilder: KritAnimationsBild[]
  start: number
  wurf?: boolean
}) {
  const [teil, setTeil] = useState<VorschauTeil>('bereit')
  useEffect(() => {
    if (!start) return
    const krit = 1450
    const t = [
      setTimeout(() => setTeil('anlauf'), 0),
      setTimeout(() => setTeil('treffer'), 330),
      setTimeout(() => setTeil('aufladen'), krit),
      setTimeout(() => setTeil('krit'), krit + KRIT_AUFLADEN_MS),
      setTimeout(() => setTeil('krit-treffer'), krit + KRIT_AUFLADEN_MS + KRIT_TREFFER_MS),
      setTimeout(() => setTeil('bereit'), krit + KRIT_AUFLADEN_MS + KRIT_SCHLAG_MS + 150),
    ]
    return () => t.forEach(clearTimeout)
  }, [start])
  const wirft = wurf && wirdGeworfen(preset.stil, 2)
  const fern = FERN_STILE.has(preset.stil) || wirft
  const istKrit = teil === 'krit' || teil === 'krit-treffer'
  const normal = teil === 'anlauf' || teil === 'treffer'
  const angreifer =
    teil === 'aufladen' ? 'laedt-auf' : istKrit ? (wirft ? 'krit-angriff stil-wurf' : kritAngriffKlasse(preset.stil)) : normal ? 'angreift-a' : ''
  const kamera =
    teil === 'aufladen'
      ? 'kamera-auf-links'
      : teil === 'krit'
        ? 'kamera-krit-sturm sturm-zu-rechts'
        : teil === 'krit-treffer'
          ? 'kamera-krit kamera-zu-rechts'
          : teil === 'treffer'
            ? 'kamera-zu-rechts'
            : ''
  return (
    <div className={`szene krit-vorschau-szene ${teil === 'krit-treffer' ? 'krit-blitz' : ''}`}>
      <div className={`szene-kamera ${kamera}`}>
        <div className="szene-boden" />
        <div className={`kaempfer links spieler ${fern ? 'fern' : 'nah'} ${angreifer}`}>
          <div className="silhouette">A</div>
          {teil !== 'aufladen' && (
            <WaffeInHand
              key={teil === 'bereit' ? 'r' : istKrit ? 'k' : 'n'}
              preset={preset}
              art={art}
              bilder={bilder}
              modus={istKrit ? 'krit' : normal ? 'normal' : 'ruhe'}
              wurf={wirft}
            />
          )}
        </div>
        <div className={`kaempfer rechts gegner fern ${teil === 'krit-treffer' ? 'krit-getroffen' : teil === 'treffer' ? 'getroffen' : ''}`}>
          <div className="silhouette">Z</div>
        </div>
        {teil === 'anlauf' && <Geschoss stil={preset.stil} von="links" art={art} krit={false} />}
        {teil === 'krit' && <Geschoss stil={preset.stil} von="links" art={art} krit />}
        {teil === 'treffer' && <div className="zahl-pop rechts treffer">−9</div>}
        {teil === 'krit-treffer' && (
          <>
            <div className="krit-strahlen rechts" />
            <div className="krit-welle rechts" />
            <KritEinschlag stil={preset.stil} ziel="rechts" art={art} />
            <div className="zahl-pop rechts krit">Kritisch!</div>
          </>
        )}
      </div>
      {teil === 'krit' && <div className="krit-sturm-linien von-links" />}
    </div>
  )
}
