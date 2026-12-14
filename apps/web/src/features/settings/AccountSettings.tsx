/** Settings › Konto: who is logged in, log out. Accounts and campaigns come here later (roadmap step 2). */
import { api } from '../../lib/api.ts'
import { Icon } from '../../components/Icon.tsx'

export function AccountSettings({ name, role }: { name: string; role: string }) {
  return (
    <>
      <div className="setting-row">
        <span className="setting-label">Angemeldet als</span>
        <strong>{name}</strong>
        {role !== name && <span className="muted">{role}</span>}
      </div>
      <div>
        <button onClick={() => api.logout().finally(() => (location.href = '/'))}>
          <Icon name="logout" /> Abmelden
        </button>
      </div>
    </>
  )
}
