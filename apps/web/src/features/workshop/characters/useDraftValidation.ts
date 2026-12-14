/** Validation of a character or enemy draft while typing (slightly delayed), with the same rules as on save. */
import { useEffect, useState } from 'react'
import { CharacterSchema, EnemySchema, type Character, type Enemy } from '@faden/content'
import { checkDraft } from '../../../lib/content.ts'
import type { Kind } from './model.ts'

export function useDraftValidation(kind: Kind, current: Character | Enemy | null, changed: boolean): string[] {
  const [problemList, setProblemList] = useState<string[]>([])
  useEffect(() => {
    if (!current || !changed) return setProblemList([])
    const t = setTimeout(() => {
      const pid = current.id || '__entwurf'
      const schema = kind === 'characters' ? CharacterSchema : EnemySchema
      const checked = schema.safeParse({ ...current, id: pid })
      setProblemList(checked.success ? checkDraft(kind, checked.data) : checked.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`))
    }, 350)
    return () => clearTimeout(t)
  }, [current, changed, kind])
  return problemList
}
