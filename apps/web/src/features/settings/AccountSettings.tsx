/** Settings › Konto: who is logged in, in which campaign; change password, back to the overview, log out. */
import { currentCampaign, platform } from '../../lib/api.ts'
import { Icon } from '../../components/Icon.tsx'
import { PasswordForm } from '../platform/AuthPages.tsx'

export function AccountSettings({ name, role }: { name: string; role: string }) {
  return (
    <>
      <div className="setting-row">
        <span className="setting-label">Angemeldet als</span>
        <strong>{name}</strong>
        {role !== name && <span className="muted">{role}</span>}
      </div>
      <div className="setting-row">
        <span className="setting-label">Kampagne</span>
        <strong>{currentCampaign().name}</strong>
      </div>
      <PasswordForm />
      <p className="muted small">
        Bildsymbole von Lorc, Delapouite und weiteren Zeichnern,{' '}
        <a href="https://game-icons.net" target="_blank" rel="noreferrer">
          game-icons.net
        </a>
        , Lizenz CC BY 3.0.{' '}
        <a href="/icons/CREDITS.txt" target="_blank" rel="noreferrer">
          Alle Nachweise
        </a>
      </p>
      <div className="setting-actions">
        <a className="button" href="/">
          <Icon name="left" /> Zur Übersicht
        </a>
        <button onClick={() => platform.logout().finally(() => (location.href = '/'))}>
          <Icon name="logout" /> Abmelden
        </button>
      </div>
    </>
  )
}
