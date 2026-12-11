/** Browser storage keys from before the English rename → their names now. */
const RENAMED_KEYS: ReadonlyArray<[string, string]> = [
  ['faden_kampfszene', 'faden_combat_scene'],
  ['faden_kampfszene_einstellungen', 'faden_combat_scene_settings'],
  ['faden_kampfszene_tempo', 'faden_combat_scene_speed'],
  ['faden_lautstaerke', 'faden_volume'],
  ['faden_stumm', 'faden_muted'],
]

/** Moves stored settings to their current key names once, so nobody loses them. Call before anything reads them. */
export function migrateStorageKeys(storage: Storage = localStorage) {
  try {
    for (const [old, now] of RENAMED_KEYS) {
      const value = storage.getItem(old)
      if (value === null) continue
      if (storage.getItem(now) === null) storage.setItem(now, value)
      storage.removeItem(old)
    }
  } catch {
    /* storage unavailable (private window): nothing to move */
  }
}

// Runs on import: main.tsx imports this module first, before any module that reads its settings at load time
if (typeof localStorage !== 'undefined') migrateStorageKeys()
