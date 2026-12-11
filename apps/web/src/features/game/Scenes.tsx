/** Scenes and handouts in the game (E-102): card with image and text, collapsible. */
import { useEffect, useState } from 'react'
import type { Scene } from '@faden/content'
import type { GameState } from '@faden/game'
import { content } from '../../lib/content.ts'
import { Symbol } from '../../components/Symbol.tsx'

export function SceneCard({ scene: scene, image: image, hint: hint, onSmall: onSmall }: { scene: Scene; image?: number; hint?: string; onSmall?: () => void }) {
  return (
    <article className="scenes-card" aria-label={`Szene: ${scene.title}`}>
      {image ? <img className="scenes-image" src={`/api/images/szene_${scene.id}?v=${image}`} alt="" /> : null}
      <div className="scenes-content">
        <header className="scenes-header">
          <h2>{scene.title}</h2>
          {hint && <span className="badge">{hint}</span>}
          {onSmall && (
            <button className="quiet symbol" onClick={onSmall} aria-label="Szene einklappen" title="Einklappen">
              <Symbol name="minus" />
            </button>
          )}
        </header>
        {scene.text
          .split(/\n\s*\n/)
          .filter((a) => a.trim())
          .map((a, i) => (
            <p key={i}>{a}</p>
          ))}
      </div>
    </article>
  )
}

/** The currently shown scene for everyone it is shown to; the GM sees who it goes to. */
export function SceneDisplay({
  state: gameState,
  images: images,
  isGm: isGm,
  names: names,
}: {
  state: GameState
  images: Record<string, number>
  isGm: boolean
  names: Record<string, string>
}) {
  const [small, setSmall] = useState(false)
  const id = gameState.scene?.id
  useEffect(() => setSmall(false), [id])
  const scene = id ? content.scenes.get(id) : undefined
  if (!gameState.scene || !scene) return null
  const an = gameState.scene.on
  const hint = isGm ? (an ? `nur für ${an.map((x) => names[x] ?? x).join(', ')}` : 'für alle') : an ? 'nur für dich' : undefined
  if (small)
    return (
      <button className="scenes-chip" onClick={() => setSmall(false)}>
        <Symbol name="eye" /> Szene: {scene.title}
      </button>
    )
  return (
    <div className="scenes-layer" role="dialog" aria-modal="false">
      <SceneCard scene={scene} image={images[`szene_${scene.id}`]} hint={hint} onSmall={() => setSmall(true)} />
    </div>
  )
}
