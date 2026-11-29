import { mkdir, mkdtemp, rm, writeFile, chmod } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

import { discoverHarnesses } from './harnesses/index.js'
import type { HostEnvironment } from './env.js'
import { canonicalEntry } from './registration.js'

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
  const homeDir = await mkdtemp(join(tmpdir(), 'agent-runtime-home-'))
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

describe('discoverHarnesses', () => {
  it('reports nothing installed on an empty fixture home', async () => {
    const { env } = await fixtureHome()
    const detections = await discoverHarnesses(env)
    expect(detections.map((detection) => detection.id)).toEqual([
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
    for (const detection of detections) {
      expect(detection.installed).toBe(false)
      expect(detection.projectsMcp).toBe('not-installed')
    }
  })

  it('detects Claude Code registration from its settings file', async () => {
    const { homeDir, binDir, env } = await fixtureHome()
    await installBinary(binDir, 'claude')
    await writeFile(
      join(homeDir, '.claude.json'),
      JSON.stringify({ mcpServers: { '876-projects': canonicalEntry(false) } })
    )
    const detections = await discoverHarnesses(env)
    const claude = detections.find((detection) => detection.id === 'claude')
    expect(claude?.installed).toBe(true)
    expect(claude?.projectsMcp).toBe('registered')
  })

  it('reports missing registration when the harness lacks the server', async () => {
    const { homeDir, binDir, env } = await fixtureHome()
    await installBinary(binDir, 'codex')
    await mkdir(join(homeDir, '.codex'), { recursive: true })
    await writeFile(join(homeDir, '.codex', 'config.toml'), '# empty\n')
    const detections = await discoverHarnesses(env)
    const codex = detections.find((detection) => detection.id === 'codex')
    expect(codex?.installed).toBe(true)
    expect(codex?.projectsMcp).toBe('missing')
  })

  it('detects Codex registration from config text', async () => {
    const { homeDir, env } = await fixtureHome()
    await mkdir(join(homeDir, '.codex'), { recursive: true })
    await writeFile(
      join(homeDir, '.codex', 'config.toml'),
      '[mcp_servers.876-projects]\ncommand = "npx"\nargs = ["-y", "@876/projects-mcp"]\n'
    )
    const detections = await discoverHarnesses(env)
    const codex = detections.find((detection) => detection.id === 'codex')
    expect(codex?.installed).toBe(true)
    expect(codex?.projectsMcp).toBe('registered')
  })

  it('detects Cline from its VS Code storage file', async () => {
    const { homeDir, env } = await fixtureHome()
    const dir = join(
      homeDir,
      '.config',
      'Code',
      'User',
      'globalStorage',
      'saoudrizwan.claude-dev',
      'settings'
    )
    await mkdir(dir, { recursive: true })
    await writeFile(
      join(dir, 'cline_mcp_settings.json'),
      JSON.stringify({ mcpServers: {} })
    )
    const detections = await discoverHarnesses(env)
    const cline = detections.find((detection) => detection.id === 'cline')
    expect(cline?.installed).toBe(true)
    expect(cline?.projectsMcp).toBe('missing')
  })

  it('reports unreadable configs instead of guessing', async () => {
    const { homeDir, env } = await fixtureHome()
    await mkdir(join(homeDir, '.gemini', 'config'), { recursive: true })
    await writeFile(
      join(homeDir, '.gemini', 'config', 'mcp_config.json'),
      '{not json'
    )
    const detections = await discoverHarnesses(env)
    const gemini = detections.find((detection) => detection.id === 'agy')
    expect(gemini?.installed).toBe(true)
    expect(gemini?.projectsMcp).toBe('unreadable')
  })

  it('detects Antigravity registration from its global MCP config', async () => {
    const { homeDir, binDir, env } = await fixtureHome()
    await installBinary(binDir, 'agy')
    await mkdir(join(homeDir, '.gemini', 'config'), { recursive: true })
    await writeFile(
      join(homeDir, '.gemini', 'config', 'mcp_config.json'),
      JSON.stringify({ mcpServers: { '876-projects': canonicalEntry(false) } })
    )
    const detections = await discoverHarnesses(env)
    const agy = detections.find((detection) => detection.id === 'agy')
    expect(agy?.installed).toBe(true)
    expect(agy?.projectsMcp).toBe('registered')
  })

  it('detects OpenCode v2 mcp.servers registration', async () => {
    const { homeDir, env } = await fixtureHome()
    await mkdir(join(homeDir, '.config', 'opencode'), { recursive: true })
    await writeFile(
      join(homeDir, '.config', 'opencode', 'opencode.json'),
      `// comment\n${JSON.stringify({
        mcp: { servers: { '876-projects': canonicalEntry(true) } },
      })}\n`
    )
    const detections = await discoverHarnesses(env)
    const opencode = detections.find((detection) => detection.id === 'opencode')
    expect(opencode?.installed).toBe(true)
    expect(opencode?.projectsMcp).toBe('registered')
  })
})
