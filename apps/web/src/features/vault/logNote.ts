/** The game log as a note for the vault: a heading, then one line per entry with its time. */

export interface LogLine {
  time: string
  /** Who wrote it, for chat. */
  from?: string
  text: string
}

/** "2026-12-15T19:04:11.000Z" → "19:04" (local time). */
const clock = (iso: string) => {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}
/** Local date "2026-12-15". */
export const today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export function logNote(title: string, lines: readonly LogLine[]): string {
  const body = lines
    .filter((l) => l.text.trim())
    .map((l) => {
      const time = clock(l.time)
      // A line break inside an entry would end the list item
      const text = l.text.replace(/\s*\n\s*/g, ' ')
      return `- ${time ? `\`${time}\` ` : ''}${l.from ? `**${l.from}:** ` : ''}${text}`
    })
  return `# ${title}\n\n${body.length ? body.join('\n') : '_Noch nichts im Protokoll._'}\n`
}
