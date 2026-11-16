import { describe, expect, it, vi } from 'vitest'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import type { Config } from './config.js'
import {
  CHECK_INTERVAL_MS,
  DEGRADED_NOTICE,
  SETTINGS_UPDATED_NOTICE,
  classifyFailure,
  createLiveGuidance,
  updatedNotice,
} from './live-guidance.js'

type Entry = {
  slug: string
  digest: string
  revisionId: string
  card: { summary: string; rules: string[] }
}
const entry = (slug: string, digest = 'd1', revisionId = 'r1'): Entry => ({
  slug,
  digest,
  revisionId,
  card: { summary: `${slug} summary`, rules: ['Do it.'] },
})

function fake(initial: Entry[] = [entry('projects/workflows')]) {
  const state = {
    version: 1,
    entries: initial,
    failing: false,
    troubleshooting: [] as Entry[],
  }
  const version = vi.fn(async () =>
    state.failing
      ? { data: null, error: { message: 'down' } }
      : { data: { version: state.version }, error: null }
  )
  const resolve = vi.fn(async (_org: string, input: { toolName?: string }) =>
    state.failing
      ? { data: null, error: { message: 'down' } }
      : {
          data: {
            required: input.toolName ? state.troubleshooting : state.entries,
            recommended: [],
            optional: [],
          },
          error: null,
        }
  )
  const client = {
    guidance: { version, resolve },
  } as unknown as ProjectsOperatorClient
  return { state, version, resolve, client }
}

const config = (organizationId = 'org_1') =>
  ({ organizationId, guidanceMode: 'stable' }) as unknown as Config

function setup(initial?: Entry[], organizationId?: string) {
  const f = fake(initial)
  let clock = 1_000_000
  const live = createLiveGuidance(f.client, config(organizationId), {
    now: () => clock,
    sessionId: () => 'sess_1',
  })
  return {
    ...f,
    live,
    advance: (ms: number) => (clock += ms),
  }
}

const ok = { content: [{ type: 'text', text: 'done' }] }
const texts = (result: { content?: { text?: string }[] }) =>
  (result.content ?? []).map((part) => part.text)

describe('live guidance', () => {
  it('establishes a baseline on the first call and adds no notice', async () => {
    const { live } = setup()
    expect(texts(await live.decorate('issue.get', ok))).toEqual(['done'])
  })

  it('shows one notice naming the changed guidance within a minute, without restart', async () => {
    const { live, state, advance } = setup()
    await live.decorate('issue.get', ok)
    state.version = 2
    state.entries = [entry('projects/workflows', 'd2')]
    advance(CHECK_INTERVAL_MS + 1)
    const changed = await live.decorate('issue.get', ok)
    expect(texts(changed)).toEqual([
      'done',
      updatedNotice(['projects/workflows']),
    ])
    // The notice is not repeated on later calls or later checks of the same version.
    expect(texts(await live.decorate('issue.get', ok))).toEqual(['done'])
    advance(CHECK_INTERVAL_MS + 1)
    expect(texts(await live.decorate('issue.get', ok))).toEqual(['done'])
  })

  it('does not call the server more than once per interval', async () => {
    const { live, version, advance } = setup()
    await live.decorate('a', ok)
    await live.decorate('b', ok)
    advance(CHECK_INTERVAL_MS - 1000)
    await live.decorate('c', ok)
    expect(version).toHaveBeenCalledTimes(1)
    advance(2000)
    await live.decorate('d', ok)
    expect(version).toHaveBeenCalledTimes(2)
  })

  it('shows settings-updated notice when the version moved but no guidance slug changed', async () => {
    const { live, state, advance } = setup()
    await live.decorate('a', ok)
    state.version = 2
    advance(CHECK_INTERVAL_MS + 1)
    expect(texts(await live.decorate('a', ok))).toEqual([
      'done',
      SETTINGS_UPDATED_NOTICE,
    ])
  })

  it('attaches one troubleshooting card per revision and keeps the error unchanged', async () => {
    const { live, state } = setup()
    state.troubleshooting = [entry('troubleshoot/issue-update', 'd9', 'r9')]
    const failed = {
      isError: true,
      content: [
        { type: 'text', text: 'Error [projects/invalid-request]: bad' },
      ],
      structuredContent: {
        error: { code: 'projects/invalid-request', message: 'bad' },
      },
    }
    const first = await live.decorate('issue.update', failed)
    expect(texts(first)).toEqual([
      'Error [projects/invalid-request]: bad',
      'Guidance: troubleshoot/issue-update summary Do it.',
    ])
    expect(first.isError).toBe(true)
    expect(first.structuredContent?.error).toEqual({
      code: 'projects/invalid-request',
      message: 'bad',
    })
    expect(first._meta?.['projects/failure']).toEqual({
      class: 'invalid-input',
      code: 'projects/invalid-request',
    })
    const second = await live.decorate('issue.update', failed)
    expect(texts(second)).toEqual(['Error [projects/invalid-request]: bad'])
  })

  it('looks up troubleshooting by tool name and error code', async () => {
    const { live, resolve } = setup()
    await live.decorate('issue.update', {
      isError: true,
      structuredContent: {
        error: { code: 'projects/forbidden', message: 'x' },
      },
    })
    expect(resolve).toHaveBeenCalledWith(
      'org_1',
      expect.objectContaining({
        toolName: 'issue.update',
        errorCode: 'projects/forbidden',
      }),
      expect.anything()
    )
  })

  it('reports a degraded state once per session and never claims an update', async () => {
    const { live, state, advance } = setup()
    state.failing = true
    const first = await live.decorate('a', ok)
    expect(texts(first)).toEqual(['done', DEGRADED_NOTICE])
    expect(first._meta?.['projects/guidanceStatus']).toBe('unverified')
    advance(CHECK_INTERVAL_MS + 1)
    expect(texts(await live.decorate('a', ok))).toEqual(['done'])
  })

  it('does not let a guidance outage change a tool result', async () => {
    const { live, state } = setup()
    state.failing = true
    const failed = {
      isError: true,
      content: [{ type: 'text', text: 'Error [projects/not-found]: gone' }],
      structuredContent: {
        error: { code: 'projects/not-found', message: 'gone' },
      },
    }
    const result = await live.decorate('issue.get', failed)
    expect(result.isError).toBe(true)
    expect(texts(result)[0]).toBe('Error [projects/not-found]: gone')
  })

  it('keeps organizations apart', async () => {
    const a = setup(undefined, 'org_a')
    const b = setup(undefined, 'org_b')
    await a.live.decorate('x', ok)
    await b.live.decorate('x', ok)
    a.state.version = 2
    a.state.entries = [entry('projects/workflows', 'changed')]
    a.advance(CHECK_INTERVAL_MS + 1)
    b.advance(CHECK_INTERVAL_MS + 1)
    expect(texts(await a.live.decorate('x', ok)).length).toBe(2)
    expect(texts(await b.live.decorate('x', ok))).toEqual(['done'])
    expect(a.version).toHaveBeenCalledWith(
      'org_a',
      expect.anything(),
      expect.anything()
    )
    expect(b.version).toHaveBeenCalledWith(
      'org_b',
      expect.anything(),
      expect.anything()
    )
  })
})

describe('classifyFailure', () => {
  it.each([
    ['projects/client-outdated', 'client-outdated'],
    ['projects/invalid-request', 'invalid-input'],
    ['projects/forbidden', 'unauthorized'],
    ['projects/unauthorized', 'unauthorized'],
    ['projects/sign-in-unavailable', 'unavailable'],
    ['projects/not-found', 'missing-context'],
    ['internal/tool-error', 'server-error'],
  ])('%s -> %s', (code, expected) => {
    expect(classifyFailure(code)).toBe(expected)
  })
})
