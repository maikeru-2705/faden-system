/** Kurze Texte, die Server und Browser gleich brauchen. */
import { STATUS_NAME, type StatusKind } from './zustaende.ts'

/** Zustand aus einem Treffer, kurz (E-95): „Erstarrung +1“, „zurückgestoßen“, „Festgesetzt“ … */
export const hitStatus = (z: { zustand: string; stufen: number }) =>
  z.zustand === 'erstarrung'
    ? `Erstarrung +${z.stufen}`
    : z.zustand === 'zurueckstossen'
      ? 'zurückgestoßen'
      : (STATUS_NAME[z.zustand as StatusKind] ?? z.zustand)
