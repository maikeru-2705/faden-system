/** Writing something the platform made (a sheet, a log) into the vault as a note. */
import { useState } from 'react'
import { exists, freePath, writeFile } from './vaultFs.ts'
import { useVault, vault } from './vaultStore.ts'

/** Folder for notes the platform writes. */
export const VAULT_FOLDER = 'Faden'

/**
 * Saves `text()` at `path`. `replace`: an existing note there is replaced after a second click ("Ersetzen?");
 * otherwise the note gets a free name next to it ("… 2.md").
 */
export function SaveToVaultButton({ path, text, replace, label = 'In den Vault' }: { path: string; text: () => string; replace: boolean; label?: string }) {
  const { status } = useVault()
  const [confirm, setConfirm] = useState(false)
  const [saved, setSaved] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  if (status !== 'ready') return null

  const save = async (overwrite: boolean) => {
    const root = vault.root()
    if (!root) return
    setError(null)
    try {
      if (replace && !overwrite && (await exists(root, path))) {
        setConfirm(true)
        return
      }
      const target = replace ? path : await freePath(root, path)
      await writeFile(root, target, text())
      setConfirm(false)
      setSaved(target)
      await vault.refresh()
    } catch (err) {
      setError((err as Error).message)
    }
  }

  return (
    <span className="save-to-vault">
      {confirm ? (
        <>
          <span className="small">„{path}“ gibt es schon.</span>
          <button type="button" className="danger" onClick={() => save(true)}>
            Ersetzen
          </button>
          <button type="button" className="quiet" onClick={() => setConfirm(false)}>
            Abbrechen
          </button>
        </>
      ) : (
        <button type="button" onClick={() => save(false)} title={`Speichert nach ${path}`}>
          {label}
        </button>
      )}
      {saved && !confirm && (
        <button type="button" className="quiet small" onClick={() => vault.open(saved)}>
          Gespeichert – öffnen
        </button>
      )}
      {error && (
        <span className="warn small" role="alert">
          {error}
        </span>
      )}
    </span>
  )
}
