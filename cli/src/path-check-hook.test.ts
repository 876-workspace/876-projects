import { describe, expect, it, vi } from 'vitest'
import { createServer } from 'node:net'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createDaemonClient, createFrameReader, encodeFrame, DAEMON_PROTOCOL } from '@876/projects/agent-daemon'

import { runCli } from './cli.js'
import { editedPaths, runPathCheckHook } from './path-check-hook.js'

const env = { homeDir: '/nonexistent-home' } as never
const payload = (tool: string, input: Record<string, unknown>) =>
  JSON.stringify({ tool_name: tool, tool_input: input, cwd: '/repo', session_id: 'native-1' })
const clientReturning = (result: unknown) =>
  ({ call: vi.fn(async () => result) }) as never

describe('editedPaths', () => {
  it('reads Claude, Codex and agy edit tools and ignores everything else', () => {
    expect(editedPaths(JSON.parse(payload('Edit', { file_path: '/repo/a.ts' })))).toEqual(['/repo/a.ts'])
    expect(editedPaths(JSON.parse(payload('MultiEdit', { file_path: 'b.ts' })))).toEqual(['b.ts'])
    expect(editedPaths(JSON.parse(payload('Write', { file_path: 'c.ts' })))).toEqual(['c.ts'])
    expect(editedPaths(JSON.parse(payload('write_to_file', { TargetFile: 'd.ts' })))).toEqual(['d.ts'])
    expect(
      editedPaths(JSON.parse(payload('apply_patch', { command: '*** Begin Patch\n*** Update File: e.ts\n@@\n*** Add File: f.ts\n*** Move to: g.ts\n*** End Patch' })))
    ).toEqual(['e.ts', 'f.ts', 'g.ts'])
    expect(editedPaths(JSON.parse(payload('Bash', { command: 'ls' })))).toEqual([])
    expect(editedPaths(JSON.parse(payload('Read', { file_path: 'x' })))).toEqual([])
  })
})

describe('runPathCheckHook', () => {
  const run = (stdin: string, deps: Parameters<typeof runPathCheckHook>[2]) =>
    runPathCheckHook(env, stdin, { sessionId: async () => 'ex_me', ...deps })

  it('blocks with exit 2 and the one-line reason', async () => {
    const result = await run(payload('Edit', { file_path: 'a.ts' }), {
      client: clientReturning({ decision: 'block', line: 'Blocked: PROJ-7 is claimed.' }),
    })
    expect(result).toEqual({ code: 2, stderr: 'Blocked: PROJ-7 is claimed.' })
  })
  it('allows silently, and passes a warning through without blocking', async () => {
    expect(await run(payload('Edit', { file_path: 'a.ts' }), { client: clientReturning({ decision: 'allow', line: null }) })).toEqual({ code: 0 })
    expect(await run(payload('Edit', { file_path: 'a.ts' }), { client: clientReturning({ decision: 'extend', line: 'Warning: x' }) })).toEqual({ code: 0, stderr: 'Warning: x' })
  })
  it('asks the daemon with the session, cwd and paths', async () => {
    const client = clientReturning({ decision: 'allow', line: null })
    await run(payload('Write', { file_path: 'a.ts' }), { client })
    expect((client as any).call).toHaveBeenCalledWith('paths.check', { sessionId: 'ex_me', cwd: '/repo', paths: ['a.ts'] }, 1000)
  })
  it('does not call the daemon for tools that are not edits or input that is not JSON', async () => {
    const client = clientReturning({ decision: 'block', line: 'no' })
    expect(await run(payload('Bash', { command: 'ls' }), { client })).toEqual({ code: 0 })
    expect(await run('not json', { client })).toEqual({ code: 0 })
    expect((client as any).call).not.toHaveBeenCalled()
  })
  it('fails open when the daemon errors', async () => {
    const client = { call: vi.fn(async () => { throw new Error('ENOENT') }) } as never
    expect(await run(payload('Edit', { file_path: 'a.ts' }), { client })).toEqual({ code: 0 })
  })
  it('fails open within the budget when the daemon is slow', async () => {
    const client = { call: vi.fn(() => new Promise(() => undefined)) } as never
    const started = Date.now()
    const result = await run(payload('Edit', { file_path: 'a.ts' }), { client, budgetMs: 80 })
    expect(result).toEqual({ code: 0 })
    expect(Date.now() - started).toBeLessThan(500)
  })
  it('fails open with a missing daemon socket', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'hook-'))
    try {
      const client = createDaemonClient(join(dir, 'missing.sock'))
      expect(await run(payload('Edit', { file_path: 'a.ts' }), { client })).toEqual({ code: 0 })
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
  it('fails open against a daemon socket that never answers', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'hook-'))
    const socket = join(dir, 'slow.sock')
    const server = createServer((connection) => connection.on('data', createFrameReader(() => undefined)))
    await new Promise<void>((resolve) => server.listen(socket, resolve))
    try {
      const client = createDaemonClient(socket)
      const started = Date.now()
      expect(await run(payload('Edit', { file_path: 'a.ts' }), { client, budgetMs: 100 })).toEqual({ code: 0 })
      expect(Date.now() - started).toBeLessThan(700)
    } finally {
      server.close()
      await rm(dir, { recursive: true, force: true })
    }
  })
  it('blocks through a real daemon socket answer', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'hook-'))
    const socket = join(dir, 'ok.sock')
    const server = createServer((connection) =>
      connection.on('data', createFrameReader((line) => {
        const request = JSON.parse(line) as { id: string }
        connection.write(encodeFrame({ id: request.id, result: { decision: 'block', line: 'Blocked: held.' } } as never))
      }))
    )
    await new Promise<void>((resolve) => server.listen(socket, resolve))
    try {
      const client = createDaemonClient(socket)
      expect(await run(payload('Edit', { file_path: 'a.ts' }), { client })).toEqual({ code: 2, stderr: 'Blocked: held.' })
      void DAEMON_PROTOCOL
    } finally {
      server.close()
      await rm(dir, { recursive: true, force: true })
    }
  })
})

describe('eight76 hook path-check routing', () => {
  it('is reachable as a hook command and lets the edit through when it has no input', async () => {
    const lines: string[] = []
    const out = { log: (m: string) => void lines.push(m), error: (m: string) => void lines.push(m) }
    const code = await runCli(['hook', 'path-check'], { homeDir: '/nonexistent-home' } as never, out)
    expect(code).toBe(0)
    expect(lines).toEqual([])
  })
})
