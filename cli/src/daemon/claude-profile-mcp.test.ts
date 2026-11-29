import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { HostEnvironment } from '../env.js'
import { checkProfileMcpTools } from './preflight.js'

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

describe('checkProfileMcpTools for Claude profiles', () => {
  it('warns when the pinned config directory registers no 876 server', async () => {
    const dir = join(home, 'pinned')
    await mkdir(dir)
    await writeFile(join(dir, '.claude.json'), JSON.stringify({ mcpServers: {} }))
    const result = await checkProfileMcpTools(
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
        await checkProfileMcpTools(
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
        await checkProfileMcpTools(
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
        await checkProfileMcpTools(
          { harness: 'claude', env: { CLAUDE_CONFIG_DIR: join(home, 'none') } },
          cwd,
          host()
        )
      ).warning
    ).toBeNull()
  })
})
