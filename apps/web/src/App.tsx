/** Einstieg: Einladung annehmen, SL-Anmeldung oder Spiel. */
import { useEffect, useState } from 'react'
import { api, type Ich } from './api.ts'
import { Spiel } from './Spiel.tsx'
import { useSpiel } from './verbindung.ts'

export function App() {
  const einladung = location.pathname.match(/^\/einladung\/([A-Za-z0-9_-]{20,100})$/)?.[1]
  const [ich, setIch] = useState<Ich | null | undefined>(undefined)

  useEffect(() => {
    if (einladung) return
    api
      .ich()
      .then(setIch)
      .catch(() => setIch(null))
  }, [einladung])

  if (einladung) return <Einladung token={einladung} />
  if (ich === undefined) return <div className="mitte">Lade …</div>
  if (ich === null) return <Anmeldung />
  return <SpielSeite />
}

function SpielSeite() {
  const spiel = useSpiel()
  // Erst wenn der Server den Stand samt Protokoll geschickt hat: sonst hielte die Oberfläche das ganze
  // Protokoll für „gerade passiert“ und spielte alle alten Kämpfe als Szenen ab.
  if (!spiel.ich) return <div className="mitte">Verbinde …</div>
  return <Spiel spiel={spiel} />
}

function Einladung({ token }: { token: string }) {
  const [name, setName] = useState('')
  const [fehler, setFehler] = useState<string | null>(null)
  const [laeuft, setLaeuft] = useState(false)
  return (
    <div className="mitte">
      <form
        className="karte-formular"
        onSubmit={async (e) => {
          e.preventDefault()
          setLaeuft(true)
          try {
            await api.einladungAnnehmen(token, name.trim() || undefined)
            // Token nicht in der Adresszeile oder im Verlauf stehen lassen
            history.replaceState(null, '', '/')
            location.reload()
          } catch (err) {
            setFehler((err as Error).message)
            setLaeuft(false)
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
        {fehler && <p className="warn">{fehler}</p>}
        <button className="primaer" type="submit" disabled={laeuft}>
          Beitreten
        </button>
        <p className="hinweis">Dieser Link ist dein persönlicher Schlüssel. Gib ihn nicht weiter.</p>
      </form>
    </div>
  )
}

function Anmeldung() {
  const [passwort, setPasswort] = useState('')
  const [fehler, setFehler] = useState<string | null>(null)
  return (
    <div className="mitte">
      <form
        className="karte-formular"
        onSubmit={async (e) => {
          e.preventDefault()
          try {
            await api.slAnmelden(passwort)
            location.reload()
          } catch (err) {
            setFehler((err as Error).message)
          }
        }}
      >
        <h1>Faden-System</h1>
        <p>
          <strong>Spieler:</strong> Öffnet euren persönlichen Einladungslink von der Spielleitung.
        </p>
        <label>
          Passwort der Spielleitung
          <input id="sl-passwort" type="password" value={passwort} onChange={(e) => setPasswort(e.target.value)} autoComplete="current-password" />
        </label>
        {fehler && <p className="warn">{fehler}</p>}
        <button className="primaer" type="submit">
          Als Spielleitung anmelden
        </button>
      </form>
    </div>
  )
}
