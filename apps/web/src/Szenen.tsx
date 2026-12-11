/** Szenen und Handouts im Spiel (E-102): Karte mit Bild und Text, einklappbar. */
import { useEffect, useState } from 'react'
import type { Scene } from '@faden/content'
import type { GameState } from '@faden/game'
import { content } from './inhalt.ts'
import { Symbol } from './Symbol.tsx'

export function SceneCard({ scene: scene, image: image, hint: hint, onSmall: onSmall }: { scene: Scene; image?: number; hint?: string; onSmall?: () => void }) {
  return (
    <article className="szenen-karte" aria-label={`Szene: ${scene.title}`}>
      {image ? <img className="szenen-bild" src={`/api/bilder/szene_${scene.id}?v=${image}`} alt="" /> : null}
      <div className="szenen-inhalt">
        <header className="szenen-kopf">
          <h2>{scene.title}</h2>
          {hint && <span className="abzeichen">{hint}</span>}
          {onSmall && (
            <button className="leise symbol" onClick={onSmall} aria-label="Szene einklappen" title="Einklappen">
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

/** Die gerade gezeigte Szene für alle, denen sie gezeigt wird; die SL sieht, an wen sie geht. */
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
      <button className="szenen-chip" onClick={() => setSmall(false)}>
        <Symbol name="eye" /> Szene: {scene.title}
      </button>
    )
  return (
    <div className="szenen-ebene" role="dialog" aria-modal="false">
      <SceneCard scene={scene} image={images[`szene_${scene.id}`]} hint={hint} onSmall={() => setSmall(true)} />
    </div>
  )
}
