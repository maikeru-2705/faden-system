import { describe, expect, it } from 'vitest'
import { friendlyProblem } from './Notice.tsx'

describe('friendlyProblem', () => {
  it('names the kind, the field and the problem in German', () => {
    expect(friendlyProblem('maps dorf: tiles.3 – Required')).toBe('Karte dorf: Felder, Eintrag 4 – fehlt')
    expect(friendlyProblem('scenes a: title – String must contain at least 1 character(s)')).toBe('Szene a: Titel – darf nicht leer sein')
  })
  it('leaves what it does not know alone', () => {
    expect(friendlyProblem('Das Plugin ist unvollständig.')).toBe('Das Plugin ist unvollständig.')
    expect(friendlyProblem('widgets x: foo – Required')).toBe('widgets x: foo – Required')
    expect(friendlyProblem('maps x: weird – Etwas Neues')).toBe('Karte x: weird – Etwas Neues')
  })
})
