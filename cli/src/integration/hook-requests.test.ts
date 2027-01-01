import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { sessionStatusFixture } from '../session-fixture.js'
import { createHookClient } from './hook-client.js'

const BASE = 'https://projects.example.test'
let home: string
let clock: number
let requests: string[]
let notModified: number
let ended: boolean
let offline: boolean

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'hook-requests-'))
  // Starts at the real time: lock files carry real modification times.
  clock = Date.now()
  requests = []
  notModified = 0
  ended = false
  offline = false
  vi.spyOn(Date, 'now').mockImplementation(() => clock)
})
afterEach(async () => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  await rm(home, { recursive: true, force: true })
})

const session = () => ({
  id: 'agex_1',
  stage: 'implementing',
  executionStatus: 'running',
  state: ended ? 'ended' : 'active',
  endedAt: ended ? '2026-12-23T12:00:00.000Z' : null,
  children: [],
})

const status = () =>
  ended
    ? sessionStatusFixture({
        state: 'ended',
        endedAt: '2026-12-23T12:00:00.000Z',
        revision: 'rev_2',
      })
    : sessionStatusFixture()

const server = (async (url: RequestInfo | URL, init?: RequestInit) => {
  requests.push(`${init?.method ?? 'GET'} ${new URL(String(url)).pathname}`)
  if (offline) throw new TypeError('fetch failed')
  if (String(url).endsWith('/end')) ended = true
  if (String(url).endsWith('?view=status')) {
    const now = status()
    if (
      new Headers(init?.headers).get('if-none-match') === `"${now.revision}"`
    ) {
      notModified += 1
      return new Response(null, { status: 304 })
    }
    return Response.json({ data: now, error: null })
  }
  return Response.json({ data: session(), error: null })
}) as typeof fetch

// Each call models a fresh hook process on the same machine.
const hook = () =>
  createHookClient(
    {
      projectsApiUrl: BASE,
      organizationId: 'org_1',
      credential: {
        headersFor: async () => ({ data: {}, error: null }),
      },
    },
    server,
    { homeDir: home, env: {} }
  )

const reads = () => requests.filter((line) => line.startsWith('GET')).length
const posts = (suffix: string) =>
  requests.filter((line) => line.endsWith(suffix)).length

describe('requests made by hooks', () => {
  it('a burst of 50 hooks makes one read', async () => {
    const answers = await Promise.all(
      Array.from({ length: 50 }, () => hook().isOpen('agex_1'))
    )
    expect(answers.every(Boolean)).toBe(true)
    expect(reads()).toBe(1)
  })

  it('asks only whether the session changed, once a minute', async () => {
    for (let second = 0; second < 600; second += 10) {
      expect(await hook().isOpen('agex_1')).toBe(true)
      clock += 10_000
    }
    expect(reads()).toBe(10)
    expect(notModified).toBe(9)
    expect(await hook().inspectIdentity!('agex_1')).toMatchObject({
      model: 'model-a',
    })
  })

  it('learns within a minute that the server ended the session', async () => {
    expect(await hook().isOpen('agex_1')).toBe(true)
    ended = true
    clock += 30_000
    expect(await hook().isOpen('agex_1')).toBe(true)
    clock += 31_000
    expect(await hook().isOpen('agex_1')).toBe(false)
  })

  it('knows at once that a hook ended the session, after sending what was held', async () => {
    await hook().update('agex_1', { note: 'one' })
    await hook().update('agex_1', { note: 'two' })
    expect(posts('/update')).toBe(1)
    await hook().end('agex_1', { outcome: 'completed', summary: 'done' })
    expect(requests.slice(-2).map((line) => line.split('/').at(-1))).toEqual([
      'update',
      'end',
    ])
    const before = reads()
    expect(await hook().isOpen('agex_1')).toBe(false)
    expect(reads()).toBe(before)
  })

  it('skips the network for 60 s after a hook could not reach the API, keeping the update', async () => {
    // Regression: PROJ-1663, the pause was written into the daemon folder of
    // the process. The folder is a temporary one, inside the temporary home.
    const outside = join(home, 'process-daemon')
    vi.stubEnv('PROJECTS_DAEMON_DIR', outside)
    expect(await hook().isOpen('agex_1')).toBe(true)
    offline = true
    clock += 61_000
    await expect(hook().update('agex_1', { note: 'kept' })).rejects.toThrow()
    requests = []
    clock += 30_000
    await expect(hook().update('agex_1', { note: 'newer' })).rejects.toThrow()
    expect(requests).toEqual([])
    offline = false
    clock += 31_000
    await hook().update('agex_1', {})
    expect(posts('/update')).toBe(1)
    await expect(readdir(outside)).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('works offline: the last answer is used and the update is kept', async () => {
    expect(await hook().isOpen('agex_1')).toBe(true)
    offline = true
    clock += 61_000
    requests = []
    const answers = await Promise.all(
      Array.from({ length: 20 }, () => hook().isOpen('agex_1'))
    )
    expect(answers.every(Boolean)).toBe(true)
    // One hook asked, and the SDK tried its read three times; the rest did not.
    expect(reads()).toBeLessThanOrEqual(3)
    await expect(hook().update('agex_1', { note: 'kept' })).rejects.toThrow()
    const tried = posts('/update')
    await hook().update('agex_1', { note: 'newer' })
    // Within the window the next hook keeps its change without calling.
    expect(posts('/update')).toBe(tried)
    offline = false
    clock += 120_000
    await hook().update('agex_1', {})
    expect(posts('/update')).toBe(tried + 1)
  })
})
