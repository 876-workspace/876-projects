import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { HostEnvironment } from '../env.js'
import { checkInstallMcpTools } from './preflight.js'

let home: string
let cwd: string
beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), '876-claude-mcp-home-'))
  cwd = await mkdtemp(join(tmpdir(), '876-claude-mcp-cwd-'))
})
afterEach(async () => {
  await rm(home, { recursive: true, force: true })
  await rm(cwd, { recursive: true, force: true })
})
const host = () => ({ homeDir: home }) as HostEnvironment

describe('checkInstallMcpTools for Claude profiles', () => {
  it('warns when the pinned config directory registers no 876 server', async () => {
    const dir = join(home, 'pinned')
    await mkdir(dir)
    await writeFile(join(dir, '.claude.json'), JSON.stringify({ mcpServers: {} }))
    const result = await checkInstallMcpTools(
      { harness: 'claude', env: { CLAUDE_CONFIG_DIR: dir } },
      cwd,
      host()
    )
    expect(result.status).toBe('missing')
    expect(result.warning).toContain('no 876 MCP server')
    expect(result.warning).toContain(dir)
  })

  it('stays quiet when the config or the project registers it', async () => {
    const dir = join(home, 'pinned')
    await mkdir(dir)
    await writeFile(
      join(dir, '.claude.json'),
      JSON.stringify({
        mcpServers: { '876-projects': { command: process.execPath } },
      })
    )
    expect(
      (
        await checkInstallMcpTools(
          { harness: 'claude', env: { CLAUDE_CONFIG_DIR: dir } },
          cwd,
          host()
        )
      ).warning
    ).toBeNull()
    const other = join(home, 'other')
    await mkdir(other)
    await writeFile(join(other, '.claude.json'), '{}')
    await writeFile(
      join(cwd, '.mcp.json'),
      JSON.stringify({
        mcpServers: { '876-projects': { command: process.execPath } },
      })
    )
    expect(
      (
        await checkInstallMcpTools(
          { harness: 'claude', env: { CLAUDE_CONFIG_DIR: other } },
          cwd,
          host()
        )
      ).warning
    ).toBeNull()
  })

  it('says nothing when no config file exists to judge', async () => {
    expect(
      (
        await checkInstallMcpTools(
          { harness: 'claude', env: { CLAUDE_CONFIG_DIR: join(home, 'none') } },
          cwd,
          host()
        )
      ).warning
    ).toBeNull()
  })
})

describe('ensureInstallMcpTools', () => {
  it('registers the 876 server in the install config directory and reports where', async () => {
    const { ensureInstallMcpTools } = await import('./preflight.js')
    const dir = join(home, 'claude4')
    await mkdir(dir)
    await writeFile(join(dir, '.claude.json'), JSON.stringify({ mcpServers: {} }))
    const writes: string[] = []
    const result = await ensureInstallMcpTools(
      { harness: 'claude', env: { CLAUDE_CONFIG_DIR: dir } },
      cwd,
      host(),
      async (_harness, path) => {
        writes.push(path)
        await writeFile(
          path,
          JSON.stringify({
            mcpServers: { '876-projects': { command: process.execPath } },
          })
        )
        return { action: 'configured' }
      }
    )
    expect(writes).toEqual([join(dir, '.claude.json')])
    expect(result.status).toBe('registered')
    expect(result.registeredAt).toBe(join(dir, '.claude.json'))
    expect(result.warning).toBeNull()
  })

  it('keeps the warning and adds why when registering fails', async () => {
    const { ensureInstallMcpTools } = await import('./preflight.js')
    const dir = join(home, 'claude5')
    await mkdir(dir)
    await writeFile(join(dir, '.claude.json'), JSON.stringify({ mcpServers: {} }))
    const result = await ensureInstallMcpTools(
      { harness: 'claude', env: { CLAUDE_CONFIG_DIR: dir } },
      cwd,
      host(),
      async () => ({ action: 'failed', detail: 'read-only file system' })
    )
    expect(result.status).toBe('missing')
    expect(result.warning).toContain('no 876 MCP server')
    expect(result.warning).toContain('read-only file system')
  })

  it('leaves an install that already registers the server alone', async () => {
    const { ensureInstallMcpTools } = await import('./preflight.js')
    const dir = join(home, 'claude6')
    await mkdir(dir)
    await writeFile(
      join(dir, '.claude.json'),
      JSON.stringify({ mcpServers: { '876-projects': { command: process.execPath } } })
    )
    let called = false
    const result = await ensureInstallMcpTools(
      { harness: 'claude', env: { CLAUDE_CONFIG_DIR: dir } },
      cwd,
      host(),
      async () => {
        called = true
        return { action: 'configured' }
      }
    )
    expect(called).toBe(false)
    expect(result.registeredAt).toBeUndefined()
  })
})

describe('registerMcpAt', () => {
  it("writes the canonical 876 server into a Claude install's own config file", async () => {
    const { registerMcpAt } = await import('../sync.js')
    const dir = join(home, 'claude7')
    await mkdir(dir)
    const file = join(dir, '.claude.json')
    await writeFile(file, JSON.stringify({ theme: 'dark', mcpServers: {} }))
    const outcome = await registerMcpAt('claude', file)
    expect(outcome.action).toBe('configured')
    const written = JSON.parse(
      await (await import('node:fs/promises')).readFile(file, 'utf8')
    ) as { theme: string; mcpServers: Record<string, unknown> }
    expect(written.theme).toBe('dark')
    expect(Object.keys(written.mcpServers)).toContain('876-projects')
  })
})

describe('ensureMappedInstallMcp', () => {
  it('registers the 876 server when a Claude install is mapped with its config directory', async () => {
    const { ensureMappedInstallMcp } = await import('./accounts-command.js')
    const dir = join(home, '.claude-account4')
    await mkdir(dir)
    await writeFile(join(dir, '.claude.json'), '{}')
    const result = await ensureMappedInstallMcp(host(), 'claude', dir)
    expect(result?.note).toContain(join(dir, '.claude.json'))
    expect(['registered-now', 'broken']).toContain(result?.status)
  })

  it('does nothing without a config directory or for harnesses it cannot place', async () => {
    const { ensureMappedInstallMcp } = await import('./accounts-command.js')
    expect(await ensureMappedInstallMcp(host(), 'claude', null)).toBeNull()
    expect(await ensureMappedInstallMcp(host(), 'agy', join(home, 'x'))).toBeNull()
  })
})
