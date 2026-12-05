/**
 * Krit-Moves je Waffe (Presets aus der Werkstatt): Der Angreifer selbst führt den Move aus (Ausholen, Sturm,
 * Serie, Aufwärtshaken), Fernkampf und Magie schicken ein Geschoss von seiner Position zum Ziel.
 * Der Einschlag fällt genau auf den Treffer der Szene (KRIT_TREFFER_MS), damit Zahl, Blitz und Bewegung zusammenpassen.
 * Alles in Prozent der Bühne und nur über transform/opacity, damit es in jeder Größe gleich aussieht und flüssig läuft.
 */
import { useEffect, useState } from 'react'
import type { WeaponType } from '@faden/rules'
import type { KritAnimationsBild, KritPreset, KritStil } from '@faden/shared'
import { KRIT_SCHLAG_MS, KRIT_TREFFER_MS } from './kampfszeneEinstellungen.ts'
import './kampfszene.css'

export function kritBildUrl(id: string, bilder: KritAnimationsBild[]) {
  const bild = bilder.find((x) => x.id === id)
  return bild ? `/api/krit-animationen/bilder/${encodeURIComponent(id)}?v=${bild.v}` : ''
}

/** Stile, bei denen ein Geschoss fliegt; der Angreifer bleibt dabei stehen. */
export const FERN_STILE: ReadonlySet<KritStil> = new Set(['pfeil', 'projektil', 'strahl', 'explosion'])

/** Klassen für den Angreifer während des Krit-Moves. */
export function kritAngriffKlasse(stil: KritStil) {
  return `krit-angriff stil-${stil}`
}

/** Hochgeladenes Waffenbild: wird in der Hand des Angreifers mitgeschwungen. */
export function KritWaffe({ preset, bilder }: { preset: KritPreset; bilder: KritAnimationsBild[] }) {
  const url = preset.bildId ? kritBildUrl(preset.bildId, bilder) : ''
  if (!url) return null
  return <img className={`krit-waffe stil-${preset.stil}`} src={url} alt="" draggable={false} />
}

/** Geschoss von Angreifer zu Ziel (Pfeil, Kugel, Strahl, Feuerball); fliegt genau bis zum Treffer. */
export function KritGeschoss({ stil, von, art }: { stil: KritStil; von: 'links' | 'rechts'; art: WeaponType }) {
  if (!FERN_STILE.has(stil)) return null
  return (
    <div className={`krit-geschoss stil-${stil} von-${von} art-farbe-${art}`} aria-hidden="true">
      <div className="krit-geschoss-kern" />
    </div>
  )
}

/** Einschlag eines Feuerballs: Explosion am Ziel, zusätzlich zu Strahlenkranz und Druckwelle. */
export function KritExplosion({ ziel, art }: { ziel: 'links' | 'rechts'; art: WeaponType }) {
  return <div className={`krit-explosion ${ziel} art-farbe-${art}`} aria-hidden="true" />
}

/** Vorgeladene Waffenbilder; die Referenz hält sie im Cache des Browsers. */
const vorgeladen = new Map<string, HTMLImageElement>()

/** Bilder der Presets vorladen, damit der erste Krit nicht auf das Bild wartet. */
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

type VorschauTeil = 'bereit' | 'aufladen' | 'move' | 'treffer'

/** Vorschau in der Werkstatt: dieselbe Mini-Bühne mit denselben Klassen wie die Kampfszene. */
export function KritVorschau({ preset, art, bilder, start }: { preset: KritPreset; art: WeaponType; bilder: KritAnimationsBild[]; start: number }) {
  const [teil, setTeil] = useState<VorschauTeil>('bereit')
  useEffect(() => {
    const t = [
      setTimeout(() => setTeil('aufladen'), 120),
      setTimeout(() => setTeil('move'), 480),
      setTimeout(() => setTeil('treffer'), 480 + KRIT_TREFFER_MS),
      setTimeout(() => setTeil('bereit'), 480 + KRIT_SCHLAG_MS + 200),
    ]
    return () => t.forEach(clearTimeout)
  }, [start])
  const nah = !FERN_STILE.has(preset.stil)
  const angreifer = teil === 'aufladen' ? 'laedt-auf' : teil === 'move' || teil === 'treffer' ? kritAngriffKlasse(preset.stil) : ''
  return (
    <div className={`szene krit-vorschau-szene ${teil === 'treffer' ? 'krit-blitz' : ''}`}>
      <div className="szene-kamera">
        <div className="szene-boden" />
        <div className={`kaempfer links spieler ${nah ? 'nah' : 'fern'} ${angreifer}`}>
          <div className="silhouette">A</div>
          {(teil === 'move' || teil === 'treffer') && <KritWaffe preset={preset} bilder={bilder} />}
        </div>
        <div className={`kaempfer rechts gegner fern ${teil === 'treffer' ? 'krit-getroffen' : ''}`}>
          <div className="silhouette">Z</div>
        </div>
        {teil === 'move' && <KritGeschoss stil={preset.stil} von="links" art={art} />}
        {teil === 'treffer' && (
          <>
            <div className="krit-strahlen rechts" />
            <div className="krit-welle rechts" />
            {preset.stil === 'explosion' && <KritExplosion ziel="rechts" art={art} />}
            <div className="zahl-pop rechts krit">Kritisch!</div>
          </>
        )}
      </div>
    </div>
  )
}
