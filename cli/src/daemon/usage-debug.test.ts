import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { writeInstalls } from './test-installs.js'
import { UsageLedger } from './usage-ledger.js'
import type { UsageStepDeps } from './usage-preflight.js'
import { commandUsage } from './usage-command.js'

describe('Grok usage diagnostics', () => {
  let home: string
  let deps: UsageStepDeps
  const out = { log: vi.fn() }

  beforeEach(async () => {
    vi.clearAllMocks()
    home = await mkdtemp(join(tmpdir(), '876-grok-usage-debug-'))
    deps = {
      host: {
        homeDir: home,
        pathDirs: [],
        platform: 'linux',
        pathSeparator: ':',
      },
      now: 1_000,
      ledger: new UsageLedger({ homeDir: home }),
      run: vi.fn(),
    }
  })

  afterEach(async () => {
    await rm(home, { recursive: true, force: true })
  })

  it('prints the weekly reading and withholds the protocol answer', async () => {
    await writeInstalls(deps.host, {
      profiles: {
        grok: {
          harness: 'grok',
          account: 'grok',
          configDir: join(home, '.grok'),
        },
      },
    })
    const run = vi.fn<typeof deps.run>(async () => ({
      exitCode: 0,
      stdout: [
        '{"jsonrpc":"2.0","id":1,"result":{"protocolVersion":1}}',
        '{"jsonrpc":"2.0","method":"_x.ai/mcp/servers_updated"}',
        '{"jsonrpc":"2.0","id":3,"result":{"principalType":"user","principalId":"principal-1","email":"person@example.com","firstName":"Firstname","lastName":"Lastname","profileImageUrl":"https://example.invalid/picture"}}',
        '{"jsonrpc":"2.0","id":2,"result":{"config":{"creditUsagePercent":20,"currentPeriod":{"type":"USAGE_PERIOD_TYPE_WEEKLY","end":"2026-12-31T17:34:23.407+00:00"}},"subscription_tier":"SuperGrok"}}',
      ].join('\n'),
      stderr: 'person@example.com',
      timedOut: false,
    }))

    expect(
      await commandUsage(
        deps.host,
        out,
        ['check', '--harness', 'grok', '--account', 'grok', '--verbose'],
        { usage: { ...deps, run }, now: 1_000 }
      )
    ).toBe(0)

    const text = out.log.mock.calls.map(([line]) => line).join('\n')
    expect(text).toContain('argv: ["grok","agent","--no-leader","stdio"]')
    expect(text).toContain('  [withheld]')
    expect(text).toContain(
      'result: read · grok/weekly 20% used, resets 2026-12-31T17:34:23.000Z'
    )
    expect(text).not.toContain('person@example.com')
    expect(text).not.toContain('Firstname')
    expect(text).not.toContain('Lastname')
    expect(text).not.toContain('PROJECTS_DELEGATION_TOKEN')
    expect(text).not.toMatch(/\btoken\b/i)
    expect(text).not.toContain('profileImageUrl')
    expect(text).not.toContain('example.invalid')
    expect(await deps.ledger.cached()).toEqual([])
  })
})
