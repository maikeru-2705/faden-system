/** Pick one of a few options shown as picture tiles (instead of a dropdown). */
import { GameIcon } from './GameIcon.tsx'
import type { GameIconName } from '../lib/gameIconNames.ts'

export interface IconOption<T extends string> {
  value: T
  label: string
  icon: GameIconName
}

export function IconChoice<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T
  options: ReadonlyArray<IconOption<T>>
  onChange: (v: T) => void
  label: string
}) {
  return (
    <div className="icon-choice" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          className={`icon-choice-tile${o.value === value ? ' selected' : ''}`}
          onClick={() => onChange(o.value)}
        >
          <GameIcon name={o.icon} size={28} />
          <span>{o.label}</span>
        </button>
      ))}
    </div>
  )
}
