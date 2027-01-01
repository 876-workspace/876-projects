import { describe, expect, it, vi } from 'vitest'
import { createServer } from 'node:net'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  createDaemonClient,
  createFrameReader,
  type DaemonClient,
} from '@876/projects/agent-daemon'
import { readToolCall } from './hook-call.js'
import { editedPaths, runPathCheckHook } from './path-check-hook.js'

const env = { homeDir: '/nonexistent-home' } as never
const payload = (tool: string, input: Record<string, unknown>) =>
  JSON.stringify({ tool_name: tool, tool_input: input, cwd: '/repo', session_id: 'native-1' })
const pathsOf = (tool: string, input: Record<string, unknown>) =>
  editedPaths(readToolCall(JSON.parse(payload(tool, input))))
const clientReturning = (result: unknown) => {
  const call = vi.fn(async () => result)
  return { call } as unknown as DaemonClient & { call: typeof call }
}

describe('editedPaths', () => {
  it('reads Claude, Codex and agy edit tools and ignores everything else', () => {
    expect(pathsOf('Edit', { file_path: '/repo/a.ts' })).toEqual(['/repo/a.ts'])
    expect(pathsOf('MultiEdit', { file_path: 'b.ts' })).toEqual(['b.ts'])
    expect(pathsOf('Write', { file_path: 'c.ts' })).toEqual(['c.ts'])
    expect(pathsOf('write_to_file', { TargetFile: 'd.ts' })).toEqual(['d.ts'])
    expect(
      pathsOf('apply_patch', {
        command:
          '*** Begin Patch\n*** Update File: e.ts\n@@\n*** Add File: f.ts\n*** Move to: g.ts\n*** End Patch',
      })
    ).toEqual(['e.ts', 'f.ts', 'g.ts'])
    expect(pathsOf('Bash', { command: 'ls' })).toEqual([])
    expect(pathsOf('Read', { file_path: 'x' })).toEqual([])
  })
})

describe('runPathCheckHook', () => {
  const run = (stdin: string, deps: Parameters<typeof runPathCheckHook>[2]) =>
    runPathCheckHook(env, stdin, { sessionId: async () => 'ex_me', ...deps })

  const line = 'Blocked: PROJ-7 is claimed.'
  const claudeRefusal = {
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'deny',
      permissionDecisionReason: line,
    },
  }
  const agy = (name: string, args: Record<string, unknown>) =>
    JSON.stringify({
      toolCall: { name, args },
      cwd: '/repo',
      conversationId: 'native-1',
    })

  // Regression: PROJ-1585, edits of agy were not seen.
  it.each([
    ['Claude Code', payload('Edit', { file_path: 'a.ts' }), claudeRefusal],
    [
      'Codex',
      payload('apply_patch', { command: '*** Update File: a.ts' }),
      claudeRefusal,
    ],
    [
      'agy',
      agy('edit_file', { Path: 'a.ts' }),
      { decision: 'deny', reason: line },
    ],
    [
      'agy with an older tool',
      agy('replace_file_content', { TargetFile: 'a.ts' }),
      { decision: 'deny', reason: line },
    ],
  ])(
    'refuses an edit of a claimed file in the form of %s',
    async (_name, stdin, refusal) => {
      const client = clientReturning({ decision: 'block', line })
      const result = await run(stdin, { client })
      expect(JSON.parse(result.stdout!)).toEqual(refusal)
      expect(client.call).toHaveBeenCalledWith(
        'paths.check',
        { sessionId: 'ex_me', cwd: '/repo', paths: ['a.ts'] },
        1000
      )
    }
  )
  // Regression: a call in camel case passed unchecked.
  it.each([
    ['toolInput', { toolName: 'write', toolInput: { file_path: 'a.ts' } }],
    ['input', { toolName: 'write', input: { file_path: 'a.ts' } }],
  ])('refuses a call in camel case with %s', async (_name, call) => {
    const client = clientReturning({ decision: 'block', line })
    const sessionId = vi.fn(async () => 'ex_me')
    const result = await run(
      JSON.stringify({ ...call, cwd: '/repo', sessionId: 'native-1' }),
      { client, sessionId }
    )
    expect(JSON.parse(result.stdout!)).toEqual(claudeRefusal)
    expect(sessionId).toHaveBeenCalledWith('native-1')
    expect(client.call).toHaveBeenCalledWith(
      'paths.check',
      { sessionId: 'ex_me', cwd: '/repo', paths: ['a.ts'] },
      1000
    )
  })
  it('allows silently, and passes a warning through without blocking', async () => {
    expect(await run(payload('Edit', { file_path: 'a.ts' }), { client: clientReturning({ decision: 'allow', line: null }) })).toEqual({})
    expect(await run(payload('Edit', { file_path: 'a.ts' }), { client: clientReturning({ decision: 'extend', line: 'Warning: x' }) })).toEqual({ stderr: 'Warning: x' })
  })
  it('does not call the daemon for tools that are not edits or input that is not JSON', async () => {
    const client = clientReturning({ decision: 'block', line: 'no' })
    expect(await run(payload('Bash', { command: 'ls' }), { client })).toEqual({})
    expect(await run('not json', { client })).toEqual({})
    expect(client.call).not.toHaveBeenCalled()
  })
  it('fails open when the daemon errors', async () => {
    const client = { call: vi.fn(async () => { throw new Error('ENOENT') }) } as never
    expect(await run(payload('Edit', { file_path: 'a.ts' }), { client })).toEqual({})
  })
  it('fails open within the budget when the daemon is slow', async () => {
    const client = { call: vi.fn(() => new Promise(() => undefined)) } as never
    const started = Date.now()
    const result = await run(payload('Edit', { file_path: 'a.ts' }), { client, budgetMs: 80 })
    expect(result).toEqual({})
    expect(Date.now() - started).toBeLessThan(500)
  })
  it('fails open with a missing daemon socket', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'hook-'))
    try {
      const client = createDaemonClient(join(dir, 'missing.sock'))
      expect(await run(payload('Edit', { file_path: 'a.ts' }), { client })).toEqual({})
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
      expect(await run(payload('Edit', { file_path: 'a.ts' }), { client, budgetMs: 100 })).toEqual({})
      expect(Date.now() - started).toBeLessThan(700)
    } finally {
      server.close()
      await rm(dir, { recursive: true, force: true })
    }
  })
})
