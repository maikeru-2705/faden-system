/**
 * Personal settings (stored in this browser): sections on the left, the chosen one on the right.
 * Shared content (custom sounds, crit presets) is edited by the GM in the workshop, “Klang & Effekte”.
 */
import { useState, type ReactNode } from 'react'
import { Select } from '../../components/Select.tsx'
import { Icon, type IconName } from '../../components/Icon.tsx'
import { Dialog } from '../../components/Dialog.tsx'
import { SoundSettings } from './SoundSettings.tsx'
import { CombatSceneSettings } from './CombatSceneSettings.tsx'
import { ViewSettings } from './ViewSettings.tsx'
import { AccountSettings } from './AccountSettings.tsx'

type Area = 'sound' | 'scenes' | 'view' | 'account'

export function SettingsDialog({ open, close, name, role }: { open: boolean; close: () => void; name: string; role: string }) {
  const [area, setArea] = useState<Area>('sound')
  if (!open) return null

  const areas: Array<{ id: Area; name: string; icon: IconName; note: string; local: boolean; body: ReactNode }> = [
    {
      id: 'sound',
      name: 'Ton',
      icon: 'volume',
      note: 'Lautstärke der Klangeffekte. Musik regelst du oben in der Leiste.',
      local: true,
      body: <SoundSettings />,
    },
    {
      id: 'scenes',
      name: 'Kampfszenen',
      icon: 'attack',
      note: 'Wie Angriffe und kritische Treffer abgespielt werden.',
      local: true,
      body: <CombatSceneSettings />,
    },
    { id: 'view', name: 'Ansicht', icon: 'map', note: 'Wie die Karte aussieht.', local: true, body: <ViewSettings /> },
    { id: 'account', name: 'Konto', icon: 'person', note: '', local: false, body: <AccountSettings name={name} role={role} /> },
  ]
  const current = areas.find((a) => a.id === area)!

  return (
    <Dialog title="Einstellungen" onClose={close} bare="details-backdrop settings-backdrop" className="settings">
      <nav className="settings-nav" aria-label="Bereiche">
        <h2>Einstellungen</h2>
        {areas.map((a) => (
          <button key={a.id} className="quiet" aria-current={a.id === area ? 'page' : undefined} onClick={() => setArea(a.id)}>
            <Icon name={a.icon} /> {a.name}
          </button>
        ))}
        <Select className="settings-nav-select" value={area} onChange={(e) => setArea(e.target.value as Area)} aria-label="Bereich">
          {areas.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </Select>
      </nav>
      <div className="settings-body">
        <header className="settings-header">
          <div>
            <h3>{current.name}</h3>
            {current.note && <p className="muted">{current.note}</p>}
          </div>
          <button className="symbol quiet" onClick={close} aria-label="Einstellungen schließen">
            <Icon name="close" />
          </button>
        </header>
        <div className="settings-content">{current.body}</div>
        {current.local && <p className="muted small settings-foot">Gilt nur in diesem Browser.</p>}
      </div>
    </Dialog>
  )
}
