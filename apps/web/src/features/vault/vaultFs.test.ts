import { describe, expect, it } from 'vitest'
import { exists, freePath, indexVault, pathParts, readText, resolveLink, safeName, writeFile, type VaultDir, type VaultFile } from './vaultFs.ts'

/** A vault in memory: nested objects are folders, strings are files. */
type Tree = { [name: string]: Tree | string }
function fakeDir(name: string, tree: Tree): VaultDir {
  const file = (dirTree: Tree, n: string): VaultFile => ({
    kind: 'file',
    name: n,
    getFile: async () => new Blob([dirTree[n] as string]),
    createWritable: async () => {
      let buffer = ''
      return {
        write: async (d) => void (buffer += typeof d === 'string' ? d : await d.text()),
        close: async () => void (dirTree[n] = buffer),
      }
    },
  })
  return {
    kind: 'directory',
    name,
    async *values() {
      for (const [n, v] of Object.entries(tree)) yield typeof v === 'string' ? file(tree, n) : fakeDir(n, v)
    },
    async getDirectoryHandle(n, o) {
      if (typeof tree[n] !== 'object') {
        if (!o?.create) throw new Error('NotFoundError')
        tree[n] = {}
      }
      return fakeDir(n, tree[n] as Tree)
    },
    async getFileHandle(n, o) {
      if (typeof tree[n] !== 'string') {
        if (!o?.create || tree[n]) throw new Error('NotFoundError')
        tree[n] = ''
      }
      return file(tree, n)
    },
  }
}

const vault = () => {
  const tree: Tree = {
    '.obsidian': { 'app.json': '{}' },
    Figuren: { 'Nima.md': '# Nima', 'Bram.md': 'Bram', Bilder: { 'nima.png': 'png' } },
    Orte: { 'Nima.md': 'Ort namens Nima' },
    'Start.md': 'Willkommen [[Nima]]',
    'karte.svg': '<svg/>',
    'tabelle.csv': 'a,b',
  }
  return { tree, root: fakeDir('vault', tree) }
}

describe('the vault on disk', () => {
  it('indexes notes and images, skipping Obsidian’s own folders', async () => {
    const { entries, limited } = await indexVault(vault().root)
    expect(limited).toBe(false)
    expect(entries.map((e) => `${e.kind}:${e.path}`)).toEqual([
      'image:Figuren/Bilder/nima.png',
      'note:Figuren/Bram.md',
      'note:Figuren/Nima.md',
      'image:karte.svg',
      'note:Orte/Nima.md',
      'note:Start.md',
      'other:tabelle.csv',
    ])
  })

  it('resolves links like Obsidian: exact path, next to the note, else the shortest matching name', async () => {
    const { entries } = await indexVault(vault().root)
    expect(resolveLink(entries, 'Figuren/Nima')?.path).toBe('Figuren/Nima.md')
    expect(resolveLink(entries, 'Nima|die Sehne', 'Orte/Liste.md')?.path).toBe('Orte/Nima.md')
    expect(resolveLink(entries, 'Bram#Werte')?.path).toBe('Figuren/Bram.md')
    expect(resolveLink(entries, 'nima.png')?.path).toBe('Figuren/Bilder/nima.png')
    expect(resolveLink(entries, 'Niemand')).toBeNull()
  })

  it('reads and writes inside the vault only; new folders are created', async () => {
    const { root, tree } = vault()
    expect(await readText(root, 'Figuren/Nima.md')).toBe('# Nima')
    await writeFile(root, 'Sitzungen/2026-12-15 Kampf.md', 'Protokoll')
    expect((tree.Sitzungen as Tree)['2026-12-15 Kampf.md']).toBe('Protokoll')
    expect(await freePath(root, 'Figuren/Nima.md')).toBe('Figuren/Nima 2.md')
    expect(await exists(root, 'Figuren/Fehlt.md')).toBe(false)
    for (const bad of ['../geheim.md', '/etc/passwd', 'Figuren/../../x.md', '.obsidian/app.json', 'C:/Windows/x.md', '']) expect(pathParts(bad)).toBeNull()
    await expect(writeFile(root, '../raus.md', 'x')).rejects.toThrow('Ungültiger Pfad')
    expect(safeName('Kampf: "Brücke" / Runde 3?')).toBe('Kampf Brücke Runde 3')
  })
})
