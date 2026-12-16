/** Development: the server (8080) and Vite (5173, passes /api on to the server) in one terminal. Ctrl+C stops both. */
import { spawn } from 'node:child_process'

const run = (name, args) => {
  const child = spawn('npm', ['run', ...args], { stdio: 'inherit', shell: true })
  child.on('exit', (code) => {
    console.log(`[dev] ${name} ended (${code ?? 'signal'}); stopping the other one`)
    stop()
  })
  return child
}
const children = [run('server', ['server']), run('web', ['web:dev'])]
let stopping = false
function stop() {
  if (stopping) return
  stopping = true
  for (const c of children) {
    if (process.platform === 'win32' && c.pid) spawn('taskkill', ['/pid', String(c.pid), '/T', '/F'], { stdio: 'ignore' })
    else c.kill()
  }
  setTimeout(() => process.exit(0), 500)
}
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
