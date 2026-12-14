/** Placeholder for an empty area: an icon, one sentence, optionally the action that fills it. */
import type { ReactNode } from 'react'
import { Icon, type IconName } from './Icon.tsx'

export function EmptyState({ icon, children, action }: { icon?: IconName; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty-state">
      {icon && <Icon name={icon} size={28} />}
      <p>{children}</p>
      {action}
    </div>
  )
}
