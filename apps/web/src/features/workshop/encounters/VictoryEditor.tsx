/** Victory and defeat conditions of an encounter. */
import type { Victory, Encounter } from '@faden/content'
import { Select } from '../../../components/Select.tsx'
import { content } from '../../../lib/content.ts'
import { Help } from '../../../components/Help.tsx'

const VICTORY_KINDS: Array<[Victory['kind'], string]> = [
  ['defeat_all', 'Alle Gegner besiegen'],
  ['defeat_target', 'Bestimmte Gegner besiegen'],
  ['reach_tile', 'Zone erreichen'],
  ['survive', 'Runden überleben'],
]
/** Goal of the encounter (E-84): visible to everyone, checked automatically; one fulfilled condition is enough. */
export function VictoryEditor({ b, change }: { b: Encounter; change: (f: (b: Encounter) => Encounter, step?: boolean) => void }) {
  const map = content.maps.get(b.map)
  const templates = [...new Set([...b.enemies, ...b.reinforcement].map((g) => g.template))]
  const isNew = (kind: Victory['kind']): Victory =>
    kind === 'defeat_target'
      ? { kind, template: templates[0] ?? '' }
      : kind === 'reach_tile'
        ? { kind, zone: map?.zones.find((z) => z.kind === 'target')?.id ?? map?.zones[0]?.id ?? '', who: 'one' }
        : kind === 'survive'
          ? { kind, rounds: 5 }
          : { kind: 'defeat_all' }
  const set = (i: number, s: Victory) => change((x) => ({ ...x, victory: x.victory.map((y, j) => (j === i ? s : y)) }))
  return (
    <section className="panel">
      <h2>
        Ziel (für alle sichtbar){' '}
        <Help>Die Spieler sehen das Ziel mit Fortschritt über der Karte. Eine erfüllte Bedingung genügt; ohne Bedingung sagst du das Ziel selbst an.</Help>
      </h2>
      {b.victory.map((s, i) => (
        <div key={i} className="reinforcements-line-row">
          {i > 0 && <span className="muted">oder</span>}
          <div className="raster-2">
            <label>
              Bedingung
              <Select value={s.kind} onChange={(e) => set(i, isNew(e.target.value as Victory['kind']))}>
                {VICTORY_KINDS.map(([a, n]) => (
                  <option key={a} value={a}>
                    {n}
                  </option>
                ))}
              </Select>
            </label>
            {s.kind === 'defeat_target' && (
              <label>
                Gegnervorlage
                <Select value={s.template} onChange={(e) => set(i, { ...s, template: e.target.value })}>
                  {templates.map((v) => (
                    <option key={v} value={v}>
                      {content.enemies.get(v)?.name ?? v}
                    </option>
                  ))}
                </Select>
              </label>
            )}
            {s.kind === 'reach_tile' && (
              <>
                <label>
                  Zone
                  <Select value={s.zone} onChange={(e) => set(i, { ...s, zone: e.target.value })}>
                    {(map?.zones ?? []).map((z) => (
                      <option key={z.id} value={z.id}>
                        {z.name}
                      </option>
                    ))}
                  </Select>
                </label>
                <label>
                  Wer
                  <Select value={s.who} onChange={(e) => set(i, { ...s, who: e.target.value as 'one' | 'all' })}>
                    <option value="one">eine Figur</option>
                    <option value="all">alle Figuren</option>
                  </Select>
                </label>
                <label>
                  Bis Runde (leer = ohne Frist)
                  <input
                    type="number"
                    min={1}
                    value={s.untilRound ?? ''}
                    onChange={(e) => {
                      const { untilRound: _old, ...rest } = s
                      set(i, e.target.value ? { ...rest, untilRound: Math.max(1, Number(e.target.value)) } : rest)
                    }}
                  />
                </label>
              </>
            )}
            {s.kind === 'survive' && (
              <label>
                Bis zum Ende von Runde
                <input type="number" min={1} value={s.rounds} onChange={(e) => set(i, { ...s, rounds: Math.max(1, Number(e.target.value) || 1) })} />
              </label>
            )}
          </div>
          <button className="quiet" onClick={() => change((x) => ({ ...x, victory: x.victory.filter((_, j) => j !== i) }))}>
            Bedingung entfernen
          </button>
        </div>
      ))}
      <button onClick={() => change((x) => ({ ...x, victory: [...x.victory, isNew('defeat_all')] }))}>Bedingung hinzufügen</button>
    </section>
  )
}
