/**
 * Picture icons (game-icons.net, CC BY 3.0; credits in the settings and in public/icons/CREDITS.txt), drawn from one sprite
 * in the text colour. Not to be confused with components/Icon.tsx, the plain line icons of the interface.
 */
import type { GameIconName } from '../lib/gameIconNames.ts'

export function GameIcon({ name, size = 20, title }: { name: GameIconName; size?: number; title?: string }) {
  return (
    <svg
      className="game-icon"
      width={size}
      height={size}
      viewBox="0 0 512 512"
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      {title && <title>{title}</title>}
      <use href={`/icons/sprite.svg#${name}`} />
    </svg>
  )
}
