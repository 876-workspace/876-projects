import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { flushPendingSessionUpdates } from '../daemon/session-update-flush.js'
import { queueSessionUpdate } from '../session-updates.js'
import { writeCredentials } from './credentials.js'
import { createHookSessionApi } from './hook-client.js'

const BASE = 'https://projects.example.test'
const login = {
  apiKey: 'sk_test',
  apiUrl: BASE,
  projectsApiUrl: BASE,
  organizationId: 'org_1',
  userId: 'usr_1',
}
let home: string
let sent: { path: string; person: string | null }[]

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'saved-person-'))
  sent = []
})
afterEach(async () => {
  await rm(home, { recursive: true, force: true })
})

const server = vi.fn<typeof fetch>(async (url, init) => {
  const headers = new Headers(init?.headers)
  const path = new URL(String(url)).pathname
  if (path.endsWith('/service-tokens'))
    return Response.json({
      data: {
        object: 'service-token',
        accessToken: 'token_1',
        tokenType: 'Bearer',
        expiresIn: 600,
        expiresAt: Math.floor(Date.now() / 1000) + 600,
        audience: 'projects',
        scopes: [],
        organizationId: null,
      },
      error: null,
    })
  sent.push({ path, person: headers.get('x-actor-user-id') })
  return Response.json({
    data: { id: 'agex_1', session: { id: 'agex_1' } },
    error: null,
  })
})

/** Only what goes out matters here, so the stub's short answers may be refused. */
async function hookCalls(api: ReturnType<typeof createHookSessionApi>) {
  const ignore = () => undefined
  await api.start({ title: 'Work' }).catch(ignore)
  await api.update('agex_1', { note: 'busy' }).catch(ignore)
  await api
    .end('agex_1', { outcome: 'completed', summary: 'done' })
    .catch(ignore)
}

describe('the person of a saved login', () => {
  it('is named on the start, update and end of a hook', async () => {
    await hookCalls(createHookSessionApi(login, server))
    expect(sent.map((call) => call.person)).toEqual(['usr_1', 'usr_1', 'usr_1'])
  })

  it('is left out when the login has no user id', async () => {
    await hookCalls(createHookSessionApi({ ...login, userId: '' }, server))
    expect(sent.map((call) => call.person)).toEqual([null, null, null])
  })

  it('is left out with a delegation token', async () => {
    await hookCalls(
      createHookSessionApi(
        {
          projectsApiUrl: BASE,
          organizationId: 'org_1',
          delegationToken: 'delegation',
        },
        server
      )
    )
    expect(sent.map((call) => call.person)).toEqual([null, null, null])
  })

  it('is named on the held update that the agent service sends', async () => {
    await writeCredentials(home, login)
    // Held: the second change arrives right after the first was sent.
    const context = { homeDir: home, organizationId: 'org_1', now: () => 0 }
    await queueSessionUpdate(context, 'agex_1', { title: 'a' }, async () => {})
    await queueSessionUpdate(context, 'agex_1', { title: 'b' }, async () => {})
    // The token exchange of the stored login uses the global fetch.
    vi.stubGlobal('fetch', server)
    try {
      await flushPendingSessionUpdates(home, server)
    } finally {
      vi.unstubAllGlobals()
    }
    expect(sent.map((call) => call.person)).toEqual(['usr_1'])
  })
})
