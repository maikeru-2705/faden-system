import type { UnitState } from '@faden/game'
import { unitImageKey } from '@faden/shared'

/** The key of the picture of a unit (figure portrait or enemy template). */
export const imageKey = (e: UnitState) => unitImageKey(e.source)
