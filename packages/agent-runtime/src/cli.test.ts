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

describe('876 mcp', () => {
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
      'gemini',
      'agy',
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

describe('876 projects guard', () => {
  async function fixtureRepo(): Promise<string> {
    const repo = await mkdtemp(join(tmpdir(), 'agent-runtime-repo-'))
    fixtureDirs.push(repo)
    return repo
  }

  it('init installs project-scope guard hooks and doctor reports them', async () => {
    const { readFile } = await import('node:fs/promises')
    const env = await emptyEnv()
    const repo = await fixtureRepo()
    const out = collector()
    const code = await runCli(
      [
        'projects',
        'init',
        '--repo',
        repo,
        '--guard-harness',
        'codex',
        '--guard-scope',
        'project',
      ],
      env,
      out
    )
    expect(code).toBe(0)
    const guardLine = out.lines.find((line) =>
      line.includes('"installs"')
    ) as string
    expect(JSON.parse(guardLine)).toMatchObject({ ok: true })
    const hooks = JSON.parse(
      await readFile(join(repo, '.codex', 'hooks.json'), 'utf8')
    )
    expect(hooks.hooks.PreToolUse[0].hooks[0].command).toBe(
      '876-guard pretooluse codex'
    )

    const doctorOut = collector()
    expect(
      await runCli(['projects', 'doctor', '--repo', repo], env, doctorOut)
    ).toBe(0)
    const doctor = JSON.parse(doctorOut.lines.join('\n'))
    expect(doctor.guard.codex.project).toMatchObject({ state: 'current' })
    expect(doctor.guard.codex.user).toMatchObject({ state: 'missing' })
  })

  it('rejects unknown guard harnesses and scopes', async () => {
    const env = await emptyEnv()
    const repo = await fixtureRepo()
    const badHarness = collector()
    expect(
      await runCli(
        ['projects', 'init', '--repo', repo, '--guard-harness', 'nope'],
        env,
        badHarness
      )
    ).toBe(2)
    expect(badHarness.lines.join('\n')).toContain('unknown guard harness')
    const badScope = collector()
    expect(
      await runCli(
        [
          'projects',
          'init',
          '--repo',
          repo,
          '--guard-harness',
          'codex',
          '--guard-scope',
          'galaxy',
        ],
        env,
        badScope
      )
    ).toBe(2)
    expect(badScope.lines.join('\n')).toContain('unknown --guard-scope')
  })

  it('refuses managed scope without elevation guidance and skips MCP-only harnesses', async () => {
    const env = await emptyEnv()
    const repo = await fixtureRepo()
    const managed = collector()
    expect(
      await runCli(
        [
          'projects',
          'init',
          '--repo',
          repo,
          '--guard-harness',
          'codex',
          '--guard-scope',
          'managed',
        ],
        env,
        managed
      )
    ).toBe(1)
    expect(managed.lines.join('\n')).toContain('requirements.toml')

    const skipped = collector()
    expect(
      await runCli(
        ['projects', 'init', '--repo', repo, '--harness', 'opencode'],
        env,
        skipped
      )
    ).toBe(0)
    const guardLine = skipped.lines.find((line) =>
      line.includes('"installs"')
    ) as string
    expect(JSON.parse(guardLine)).toEqual({ ok: true, installs: [] })
  })

  it('certifies a harness with the fake-harness matrix', async () => {
    const env = await emptyEnv()
    const repo = await fixtureRepo()
    const out = collector()
    const code = await runCli(
      ['certify', 'codex', '--repo', repo, '--harness-version', '0.124.0'],
      env,
      out
    )
    expect(code).toBe(0)
    const text = out.lines.join('\n')
    expect(text).toContain('simulator runtime: L2')
    expect(text).toContain('admission ceiling: L1')
    const report = JSON.parse(out.lines[out.lines.length - 1] as string)
    expect(report.harness).toBe('codex')
    expect(report.harnessVersion).toBe('0.124.0')
    expect(
      report.results.filter((result: { pass: boolean }) => !result.pass)
    ).toEqual([])

    const bad = collector()
    expect(await runCli(['certify', 'nope'], env, bad)).toBe(2)
    expect(bad.lines.join('\n')).toContain('Usage: 876 certify')

    const unguarded = collector()
    expect(await runCli(['certify', 'opencode'], env, unguarded)).toBe(2)
    expect(unguarded.lines.join('\n')).toContain('catalog-only L0 until proven')

    const longtail = collector()
    expect(await runCli(['certify', 'windsurf'], env, longtail)).toBe(2)
    expect(longtail.lines.join('\n')).toContain('catalog-only L0 until proven')

    const hookless = collector()
    expect(await runCli(['certify', 'aider'], env, hookless)).toBe(2)
    expect(hookless.lines.join('\n')).toContain('no hook interface')
  })

  it('saves certify records to the registry and lists them', async () => {
    const env = await emptyEnv()
    const repo = await fixtureRepo()
    const empty = collector()
    expect(await runCli(['registry'], env, empty)).toBe(0)
    expect(empty.lines.join('\n')).toContain('(empty:')

    const saved = collector()
    expect(
      await runCli(['certify', 'cursor', '--repo', repo, '--save'], env, saved)
    ).toBe(0)
    expect(saved.lines.join('\n')).toContain(
      'saved cursor simulator-passed record'
    )

    const listed = collector()
    expect(await runCli(['registry', 'list'], env, listed)).toBe(0)
    expect(listed.lines.join('\n')).toContain('cursor: simulator-passed L1')
  })

  it('certifies all harnesses and renders the support matrix', async () => {
    const env = await emptyEnv()
    const repo = await fixtureRepo()
    const all = collector()
    expect(
      await runCli(['certify', '--all', '--repo', repo, '--save'], env, all)
    ).toBe(0)
    const summary = all.lines.join('\n')
    for (const harness of [
      'claude-code',
      'codex',
      'muse-code',
      'gemini-cli',
      'cursor',
      'copilot-cli',
    ])
      expect(summary).toContain(harness)

    const text = collector()
    expect(await runCli(['matrix'], env, text)).toBe(0)
    expect(text.lines.join('\n')).toContain('Fail-closed')

    const json = collector()
    expect(await runCli(['matrix', '--json'], env, json)).toBe(0)
    const rows = JSON.parse(json.lines.join('\n')) as { harness: string }[]
    expect(rows).toHaveLength(15)

    const markdown = collector()
    expect(await runCli(['matrix', '--markdown'], env, markdown)).toBe(0)
    expect(markdown.lines.join('\n')).toContain('| Harness |')
  })

  it('provenance check skips unenrolled repos and requires config', async () => {
    const { execFileSync } = await import('node:child_process')
    const env = await emptyEnv()
    const repo = await fixtureRepo()
    execFileSync('git', ['init', '-q'], { cwd: repo })
    const savedOrg = process.env['PROJECTS_ORGANIZATION_ID']
    const savedKey = process.env['PROJECTS_INTERNAL_KEY']
    const savedSecret = process.env['API_876_SECRET_KEY']
    const savedApi = process.env['PROJECTS_API_URL']
    process.env['PROJECTS_ORGANIZATION_ID'] = 'org_1'
    process.env['PROJECTS_INTERNAL_KEY'] = 'secret'
    process.env['PROJECTS_API_URL'] = 'http://127.0.0.1:9'
    try {
      const out = collector()
      expect(
        await runCli(['provenance', 'check', '--repo', repo], env, out)
      ).toBe(0)
      expect(out.lines.join('\n')).toContain('disabled')
    } finally {
      if (savedOrg === undefined) delete process.env['PROJECTS_ORGANIZATION_ID']
      else process.env['PROJECTS_ORGANIZATION_ID'] = savedOrg
      if (savedKey === undefined) delete process.env['PROJECTS_INTERNAL_KEY']
      else process.env['PROJECTS_INTERNAL_KEY'] = savedKey
      if (savedApi === undefined) delete process.env['PROJECTS_API_URL']
      else process.env['PROJECTS_API_URL'] = savedApi
    }
    const { mkdir, writeFile } = await import('node:fs/promises')
    await mkdir(join(repo, '.876'), { recursive: true })
    await writeFile(
      join(repo, '.876', 'provenance.json'),
      JSON.stringify({ enabled: true, projectId: 'prj_1' })
    )
    delete process.env['PROJECTS_ORGANIZATION_ID']
    delete process.env['API_876_SECRET_KEY']
    delete process.env['PROJECTS_INTERNAL_KEY']
    const missing = collector()
    const missingCode = await runCli(
      ['provenance', 'check', '--repo', repo],
      env,
      missing
    )
    expect(missingCode).toBe(2)
    expect(missing.lines.join('\n')).toContain('PROJECTS_ORGANIZATION_ID')
    if (savedOrg !== undefined)
      process.env['PROJECTS_ORGANIZATION_ID'] = savedOrg
    if (savedKey !== undefined) process.env['PROJECTS_INTERNAL_KEY'] = savedKey
    if (savedSecret !== undefined)
      process.env['API_876_SECRET_KEY'] = savedSecret
  })

  it('init installs git hooks and doctor reports them', async () => {
    const { access } = await import('node:fs/promises')
    const env = await emptyEnv()
    const repo = await fixtureRepo()
    const out = collector()
    expect(
      await runCli(
        [
          'projects',
          'init',
          '--repo',
          repo,
          '--guard-harness',
          'codex',
          '--guard-scope',
          'project',
        ],
        env,
        out
      )
    ).toBe(0)
    await access(join(repo, '.git', 'hooks', 'prepare-commit-msg'))
    await access(join(repo, '.git', 'hooks', 'pre-push'))
    const doctorOut = collector()
    expect(
      await runCli(['projects', 'doctor', '--repo', repo], env, doctorOut)
    ).toBe(0)
    const doctor = JSON.parse(doctorOut.lines.join('\n'))
    expect(doctor.gitHooks['prepare-commit-msg']).toMatchObject({
      state: 'current',
    })
  })

  it('dry-run inspects without writing', async () => {
    const { access } = await import('node:fs/promises')
    const env = await emptyEnv()
    const repo = await fixtureRepo()
    const out = collector()
    expect(
      await runCli(
        [
          'projects',
          'init',
          '--repo',
          repo,
          '--guard-harness',
          'codex',
          '--dry-run',
        ],
        env,
        out
      )
    ).toBe(0)
    await expect(
      access(join(env.homeDir, '.codex', 'hooks.json'))
    ).rejects.toThrow()
    const guardLine = out.lines.find((line) =>
      line.includes('"installs"')
    ) as string
    expect(JSON.parse(guardLine).installs[0]).toMatchObject({
      harness: 'codex',
      dryRun: true,
      state: 'missing',
    })
  })
})
