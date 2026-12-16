import { useEffect, useRef, useState } from 'react'
import { currentCampaign, platform } from '../../lib/api.ts'
import { Icon } from '../../components/Icon.tsx'

/** User menu in the header: name, role, log out. */
export function UserMenu({ name, role, settings, help }: { name: string; role: string; settings: () => void; help: () => void }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    document.addEventListener('mousedown', away)
    return () => document.removeEventListener('mousedown', away)
  }, [open])
  return (
    <div className="user-menu" ref={ref}>
      <button className="quiet" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name="person" />
        <span className="user-name">{name}</span>
      </button>
      {open && (
        <div className="collapsible" role="menu">
          <p className="collapsible-header">
            <strong>{name}</strong>
            <br />
            <span className="muted">
              {role} · {currentCampaign().name}
            </span>
          </p>
          <a role="menuitem" className="button quiet" href="/">
            <Icon name="left" /> Zur Übersicht
          </a>
          <button
            role="menuitem"
            className="quiet"
            onClick={() => {
              setOpen(false)
              settings()
            }}
          >
            <Icon name="gear" /> Einstellungen
          </button>
          <button
            role="menuitem"
            className="quiet"
            onClick={() => {
              setOpen(false)
              help()
            }}
          >
            <Icon name="book" /> Hilfe
          </button>
          <button role="menuitem" className="quiet" onClick={() => platform.logout().finally(() => (location.href = '/'))}>
            <Icon name="logout" /> Abmelden
          </button>
        </div>
      )}
    </div>
  )
}
