/**
 * Builds the forecast calculator (apps/calculator) into a single HTML file: docs/rechner/vorhersage.html
 * Usage: npm run calculator
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { scriptContentFiles } from './content.ts'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const result = await build({
  entryPoints: [resolve(root, 'apps/calculator/src/main.ts')],
  bundle: true,
  format: 'iife',
  target: 'es2020',
  minify: true,
  write: false,
  platform: 'browser',
  legalComments: 'none',
  // Bake in the content from the database (E-141)
  define: { __CONTENT__: JSON.stringify(scriptContentFiles()) },
})
const js = result.outputFiles[0]!.text.replace(/<\/script/gi, '<\\/script')
const page = readFileSync(resolve(root, 'apps/calculator/page.html'), 'utf8').replace('/*BUNDLE*/', () => js)
const out = resolve(root, 'docs/rechner/vorhersage.html')
mkdirSync(dirname(out), { recursive: true })
writeFileSync(out, page, 'utf8')
console.log(`Rechner geschrieben: ${out} (${Math.round(page.length / 1024)} KB)`)
