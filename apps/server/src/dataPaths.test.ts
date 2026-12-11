import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { resolveDataPaths } from './dataPaths.ts'

const ROOT = resolve('/srv/faden')
const at = (...paths: string[]) => {
  const set = new Set(paths.map((p) => resolve(ROOT, p)))
  return (p: string) => set.has(p)
}

describe('data folders', () => {
  it('a fresh install uses the English names', () => {
    const p = resolveDataPaths(ROOT, {}, at())
    expect(p.dbPath).toBe(resolve(ROOT, 'data/faden.db'))
    expect(p.musicDir).toBe(resolve(ROOT, 'data/music'))
    expect(p.legacyNames).toEqual([])
  })

  it('an install from before the rename keeps its German folders, each until its English one exists', () => {
    const p = resolveDataPaths(ROOT, {}, at('daten', 'daten/musik', 'daten/bilder', 'daten/sounds'))
    expect(p.dbPath).toBe(resolve(ROOT, 'daten/faden.db'))
    expect(p.musicDir).toBe(resolve(ROOT, 'daten/musik'))
    expect(p.imageDir).toBe(resolve(ROOT, 'daten/bilder'))
    expect(p.soundsDir).toBe(resolve(ROOT, 'daten/sounds'))
    expect(p.critAnimationsDir).toBe(resolve(ROOT, 'daten/crit-animations'))
    expect(p.legacyNames).toEqual(['daten', 'daten/musik', 'daten/bilder'].map((x) => resolve(ROOT, x)))
  })

  it('the database path comes from FADEN_DB, or the old FADEN_DATEN', () => {
    expect(resolveDataPaths(ROOT, { FADEN_DATEN: '/tmp/x/faden.db' }, at()).dbPath).toBe(resolve('/tmp/x/faden.db'))
    expect(resolveDataPaths(ROOT, { FADEN_DB: '/tmp/y/faden.db', FADEN_DATEN: '/tmp/x/faden.db' }, at()).musicDir).toBe(resolve('/tmp/y/music'))
  })
})
