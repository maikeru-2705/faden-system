/** Short texts that server and browser both need. */
import type { Content } from '@faden/content'
import { STATUS_NAME, type StatusKind } from './statuses.ts'

/** Status from a hit, short (E-95): "Erstarrung +1" (a counter), "zurückgestoßen", "Festgesetzt" … */
export const hitStatus = (c: Pick<Content, 'counters'>, z: { status: string; levels: number }) =>
  c.counters.has(z.status)
    ? `${c.counters.get(z.status)!.name} +${z.levels}`
    : z.status === 'knockback'
      ? 'zurückgestoßen'
      : (STATUS_NAME[z.status as StatusKind] ?? z.status)
