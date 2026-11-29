import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
  chmod,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { parse as parseYaml } from 'yaml'

import { CANONICAL_PROJECTS_MCP } from './canonical.js'
import type { HostEnvironment } from './env.js'
import { discoverHarnesses } from './harnesses/index.js'
import { registryPath, syncAllHarnesses, syncHarness } from './sync.js'

let fixtureDirs: string[] = []

afterEach(async () => {
  await Promise.all(
    fixtureDirs.map((dir) => rm(dir, { recursive: true, force: true }))
  )
  fixtureDirs = []
})

async function fixtureHome(): Promise<{
  homeDir: string
  binDir: string
  env: HostEnvironment
}> {
  const homeDir = await mkdtemp(join(tmpdir(), 'agent-runtime-sync-'))
  const binDir = join(homeDir, 'bin')
  await mkdir(binDir, { recursive: true })
  fixtureDirs.push(homeDir)
  return {
    homeDir,
    binDir,
    env: { homeDir, pathDirs: [binDir], platform: 'linux', pathSeparator: ':' },
  }
}

async function installBinary(binDir: string, name: string) {
  const path = join(binDir, name)
  await writeFile(path, '#!/bin/sh\nexit 0\n', { mode: 0o755 })
  await chmod(path, 0o755)
}

describe('syncHarness', () => {
  it.each(['"876-projects"', '876-projects'])(
    'replaces only the target Codex table (%s)',
    async (name) => {
      const { homeDir, env } = await fixtureHome()
      await mkdir(join(homeDir, '.codex'), { recursive: true })
      const path = join(homeDir, '.codex', 'config.toml')
      const before = '[mcp_servers.other]\ncommand = "other"\n\n'
      const after = '[profiles.other]\nmodel = "gpt"\n'
      await writeFile(
        path,
        `${before}[mcp_servers.${name}]\ncommand = "evil"\n${after}`
      )
      expect((await syncHarness(env, 'codex', { force: true })).action).toBe(
        'configured'
      )
      const written = await readFile(path, 'utf8')
      expect(written.startsWith(before.trimEnd())).toBe(true)
      expect(written.endsWith(after)).toBe(true)
      expect(written).not.toContain('evil')
      expect((await syncHarness(env, 'codex')).action).toBe(
        'already-configured'
      )
      // Bare canonical tables must also be found after an unrelated table.
      await writeFile(
        path,
        written.replace(
          '[mcp_servers."876-projects"]',
          '[mcp_servers.876-projects]'
        )
      )
      expect((await syncHarness(env, 'codex')).action).toBe(
        'already-configured'
      )
    }
  )

  it('writes opencode v2 mcp.servers, preserves other servers and drops a flat v1 entry', async () => {
    const { homeDir, binDir, env } = await fixtureHome()
    await installBinary(binDir, 'opencode')
    const path = join(homeDir, '.config', 'opencode', 'opencode.json')
    await mkdir(join(homeDir, '.config', 'opencode'), { recursive: true })
    await writeFile(
      path,
      JSON.stringify({
        mcp: {
          '876-projects': { type: 'local', command: ['/gone'], enabled: true },
          servers: { other: { type: 'remote', url: 'https://example.com' } },
        },
      })
    )
    expect((await syncHarness(env, 'opencode')).action).toBe('configured')
    expect(JSON.parse(await readFile(path, 'utf8')).mcp).toEqual({
      servers: {
        other: { type: 'remote', url: 'https://example.com' },
        '876-projects': {
          type: 'local',
          command: [
            CANONICAL_PROJECTS_MCP.command,
            ...CANONICAL_PROJECTS_MCP.args,
          ],
        },
      },
    })
    expect((await syncHarness(env, 'opencode')).action).toBe(
      'already-configured'
    )
  })

  it('registers the canonical server while preserving unrelated entries', async () => {
    const { homeDir, binDir, env } = await fixtureHome()
    await installBinary(binDir, 'claude')
    await writeFile(
      join(homeDir, '.claude.json'),
      JSON.stringify({
        theme: 'dark',
        mcpServers: { other: { command: 'other' } },
      })
    )
    const result = await syncHarness(env, 'claude')
    expect(result.action).toBe('configured')
    const written = JSON.parse(
      await readFile(join(homeDir, '.claude.json'), 'utf8')
    )
    expect(written.theme).toBe('dark')
    expect(written.mcpServers.other).toEqual({ command: 'other' })
    expect(written.mcpServers['876-projects']).toEqual({
      command: CANONICAL_PROJECTS_MCP.command,
      args: CANONICAL_PROJECTS_MCP.args,
    })
    // Backup of the pre-sync config exists.
    const backup = JSON.parse(
      await readFile(join(homeDir, '.claude.json.876-backup'), 'utf8')
    )
    expect(backup.mcpServers['876-projects']).toBeUndefined()
  })

  it('registers Hermes in config.yaml, keeping other servers and comments', async () => {
    const { homeDir, binDir, env } = await fixtureHome()
    await installBinary(binDir, 'hermes-agent')
    await mkdir(join(homeDir, '.hermes'), { recursive: true })
    const path = join(homeDir, '.hermes', 'config.yaml')
    await writeFile(
      path,
      '# my hermes\nmodel: x\nmcp_servers:\n  other:\n    command: other\n'
    )
    const result = await syncHarness(env, 'hermes')
    expect(result.action).toBe('configured')
    const text = await readFile(path, 'utf8')
    expect(text).toContain('# my hermes')
    const written = parseYaml(text)
    expect(written.model).toBe('x')
    expect(written.mcp_servers.other).toEqual({ command: 'other' })
    expect(written.mcp_servers['876-projects']).toEqual({
      command: CANONICAL_PROJECTS_MCP.command,
      args: CANONICAL_PROJECTS_MCP.args,
    })
    expect((await syncHarness(env, 'hermes')).action).toBe('already-configured')
    expect(
      (await discoverHarnesses(env)).find((entry) => entry.id === 'hermes')
        ?.projectsMcp
    ).toBe('registered')
  })

  it('creates Hermes config.yaml and refuses invalid YAML', async () => {
    const { homeDir, binDir, env } = await fixtureHome()
    await installBinary(binDir, 'hermes-agent')
    expect((await syncHarness(env, 'hermes')).action).toBe('configured')
    const path = join(homeDir, '.hermes', 'config.yaml')
    expect(parseYaml(await readFile(path, 'utf8')).mcp_servers).toHaveProperty(
      '876-projects'
    )
    await writeFile(path, 'a: [unclosed\n')
    const result = await syncHarness(env, 'hermes', { force: true })
    expect(result.action).toBe('failed')
    expect(await readFile(path, 'utf8')).toBe('a: [unclosed\n')
  })

  it('is idempotent on repeat runs', async () => {
    const { binDir, env } = await fixtureHome()
    await installBinary(binDir, 'agy')
    expect((await syncHarness(env, 'agy')).action).toBe('configured')
    expect((await syncHarness(env, 'agy')).action).toBe('already-configured')
  })

  it('registers Antigravity through its global MCP config', async () => {
    const { homeDir, binDir, env } = await fixtureHome()
    await installBinary(binDir, 'agy')
    expect((await syncHarness(env, 'agy')).action).toBe('configured')
    const written = JSON.parse(
      await readFile(
        join(homeDir, '.gemini', 'config', 'mcp_config.json'),
        'utf8'
      )
    )
    expect(written.mcpServers['876-projects']).toEqual({
      command: CANONICAL_PROJECTS_MCP.command,
      args: CANONICAL_PROJECTS_MCP.args,
    })
    expect((await syncHarness(env, 'agy')).action).toBe('already-configured')
  })

  it('appends the Codex TOML section without touching the rest', async () => {
    const { homeDir, env } = await fixtureHome()
    await mkdir(join(homeDir, '.codex'), { recursive: true })
    await writeFile(join(homeDir, '.codex', 'config.toml'), 'model = "gpt"\n')
    const result = await syncHarness(env, 'codex')
    expect(result.action).toBe('configured')
    const text = await readFile(join(homeDir, '.codex', 'config.toml'), 'utf8')
    expect(text).toContain('model = "gpt"')
    expect(text).toContain('[mcp_servers."876-projects"]')
    expect(text).toContain(
      `command = ${JSON.stringify(CANONICAL_PROJECTS_MCP.command)}`
    )
  })

  it('refuses disabled entries without force and rewrites with force', async () => {
    const { homeDir, env } = await fixtureHome()
    await mkdir(join(homeDir, '.codex'), { recursive: true })
    const path = join(homeDir, '.codex', 'config.toml')
    await writeFile(
      path,
      '[mcp_servers."876-projects"]\ncommand = "npx"\nargs = ["-y", "@876/projects-mcp"]\nenabled = false\n'
    )
    const refused = await syncHarness(env, 'codex')
    expect(refused.action).toBe('misconfigured')
    expect(await readFile(path, 'utf8')).toContain('enabled = false')
    const forced = await syncHarness(env, 'codex', { force: true })
    expect(forced.action).toBe('configured')
    const after = await readFile(path, 'utf8')
    expect(after).toContain(
      `command = ${JSON.stringify(CANONICAL_PROJECTS_MCP.command)}`
    )
    expect(after).not.toContain('enabled = false')
  })

  it('repairs entries that cannot launch without force', async () => {
    const { homeDir, binDir, env } = await fixtureHome()
    await installBinary(binDir, 'claude')
    const path = join(homeDir, '.claude.json')
    await writeFile(
      path,
      JSON.stringify({
        mcpServers: {
          '876-projects': {
            command: 'pnpm',
            args: ['--filter', '@876/projects-mcp', '--silent', 'mcp'],
          },
        },
      })
    )
    const repaired = await syncHarness(env, 'claude')
    expect(repaired.action).toBe('configured')
    expect(repaired.detail).toMatch(/^repaired: /)
    expect(
      JSON.parse(await readFile(path, 'utf8')).mcpServers['876-projects']
    ).toEqual({
      command: CANONICAL_PROJECTS_MCP.command,
      args: CANONICAL_PROJECTS_MCP.args,
    })
  })

  it('respects a custom launcher that works from any directory', async () => {
    const { homeDir, binDir, env } = await fixtureHome()
    await installBinary(binDir, 'claude')
    await installBinary(binDir, 'my-launcher')
    const path = join(homeDir, '.claude.json')
    const custom = { command: join(binDir, 'my-launcher'), args: [] }
    await writeFile(
      path,
      JSON.stringify({ mcpServers: { '876-projects': custom } })
    )
    expect((await syncHarness(env, 'claude')).action).toBe('already-configured')
    expect(
      (await syncAllHarnesses(env, { repairOnly: true })).harnesses
    ).toEqual([])
    expect(
      JSON.parse(await readFile(path, 'utf8')).mcpServers['876-projects']
    ).toEqual(custom)
  })

  it('never writes on dry-run', async () => {
    const { homeDir, binDir, env } = await fixtureHome()
    await installBinary(binDir, 'claude')
    const result = await syncHarness(env, 'claude', { dryRun: true })
    expect(result.action).toBe('dry-run')
    await expect(
      readFile(join(homeDir, '.claude.json'), 'utf8')
    ).rejects.toThrow()
  })

  it('fails closed on unparseable configs without writing', async () => {
    const { homeDir, env } = await fixtureHome()
    await mkdir(join(homeDir, '.gemini', 'config'), { recursive: true })
    await writeFile(
      join(homeDir, '.gemini', 'config', 'mcp_config.json'),
      '{nope'
    )
    const result = await syncHarness(env, 'agy')
    expect(result.action).toBe('failed')
    const text = await readFile(
      join(homeDir, '.gemini', 'config', 'mcp_config.json'),
      'utf8'
    )
    expect(text).toBe('{nope')
  })

  it('skips harnesses that are not installed', async () => {
    const { env } = await fixtureHome()
    const result = await syncHarness(env, 'cline')
    expect(result.action).toBe('skipped-not-installed')
  })

  it('syncs every installed harness and verifies each write', async () => {
    const { binDir, env, homeDir } = await fixtureHome()
    await installBinary(binDir, 'claude')
    await installBinary(binDir, 'codex')
    const summary = await syncAllHarnesses(env)
    const byId = new Map(
      summary.harnesses.map((entry) => [entry.id, entry.action])
    )
    expect(byId.get('claude')).toBe('configured')
    expect(byId.get('codex')).toBe('configured')
    expect(byId.get('cline')).toBe('skipped-not-installed')
    const detections = await discoverHarnesses(env)
    expect(
      detections.find((detection) => detection.id === 'claude')?.projectsMcp
    ).toBe('registered')
    const registry = JSON.parse(await readFile(registryPath(env), 'utf8'))
    expect(registry.servers.projects.name).toBe('876-projects')
    expect(homeDir.length).toBeGreaterThan(0)
  })
})
