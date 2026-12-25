import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  createApiAvailability,
  createBuildWatch,
  createRequestGuard,
  noteApiOutcome,
  setCallProgress,
  timeoutResult,
  mcpToolSignal,
  toolTimeoutMs,
  type BuildWatch,
} from './request-guard.js'

const info = (builtAt: string) => ({
  package: 'mcp',
  commit: 'a'.repeat(40),
  dirty: false,
  sourceHash: 'b'.repeat(64),
  builtAt,
})

const dirs: string[] = []
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  for (const dir of dirs.splice(0))
    rmSync(dir, { recursive: true, force: true })
})

/** `<root>/mcp` with a package.json and a build dir holding build-info.json. */
function fakePackage(builtAt: string) {
  const root = mkdtempSync(join(tmpdir(), 'mcp-guard-'))
  dirs.push(root)
  const pkg = join(root, 'mcp')
  const dist = join(pkg, 'dist')
  mkdirSync(dist, { recursive: true })
  writeFileSync(join(pkg, 'package.json'), '{"name":"@876/projects-mcp"}')
  writeFileSync(join(dist, 'build-info.json'), JSON.stringify(info(builtAt)))
  writeFileSync(join(dist, 'index.js'), '')
  return { pkg, dist, moduleUrl: pathToFileURL(join(dist, 'index.js')).href }
}

describe('tool call timeout', () => {
  it('answers a call that never settles with an error naming the tool and a reconnect', async () => {
    vi.useFakeTimers()
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const guard = createRequestGuard({ timeoutMs: 60_000 })
    const answer = guard('projects_read', () => new Promise(() => undefined))
    await vi.advanceTimersByTimeAsync(60_000)
    const result = (await answer) as {
      isError?: boolean
      content: { text: string }[]
    }
    expect(result.isError).toBe(true)
    const text = result.content.map((part) => part.text).join('\n')
    expect(text).toContain('projects_read')
    expect(text).toContain('60 s')
    expect(text).toMatch(/reconnect/i)
  })

  it('does not mark an ambiguous write timeout safe for automatic retry', () => {
    expect(
      timeoutResult('projects_read', 1000).structuredContent
    ).toMatchObject({
      error: { retryable: true },
    })
    expect(
      timeoutResult('projects_write', 1000).structuredContent
    ).toMatchObject({
      error: {
        retryable: false,
        message: expect.stringContaining('Check whether any write took effect'),
      },
    })
  })

  it('passes a prompt answer through untouched', async () => {
    const guard = createRequestGuard({ timeoutMs: 1000 })
    await expect(guard('projects_read', async () => 'ok')).resolves.toBe('ok')
  })

  it('aborts a slow request without aborting an overlapping tool after a long-lived session', async () => {
    vi.useFakeTimers()
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const guard = createRequestGuard({ timeoutMs: 1000 })
    await vi.advanceTimersByTimeAsync(2 * 60 * 60 * 1000)
    let slowSignal: AbortSignal | undefined
    const slow = guard('projects_write', () => {
      slowSignal = mcpToolSignal()
      return new Promise(() => undefined)
    })
    await vi.advanceTimersByTimeAsync(500)
    let finish: (() => void) | undefined
    let fastSignal: AbortSignal | undefined
    const fast = guard('projects_read', () => {
      fastSignal = mcpToolSignal()
      return new Promise<string>((resolve) => {
        finish = () => resolve('healthy')
      })
    })
    await vi.advanceTimersByTimeAsync(500)
    expect(await slow).toMatchObject({ isError: true })
    expect(slowSignal?.aborted).toBe(true)
    expect(fastSignal?.aborted).toBe(false)
    finish?.()
    expect(await fast).toBe('healthy')
    expect(mcpToolSignal()).toBeUndefined()
  })

  it('forwards client cancellation and never starts an already-cancelled tool', async () => {
    const guard = createRequestGuard({ timeoutMs: 1000 })
    const sender = new AbortController()
    let active: AbortSignal | undefined
    const result = guard(
      'projects_session',
      () => {
        active = mcpToolSignal()
        return new Promise(() => undefined)
      },
      sender.signal
    )
    sender.abort()
    expect(await result).toMatchObject({ isError: true })
    expect(active?.aborted).toBe(true)
    const late = vi.fn()
    expect(await guard('projects_write', late, sender.signal)).toMatchObject({
      isError: true,
    })
    expect(late).not.toHaveBeenCalled()
  })

  it.each([
    [{ tool: 'projects_read' }, 12_000],
    [{ tool: 'projects_context' }, 12_000],
    [{ tool: 'projects_describe' }, 12_000],
    [{ tool: 'projects_write', items: 1 }, 25_000],
    [{ tool: 'projects_write', items: 25 }, 73_000],
    [{ tool: 'projects_session' }, 25_000],
    [{ tool: 'projects_workflow', operation: 'execution.report' }, 25_000],
    [{ tool: 'projects_workflow', operation: 'delegate.wait' }, 50_000],
    [{ tool: 'projects_workflow', operation: 'plan.import' }, 50_000],
    [{ tool: 'projects_workflow', operation: 'docs.write' }, 50_000],
  ] as const)('gives %o a limit of %i ms', (call, ms) => {
    expect(toolTimeoutMs(call, {})).toBe(ms)
    expect(toolTimeoutMs(call, { PROJECTS_MCP_TOOL_TIMEOUT_MS: '5000' })).toBe(
      5000
    )
    expect(toolTimeoutMs(call, { PROJECTS_MCP_TOOL_TIMEOUT_MS: 'x' })).toBe(ms)
  })

  it('reports the items of a batch that finished and the one that may have been saved', async () => {
    vi.useFakeTimers()
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const guard = createRequestGuard()
    const answer = guard({ tool: 'projects_write', items: 3 }, async () => {
      setCallProgress(() => '0 a: ok ISS-1\n1 b: may have been saved')
      return new Promise(() => undefined)
    })
    await vi.advanceTimersByTimeAsync(29_000)
    const text = textOf(await answer)
    expect(text).toContain('did not answer within 29 s')
    expect(text).toContain('0 a: ok ISS-1\n1 b: may have been saved')
  })
})

const textOf = (result: unknown) =>
  (result as { content: { text: string }[] }).content
    .map((part) => part.text)
    .join('\n')
const codeOf = (result: unknown) =>
  (result as { structuredContent?: { error?: { code?: string } } })
    .structuredContent?.error?.code

describe('pause while 876 is unavailable', () => {
  const API = 'https://api.example.test'
  const outage = async () => {
    noteApiOutcome('outage')
    return 'failed'
  }
  const answer = async () => {
    noteApiOutcome('answer')
    return 'answered'
  }
  const setup = () => {
    let now = Date.parse('2026-12-25T10:00:00Z')
    const guard = createRequestGuard({
      availability: createApiAvailability(() => now),
      now: () => now,
    })
    const read = (run: () => Promise<unknown>, apiUrl = API) =>
      guard({ tool: 'projects_read', apiUrl }, run)
    return { guard, read, advance: (ms: number) => (now += ms) }
  }

  it('stays open after one failure and pauses after two in a row', async () => {
    const { read } = setup()
    await read(outage)
    expect(await read(answer)).toBe('answered')
    await read(outage)
    await read(outage)
    const paused = await read(answer)
    expect(codeOf(paused)).toBe('mcp/projects-unavailable')
    expect(textOf(paused)).toContain(
      '876 Projects is unavailable. Carry on with your work and do not retry now. Mention it in your report. It will be tried again after'
    )
    expect(paused).toMatchObject({
      structuredContent: { error: { retryable: false } },
    })
  })

  it('lets one trial call through after 60 s and answers the others at once', async () => {
    const { read, advance } = setup()
    await read(outage)
    await read(outage)
    advance(59_000)
    expect(codeOf(await read(answer))).toBe('mcp/projects-unavailable')
    advance(1_000)
    let release!: () => void
    const trial = read(
      () =>
        new Promise((resolve) => {
          release = () => {
            noteApiOutcome('answer')
            resolve('trial')
          }
        })
    )
    expect(codeOf(await read(answer))).toBe('mcp/projects-unavailable')
    release()
    expect(await trial).toBe('trial')
    expect(await read(answer)).toBe('answered')
  })

  it('pauses for another 60 s when the trial fails', async () => {
    const { read, advance } = setup()
    await read(outage)
    await read(outage)
    advance(60_000)
    await read(outage)
    advance(59_000)
    expect(codeOf(await read(answer))).toBe('mcp/projects-unavailable')
    advance(1_000)
    expect(await read(answer)).toBe('answered')
  })

  it('counts a timeout as a failure and a refusal as an answer', async () => {
    vi.useFakeTimers()
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const { read } = setup()
    const slow = read(() => new Promise(() => undefined))
    await vi.advanceTimersByTimeAsync(12_000)
    expect(codeOf(await slow)).toBe('mcp/tool-timeout')
    await read(answer) // a refusal or a missing record is an answer
    await read(outage)
    expect(await read(answer)).toBe('answered')
  })

  it('never pauses a call answered from memory or counts a call that waits on purpose', async () => {
    const { guard, read } = setup()
    await guard(
      { tool: 'projects_workflow', operation: 'delegate.wait', apiUrl: API },
      outage
    )
    await read(outage)
    expect(await read(answer)).toBe('answered')
    await read(outage)
    await read(outage)
    expect(
      await guard({ tool: 'projects_describe', apiUrl: API }, async () => 'docs')
    ).toBe('docs')
  })

  it('keeps one state per API address', async () => {
    const { read } = setup()
    await read(outage, 'https://one.example.test')
    await read(outage, 'https://one.example.test')
    expect(
      codeOf(await read(answer, 'https://one.example.test'))
    ).toBe('mcp/projects-unavailable')
    expect(await read(answer, 'https://two.example.test')).toBe('answered')
  })
})

describe('stale build exit', () => {
  it('detects a newer installed build from the replaced dist', () => {
    const { dist, moduleUrl } = fakePackage('2026-11-29T11:00:00.000Z')
    const watch = createBuildWatch(moduleUrl)
    expect(watch.own?.builtAt).toBe('2026-11-29T11:00:00.000Z')
    expect(watch.newerInstalled()).toBeNull()
    writeFileSync(
      join(dist, 'build-info.json'),
      JSON.stringify(info('2026-11-29T16:08:41.067Z'))
    )
    expect(watch.newerInstalled()?.builtAt).toBe('2026-11-29T16:08:41.067Z')
  })

  it('never reports stale when run from source', () => {
    const watch = createBuildWatch(import.meta.url)
    expect(watch.own).toBeNull()
    expect(watch.newerInstalled()).toBeNull()
  })

  it('answers the in-flight calls, then stops once', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    let installed: ReturnType<typeof info> | null = null
    const watch: BuildWatch = {
      own: info('old') as never,
      newerInstalled: () => installed as never,
    }
    const onStale = vi.fn()
    const guard = createRequestGuard({ timeoutMs: 1000, watch, onStale })
    await expect(guard('projects_read', async () => 'first')).resolves.toBe(
      'first'
    )
    expect(onStale).not.toHaveBeenCalled()

    installed = info('new')
    let release: (value: string) => void = () => undefined
    const slow = guard(
      'projects_write',
      () => new Promise<string>((resolve) => (release = resolve))
    )
    const quick = guard('projects_read', async () => 'quick')
    await expect(quick).resolves.toBe('quick')
    // One call is still running: the server must not stop under it.
    expect(onStale).not.toHaveBeenCalled()
    release('slow')
    await expect(slow).resolves.toBe('slow')
    expect(onStale).toHaveBeenCalledTimes(1)
    expect(onStale).toHaveBeenCalledWith(info('new'))
    await guard('projects_read', async () => 'after')
    expect(onStale).toHaveBeenCalledTimes(1)
  })
})
