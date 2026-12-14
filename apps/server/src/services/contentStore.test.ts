import { describe, expect, it } from 'vitest'
import { CONTENT_KINDS, loadContentFiles, STARTER_DIR, type ContentFiles } from '@faden/content/contentFiles'
import { CONFIG, Database } from '../db/index.ts'
import { campaignPacks, contentFromDatabase } from './contentStore.ts'

const withContent = (files: ContentFiles) => {
  const db = new Database(':memory:')
  db.writeContent(CONTENT_KINDS.flatMap((kind) => (files[kind] as Array<{ id: string }>).map((x) => ({ kind, id: x.id, data: x }))))
  return db
}

describe('Rule packs of a campaign', () => {
  it('a campaign from before rule packs with Faden content gets the Faden pack, once and stored', () => {
    const db = withContent(loadContentFiles())
    expect(db.config(CONFIG.rulePacks)).toBeUndefined()
    expect(campaignPacks(db)).toEqual(['faden'])
    expect(db.config(CONFIG.rulePacks)).toBe('["faden"]')
    expect(contentFromDatabase(db).classes.has('lore_herold')).toBe(true)
  })

  it('an empty campaign and one from the fantasy starter use the core alone', () => {
    expect(campaignPacks(new Database(':memory:'))).toEqual([])
    const starter = withContent(loadContentFiles(STARTER_DIR))
    expect(campaignPacks(starter)).toEqual([])
    expect(contentFromDatabase(starter).classes.has('lore_herold')).toBe(false)
  })
})
