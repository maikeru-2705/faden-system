/** Einstieg: Einladung annehmen, SL-Anmeldung oder Spiel. */
import { useEffect, useState } from 'react'
import { api, type Me } from './api.ts'
import { Game } from './Spiel.tsx'
import { useGame } from './verbindung.ts'

export function App() {
  // /einladung/ is the path of links sent before the English rename; they keep working
  const invitation = location.pathname.match(/^\/(?:invite|einladung)\/([A-Za-z0-9_-]{20,100})$/)?.[1]
  const [me, setMe] = useState<Me | null | undefined>(undefined)

  useEffect(() => {
    if (invitation) return
    api
      .me()
      .then(setMe)
      .catch(() => setMe(null))
  }, [invitation])

  if (invitation) return <Invitation token={invitation} />
  if (me === undefined) return <div className="mitte">Lade …</div>
  if (me === null) return <Login />
  return <GamePage />
}

function GamePage() {
  const game = useGame()
  // Erst wenn der Server den Stand samt Protokoll geschickt hat: sonst hielte die Oberfläche das ganze
  // Protokoll für „gerade passiert“ und spielte alle alten Kämpfe als Szenen ab.
  if (!game.me) return <div className="mitte">Verbinde …</div>
  return <Game game={game} />
}

function Invitation({ token }: { token: string }) {
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [running, setRunning] = useState(false)
  return (
    <div className="mitte">
      <form
        className="karte-formular"
        onSubmit={async (e) => {
          e.preventDefault()
          setRunning(true)
          try {
            await api.acceptInvitation(token, name.trim() || undefined)
            // Token nicht in der Adresszeile oder im Verlauf stehen lassen
            history.replaceState(null, '', '/')
            location.reload()
          } catch (err) {
            setError((err as Error).message)
            setRunning(false)
          }
        }}
      >
        <h1>Willkommen am Tisch</h1>
        <p>Du wurdest zu einer Runde im Faden-System eingeladen. Wie sollen dich die anderen sehen?</p>
        <label>
          Dein Name
          <input
            id="einladung-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={40}
            placeholder="leer lassen = Name der Einladung"
            autoFocus
          />
        </label>
        {error && <p className="warn">{error}</p>}
        <button className="primaer" type="submit" disabled={running}>
          Beitreten
        </button>
        <p className="hinweis">Dieser Link ist dein persönlicher Schlüssel. Gib ihn nicht weiter.</p>
      </form>
    </div>
  )
}

function Login() {
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  return (
    <div className="mitte">
      <form
        className="karte-formular"
        onSubmit={async (e) => {
          e.preventDefault()
          try {
            await api.gmLogin(password)
            location.reload()
          } catch (err) {
            setError((err as Error).message)
          }
        }}
      >
        <h1>Faden-System</h1>
        <p>
          <strong>Spieler:</strong> Öffnet euren persönlichen Einladungslink von der Spielleitung.
        </p>
        <label>
          Passwort der Spielleitung
          <input id="sl-passwort" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
        </label>
        {error && <p className="warn">{error}</p>}
        <button className="primaer" type="submit">
          Als Spielleitung anmelden
        </button>
      </form>
    </div>
  )
}
