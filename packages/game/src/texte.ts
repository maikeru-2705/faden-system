/** Kurze Texte, die Server und Browser gleich brauchen. */
import { STATUS_NAME, type StatusKind } from './zustaende.ts'

/** Zustand aus einem Treffer, kurz (E-95): „Erstarrung +1“, „zurückgestoßen“, „Festgesetzt“ … */
export const hitStatus = (z: { status: string; levels: number }) =>
  z.status === 'torpor' ? `Erstarrung +${z.levels}` : z.status === 'knockback' ? 'zurückgestoßen' : (STATUS_NAME[z.status as StatusKind] ?? z.status)
