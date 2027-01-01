import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { build } from 'tsup'
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest'

import { sessionStatusFixture } from '../session-fixture.js'
import { createHookClient } from './hook-client.js'

/** A hook in a process of its own, killed with SIGKILL while its call is open. */
const HOOK = `
import { createHookClient } from './hook-client.mjs'
const [projectsApiUrl, homeDir, call] = process.argv.slice(2)
const hook = createHookClient(
  {
    projectsApiUrl,
    organizationId: 'org_1',
    credential: { headersFor: async () => ({ data: {}, error: null }) },
  },
  undefined,
  { homeDir, env: {} }
)
if (call === 'read') await hook.isOpen('agex_1')
else await hook.update('agex_1', { identity: { model: 'new-model' } })
`

let bundle: string
let home: string
let server: Server
let url: string
let model: string
let ended: boolean
let requests: string[]
/** Requests of this method are applied but never answered. */
let silent: string | null
let arrived: () => void

beforeAll(async () => {
  bundle = await mkdtemp(join(tmpdir(), 'hook-bundle-'))
  await build({
    config: false,
    entry: { 'hook-client': join(import.meta.dirname, 'hook-client.ts') },
    outDir: bundle,
    format: ['esm'],
    outExtension: () => ({ js: '.mjs' }),
    platform: 'node',
    target: 'node22',
    noExternal: [/.*/],
    splitting: false,
    dts: false,
    silent: true,
    esbuildOptions(options) {
      options.conditions = [...(options.conditions ?? []), 'projects-source']
    },
    banner: {
      js: "import { createRequire as __createRequire } from 'node:module'\nconst require = __createRequire(import.meta.url)",
    },
  })
  await writeFile(join(bundle, 'hook.mjs'), HOOK)
}, 60_000)
afterAll(() => rm(bundle, { recursive: true, force: true }))

const session = () => {
  const { identity } = sessionStatusFixture()
  return sessionStatusFixture({
    state: ended ? 'ended' : 'active',
    endedAt: ended ? '2026-12-23T12:00:00.000Z' : null,
    identity: { ...identity, model: { value: model, source: 'reported' } },
    revision: `${model}-${ended}`,
  })
}

const body = async (request: IncomingMessage) => {
  let text = ''
  for await (const chunk of request) text += String(chunk)
  return text ? (JSON.parse(text) as Record<string, never>) : {}
}

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'hook-killed-'))
  model = 'old-model'
  ended = false
  requests = []
  silent = null
  arrived = () => {}
  server = createServer((request, response) => {
    void (async () => {
      const input = await body(request)
      requests.push(request.method!)
      const change = (input as { identity?: { model?: string } }).identity
      if (change?.model) model = change.model
      if (request.method === silent) return arrived()
      response.setHeader('content-type', 'application/json')
      response.end(JSON.stringify({ data: session(), error: null }))
    })()
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
})
afterEach(async () => {
  server.closeAllConnections()
  server.close()
  await rm(home, { recursive: true, force: true })
})

const hook = () =>
  createHookClient(
    {
      projectsApiUrl: url,
      organizationId: 'org_1',
      credential: { headersFor: async () => ({ data: {}, error: null }) },
    },
    undefined,
    { homeDir: home, env: {} }
  )

/** Runs the hook until its request reaches the server, then kills it. */
async function killDuring(call: 'read' | 'update') {
  silent = call === 'read' ? 'GET' : 'POST'
  const reached = new Promise<void>((resolve) => (arrived = resolve))
  const child = spawn(
    process.execPath,
    [join(bundle, 'hook.mjs'), url, home, call],
    { stdio: 'inherit' }
  )
  const exited = once(child, 'exit')
  await reached
  child.kill('SIGKILL')
  const [, signal] = (await exited) as [number | null, string | null]
  expect(signal).toBe('SIGKILL')
  silent = null
  requests = []
}

describe('a hook process killed midway', () => {
  it('leaves no cached answer that hides the change it sent', async () => {
    expect((await hook().inspectIdentity!('agex_1')).model).toBe('old-model')
    await killDuring('update')
    // Well inside the minute for which the old answer was good.
    expect((await hook().inspectIdentity!('agex_1')).model).toBe('new-model')
    expect(requests).toEqual(['GET'])
  })

  it('does not block the next hook, which sees what changed meanwhile', async () => {
    await killDuring('read')
    ended = true
    expect(await hook().isOpen('agex_1')).toBe(false)
    expect(requests).toEqual(['GET'])
  })

  it('leaves its update for the next one to send', async () => {
    await killDuring('update')
    model = 'old-model'
    await hook().end('agex_1', { outcome: 'completed', summary: 'done' })
    // The update it could not confirm, then the end.
    expect(requests).toEqual(['POST', 'POST'])
    expect(model).toBe('new-model')
  })
})
