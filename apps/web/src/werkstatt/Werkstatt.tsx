/** Werkstatt der SL: Karten, Begegnungen, Szenen, Fähigkeiten, Bilder, Austausch (Meilenstein 2a, E-114, E-141). Figuren und Gegner pflegt die SL in „Figuren“ (E-136). */
import { useState } from 'react'
import { BegegnungsEditor } from './BegegnungsEditor.tsx'
import { KartenEditor } from './KartenEditor.tsx'
import { BilderEditor } from './BilderEditor.tsx'
import { SzenenEditor } from './SzenenEditor.tsx'
import { FaehigkeitenEditor } from './FaehigkeitenEditor.tsx'
import { AustauschEditor } from './AustauschEditor.tsx'
import type { MusikDaten } from '../verbindung.ts'
import type { Befehl, Spielstand } from '@faden/game'

export function Werkstatt({
  inhaltVersion,
  imSpielStarten,
  stand,
  bilder,
  musik,
  befehl,
}: {
  inhaltVersion: number
  imSpielStarten: (begegnung: string) => void
  stand: Spielstand
  bilder: Record<string, number>
  musik: MusikDaten | null
  befehl: (b: Befehl) => Promise<string | null>
}) {
  const [bereich, setBereich] = useState<'karten' | 'begegnungen' | 'szenen' | 'faehigkeiten' | 'bilder' | 'austausch'>('karten')
  return (
    <div className="werkstatt">
      <div role="tablist" className="reiter werkstatt-reiter">
        <button role="tab" aria-selected={bereich === 'karten'} onClick={() => setBereich('karten')}>
          Karten
        </button>
        <button role="tab" aria-selected={bereich === 'begegnungen'} onClick={() => setBereich('begegnungen')}>
          Begegnungen
        </button>
        <button role="tab" aria-selected={bereich === 'szenen'} onClick={() => setBereich('szenen')}>
          Szenen
        </button>
        <button role="tab" aria-selected={bereich === 'faehigkeiten'} onClick={() => setBereich('faehigkeiten')}>
          Fähigkeiten
        </button>
        <button role="tab" aria-selected={bereich === 'bilder'} onClick={() => setBereich('bilder')}>
          Bilder
        </button>
        <button role="tab" aria-selected={bereich === 'austausch'} onClick={() => setBereich('austausch')}>
          Austausch
        </button>
      </div>
      {bereich === 'karten' ? (
        <KartenEditor inhaltVersion={inhaltVersion} bilder={bilder} />
      ) : bereich === 'begegnungen' ? (
        <BegegnungsEditor inhaltVersion={inhaltVersion} imSpielStarten={imSpielStarten} bilder={bilder} musik={musik} stand={stand} />
      ) : bereich === 'szenen' ? (
        <SzenenEditor inhaltVersion={inhaltVersion} bilder={bilder} musik={musik} />
      ) : bereich === 'faehigkeiten' ? (
        <FaehigkeitenEditor inhaltVersion={inhaltVersion} />
      ) : bereich === 'austausch' ? (
        <AustauschEditor inhaltVersion={inhaltVersion} />
      ) : (
        <BilderEditor stand={stand} bilder={bilder} befehl={befehl} />
      )}
    </div>
  )
}
