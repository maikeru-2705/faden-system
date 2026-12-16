/** Small forms of the encounter editor: delete. */
import { ConfirmButton } from '../../../components/ConfirmButton.tsx'
import { api } from '../../../lib/api.ts'

export function EncounterDelete({ id, onDeleted, setMessage }: { id: string; onDeleted: () => void; setMessage: (m: { text: string }) => void }) {
  return (
    <ConfirmButton
      className="quiet"
      note="Nicht rückgängig zu machen – vorher ggf. unter „Austausch“ exportieren."
      onConfirm={async () => {
        try {
          await api.deleteEncounter(id)
          onDeleted()
        } catch (err) {
          setMessage({ text: (err as Error).message })
        }
      }}
    >
      Begegnung löschen
    </ConfirmButton>
  )
}
