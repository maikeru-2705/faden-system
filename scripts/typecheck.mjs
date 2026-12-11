// Type-checks every workspace with its own tsconfig (web/calculator get DOM, server/packages do not), in parallel.
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'

const tsc = createRequire(import.meta.url).resolve('typescript/bin/tsc')
const projects = ['.', 'packages/shared', 'packages/rules', 'packages/content', 'packages/game', 'apps/server', 'apps/web', 'apps/calculator']

const run = (project) =>
  new Promise((resolve) => {
    let output = ''
    const child = spawn(process.execPath, [tsc, '--noEmit', '--pretty', '-p', project])
    child.stdout.on('data', (d) => (output += d))
    child.stderr.on('data', (d) => (output += d))
    child.on('close', (code) => resolve({ project, code, output }))
  })

const results = await Promise.all(projects.map(run))
for (const r of results) {
  console.log(`${r.code === 0 ? 'ok  ' : 'FAIL'} ${r.project}`)
  if (r.code !== 0) process.stdout.write(r.output)
}
process.exitCode = results.some((r) => r.code !== 0) ? 1 : 0
