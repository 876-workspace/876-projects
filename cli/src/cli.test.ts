import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

import { runCli, type CliOutput } from './cli.js'
import type { HostEnvironment } from './env.js'

let fixtureDirs: string[] = []

afterEach(async () => {
  await Promise.all(
    fixtureDirs.map((dir) => rm(dir, { recursive: true, force: true }))
  )
  fixtureDirs = []
})

async function emptyEnv(): Promise<HostEnvironment> {
  const homeDir = await mkdtemp(join(tmpdir(), 'agent-runtime-cli-'))
  fixtureDirs.push(homeDir)
  return { homeDir, pathDirs: [], platform: 'linux', pathSeparator: ':' }
}

function collector(): CliOutput & { lines: string[] } {
  const lines: string[] = []
  return { lines, log: (message: string) => void lines.push(message) }
}

it('requires an issue for tracked workers', async () => {
  const out = collector()
  const code = await runCli(
    [
      'agent',
      'run',
      'codex',
      '--run',
      'run',
      '--parent-execution',
      'parent',
      '--',
      'codex',
      'exec',
      'work',
    ],
    await emptyEnv(),
    out
  )
  expect(code).toBe(2)
  expect(out.lines.join('\n')).toContain('--issue')
})

describe('eight76 mcp', () => {
  it('rejects unknown commands with usage', async () => {
    const out = collector()
    const code = await runCli(['mcp', 'frobnicate'], await emptyEnv(), out)
    expect(code).toBe(2)
    expect(out.lines.join('\n')).toContain('Usage:')
  })

  it('renders a discovery table', async () => {
    const out = collector()
    const code = await runCli(['mcp', 'discover'], await emptyEnv(), out)
    expect(code).toBe(0)
    const text = out.lines.join('\n')
    expect(text).toContain('Harness')
    expect(text).toContain('Claude Code')
    expect(text).toContain('no')
  })

  it('emits JSON discovery for agents', async () => {
    const out = collector()
    const code = await runCli(
      ['mcp', 'discover', '--json'],
      await emptyEnv(),
      out
    )
    expect(code).toBe(0)
    const parsed = JSON.parse(out.lines.join('\n'))
    expect(parsed.map((entry: { id: string }) => entry.id)).toEqual([
      'claude',
      'codex',
      'opencode',
      'cline',
      'agy',
      'command-code',
      'muse',
      'cursor',
      'copilot',
      'amp',
      'goose',
      'aider',
      'qwen',
      'kimi',
      'kiro',
      'droid',
      'grok',
      'q',
      'kilo',
      'warp',
      'openhands',
    ])
  })

  it('reports status and doctor verdicts', async () => {
    const env = await emptyEnv()
    const statusOut = collector()
    expect(await runCli(['mcp', 'status'], env, statusOut)).toBe(0)
    expect(statusOut.lines.join('\n')).toContain('No supported harnesses')
    const doctorOut = collector()
    expect(await runCli(['mcp', 'doctor'], env, doctorOut)).toBe(0)
    expect(doctorOut.lines.join('\n')).toContain('876 Projects MCP Doctor')
    expect(doctorOut.lines.join('\n')).toContain('Procedures verified:')
  })

  it('stamps doctor output with runtime provenance', async () => {
    const env = await emptyEnv()
    const textOut = collector()
    expect(await runCli(['mcp', 'doctor'], env, textOut)).toBe(0)
    expect(textOut.lines.join('\n')).toMatch(
      /Procedures verified: @876\/agent-runtime@\S+ \(commit \S+\)/
    )
    const jsonOut = collector()
    expect(await runCli(['mcp', 'doctor', '--json'], env, jsonOut)).toBe(0)
    const parsed = JSON.parse(jsonOut.lines.join('\n'))
    expect(parsed.runtime.name).toBe('@876/agent-runtime')
    expect(typeof parsed.runtime.version).toBe('string')
    expect(typeof parsed.runtime.commit).toBe('string')
  })
})
