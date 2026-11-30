/** Werkstatt der SL: Karten und Begegnungen bauen (Meilenstein 2a). */
import { useState } from 'react'
import { BegegnungsEditor } from './BegegnungsEditor.tsx'
import { KartenEditor } from './KartenEditor.tsx'

export function Werkstatt({ inhaltVersion, imSpielStarten }: { inhaltVersion: number; imSpielStarten: (begegnung: string) => void }) {
  const [bereich, setBereich] = useState<'karten' | 'begegnungen'>('karten')
  return (
    <div className="werkstatt">
      <div role="tablist" className="reiter werkstatt-reiter">
        <button role="tab" aria-selected={bereich === 'karten'} onClick={() => setBereich('karten')}>
          Karten
        </button>
        <button role="tab" aria-selected={bereich === 'begegnungen'} onClick={() => setBereich('begegnungen')}>
          Begegnungen
        </button>
      </div>
      {bereich === 'karten' ? <KartenEditor inhaltVersion={inhaltVersion} /> : <BegegnungsEditor inhaltVersion={inhaltVersion} imSpielStarten={imSpielStarten} />}
    </div>
  )
}
