/** Rules core for the calculator, plus a real random start from the browser. */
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

/** New random generator with a seed from crypto.getRandomValues. */
export function seededRngFromCrypto(): Rng {
  const buf = new Uint32Array(1)
  globalThis.crypto.getRandomValues(buf)
  return seededRng(buf[0]!)
}
