/** The pages before the game: first setup, login, joining through an invitation, sign-up through an admin link. */
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { platform, type Session } from '../../lib/api.ts'
import { Help } from '../../components/Help.tsx'

const PASSWORD_MIN = 8

/** A small form card with one submit button; shows the server's error. */
function FormCard({
  title,
  intro,
  submit,
  onSubmit,
  children,
  footer,
}: {
  title: string
  intro?: ReactNode
  submit: string
  onSubmit: () => Promise<void>
  children: ReactNode
  footer?: ReactNode
}) {
  const [error, setError] = useState<string | null>(null)
  const [running, setRunning] = useState(false)
  const send = async (e: FormEvent) => {
    e.preventDefault()
    setRunning(true)
    setError(null)
    try {
      await onSubmit()
    } catch (err) {
      setError((err as Error).message)
      setRunning(false)
    }
  }
  return (
    <div className="center">
      <form className="card-form" onSubmit={send}>
        <h1>{title}</h1>
        {intro && <p>{intro}</p>}
        {children}
        {error && (
          <p className="warn" role="alert">
            {error}
          </p>
        )}
        <button className="primary" type="submit" disabled={running}>
          {submit}
        </button>
        {footer}
      </form>
    </div>
  )
}

/** Name and password of a new account (repeat the password, so a typo does not lock one out). */
function NewAccountFields({
  name,
  setName,
  password,
  setPassword,
}: {
  name: string
  setName: (v: string) => void
  password: string
  setPassword: (v: string) => void
}) {
  return (
    <>
      <label>
        Name
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoComplete="username" required autoFocus />
      </label>
      <label>
        Passwort <span className="muted">(mindestens {PASSWORD_MIN} Zeichen)</span>
        <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={PASSWORD_MIN} autoComplete="new-password" required />
      </label>
    </>
  )
}

const go = (path: string) => location.assign(path)

export function SetupPage() {
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  return (
    <FormCard
      title="Faden-System einrichten"
      intro="Lege das erste Konto an. Es verwaltet die Plattform und leitet eine bestehende Runde."
      submit="Konto anlegen"
      onSubmit={async () => {
        await platform.setup(code.trim(), name.trim(), password)
        go('/')
      }}
    >
      <label>
        <span>
          Einrichtungscode{' '}
          <Help label="Wo finde ich den Code?" align="start">
            Der Server schreibt den Code beim Start in sein Fenster. Lief hier schon eine Runde, geht auch das bisherige SL-Passwort.
          </Help>
        </span>
        <input value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" required />
      </label>
      <NewAccountFields name={name} setName={setName} password={password} setPassword={setPassword} />
    </FormCard>
  )
}

export function LoginPage({ next = '/' }: { next?: string }) {
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  return (
    <FormCard
      title="Faden-System"
      submit="Anmelden"
      onSubmit={async () => {
        await platform.login(name.trim(), password)
        go(next)
      }}
      footer={<p className="hint">Noch kein Konto? Du bekommst eins über einen Einladungslink deiner Spielleitung.</p>}
    >
      <label>
        Name
        <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="username" required autoFocus />
      </label>
      <label>
        Passwort
        <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
      </label>
    </FormCard>
  )
}

/** Accepts an invitation: logged in, it only confirms; otherwise it creates the account in the same step. */
export function JoinPage({ token, session }: { token: string; session: Session | null }) {
  const [info, setInfo] = useState<{ campaign: string; seat: string; used: boolean } | null | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  useEffect(() => {
    platform
      .joinInfo(token)
      .then((i) => {
        setInfo(i)
        setName(i.seat)
      })
      .catch((err: Error) => {
        setInfo(null)
        setError(err.message)
      })
  }, [token])
  // Do not leave the token in the address bar or the history
  const done = (campaign: string) => {
    history.replaceState(null, '', '/')
    go(`/c/${encodeURIComponent(campaign)}`)
  }

  if (info === undefined) return <div className="center">Lade …</div>
  if (info === null || info.used)
    return (
      <div className="center">
        <div className="card-form">
          <h1>Einladung</h1>
          <p className="warn">{info?.used ? 'Dieser Link wurde schon benutzt.' : error}</p>
          <p className="hint">Hast du schon ein Konto, melde dich an. Sonst bitte die Spielleitung um einen neuen Link.</p>
          <a className="button primary" href="/">
            Zur Anmeldung
          </a>
        </div>
      </div>
    )
  if (session)
    return (
      <FormCard
        title={info.campaign}
        intro={
          <>
            Du wurdest als <strong>{info.seat}</strong> eingeladen. Mit deinem Konto <strong>{session.account.name}</strong> beitreten?
          </>
        }
        submit="Beitreten"
        onSubmit={async () => done((await platform.join(token)).joined)}
        footer={
          <button type="button" className="quiet" onClick={() => platform.logout().finally(() => location.reload())}>
            Mit einem anderen Konto beitreten
          </button>
        }
      >
        {null}
      </FormCard>
    )
  return (
    <FormCard
      title={info.campaign}
      intro={
        <>
          Du wurdest als <strong>{info.seat}</strong> zu dieser Runde eingeladen. Lege dir ein Konto an, damit du später wiederkommst.
        </>
      }
      submit="Konto anlegen und beitreten"
      onSubmit={async () => done((await platform.join(token, { name: name.trim(), password })).joined)}
      footer={
        <p className="hint">
          Schon ein Konto? <a href={`/?next=${encodeURIComponent(location.pathname)}`}>Erst anmelden</a>, dann den Link erneut öffnen.
        </p>
      }
    >
      <NewAccountFields name={name} setName={setName} password={password} setPassword={setPassword} />
    </FormCard>
  )
}

export function SignupPage({ token }: { token: string }) {
  const [valid, setValid] = useState<boolean | undefined>(undefined)
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  useEffect(() => {
    platform
      .signupValid(token)
      .then(() => setValid(true))
      .catch(() => setValid(false))
  }, [token])
  if (valid === undefined) return <div className="center">Lade …</div>
  if (!valid)
    return (
      <div className="center">
        <div className="card-form">
          <h1>Konto anlegen</h1>
          <p className="warn">Dieser Link gilt nicht (mehr).</p>
          <a className="button primary" href="/">
            Zur Anmeldung
          </a>
        </div>
      </div>
    )
  return (
    <FormCard
      title="Konto anlegen"
      intro="Mit deinem Konto kannst du eigene Kampagnen leiten und bei anderen mitspielen."
      submit="Konto anlegen"
      onSubmit={async () => {
        await platform.signup(token, name.trim(), password)
        history.replaceState(null, '', '/')
        go('/')
      }}
    >
      <NewAccountFields name={name} setName={setName} password={password} setPassword={setPassword} />
    </FormCard>
  )
}

/** Change one's own password (lobby and settings). */
export function PasswordForm() {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [notice, setNotice] = useState<{ text: string; good: boolean } | null>(null)
  return (
    <form
      className="password-form"
      onSubmit={async (e) => {
        e.preventDefault()
        try {
          await platform.changePassword(current, next)
          setCurrent('')
          setNext('')
          setNotice({ text: 'Passwort geändert. Andere Geräte sind abgemeldet.', good: true })
        } catch (err) {
          setNotice({ text: (err as Error).message, good: false })
        }
      }}
    >
      <label>
        Bisheriges Passwort
        <input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" required />
      </label>
      <label>
        Neues Passwort
        <input type="password" value={next} onChange={(e) => setNext(e.target.value)} minLength={PASSWORD_MIN} autoComplete="new-password" required />
      </label>
      <div className="password-form-actions">
        <button type="submit">Passwort ändern</button>
        {notice && (
          <span className={notice.good ? 'muted' : 'warn'} role="status">
            {notice.text}
          </span>
        )}
      </div>
    </form>
  )
}
