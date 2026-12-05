import { useLayoutEffect, useRef } from 'react'
import type { KritAnimationsBild, KritPreset, KritStil } from '@faden/shared'

const STIL_NAME: Record<KritStil, string> = {
  schlag: 'Schlag',
  stoss: 'Stoß',
  schnell: 'Schnellserie',
  projektil: 'Magie-Projektil',
  strahl: 'Magie-Strahl',
  explosion: 'Magie-Explosion',
  pfeil: 'Pfeilschuss',
  faustschlag: 'Faustschlag',
}

export function kritBildUrl(id: string, bilder: KritAnimationsBild[]) {
  const bild = bilder.find((x) => x.id === id)
  return bild ? `/api/krit-animationen/bilder/${encodeURIComponent(id)}?v=${bild.v}` : ''
}

function WaffenIcon({ art }: { art: string }) {
  switch (art) {
    case 'schwert':
    case 'axt':
      return (
        <g fill="none" stroke="#f1e4c4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M-8 54 8 38 3-66 0-84-5-66z" fill="#cbd8e5" strokeWidth="5" />
          <path d="M-34 25H34M0 25v15M-13 40H13" stroke="#d3a856" strokeWidth="9" />
          <path d="M-7 54 7 40" stroke="#633f26" strokeWidth="13" />
          {art === 'axt' && <path d="M0-70C-66-60-66 20 0 30 55 15 42-45 0-70Z" fill="#cbd8e5" strokeWidth="5" />}
        </g>
      )
    case 'lanze':
    case 'stab':
      return <g strokeLinecap="round"><path d="M0 65V-70" stroke="#b48b50" strokeWidth="12" /><path d="M0-96 18-56H-18Z" fill="#e1e9f2" stroke="#fff" strokeWidth="4" /></g>
    case 'bogen':
      return <g fill="none" stroke="#dfc99e" strokeWidth="8" strokeLinecap="round"><path d="M0-72C-62-40-62 40 0 72M0-72V72" /><path d="M-35 0H82M65-14 82 0 65 14" stroke="#f3efe3" strokeWidth="5" /></g>
    case 'faust':
      return <g fill="#e5c4a4" stroke="#fff0df" strokeWidth="5" strokeLinejoin="round"><path d="M-48 18v-40q0-12 11-12t11 12v-21q0-13 12-13t12 13v15q0-13 12-13t12 13v12q3-11 13-7t6 19l-7 35q-3 20-26 20h-27q-24 0-28-23z" /></g>
    default:
      return <g fill="none" stroke="#ffe88a" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round"><path d="M0-65 12-15 58 0 12 15 0 65-12 15-58 0-12-15z" fill="#f3c94f" /><circle r="20" fill="#fff5c9" /></g>
  }
}

function waehleKeyframes(stil: KritStil, breite: number, hoehe: number) {
  const start = { x: breite * 0.28, y: hoehe * 0.54 }
  const ziel = { x: breite * 0.74, y: hoehe * 0.5 }
  const frame = (x: number, y: number, rotation: number, opacity: number, scale = 1) => ({
    transform: `translate(${x}px, ${y}px) rotate(${rotation}deg) scale(${scale})`,
    opacity,
  })
  if (stil === 'schlag') return [
    frame(start.x, start.y, -60, 0, 0.7),
    frame(start.x + breite * 0.12, start.y - hoehe * 0.06, -25, 1, 1),
    frame(ziel.x, ziel.y - hoehe * 0.08, 65, 1, 1.15),
    frame(ziel.x + breite * 0.04, ziel.y, 85, 0, 0.9),
  ]
  if (stil === 'stoss' || stil === 'pfeil' || stil === 'faustschlag' || stil === 'projektil') {
    const scale = stil === 'faustschlag' ? 0.72 : stil === 'pfeil' ? 0.48 : stil === 'projektil' ? 0.62 : 0.9
    return [
      frame(start.x, start.y, stil === 'pfeil' ? 90 : 0, 0, scale),
      frame(start.x + breite * 0.08, start.y, stil === 'pfeil' ? 90 : 0, 1, scale),
      frame(ziel.x - breite * 0.05, ziel.y, stil === 'pfeil' ? 90 : 0, 1, scale),
      frame(ziel.x, ziel.y, stil === 'pfeil' ? 90 : 0, 0, scale * 1.1),
    ]
  }
  if (stil === 'schnell') return [
    frame(start.x, start.y, -50, 0, 0.75),
    frame(ziel.x - breite * 0.12, ziel.y, 45, 1, 1),
    frame(ziel.x - breite * 0.04, ziel.y - hoehe * 0.05, -45, 0.4, 1),
    frame(ziel.x + breite * 0.02, ziel.y + hoehe * 0.04, 55, 1, 1.1),
    frame(ziel.x, ziel.y, 15, 0, 0.8),
  ]
  return [
    frame(start.x, start.y, 0, stil === 'strahl' ? 0.2 : 0, 0.35),
    frame(start.x + breite * 0.14, start.y, 0, 1, 0.7),
    frame(ziel.x - breite * 0.06, ziel.y, 0, 1, 1.05),
    frame(ziel.x, ziel.y, 0, 0, stil === 'explosion' ? 1.8 : 1.2),
  ]
}

function WaffeOderEffekt({
  art,
  stil,
  preset,
  bilder,
}: {
  art: string
  stil: KritStil
  preset: KritPreset
  bilder: KritAnimationsBild[]
}) {
  const fernkampf = stil === 'projektil' || stil === 'strahl' || stil === 'explosion' || stil === 'pfeil'
  if (!fernkampf && preset.bildId) {
    const url = kritBildUrl(preset.bildId, bilder)
    if (url) return <image href={url} x="-48" y="-84" width="96" height="168" preserveAspectRatio="xMidYMid meet" />
  }
  if (stil === 'projektil') {
    return <g><circle r="42" fill="#76dcff" opacity=".35" /><circle r="27" fill="#8cecff" /><circle cx="-8" cy="-9" r="8" fill="#fff" /></g>
  }
  if (stil === 'strahl') {
    return <g><path d="M-60 0H60" stroke="#7eeaff" strokeWidth="26" opacity=".35" strokeLinecap="round" /><path d="M-60 0H60" stroke="#cfffff" strokeWidth="8" strokeLinecap="round" /></g>
  }
  if (stil === 'explosion') {
    return <g><circle r="36" fill="#ffb940" opacity=".8" /><path d="M0-72 12-22 60-50 30-8 78 0 30 11 58 52 12 25 0 75-12 25-58 52-30 11-78 0-30-8-60-50-12-22z" fill="#fff1aa" /></g>
  }
  if (stil === 'pfeil') return <g fill="none" stroke="#f4e3ba" strokeWidth="7" strokeLinecap="round"><path d="M-60 0H65M45-18 65 0 45 18" /></g>
  return <WaffenIcon art={art} />
}

function StatischeWaffe({ art, preset, bilder }: { art: string; preset: KritPreset; bilder: KritAnimationsBild[] }) {
  const url = preset.bildId ? kritBildUrl(preset.bildId, bilder) : ''
  return (
    <g transform="translate(280 292)" opacity=".9">
      {url
        ? <image href={url} x="-48" y="-84" width="96" height="168" preserveAspectRatio="xMidYMid meet" />
        : <WaffenIcon art={art} />}
    </g>
  )
}

export function KritAnimationEffekt({
  preset,
  art,
  bilder,
  spiegeln = false,
  start,
  tempo = 1,
  dauerMs = 920,
}: {
  preset: KritPreset
  art: string
  bilder: KritAnimationsBild[]
  spiegeln?: boolean
  start: number | null
  tempo?: number
  dauerMs?: number
}) {
  const waffe = useRef<SVGGElement>(null)
  const magie = useRef<SVGGElement>(null)
  const beam = useRef<SVGPathElement>(null)
  const einschlag = useRef<SVGGElement>(null)
  const stil = preset.stil

  useLayoutEffect(() => {
    const root = waffe.current?.ownerSVGElement ?? magie.current?.ownerSVGElement ?? beam.current?.ownerSVGElement
    if (!root || start === null) return
    const box = root.getBoundingClientRect()
    const timing: KeyframeAnimationOptions = { duration: dauerMs / tempo, easing: 'cubic-bezier(.2,.7,.25,1)', fill: 'both' }
    const animations: Animation[] = []
    const weaponFrames = waehleKeyframes(stil, box.width, box.height)
    if (waffe.current) animations.push(waffe.current.animate(weaponFrames, timing))
    if (magie.current) animations.push(magie.current.animate([
      { transform: `translate(${box.width * 0.28}px, ${box.height * 0.52}px) scale(.3)`, opacity: 0 },
      { transform: `translate(${box.width * 0.74}px, ${box.height * 0.5}px) scale(1.3)`, opacity: 1, offset: 0.8 },
      { transform: `translate(${box.width * 0.74}px, ${box.height * 0.5}px) scale(2)`, opacity: 0 },
    ], timing))
    if (beam.current) animations.push(beam.current.animate([
      { strokeDashoffset: 500, opacity: 0 },
      { strokeDashoffset: 0, opacity: 1, offset: 0.75 },
      { strokeDashoffset: 0, opacity: 0 },
    ], timing))
    if (einschlag.current) animations.push(einschlag.current.animate([
      { transform: `translate(${box.width * 0.74}px, ${box.height * 0.5}px) scale(.2)`, opacity: 0 },
      { transform: `translate(${box.width * 0.74}px, ${box.height * 0.5}px) scale(1.6)`, opacity: 1, offset: 0.82 },
      { transform: `translate(${box.width * 0.74}px, ${box.height * 0.5}px) scale(2)`, opacity: 0 },
    ], timing))
    return () => {
      animations.forEach((animation) => animation.cancel())
    }
  }, [stil, preset.bildId, start, tempo, dauerMs])

  const flip = spiegeln ? 'translate(1000 0) scale(-1 1)' : undefined
  const istMagie = stil === 'projektil' || stil === 'strahl' || stil === 'explosion'
  return (
    <svg className="krit-animation-effekt" viewBox="0 0 1000 560" preserveAspectRatio="none" aria-label={`Kritischer Treffer: ${STIL_NAME[stil]}`}>
      <g transform={flip}>
        {(stil === 'projektil' || stil === 'strahl' || stil === 'explosion' || stil === 'pfeil') && (
          <StatischeWaffe art={art} preset={preset} bilder={bilder} />
        )}
        {stil === 'strahl' && <path ref={beam} d="M280 292H740" fill="none" stroke="#a9f5ff" strokeWidth="42" strokeLinecap="round" strokeDasharray="460" strokeDashoffset="460" opacity="0" />}
        {istMagie && stil !== 'strahl' && <g ref={magie} opacity="0"><WaffeOderEffekt art={art} stil={stil} preset={preset} bilder={bilder} /></g>}
        {!istMagie && <g ref={waffe} opacity="0"><WaffeOderEffekt art={art} stil={stil} preset={preset} bilder={bilder} /></g>}
        {stil !== 'strahl' && <g ref={einschlag} opacity="0"><circle r="42" fill="none" stroke={stil === 'projektil' ? '#a9f5ff' : '#ffe07a'} strokeWidth="8" /><circle r="25" fill="none" stroke="#fff" strokeWidth="4" /></g>}
      </g>
    </svg>
  )
}
