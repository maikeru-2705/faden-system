/** GM card on the Start view: the next open item of the first open chapter, with a button that gets it going. */
import { nextUp, type GameState } from '@faden/game'
import { contentFor } from '../../lib/content.ts'
import { useCommand, useNotify } from '../../lib/gameContext.tsx'
import { gmPath, navigate } from '../../lib/router.ts'
import { ITEM_KIND_LABEL } from '../game/gm/ChaptersArea.tsx'

export function NextSteps({ state, campaignId }: { state: GameState; campaignId: string }) {
  const command = useCommand()
  const message = useNotify()
  const c = contentFor(state)
  const next = nextUp(state.chapters)
  const open = () => navigate(gmPath(campaignId, 'chapters'))
  if (!next) {
    return (
      <section className="panel">
        <h2>Nächste Schritte</h2>
        <p className="hint">{state.chapters?.length ? 'Alle Kapitel sind abgeschlossen.' : 'Noch kein Kapitel geplant.'}</p>
        <button onClick={open}>Kapitel planen</button>
      </section>
    )
  }
  const { chapter, item } = next
  const start = async () => {
    if (!item) return
    const mark = () =>
      command({
        type: 'chapters_set',
        chapters: state.chapters!.map((x) => (x.id === chapter.id ? { ...x, items: x.items.map((i) => (i.id === item.id ? { ...i, done: true } : i)) } : x)),
      })
    if (item.kind === 'scene' && item.ref) {
      const err = await command({ type: 'show_scene', scene: item.ref })
      if (err) return message(err)
      message(await mark())
    } else navigate(gmPath(campaignId, item.kind === 'encounter' ? 'encounter' : item.kind === 'conversation' ? 'conversation' : 'chapters'))
  }
  const name = item ? item.label || (item.ref && (c.scenes.get(item.ref)?.title ?? c.encounters.get(item.ref)?.name)) || '' : ''
  return (
    <section className="panel">
      <h2>Nächste Schritte</h2>
      <p>
        <strong>{chapter.title}</strong>
      </p>
      {chapter.summary && <p className="muted small">{chapter.summary}</p>}
      {item ? (
        <p>
          <span className="badge">{ITEM_KIND_LABEL[item.kind]}</span> {name}
        </p>
      ) : (
        <p className="hint">Alles in diesem Kapitel ist erledigt. Schließe es ab, dann schlägt das Spiel einen Chronikeintrag vor.</p>
      )}
      <div className="button-row">
        {item && (
          <button className="primary" onClick={start}>
            {item.kind === 'scene' ? 'Szene zeigen' : item.kind === 'note' ? 'Zum Ablaufplan' : 'Öffnen'}
          </button>
        )}
        <button onClick={open}>Kapitel</button>
      </div>
    </section>
  )
}
