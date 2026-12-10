/** Kurze Texte, die Server und Browser gleich brauchen. */
import { ZUSTAND_NAME, type ZustandArt } from './zustaende.ts'

/** Zustand aus einem Treffer, kurz (E-95): „Erstarrung +1“, „zurückgestoßen“, „Festgesetzt“ … */
export const trefferZustand = (z: { zustand: string; stufen: number }) =>
  z.zustand === 'erstarrung'
    ? `Erstarrung +${z.stufen}`
    : z.zustand === 'zurueckstossen'
      ? 'zurückgestoßen'
      : (ZUSTAND_NAME[z.zustand as ZustandArt] ?? z.zustand)
