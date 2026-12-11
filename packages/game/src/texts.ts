/** Short texts that server and browser both need. */
import { STATUS_NAME, type StatusKind } from './statuses.ts'

/** Status from a hit, short (E-95): "Erstarrung +1", "zurückgestoßen", "Festgesetzt" … */
export const hitStatus = (z: { status: string; levels: number }) =>
  z.status === 'torpor' ? `Erstarrung +${z.levels}` : z.status === 'knockback' ? 'zurückgestoßen' : (STATUS_NAME[z.status as StatusKind] ?? z.status)
