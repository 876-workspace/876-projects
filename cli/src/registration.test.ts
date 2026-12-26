import { mkdirSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

import { resolveMcpLaunch, CANONICAL_PROJECTS_MCP } from './canonical.js'
import {
  canonicalEntry,
  entryLaunchProblem,
  registrationStatus,
} from './registration.js'

const WORKSPACE_SCRIPT = {
  command: 'pnpm',
  args: ['--filter', '@876/projects-mcp', '--silent', 'mcp'],
}

function codexConfig(command: string, args: string[]): string {
  const q = (value: string) => JSON.stringify(value)
  return `[mcp_servers.876-projects]\ncommand = ${q(command)}\nargs = [${args.map(q).join(', ')}]\n`
}

describe('registrationStatus', () => {
  it.each(['claude', 'cline', 'agy'] as const)(
    'checks the actual enabled server entry for %s',
    (harness) => {
      const entry = canonicalEntry(false)
      const config = (value: unknown) =>
        JSON.stringify({ mcpServers: { '876-projects': value } })
      expect(registrationStatus(config(entry), harness)).toBe('registered')
      expect(
        registrationStatus(config({ ...entry, disabled: true }), harness)
      ).toBe('missing')
      expect(
        registrationStatus(
          config({ command: 'untrusted-not-on-path', args: [] }),
          harness
        )
      ).toBe('broken')
      expect(registrationStatus(config(WORKSPACE_SCRIPT), harness)).toBe(
        'broken'
      )
      expect(
        registrationStatus(
          JSON.stringify({ description: '876-projects' }),
          harness
        )
      ).toBe('missing')
      expect(registrationStatus('{broken', harness)).toBe('unreadable')
    }
  )

  it('requires the opencode v2 mcp.servers command array', () => {
    const config = (value: unknown) =>
      `// comment\n${JSON.stringify({ mcp: { servers: { '876-projects': value } } })}`
    expect(registrationStatus(config(canonicalEntry(true)), 'opencode')).toBe(
      'registered'
    )
    expect(registrationStatus(config(canonicalEntry(false)), 'opencode')).toBe(
      'broken'
    )
    expect(
      registrationStatus(
        config({ ...canonicalEntry(true), disabled: true }),
        'opencode'
      )
    ).toBe('missing')
    expect(registrationStatus('// 876-projects\n{broken', 'opencode')).toBe(
      'unreadable'
    )
  })

  it('parses Codex tables and rejects disabled, broken, commented and malformed entries', () => {
    const config = codexConfig(
      CANONICAL_PROJECTS_MCP.command,
      CANONICAL_PROJECTS_MCP.args
    )
    expect(registrationStatus(config, 'codex')).toBe('registered')
    expect(registrationStatus(`${config}enabled = false\n`, 'codex')).toBe(
      'missing'
    )
    expect(
      registrationStatus(
        codexConfig(WORKSPACE_SCRIPT.command, WORKSPACE_SCRIPT.args),
        'codex'
      )
    ).toBe('broken')
    expect(registrationStatus('# 876-projects\n', 'codex')).toBe('missing')
    expect(registrationStatus(`${config}invalid = [`, 'codex')).toBe(
      'unreadable'
    )
  })
})

describe('entryLaunchProblem', () => {
  it('accepts launches that work from any directory', () => {
    expect(entryLaunchProblem(canonicalEntry(false), false)).toBeNull()
    expect(entryLaunchProblem(canonicalEntry(true), true)).toBeNull()
    expect(
      entryLaunchProblem(
        { command: 'npx', args: ['-y', '@876/projects-mcp'] },
        false
      )
    ).toBeNull()
    expect(
      entryLaunchProblem({ command: process.execPath, args: [] }, false)
    ).toBeNull()
  })

  it('names why a launch cannot start', () => {
    expect(entryLaunchProblem(WORKSPACE_SCRIPT, false)).toMatch(
      /only works inside the 876 Projects checkout/
    )
    expect(
      entryLaunchProblem({ command: '/nonexistent/876-projects-mcp' }, false)
    ).toMatch(/does not exist/)
    expect(
      entryLaunchProblem(
        { command: process.execPath, args: ['/nonexistent/dist/index.js'] },
        false
      )
    ).toMatch(/does not exist/)
    expect(
      entryLaunchProblem({ command: 'node', args: ['dist/index.js'] }, false)
    ).toMatch(/does not exist/)
  })
})

it('reports missing and outdated MCP wrapper targets and avoids syncing them', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mcp-wrapper-'))
  try {
    const command = join(dir, '876-projects-mcp')
    writeFileSync(
      command,
      `#!/bin/sh
recorded='${dir}/old'
repo="\${PROJECTS_REPO_DIR:-$recorded}"
cd "$repo/mcp"
exec node dist/index.js
`,
      { mode: 0o755 }
    )
    expect(entryLaunchProblem({ command }, false)).toContain(
      join(dir, 'old/mcp/dist/index.js')
    )
    const old = join(dir, 'old/mcp/dist')
    mkdirSync(old, { recursive: true })
    writeFileSync(join(old, 'index.js'), '')
    expect(entryLaunchProblem({ command }, false)).toContain(
      join(old, 'index.js')
    )
    expect(resolveMcpLaunch({ PATH: dir }).command).not.toBe(command)
  } finally {
    rmSync(dir, { recursive: true })
  }
})
