/** The landing page of a campaign: for the GM a checklist and the table, for a player their figure and what is next. */
import type { CharacterState, GameState, Me } from '@faden/game'
import { CAMPAIGN_COVER_KEY } from '@faden/shared'
import { content } from '../../lib/content.ts'
import { currentCampaign, inCampaign } from '../../lib/api.ts'
import { useImages } from '../../lib/gameContext.tsx'
import { buildCampaignPath, gmPath, navigate, workshopPath } from '../../lib/router.ts'
import type { Presence } from '../../lib/useGame.ts'
import { checklist, nextStep, type StepTarget } from './checklist.ts'
import { NextSteps } from './NextSteps.tsx'
import { ChronicleCard } from '../chronicle/ChronicleBook.tsx'
import { Icon } from '../../components/Icon.tsx'

interface Props {
  state: GameState
  me: Me
  presence: Presence
}

export function CampaignHome({ state, me, presence }: Props) {
  const campaign = currentCampaign()
  const version = useImages()[CAMPAIGN_COVER_KEY]
  const running = !!state.encounter || !!state.exploration
  const go = (path: string) => navigate(path)
  return (
    <main className="campaign-home">
      <header className="home-hero">
        {version && <img src={inCampaign(`/images/${CAMPAIGN_COVER_KEY}?v=${version}`)} alt="" />}
        <div className="home-hero-text">
          <h1>{campaign.name}</h1>
          <p className="muted">{me.role === 'gm' ? 'Du leitest diese Kampagne.' : 'Willkommen am Tisch.'}</p>
        </div>
      </header>
      {running && (
        <section className="panel home-running">
          <strong>{state.encounter ? 'Ein Kampf läuft.' : 'Die Gruppe erkundet.'}</strong>
          <button className="primary" onClick={() => go(buildCampaignPath(campaign.id, 'game'))}>
            Zum Spiel
          </button>
        </section>
      )}
      {me.role === 'gm' && <NextSteps state={state} campaignId={campaign.id} />}
      <ChronicleCard
        state={state}
        extra={
          me.role === 'gm' && (
            <button onClick={() => go(gmPath(campaign.id, 'chronicle'))}>
              Chronik schreiben{(state.chronicleDrafts ?? []).length ? ` (${(state.chronicleDrafts ?? []).length} Vorschläge)` : ''}
            </button>
          )
        }
      />
      {me.role === 'gm' ? <GmHome state={state} presence={presence} go={go} /> : <PlayerHome state={state} me={me} go={go} />}
    </main>
  )
}

function GmHome({ state, presence, go }: { state: GameState; presence: Presence; go: (path: string) => void }) {
  const id = currentCampaign().id
  const steps = checklist({
    maps: content.maps.size,
    enemies: content.enemies.size,
    encounters: content.encounters.size,
    invited: presence.player.filter((p) => !p.revoked).length,
    state,
  })
  const next = nextStep(steps)
  const target: Record<StepTarget, string> = {
    maps: workshopPath(id, 'maps'),
    enemies: buildCampaignPath(id, 'characters'),
    encounters: workshopPath(id, 'encounters'),
    players: gmPath(id, 'player'),
    characters: buildCampaignPath(id, 'characters'),
    fight: gmPath(id, 'encounter'),
  }
  return (
    <>
      <section className="panel">
        <h2>Erste Schritte {next ? `(${steps.filter((s) => s.done).length}/${steps.length})` : ''}</h2>
        {!next && <p className="hint">Alles bereit. Die Liste bleibt, falls du etwas nachschlagen willst.</p>}
        <ol className="home-checklist">
          {steps.map((s) => (
            <li key={s.id} className={`${s.done ? 'done' : ''}${s === next ? ' next' : ''}`}>
              <span className="home-check" aria-label={s.done ? 'erledigt' : 'offen'}>
                {s.done && <Icon name="check" size={16} />}
              </span>
              <span className="home-step-text">
                <strong>{s.title}</strong>
                <span className="muted">{s.hint}</span>
              </span>
              <button className={s === next ? 'primary' : 'quiet'} onClick={() => go(target[s.id])}>
                {s.done ? 'Öffnen' : 'Los'}
              </button>
            </li>
          ))}
        </ol>
      </section>
      <section className="panel">
        <h2>Am Tisch</h2>
        {presence.player.length === 0 ? (
          <p className="hint">Noch niemand eingeladen.</p>
        ) : (
          <ul className="list">
            {presence.player
              .filter((p) => !p.revoked)
              .map((p) => {
                const online = presence.online.some((o) => o.id === p.id)
                return (
                  <li key={p.id} className="line-row">
                    <span className={online ? 'dot online' : 'dot'} aria-label={online ? 'online' : 'offline'} />
                    <strong>{p.name}</strong>
                    {p.account === null && <span className="muted">Link noch nicht angenommen</span>}
                  </li>
                )
              })}
          </ul>
        )}
        <button onClick={() => go(gmPath(id, 'player'))}>Spieler verwalten</button>
      </section>
    </>
  )
}

const STATUS_TEXT = { submitted: 'wartet auf Freigabe', returned: 'zur Überarbeitung zurückgegeben', released: 'freigegeben' } as const

function PlayerHome({ state, me, go }: { state: GameState; me: Me; go: (path: string) => void }) {
  const id = currentCampaign().id
  const mine = Object.values(state.characters).filter((f) => f.owner === me.id)
  return (
    <>
      <Welcome mine={mine} running={!!state.encounter || !!state.exploration} go={go} />
      <section className="panel">
        <h2>Deine Figur</h2>
        {mine.length === 0 ? (
          <>
            <p>Du hast noch keine Figur. Erschaffe sie, die Spielleitung gibt sie danach frei.</p>
            <button className="primary" onClick={() => go(buildCampaignPath(id, 'characters'))}>
              Erschaffe deine Figur
            </button>
          </>
        ) : (
          <ul className="list">
            {mine.map((f) => (
              <li key={f.id} className="line-row">
                <strong>{f.creation.name}</strong>
                <span className="muted">
                  {f.status === 'released' ? `${content.classes.get(f.classId)?.name ?? ''} · Stufe ${f.level}` : STATUS_TEXT[f.status]}
                </span>
                <span className="grow" />
                <button onClick={() => go(buildCampaignPath(id, 'characters'))}>{f.status === 'returned' ? 'Überarbeiten' : 'Öffnen'}</button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  )
}

/** The first steps for a player: make a figure, wait for the GM, then play. */
function Welcome({ mine, running, go }: { mine: CharacterState[]; running: boolean; go: (path: string) => void }) {
  const id = currentCampaign().id
  const released = mine.some((f) => f.status === 'released')
  const waiting = mine.some((f) => f.status === 'submitted')
  const steps = [
    { title: 'Eine Figur erschaffen', hint: 'Mit einer Vorlage geht es in einer Minute.', done: mine.length > 0 },
    { title: 'Auf die Freigabe warten', hint: 'Die Spielleitung prüft deine Figur und gibt sie frei.', done: released },
    { title: 'Am Tisch spielen', hint: 'Im Reiter „Spiel“ siehst du die Karte, wenn ein Kampf läuft.', done: false },
  ]
  const current = steps.findIndex((s) => !s.done)
  if (released && !running) return null
  return (
    <section className="panel welcome">
      <h2>Willkommen am Tisch</h2>
      <ol className="home-checklist">
        {steps.map((s, i) => (
          <li key={s.title} className={`${s.done ? 'done' : ''}${i === current ? ' next' : ''}`}>
            <span className="home-check" aria-label={s.done ? 'erledigt' : 'offen'}>
              {s.done && <Icon name="check" size={16} />}
            </span>
            <span className="home-step-text">
              <strong>{s.title}</strong>
              <span className="muted">{s.hint}</span>
            </span>
            {i === 0 && !s.done && (
              <button className="primary" onClick={() => go(buildCampaignPath(id, 'characters'))}>
                Los
              </button>
            )}
            {i === 1 && waiting && <span className="muted">wartet</span>}
            {i === 2 && released && (
              <button className={running ? 'primary' : 'quiet'} onClick={() => go(buildCampaignPath(id, 'game'))}>
                {running ? 'Zum Spiel' : 'Öffnen'}
              </button>
            )}
          </li>
        ))}
      </ol>
    </section>
  )
}
