import { describe, expect, it } from 'vitest'

import { canonicalEntry, registrationStatus } from './registration.js'

describe('registrationStatus', () => {
  it.each(['claude', 'gemini', 'cline', 'agy'] as const)(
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
        registrationStatus(config({ ...entry, command: 'untrusted' }), harness)
      ).toBe('missing')
      expect(
        registrationStatus(
          JSON.stringify({ description: '876-projects' }),
          harness
        )
      ).toBe('missing')
      expect(registrationStatus('{broken', harness)).toBe('unreadable')
    }
  )

  it('requires the native enabled OpenCode command array', () => {
    const config = (value: unknown) =>
      `// comment\n${JSON.stringify({ mcp: { '876-projects': value } })}`
    expect(registrationStatus(config(canonicalEntry(true)), 'opencode')).toBe(
      'registered'
    )
    expect(registrationStatus(config(canonicalEntry(false)), 'opencode')).toBe(
      'missing'
    )
    expect(
      registrationStatus(
        config({ ...canonicalEntry(true), enabled: false }),
        'opencode'
      )
    ).toBe('missing')
    expect(registrationStatus('// 876-projects\n{broken', 'opencode')).toBe(
      'unreadable'
    )
  })

  it('parses Codex tables and rejects disabled, incomplete, commented and malformed entries', () => {
    const config =
      '[mcp_servers.876-projects]\ncommand = "pnpm"\nargs = ["--filter", "@876/projects-mcp", "--silent", "mcp"]\n'
    expect(registrationStatus(config, 'codex')).toBe('registered')
    expect(registrationStatus(`${config}enabled = false\n`, 'codex')).toBe(
      'missing'
    )
    expect(
      registrationStatus(config.replace('"--silent", ', ''), 'codex')
    ).toBe('missing')
    expect(registrationStatus('# 876-projects\n', 'codex')).toBe('missing')
    expect(registrationStatus(`${config}invalid = [`, 'codex')).toBe(
      'unreadable'
    )
  })
})
