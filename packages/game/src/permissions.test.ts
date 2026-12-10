import { describe, expect, it } from 'vitest'
import { seededRng } from '@faden/shared'
import { ladeInhalte } from '@faden/content/dateien'
import { kernDaten, loadContent, mitEigenenInhalten } from '@faden/content'
import { anwenden, befehlAusfuehren, leereErschaffung, leererStand, OFFENE_ENTWUERFE, type Akteur, type Befehl } from './index.ts'

const c = loadContent(mitEigenenInhalten(kernDaten(), ladeInhalte()))
const PIA: Akteur = { rolle: 'spieler', id: 'p1', name: 'Pia' }
const SL: Akteur = { rolle: 'sl', name: 'Spielleitung' }
const draft = (name: string): Befehl => ({
  typ: 'figur_einreichen',
  erschaffung: {
    ...leereErschaffung(),
    name,
    punkte: { hp: 2, str: 3, mag: 0, spd: 3, dex: 2, def: 2, res: 0, lck: 0, cha: 0 },
    persoenlich: 'ruhige_hand',
    talente: ['schwert', 'bogen'],
  },
})

describe('character submissions', () => {
  it(`a player can have at most ${OFFENE_ENTWUERFE} characters waiting for the GM; resubmitting one still works`, () => {
    let stand = leererStand()
    const run = (a: Akteur, b: Befehl) => {
      const r = befehlAusfuehren(c, stand, a, b, seededRng(1))
      if (r.ok) for (const e of r.ereignisse) stand = anwenden(stand, e)
      return r
    }
    const names = ['Ada', 'Bea', 'Cid', 'Dag', 'Eli']
    for (const n of names) expect(run(PIA, draft(n)).ok).toBe(true)
    expect(run(PIA, draft('Fay'))).toMatchObject({ ok: false })
    // Revising an existing draft is not a new one
    const first = Object.keys(stand.figuren)[0]!
    expect(run(PIA, { ...(draft('Ada') as object), figur: first } as Befehl).ok).toBe(true)
    // Once the GM releases one, there is room again; the GM has no limit
    expect(run(SL, { typ: 'figur_freigeben', figur: first }).ok).toBe(true)
    expect(run(PIA, draft('Fay')).ok).toBe(true)
    expect(run(SL, draft('Gil')).ok).toBe(true)
  })
})
