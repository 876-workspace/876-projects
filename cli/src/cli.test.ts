import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createFrameReader,
  encodeFrame,
  type DaemonRequest,
} from '@876/projects/agent-daemon'

import { runCli, type CliOutput } from './cli.js'
import type { HostEnvironment } from './env.js'
import { findStaleMcpServers } from './mcp-processes.js'

// The doctor scans /proc for MCP servers; keep the real host out of tests.
vi.mock('./mcp-processes.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./mcp-processes.js')>()),
  findStaleMcpServers: vi.fn(() => []),
}))

let fixtureDirs: string[] = []

afterEach(async () => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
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

it.each([
  ['agent', 'run', 'codex'],
  ['agent', 'delegate'],
  ['agent', 'dispatch'],
  ['agent', '__supervise'],
])('has no %s launcher command', async (...argv) => {
  const out = collector()
  expect(await runCli(argv, await emptyEnv(), out)).toBe(2)
  expect(out.lines[0]).toContain('Usage: eight76')
  expect(out.lines.join('\n')).not.toContain('eight76 agent')
})

it('prints its version without a daemon, credentials or network', async () => {
  const out = collector()
  expect(await runCli(['--version'], await emptyEnv(), out)).toBe(0)
  expect(out.lines).toEqual([
    expect.stringMatching(/^@876\/agent-runtime@\S+ \(commit \S+\)$/),
  ])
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
      'hermes',
      'q',
      'kilo',
      'warp',
      'openhands',
    ])
  })

  it('doctor proves loading and says not verified when it cannot', async () => {
    const env = await emptyEnv()
    const bin = join(env.homeDir, 'bin')
    await mkdir(bin)
    env.pathDirs = [bin]
    const script = (body: string) => `#!/bin/sh\n${body}\n`
    await writeFile(
      join(bin, 'claude'),
      script('echo "876-projects: x - ! Needs authentication"'),
      { mode: 0o755 }
    )
    await writeFile(
      join(bin, 'agy'),
      script('echo "  876-projects  stdio  enabled"'),
      {
        mode: 0o755,
      }
    )
    await writeFile(join(bin, 'cline'), script('exit 0'), { mode: 0o755 })
    const entry = {
      command: '/bin/sh',
      args: ['-c', 'true'],
    }
    for (const [file, key] of [
      ['.claude.json', 'mcpServers'],
      ['.gemini/config/mcp_config.json', 'mcpServers'],
      ['.cline/data/settings/cline_mcp_settings.json', 'mcpServers'],
    ] as const) {
      await mkdir(dirname(join(env.homeDir, file)), { recursive: true })
      await writeFile(
        join(env.homeDir, file),
        JSON.stringify({ [key]: { '876-projects': entry } })
      )
    }
    const out = collector()
    expect(await runCli(['mcp', 'doctor'], env, out)).toBe(1)
    const text = out.lines.join('\n')
    expect(text).toMatch(/Claude Code: registered, NOT loaded .*\[ACTION\]/)
    expect(text).toMatch(/Antigravity: registered, loaded \[ok\]/)
    expect(text).toMatch(/Cline: registered, not verified .*\[ok\]/)
    expect(text).not.toContain('registered [ok]')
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
    expect(doctorOut.lines.join('\n')).toContain('Worker headroom:')
    const jsonOut = collector()
    await runCli(['mcp', 'doctor', '--json'], env, jsonOut)
    expect(JSON.parse(jsonOut.lines.join('\n'))).toHaveProperty('headroom')
  })

  it('lists MCP servers older than the installed build and offers to stop them', async () => {
    vi.mocked(findStaleMcpServers).mockReturnValueOnce([
      {
        pid: 4242,
        mcpDir: '/repo/mcp',
        startedAt: '2026-11-29T11:41:00.000Z',
        installedBuiltAt: '2026-11-29T16:08:41.067Z',
      },
    ])
    const env = await emptyEnv()
    const out = collector()
    expect(await runCli(['mcp', 'doctor'], env, out)).toBe(1)
    const text = out.lines.join('\n')
    expect(text).toContain('MCP servers older than their installed build: 1')
    expect(text).toContain('pid 4242 (/repo/mcp) started 2026-11-29T11:41')
    expect(text).toMatch(/Recommended action:\nkill 4242/)
  })

  it('calls daemon status only once in mcp doctor non-JSON mode and prints the fetched headroom', async () => {
    const env = await emptyEnv()
    const daemonDir = join(env.homeDir, '.876', 'daemon')
    const socketPath = join(daemonDir, 'daemon.sock')
    await mkdir(daemonDir, { recursive: true })
    let statusCalls = 0
    const server = createServer((socket) => {
      const reader = createFrameReader((line) => {
        const req = JSON.parse(line) as DaemonRequest
        if (req.method === 'status') {
          statusCalls += 1
          socket.write(
            encodeFrame({
              id: req.id,
              result: {
                headroom: {
                  workers: 2,
                  maxWorkers: 4,
                  availableMb: 2048,
                },
              },
            })
          )
        }
      })
      socket.on('data', reader)
    })
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(socketPath, resolve)
    })
    try {
      vi.stubEnv('PROJECTS_DAEMON_DIR', '')
      const doctorOut = collector()
      expect(await runCli(['mcp', 'doctor'], env, doctorOut)).toBe(0)
      expect(statusCalls).toBe(1)
      expect(doctorOut.lines.join('\n')).toContain(
        'Worker headroom: workers 2 of 4, 2048 MB available (local daemon sample, time unknown)'
      )
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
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
    expect(output).toContain('agent-tools:build')
    expect(output).not.toContain('PROJECTS_MCP_REFRESH')
  })

  it('prints commits record help in usage and dispatches to commits record', async () => {
    const env = await emptyEnv()
    const out = collector()
    const code = await runCli(['commits', '--help'], env, out)
    expect(code).toBe(2)
    expect(out.lines.join('\n')).toContain(
      "commits record [<sha>] --run <runId>   Record a commit's files for attribution"
    )

    const recordOut = collector()
    const recordCode = await runCli(['commits', 'record'], env, recordOut)
    expect(recordCode).toBe(2)
    expect(recordOut.lines.join('\n')).toContain(
      'Usage: eight76 commits record [<sha>] --run <runId>'
    )
  })

  it('routes eight76 accounts subcommands without dropping the subcommand', async () => {
    const env = await emptyEnv()
    await mkdir(join(env.homeDir, '.codex'), { recursive: true })
    await writeFile(
      join(env.homeDir, '.codex', 'auth.json'),
      JSON.stringify({ tokens: { account_id: 'acct-cli-route' } })
    )
    const out = collector()
    const code = await runCli(
      ['accounts', 'detect', '--salt', 'salt-cli', '--json'],
      env,
      out
    )
    expect(code).toBe(0)
    const parsed = JSON.parse(out.lines.join('\n'))
    expect(parsed.proposed).toEqual([
      expect.objectContaining({
        id: 'codex',
        harness: 'codex',
        confidence: 'high',
      }),
    ])
  })

  it('lists release and deploy commands in usage and dispatches both groups', async () => {
    const env = await emptyEnv()

    const helpOut = collector()
    expect(await runCli(['unknown'], env, helpOut)).toBe(2)
    const helpText = helpOut.lines.join('\n')
    expect(helpText).toContain('release status [unit]')
    expect(helpText).toContain('release prepare <unit...>')
    expect(helpText).toContain('release publish <unit...>')
    expect(helpText).toContain('release hotfix <unit> --from <tag>')
    expect(helpText).toContain('release impact <unit> [--create-goal]')
    expect(helpText).toContain('release verify <unit> <version>')
    expect(helpText).toContain('deploy <unit> --env <env>')
    expect(helpText).toContain('deploy record')
    expect(helpText).toContain('deploy rollback <unit> --env <env>')

    const relOut = collector()
    expect(await runCli(['release', '--help'], env, relOut)).toBe(0)
    expect(relOut.lines.join('\n')).toContain(
      'Usage: eight76 release status [unit]'
    )

    const depOut = collector()
    expect(await runCli(['deploy', '--help'], env, depOut)).toBe(2)
    expect(depOut.lines.join('\n')).toContain(
      'eight76 deploy <unit> --env staging|production'
    )
  })
})
