/** The overview after login: one's campaigns (lead / play), a new campaign, account and admin tools. */
import { useEffect, useState } from 'react'
import { CAMPAIGN_COVER_KEY } from '@faden/shared'
import { platform, type CampaignEntry, type Session } from '../../lib/api.ts'
import { Section } from '../../components/Section.tsx'
import { Help } from '../../components/Help.tsx'
import { EmptyState } from '../../components/EmptyState.tsx'
import { Icon } from '../../components/Icon.tsx'
import { CampaignWizard } from './CampaignWizard.tsx'
import { PasswordForm } from './AuthPages.tsx'

const open = (c: CampaignEntry) => location.assign(`/c/${encodeURIComponent(c.id)}`)

export function Lobby({ session, starter, notice }: { session: Session; starter: boolean; notice?: string }) {
  const [creating, setCreating] = useState(false)
  const [showArchived, setShowArchived] = useState(false)
  const [campaigns, setCampaigns] = useState(session.campaigns)
  const visible = campaigns.filter((c) => showArchived || !c.archived)
  const leading = visible.filter((c) => c.role === 'gm')
  const playing = visible.filter((c) => c.role === 'player')
  const archivedCount = campaigns.filter((c) => c.archived).length

  const setArchived = async (c: CampaignEntry, archived: boolean) => {
    await platform.updateCampaign(c.id, { archived })
    setCampaigns((list) => list.map((x) => (x.id === c.id ? { ...x, archived } : x)))
  }

  return (
    <div className="lobby">
      <header className="lobby-header">
        <strong className="lobby-title">Faden-System</strong>
        <span className="muted">{session.account.name}</span>
        <button className="quiet" onClick={() => platform.logout().finally(() => location.assign('/'))}>
          <Icon name="logout" /> Abmelden
        </button>
      </header>

      <main className="lobby-main">
        {notice && (
          <p className="warn" role="alert">
            {notice}
          </p>
        )}
        {creating ? (
          <CampaignWizard
            starter={starter}
            leading={campaigns.filter((c) => c.role === 'gm')}
            cancel={() => setCreating(false)}
            created={(id) => location.assign(`/c/${encodeURIComponent(id)}`)}
          />
        ) : (
          <>
            <Section
              title="Meine Kampagnen"
              className="lobby-section"
              actions={
                <button className="primary" onClick={() => setCreating(true)}>
                  <Icon name="plus" /> Neue Kampagne
                </button>
              }
            >
              {leading.length === 0 ? (
                <EmptyState icon="book">Du leitest noch keine Kampagne.</EmptyState>
              ) : (
                <CampaignList list={leading} setArchived={setArchived} />
              )}
            </Section>

            <Section title="Mitspielen" className="lobby-section" help="Kampagnen anderer Spielleitungen, zu denen du über einen Einladungslink gekommen bist.">
              {playing.length === 0 ? <EmptyState icon="person">Noch keine Einladung angenommen.</EmptyState> : <CampaignList list={playing} />}
            </Section>

            {archivedCount > 0 && (
              <button className="quiet lobby-archived-toggle" onClick={() => setShowArchived(!showArchived)}>
                {showArchived ? 'Archivierte ausblenden' : `Archivierte zeigen (${archivedCount})`}
              </button>
            )}

            <Section title="Konto" className="lobby-section">
              <PasswordForm />
            </Section>

            {session.account.isAdmin && <AdminSection />}
          </>
        )}
      </main>
    </div>
  )
}

/** The cover picture of a campaign card; a colour gradient from the name when there is none. */
function CampaignCover({ id, name }: { id: string; name: string }) {
  const [missing, setMissing] = useState(false)
  const [loaded] = useState(() => Date.now())
  const hue = [...name].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 360, 0)
  return (
    <span className="campaign-cover" style={{ background: `linear-gradient(135deg, hsl(${hue} 40% 22%), hsl(${(hue + 50) % 360} 45% 12%))` }}>
      {!missing && (
        <img src={`/api/c/${encodeURIComponent(id)}/images/${CAMPAIGN_COVER_KEY}?v=${loaded}&size=medium`} alt="" onError={() => setMissing(true)} />
      )}
    </span>
  )
}

function CampaignList({ list, setArchived }: { list: CampaignEntry[]; setArchived?: (c: CampaignEntry, archived: boolean) => void }) {
  return (
    <ul className="campaign-list">
      {list.map((c) => (
        <li key={c.id} className={`campaign-card${c.archived ? ' archived' : ''}`}>
          <button className="campaign-open" onClick={() => open(c)}>
            <CampaignCover id={c.id} name={c.name} />
            <strong>{c.name}</strong>
            {c.description && <span className="muted">{c.description}</span>}
            <span className={`badge ${c.role === 'gm' ? 'gold' : 'player'}`}>{c.role === 'gm' ? 'Spielleitung' : 'Spieler'}</span>
          </button>
          {setArchived && (
            <button className="quiet small" onClick={() => setArchived(c, !c.archived)}>
              {c.archived ? 'Zurückholen' : 'Archivieren'}
            </button>
          )}
        </li>
      ))}
    </ul>
  )
}

/** Sign-up links and password resets (there is no e-mail). */
function AdminSection() {
  const [link, setLink] = useState<{ url: string; days: number } | null>(null)
  const [accounts, setAccounts] = useState<Array<{ id: string; name: string; isAdmin: boolean }>>([])
  const [reset, setReset] = useState<{ id: string; password: string } | null>(null)
  const [notice, setNotice] = useState<{ text: string; good: boolean } | null>(null)
  const [backups, setBackups] = useState<Awaited<ReturnType<typeof platform.backups>> | null>(null)
  useEffect(() => {
    platform
      .accounts()
      .then(setAccounts)
      .catch(() => setAccounts([]))
    platform
      .backups()
      .then(setBackups)
      .catch(() => setBackups(null))
  }, [])
  return (
    <Section
      title="Verwaltung"
      className="lobby-section"
      help="Neue Konten entstehen über Einladungen in eine Kampagne oder über einen Anmeldelink von hier. Jeder Link gilt für ein Konto."
    >
      <div className="admin-row">
        <button
          onClick={async () => {
            const r = await platform.createSignupLink()
            setLink({ url: location.origin + r.path, days: r.days })
          }}
        >
          <Icon name="plus" /> Anmeldelink erzeugen
        </button>
        {link && (
          <>
            <input className="link-field" readOnly value={link.url} onFocus={(e) => e.target.select()} aria-label="Anmeldelink" />
            <button className="quiet" onClick={() => void navigator.clipboard?.writeText(link.url)}>
              Kopieren
            </button>
            <span className="muted">gilt {link.days} Tage</span>
          </>
        )}
      </div>

      {backups?.enabled && (
        <>
          <h3 className="admin-subhead">Sicherung</h3>
          <p className="muted">
            {backups.last
              ? `Letzte Sicherung: ${new Date(backups.last.at).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' })}.`
              : 'Noch keine Sicherung geschrieben.'}
            <Help>
              Der Server sichert Konten, Kampagnen und Spielstände einmal am Tag von selbst in den Ordner „backups“ und behält die letzten {backups.keep} Tage.
              Musik, Bilder und Klänge sind nicht dabei; dafür den ganzen Datenordner kopieren.
            </Help>
          </p>
        </>
      )}

      <h3 className="admin-subhead">Konten</h3>
      <ul className="account-list">
        {accounts.map((a) => (
          <li key={a.id}>
            <span>
              {a.name} {a.isAdmin && <span className="badge gold">Verwaltung</span>}
            </span>
            {reset?.id === a.id ? (
              <form
                className="admin-row"
                onSubmit={async (e) => {
                  e.preventDefault()
                  try {
                    await platform.setAccountPassword(a.id, reset.password)
                    setNotice({ text: `Neues Passwort für ${a.name} gesetzt.`, good: true })
                    setReset(null)
                  } catch (err) {
                    setNotice({ text: (err as Error).message, good: false })
                  }
                }}
              >
                <input
                  type="password"
                  value={reset.password}
                  onChange={(e) => setReset({ id: a.id, password: e.target.value })}
                  minLength={8}
                  autoComplete="new-password"
                  aria-label={`Neues Passwort für ${a.name}`}
                  autoFocus
                />
                <button type="submit">Setzen</button>
                <button type="button" className="quiet" onClick={() => setReset(null)}>
                  Abbrechen
                </button>
              </form>
            ) : (
              <button className="quiet small" onClick={() => setReset({ id: a.id, password: '' })}>
                Neues Passwort
              </button>
            )}
          </li>
        ))}
      </ul>
      {notice && (
        <p className={notice.good ? 'muted' : 'warn'} role="status">
          {notice.text}
        </p>
      )}
    </Section>
  )
}
