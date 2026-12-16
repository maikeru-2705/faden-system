/** Help: a short guide for players and for the GM, and the rules as tables from the campaign's own content. */
import { useState } from 'react'
import { Dialog } from '../../components/Dialog.tsx'
import { Tabs } from '../../components/Tabs.tsx'
import { NoteView } from '../vault/NoteView.tsx'
import { GM_GUIDE, PLAYER_GUIDE } from './guides.ts'
import { RulesReference } from './RulesReference.tsx'

type Part = 'player' | 'gm' | 'rules'

export function HelpDialog({ isGm, close }: { isGm: boolean; close: () => void }) {
  const [part, setPart] = useState<Part>(isGm ? 'gm' : 'player')
  const items: Array<{ id: Part; label: string }> = [
    ...(isGm ? [{ id: 'gm' as const, label: 'Spielleitung' }] : []),
    { id: 'player' as const, label: 'Spieler' },
    { id: 'rules' as const, label: 'Regeln' },
  ]
  return (
    <Dialog title="Hilfe" onClose={close} size="large" className="help-dialog">
      <Tabs items={items} value={part} onChange={setPart} label="Hilfe" />
      <div className="help-body">
        {part === 'rules' ? <RulesReference /> : <NoteView text={part === 'gm' ? GM_GUIDE : PLAYER_GUIDE} path="" entries={[]} open={() => {}} />}
      </div>
    </Dialog>
  )
}
