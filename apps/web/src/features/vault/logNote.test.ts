import { describe, expect, it } from 'vitest'
import { logNote, today } from './logNote.ts'

describe('the log as a note', () => {
  it('lists entries with time and speaker, one line each', () => {
    const at = new Date(2026, 11, 15, 19, 4).toISOString()
    expect(
      logNote('Brücke – 2026-12-15', [
        { time: at, text: 'Runde 1 beginnt.' },
        { time: at, from: 'Nima', text: 'Ich gehe\nvoran.' },
        { time: 'kaputt', text: 'ohne Zeit' },
        { time: at, text: '  ' },
      ]),
    ).toBe('# Brücke – 2026-12-15\n\n- `19:04` Runde 1 beginnt.\n- `19:04` **Nima:** Ich gehe voran.\n- ohne Zeit\n')
    expect(logNote('Leer', [])).toContain('_Noch nichts im Protokoll._')
    expect(today(new Date(2026, 0, 5))).toBe('2026-01-05')
  })
})
