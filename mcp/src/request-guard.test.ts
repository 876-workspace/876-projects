import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  createBuildWatch,
  createRequestGuard,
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

  it('reads the limit from PROJECTS_MCP_TOOL_TIMEOUT_MS', () => {
    expect(toolTimeoutMs({ PROJECTS_MCP_TOOL_TIMEOUT_MS: '5000' })).toBe(5000)
    expect(toolTimeoutMs({ PROJECTS_MCP_TOOL_TIMEOUT_MS: 'x' })).toBe(50_000)
    expect(toolTimeoutMs({})).toBe(50_000)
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
