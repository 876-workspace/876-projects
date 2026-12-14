import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { applyHooks, applyMcpEntry } from '../integration/setup.js'
import { withHarnessIntegrationInventory } from './harness-integration-inventory.js'

it('reports setup markers without launching a tool or including settings data', async () => {
  const home = await mkdtemp(join(tmpdir(), 'inventory-config-test-'))
  try {
    const claude = {
      harnessKey: 'claude-code',
      binary: 'claude',
      path: '/fixture/claude',
      version: '1.0.0',
    }
    const codex = {
      harnessKey: 'codex-cli',
      binary: 'codex',
      path: '/fixture/codex',
      version: null,
    }
    const config = join(home, '.claude.json')
    await mkdir(join(home, '.claude'))
    await writeFile(
      config,
      applyMcpEntry('claude-code', '{"secret":"must-not-leave"}', {
        command: '/fixture/876-projects-mcp',
        args: [],
      })
    )
    await writeFile(
      join(home, '.claude/settings.json'),
      applyHooks('claude-code', null, ['eight76'])
    )
    const rows = await withHarnessIntegrationInventory(home, [claude, codex])
    expect(rows[0]).toEqual({
      ...claude,
      mcpState: 'configured',
      hooksState: 'configured',
      checkResult: 'version-detected',
    })
    expect(rows[1]).toMatchObject({
      checkResult: 'version-unavailable',
      mcpState: 'not-configured',
    })
    expect(JSON.stringify(rows)).not.toContain('must-not-leave')

    await writeFile(config, '{broken json')
    expect(
      (await withHarnessIntegrationInventory(home, [claude]))[0]?.mcpState
    ).toBe('unknown')
    await rm(config)
    await symlink('/fixture/secret', config)
    expect(
      (await withHarnessIntegrationInventory(home, [claude]))[0]?.mcpState
    ).toBe('unknown')
  } finally {
    await rm(home, { recursive: true })
  }
})
