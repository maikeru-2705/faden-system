/** Banner across the top while the connection to the server is down; gone again on reconnect. */
import { Icon } from '../../components/Icon.tsx'

export function ConnectionBanner({ connected }: { connected: boolean }) {
  if (connected) return null
  return (
    <div className="connection-banner" role="status">
      <Icon name="warning" size={16} />
      <span>Verbindung verloren. Neuer Versuch …</span>
    </div>
  )
}
