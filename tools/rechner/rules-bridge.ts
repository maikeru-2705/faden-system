/** Regelkern für den Rechner, plus ein echter Zufallsstart aus dem Browser. */
import { seededRng, type Rng } from '@faden/shared'

export {
  forecast,
  probeChance,
  resolveCombat,
  rollProbe,
  type CombatUnit,
  type Difficulty,
  type Forecast,
  type ProcEffect,
  type SkillEffect,
} from '@faden/rules'

/** Neuer Zufallsgenerator mit einem Seed aus crypto.getRandomValues. */
export function seededRngFromCrypto(): Rng {
  const buf = new Uint32Array(1)
  globalThis.crypto.getRandomValues(buf)
  return seededRng(buf[0]!)
}
