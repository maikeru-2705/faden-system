/** Status line of the workshop editors: a saved/failed message, with the server's list of problems if there is one. */
import { ApiError } from '../../lib/api.ts'

export type Notice = { text: string; problems?: string[]; good?: boolean } | null

/** Message for a failed request; validation errors of the server come with their problem list. */
export const errorNotice = (err: unknown): NonNullable<Notice> => ({
  text: (err as Error).message,
  problems: err instanceof ApiError ? err.problemList : undefined,
})

const KIND: Record<string, string> = {
  maps: 'Karte',
  encounters: 'Begegnung',
  scenes: 'Szene',
  abilities: 'Fähigkeit',
  combatArts: 'Kampfkunst',
  classes: 'Klasse',
  characters: 'Figur',
  enemies: 'Gegner',
  categories: 'Kategorie',
}
const FIELD: Record<string, string> = {
  id: 'ID',
  name: 'Name',
  title: 'Titel',
  text: 'Text',
  description: 'Beschreibung',
  map: 'Karte',
  tiles: 'Felder',
  enemies: 'Gegner',
  zones: 'Zonen',
  objects: 'Objekte',
  weapons: 'Waffen',
  music: 'Musik',
  image: 'Bild',
  note: 'Notiz',
  effects: 'Wirkungen',
  level: 'Stufe',
  stats: 'Werte',
  growthRates: 'Wachstum',
  caps: 'Obergrenzen',
  modifiers: 'Modifikatoren',
  difficulty: 'Schwierigkeit',
  victory: 'Siegbedingung',
  dialogues: 'Gespräche',
}
const MESSAGE: Array<[RegExp, string]> = [
  [/^Required$/, 'fehlt'],
  [/^String must contain at least 1 character\(s\)$/, 'darf nicht leer sein'],
  [/^Expected number, received string$/, 'muss eine Zahl sein'],
  [/^Expected string, received number$/, 'muss ein Text sein'],
  [/^Invalid enum value.*$/, 'ist keine der erlaubten Auswahlen'],
  [/^Invalid input$/, 'passt nicht'],
]

/**
 * Problem line of the server ("maps dorf: tiles.3 – Required") in words the GM knows ("Karte dorf: Felder, Eintrag 4 – fehlt").
 * What it does not know stays as it is.
 */
export function friendlyProblem(line: string): string {
  const m = /^(\w+) (.+?): ([\w.]*) – (.+)$/.exec(line)
  if (!m || !KIND[m[1]!]) return line
  const [, kind, label, path, message] = m
  const where = path!
    .split('.')
    .filter(Boolean)
    .map((p) => (/^\d+$/.test(p) ? `Eintrag ${Number(p) + 1}` : (FIELD[p] ?? p)))
    .join(', ')
  const what = MESSAGE.find(([re]) => re.test(message!))?.[1] ?? message
  return `${KIND[kind!]} ${label}: ${where ? `${where} – ` : ''}${what}`
}

export function NoticeView({ notice }: { notice: Notice }) {
  if (!notice) return null
  return (
    <div className={notice.good ? 'hint' : 'warn'} role="status">
      {notice.text}
      {notice.problems?.length ? (
        <ul className="rules">
          {notice.problems.map((p) => (
            <li key={p}>{friendlyProblem(p)}</li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
