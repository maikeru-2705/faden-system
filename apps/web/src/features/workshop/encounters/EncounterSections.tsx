/** Further panels of the encounter editor: start zones, briefing and music, GM notes. */
import type { Encounter, GameMap } from '@faden/content'
import { Select } from '../../../components/Select.tsx'
import type { ReactNode } from 'react'
import type { MusicData } from '../../../lib/useGame.ts'
import { Help } from '../../../components/Help.tsx'

export function StartZones({ b, map, change }: { b: Encounter; map: GameMap | undefined; change: (f: (b: Encounter) => Encounter, step?: boolean) => void }) {
  return (
    <section className="panel">
      <h2>Startzonen der Gruppe</h2>
      {map && map.zones.length > 0 ? (
        <div className="actions">
          {map.zones
            .filter((z) => z.kind === 'start' || b.startZones.includes(z.id))
            .map((z) => (
              <label key={z.id} className="check">
                <input
                  type="checkbox"
                  checked={b.startZones.includes(z.id)}
                  onChange={(e) => change((x) => ({ ...x, startZones: e.target.checked ? [...x.startZones, z.id] : x.startZones.filter((s) => s !== z.id) }))}
                />
                {z.name}
              </label>
            ))}
          {b.startZones.some((id) => (map.zones.find((z) => z.id === id)?.tiles.length ?? 0) < 4) && (
            <p className="warn">Eine Startzone hat weniger als 4 Felder – nicht alle Figuren der Gruppe finden dort Platz.</p>
          )}
          {!map.zones.some((z) => z.kind === 'start') && (
            <p className="warn">Die Karte hat keine Startzone. Im Karten-Editor eine Zone der Art „Start der Gruppe“ anlegen.</p>
          )}
        </div>
      ) : (
        <p className="warn">Die Karte hat keine Zonen. Im Karten-Editor eine Startzone anlegen.</p>
      )}
    </section>
  )
}

export function BriefingAndMusic({
  b,
  music,
  change,
}: {
  b: Encounter
  music: MusicData | null
  change: (f: (b: Encounter) => Encounter, step?: boolean) => void
}) {
  return (
    <section className="panel">
      <h2>
        Zielansage und Musik{' '}
        <Help>Nach der Aufstellung sehen alle eine Ansage mit Sieg (aus den Bedingungen oben) und Niederlage. Wer sie schließt, startet die Musik.</Help>
      </h2>
      <label>
        Niederlage (eine pro Zeile; leer = „Alle eure Figuren fallen.“)
        <textarea
          rows={2}
          value={b.defeat.join('\n')}
          onChange={(e) => change((x) => ({ ...x, defeat: e.target.value.split('\n') }), false)}
          onBlur={() => change((x) => ({ ...x, defeat: x.defeat.map((r) => r.trim()).filter(Boolean) }), false)}
        />
      </label>
      <label>
        Musik
        <Select
          value={b.music?.title ? `t:${b.music.title}` : b.music?.list ? `l:${b.music.list}` : ''}
          onChange={(e) => {
            const v = e.target.value
            change((x) => {
              const { music: _gone, ...rest } = x
              return v.startsWith('t:') ? { ...rest, music: { title: v.slice(2) } } : v.startsWith('l:') ? { ...rest, music: { list: v.slice(2) } } : rest
            }, false)
          }}
        >
          <option value="">keine (Musik bleibt, wie sie ist)</option>
          <optgroup label="Ganze Liste">
            {[...new Set((music?.title ?? []).map((t) => t.list))].map((l) => (
              <option key={l} value={`l:${l}`}>
                {l} ({(music?.title ?? []).filter((t) => t.list === l).length} Titel)
              </option>
            ))}
          </optgroup>
          <optgroup label="Ein Titel (in Schleife)">
            {(music?.title ?? []).map((t) => (
              <option key={t.id} value={`t:${t.id}`}>
                {t.name} · {t.list}
              </option>
            ))}
          </optgroup>
          {b.music?.title && !(music?.title ?? []).some((t) => t.id === b.music!.title) && <option value={`t:${b.music.title}`}>(Titel gelöscht)</option>}
        </Select>
      </label>
    </section>
  )
}

/** Victory text and special rules (GM only); `children`: the delete button. */
export function GmNotes({ b, change, children }: { b: Encounter; change: (f: (b: Encounter) => Encounter, step?: boolean) => void; children?: ReactNode }) {
  return (
    <section className="panel">
      <label>
        Siegbedingung als Text (nur SL, darf Spoiler enthalten)
        <input value={b.victoryCondition} onChange={(e) => change((x) => ({ ...x, victoryCondition: e.target.value }), false)} />
      </label>
      <label>
        Sonderregeln (eine pro Zeile, nur die Spielleitung sieht sie)
        <textarea
          rows={4}
          value={b.rules.join('\n')}
          onChange={(e) => change((x) => ({ ...x, rules: e.target.value.split('\n') }), false)}
          onBlur={() => change((x) => ({ ...x, rules: x.rules.map((r) => r.trim()).filter(Boolean) }), false)}
        />
      </label>
      {children}
    </section>
  )
}
