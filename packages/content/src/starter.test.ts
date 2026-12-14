import { describe, expect, it } from 'vitest'
import { coreData, loadContent, withOwnContent } from './index.ts'
import { STARTER_DIR, loadContentFiles } from './contentFiles.ts'

describe('Fantasy starter', () => {
  it('passes the same checks as content from the workshop and is a small playable set', () => {
    const files = loadContentFiles(STARTER_DIR)
    expect(() => loadContent(withOwnContent(coreData(), files))).not.toThrow()
    expect(files.maps.map((m) => (m as { kind: string }).kind).sort()).toEqual(['combat', 'exploration'])
    expect(files.encounters).toHaveLength(1)
    expect(files.enemies).toHaveLength(8)
    expect((files.characters as Array<{ companion?: boolean }>).filter((c) => c.companion)).toHaveLength(2)
    expect((files.enemies as Array<{ role: string }>).some((e) => e.role === 'boss')).toBe(true)
  })
})
