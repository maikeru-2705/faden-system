/**
 * Baut den Vorhersage-Rechner (tools/rechner) zu einer einzelnen HTML-Datei: docs/rechner/vorhersage.html
 * Aufruf: npm run rechner
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { ladeInhalte } from '@faden/content/dateien'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const result = await build({
  entryPoints: [resolve(root, 'tools/rechner/main.ts')],
  bundle: true,
  format: 'iife',
  target: 'es2020',
  minify: true,
  write: false,
  platform: 'browser',
  legalComments: 'none',
  // Karten und Begegnungen aus inhalte/ (E-66) fest einbauen
  define: { __INHALTE__: JSON.stringify(ladeInhalte()) },
})
const js = result.outputFiles[0]!.text.replace(/<\/script/gi, '<\\/script')
const page = readFileSync(resolve(root, 'tools/rechner/page.html'), 'utf8').replace('/*BUNDLE*/', () => js)
const out = resolve(root, 'docs/rechner/vorhersage.html')
mkdirSync(dirname(out), { recursive: true })
writeFileSync(out, page, 'utf8')
console.log(`Rechner geschrieben: ${out} (${Math.round(page.length / 1024)} KB)`)
