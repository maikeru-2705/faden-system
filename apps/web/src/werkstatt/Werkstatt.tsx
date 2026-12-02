/** Werkstatt der SL: Karten und Begegnungen bauen (Meilenstein 2a). */
import { useState } from 'react'
import { BegegnungsEditor } from './BegegnungsEditor.tsx'
import { KartenEditor } from './KartenEditor.tsx'
import { BilderEditor } from './BilderEditor.tsx'
import type { Spielstand } from '@faden/game'

export function Werkstatt({ inhaltVersion, imSpielStarten, stand, bilder }: { inhaltVersion: number; imSpielStarten: (begegnung: string) => void; stand: Spielstand; bilder: Record<string, number> }) {
  const [bereich, setBereich] = useState<'karten' | 'begegnungen' | 'bilder'>('karten')
  return (
    <div className="werkstatt">
      <div role="tablist" className="reiter werkstatt-reiter">
        <button role="tab" aria-selected={bereich === 'karten'} onClick={() => setBereich('karten')}>
          Karten
        </button>
        <button role="tab" aria-selected={bereich === 'begegnungen'} onClick={() => setBereich('begegnungen')}>
          Begegnungen
        </button>
        <button role="tab" aria-selected={bereich === 'bilder'} onClick={() => setBereich('bilder')}>
          Bilder
        </button>
      </div>
      {bereich === 'karten' ? (
        <KartenEditor inhaltVersion={inhaltVersion} bilder={bilder} />
      ) : bereich === 'begegnungen' ? (
        <BegegnungsEditor inhaltVersion={inhaltVersion} imSpielStarten={imSpielStarten} bilder={bilder} />
      ) : (
        <BilderEditor stand={stand} bilder={bilder} />
      )}
    </div>
  )
}
