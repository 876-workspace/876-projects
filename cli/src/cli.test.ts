import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { runCli, type CliOutput } from './cli.js'
import type { HostEnvironment } from './env.js'
import * as launch from './launch.js'
import * as supervisor from './supervisor.js'

let fixtureDirs: string[] = []

afterEach(async () => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  await Promise.all(
    fixtureDirs.map((dir) => rm(dir, { recursive: true, force: true }))
  )
  fixtureDirs = []
})

it.each([
  ['child creation failure', 'failed to create child execution'],
  ['startup timeout', 'Worker did not connect before the startup timeout.'],
])('returns nonzero for %s', async (_name, error) => {
  vi.stubEnv('PROJECTS_API_URL', 'https://projects.example')
  vi.stubEnv('PROJECTS_ORGANIZATION_ID', 'org_123')
  vi.stubEnv('API_876_SECRET_KEY', '876_sk_test_example')
  vi.spyOn(launch, 'runLaunchPreflight').mockResolvedValue({
    ok: true,
    harnessId: 'codex',
    displayName: 'Codex',
    harnessVersion: null,
    steps: [],
    ensured: false,
  })
  vi.spyOn(supervisor, 'startDetachedSupervisor').mockResolvedValue({
    ok: false,
    executionId: '',
    status: 'failed',
    error,
  })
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
      '--issue',
      'PROJ-27',
      '--',
      'codex',
    ],
    await emptyEnv(),
    out
  )
  expect(code).toBe(1)
  expect(out.lines.join('\n')).toContain(error)
})

it('returns a connected execution for a legacy tracked launch', async () => {
  vi.stubEnv('PROJECTS_API_URL', 'https://projects.example')
  vi.stubEnv('PROJECTS_ORGANIZATION_ID', 'org_123')
  vi.stubEnv('API_876_SECRET_KEY', '876_sk_test_example')
  vi.spyOn(launch, 'runLaunchPreflight').mockResolvedValue({
    ok: true,
    harnessId: 'codex',
    displayName: 'Codex',
    harnessVersion: null,
    steps: [],
    ensured: false,
  })
  vi.spyOn(supervisor, 'startDetachedSupervisor').mockResolvedValue({
    ok: true,
    executionId: 'child',
    status: 'connected',
  })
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
      '--issue',
      'PROJ-27',
      '--json',
      '--',
      'codex',
    ],
    await emptyEnv(),
    out
  )
  expect(code).toBe(0)
  expect(JSON.parse(out.lines[0]!)).toMatchObject({
    ok: true,
    executionId: 'child',
    issue: 'PROJ-27',
    status: 'connected',
  })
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

it('returns a structured failure code for an unsupported delegation access mode', async () => {
  const out = collector()
  const code = await runCli(
    [
      'agent',
      'delegate',
      '--run',
      'run',
      '--parent-execution',
      'parent',
      '--issue',
      'issue',
      '--task',
      'task',
      '--brief',
      'brief',
      '--harness',
      'opencode',
      '--access',
      'trusted',
      '--json',
    ],
    await emptyEnv(),
    out
  )
  expect(code).toBe(1)
  expect(JSON.parse(out.lines[0]!)).toMatchObject({
    ok: false,
    code: 'ACCESS_MODE_UNSUPPORTED',
  })
})

describe('eight76 mcp', () => {
  it('previews forced rewrites without changing JSON or TOML registrations', async () => {
    const env = await emptyEnv()
    const codex = join(env.homeDir, '.codex', 'config.toml')
    const claude = join(env.homeDir, '.claude.json')
    const toml =
      '[mcp_servers."876-projects"]\ncommand = "npx"\nargs = ["-y", "@876/projects-mcp"]\nenabled = false\n'
    const json = JSON.stringify({
      mcpServers: {
        '876-projects': {
          command: 'npx',
          args: ['-y', '@876/projects-mcp'],
          disabled: true,
        },
      },
    })
    await mkdir(join(env.homeDir, '.codex'), { recursive: true })
    await writeFile(codex, toml)
    await writeFile(claude, json)
    const out = collector()
    expect(
      await runCli(['mcp', 'sync', '--force', '--dry-run', '--json'], env, out)
    ).toBe(0)
    const summary = JSON.parse(out.lines.join('\n'))
    for (const id of ['codex', 'claude']) {
      expect(
        summary.harnesses.find((h: { id: string }) => h.id === id).action
      ).toBe('dry-run')
    }
    expect(await readFile(codex, 'utf8')).toBe(toml)
    expect(await readFile(claude, 'utf8')).toBe(json)
    const actual = collector()
    expect(await runCli(['mcp', 'sync', '--force'], env, actual)).toBe(0)
    expect(await readFile(codex, 'utf8')).not.toBe(toml)
    expect(await readFile(claude, 'utf8')).not.toBe(json)
  })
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

  it('warns in eight76 mcp doctor when built MCP revision lags origin/main', async () => {
    const env = await emptyEnv()
    const checkout = join(env.homeDir, '.cache', '876-projects-mcp', 'checkout')
    const mcpDir = join(checkout, 'mcp')
    await mkdir(join(mcpDir, 'dist'), { recursive: true })
    await writeFile(
      join(mcpDir, 'package.json'),
      '{"name":"@876/projects-mcp"}'
    )
    await writeFile(join(mcpDir, 'dist', '.build-revision'), 'cec0cb44\n')
    const { execFileSync } = await import('node:child_process')
    execFileSync('git', ['init', '-b', 'main'], { cwd: checkout })
    execFileSync('git', ['config', 'user.email', 'test@876.test'], {
      cwd: checkout,
    })
    execFileSync('git', ['config', 'user.name', 'Test'], { cwd: checkout })
    execFileSync('git', ['add', '.'], { cwd: checkout })
    execFileSync('git', ['commit', '-m', 'init'], { cwd: checkout })
    execFileSync('git', ['update-ref', 'refs/remotes/origin/main', 'HEAD'], {
      cwd: checkout,
    })

    const textOut = collector()
    expect(await runCli(['mcp', 'doctor'], env, textOut)).toBe(1)
    const output = textOut.lines.join('\n')
    expect(output).toContain('cec0cb44')
    expect(output).toContain('[STALE]')
    expect(output).toContain('Warning:')
  })
})
