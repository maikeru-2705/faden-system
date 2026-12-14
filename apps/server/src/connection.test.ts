import { afterEach, describe, expect, it } from 'vitest'
import { WebSocket } from 'ws'
import { startTestServer, wsUrl, type TestServer } from './test-utils.ts'

let server: TestServer | undefined
afterEach(async () => {
  await server?.close()
  server = undefined
})

const closed = (ws: WebSocket) => new Promise<void>((resolve) => ws.once('close', () => resolve()))
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

describe('connection health', () => {
  it('drops a connection that stops answering pings, keeps a healthy one', async () => {
    server = await startTestServer(undefined, { heartbeatMs: 250 })
    const cookie = await server.gmLogin()
    const url = wsUrl(server.base)
    // A client whose network went away: it never answers the server's pings
    // autoPong exists in ws 8.17+, the installed @types/ws predates it
    const deadOptions = { headers: { cookie }, autoPong: false }
    const dead = new WebSocket(url, deadOptions)
    const healthy = new WebSocket(url, { headers: { cookie } })
    await Promise.all([new Promise((r) => dead.once('open', r)), new Promise((r) => healthy.once('open', r))])
    await closed(dead)
    // The healthy client survives several more rounds; generous intervals keep this stable when the whole suite runs in parallel
    await wait(600)
    expect(healthy.readyState).toBe(WebSocket.OPEN)
    healthy.close()
  })

  it('answers the client heartbeat', async () => {
    server = await startTestServer()
    const gm = await server.connect(await server.gmLogin())
    await gm.next('welcome')
    const before = Date.now()
    gm.send({ type: 'ping', t: 123 })
    const pong = await gm.next('pong')
    expect(pong).toMatchObject({ type: 'pong', t: 123 })
    expect(pong.now).toBeGreaterThanOrEqual(before)
  })

  it('rate limits per client behind a trusted proxy, not for everyone at once', async () => {
    server = await startTestServer(undefined, { trustProxy: 'loopback' })
    const login = (ip: string) =>
      server!.app.inject({ method: 'POST', url: '/api/login', payload: { name: 'Spielleitung', password: 'falsch' }, headers: { 'x-forwarded-for': ip } })
    for (let i = 0; i < 8; i++) expect((await login('203.0.113.7')).statusCode).toBe(401)
    expect((await login('203.0.113.7')).statusCode).toBe(429)
    // Another player behind the same proxy is not locked out
    expect((await login('203.0.113.8')).statusCode).toBe(401)
  })
})
