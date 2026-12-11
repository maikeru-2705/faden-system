import { describe, expect, it } from 'vitest'
import { migrateStorageKeys } from './storageKeys.ts'

const memoryStorage = (init: Record<string, string>) => {
  const m = new Map(Object.entries(init))
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    dump: () => Object.fromEntries(m),
  }
}

describe('stored settings from before the English rename', () => {
  it('move to the new keys; a value already under the new key wins', () => {
    const s = memoryStorage({ faden_lautstaerke: '0.3', faden_stumm: 'true', faden_kampfszene: 'bosse', faden_combat_scene: 'off', faden_sfx: '{}' })
    migrateStorageKeys(s as unknown as Storage)
    expect(s.dump()).toEqual({ faden_volume: '0.3', faden_muted: 'true', faden_combat_scene: 'off', faden_sfx: '{}' })
  })
})
