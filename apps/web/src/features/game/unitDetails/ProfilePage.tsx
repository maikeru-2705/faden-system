/** Profile page of the unit details. */
import { type Content, ENEMY_FAMILY_LABEL, ENEMY_ROLE_LABEL, type Profile } from '@faden/content'
import type { GameState, UnitState } from '@faden/game'

// ── Page 4: Profile ──────────────────────────────────────────────────────
export function ProfilePage({ c, state: gameState, e }: { c: Content; state: GameState; e: UnitState }) {
  const empty = '—'
  if (e.source.kind === 'enemy') {
    const g = c.enemies.get(e.source.template)
    if (!g) return <p className="hint">Keine Angaben.</p>
    return (
      <section className="profile">
        <dl className="profile-data">
          <div>
            <dt>Familie</dt>
            <dd>{ENEMY_FAMILY_LABEL[g.family] ?? g.family}</dd>
          </div>
          <div>
            <dt>Rolle</dt>
            <dd>{ENEMY_ROLE_LABEL[g.role]}</dd>
          </div>
          {g.actionsPerPhase > 1 && (
            <div>
              <dt>Aktionen</dt>
              <dd>{g.actionsPerPhase} pro Gegnerphase</dd>
            </div>
          )}
        </dl>
        <p>{g.description}</p>
      </section>
    )
  }
  const f = c.characters.get(e.source.id)
  const pc = gameState.characters[e.source.id]
  const s: Partial<Profile> = f?.profile ?? {}
  const data: Array<[string, string | undefined]> = [
    ['Titel', f?.title || undefined],
    ['Alter', s.age],
    ['Geburtstag', s.birthday],
    ['Größe', s.size],
    ['Herkunft', s.origin ?? pc?.creation.origin],
    ['Familie', s.family],
    ['Tiergestalt', f?.beastForm],
  ]
  const list = (trackTitle: string, xs: readonly string[] | undefined) => (
    <div>
      <h3>{trackTitle}</h3>
      {xs?.length ? (
        <ul className="tags">
          {xs.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
      ) : (
        <p className="hint">{empty}</p>
      )}
    </div>
  )
  return (
    <section className="profile">
      {s.quote && <blockquote className="profile-quote">„{s.quote}“</blockquote>}
      <div className="profile-raster">
        <div>
          <h3>Grunddaten</h3>
          <dl className="profile-data">
            {data.map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd className={v ? '' : 'hint'}>{v || empty}</dd>
              </div>
            ))}
          </dl>
          {f?.description && <p className="hint">{f.description}</p>}
        </div>
        <div>
          <h3>Geschichte</h3>
          {s.story?.length ? (
            <ol className="timeline">
              {s.story.map((g, i) => (
                <li key={i}>
                  <span className="when">{g.when}</span>
                  <span>{g.text}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="hint">{empty}</p>
          )}
        </div>
        <div className="profile-preferences">
          {list('Mag', s.mag)}
          {list('Mag nicht', s.notMag)}
          {list('Interessen', s.interests)}
        </div>
      </div>
    </section>
  )
}
