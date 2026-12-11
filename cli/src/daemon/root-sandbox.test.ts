import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { HostEnvironment } from '../env.js'
import { runDoctor } from '../integration/doctor.js'
import { classifyExit } from './classify.js'
import { runPreflight } from './preflight.js'
import { writeAccountsConfig } from './accounts.js'
import type { InstallRoute } from './launch-target.js'
import { buildRecoveryReport } from './recovery-report.js'
import {
  headlessInstallEnv,
  rootSandboxFailure,
} from './root-sandbox.js'

const claude: InstallRoute = { harness: 'claude', model: 'sonnet' }
const probes = {
  probeVersion: async () => '2.0.0',
  probeMcp: async () => null,
  listModels: async () => ['sonnet'],
}

describe('root sandbox setting', () => {
  let dir: string
  let host: HostEnvironment
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'root-sandbox-'))
    host = { homeDir: dir, pathDirs: [], platform: 'linux', pathSeparator: ':' }
  })
  afterEach(() => rm(dir, { recursive: true, force: true }))

  it('sets IS_SANDBOX=1 for a root trusted Claude launch only with the setting', () => {
    expect(
      headlessInstallEnv({ ...claude, rootSandbox: true, env: { A: 'b' } }, true)
    ).toEqual({ A: 'b', IS_SANDBOX: '1' })
    expect(headlessInstallEnv({ ...claude, rootSandbox: true }, false)).toEqual({})
    expect(headlessInstallEnv(claude, true)).toEqual({})
    expect(
      headlessInstallEnv({ harness: 'codex', rootSandbox: true }, true)
    ).toEqual({})
  })

  it('fails fast naming the setting without it, and accepts the install env stopgap', () => {
    expect(rootSandboxFailure(claude, 'deep', true)).toContain('"rootSandbox": true')
    expect(rootSandboxFailure(claude, 'deep', false)).toBeNull()
    expect(rootSandboxFailure({ ...claude, rootSandbox: true }, 'deep', true)).toBeNull()
    expect(
      rootSandboxFailure({ ...claude, env: { IS_SANDBOX: '1' } }, 'deep', true)
    ).toBeNull()
  })

  it('preflight refuses a root trusted Claude route without the setting', async () => {
    const result = await runPreflight({
      route: claude,
      routeName: 'deep',
      cwd: dir,
      env: host,
      isRoot: true,
      skipMcp: true,
      probes,
    })
    expect(result.ok).toBe(false)
    expect(result.message).toContain('rootSandbox')
    const ok = await runPreflight({
      route: { ...claude, rootSandbox: true },
      routeName: 'deep',
      cwd: dir,
      env: host,
      isRoot: true,
      skipMcp: true,
      probes,
    })
    expect(ok.ok).toBe(true)
  })

  it('the doctor probe fails when the headless launch would be refused', async () => {
    const seen: boolean[] = []
    const run = (probeLaunch: () => Promise<string | null>) =>
      runPreflight({
        route: { ...claude, rootSandbox: true },
        routeName: 'deep',
        cwd: dir,
        env: host,
        isRoot: true,
        skipMcp: true,
        probeHeadlessLaunch: true,
        probes: {
          ...probes,
          probeLaunch: async (_p, _h, isRoot) => {
            seen.push(isRoot)
            return probeLaunch()
          },
        },
      })
    const bad = await run(async () => '--dangerously-skip-permissions cannot be used with root/sudo privileges')
    expect(bad.ok).toBe(false)
    expect(bad.message).toContain('cannot be used with root')
    expect((await run(async () => null)).ok).toBe(true)
    expect(seen).toEqual([true, true])
  })

  it('recovery report carries the stderr tail and redacted launch command', () => {
    const report = buildRecoveryReport({
      executionId: 'agex_1',
      classification: classifyExit({
        exitCode: 1,
        signal: null,
        exitKnown: true,
        connected: false,
        managed: true,
        outputTail: '',
        reportResult: null,
        maxRuntimeMs: null,
        cause: 'exit',
        detail: null,
      }),
      exit: { at: 1, code: 1, known: true, signal: null, cause: 'exit', detail: null },
      harness: 'claude',
      durationMs: 1000,
      lastActivity: null,
      changes: null,
      scope: { inScope: [], outsideScope: [], forbidden: [] },
      sharedTree: false,
      outputTail:
        '--dangerously-skip-permissions cannot be used with root/sudo privileges for security reasons',
      startupFailure: true,
      launchCommand: [
        'claude',
        '--dangerously-skip-permissions',
        '--append-system-prompt',
        'token=abcdef123456 do the work',
      ],
    })
    expect(report.title).toContain('Root launch refused (set rootSandbox)')
    expect(report.bodyMarkdown).toContain('cannot be used with root/sudo')
    expect(report.bodyMarkdown).toContain('## Launch command')
    expect(report.bodyMarkdown).toContain('claude --dangerously-skip-permissions')
    expect(report.bodyMarkdown).not.toContain('abcdef123456')
    expect(report.bodyMarkdown).toContain('"rootSandbox": true')
  })

  it('doctor flags a root trusted Claude install without the setting', async () => {
    await writeAccountsConfig(dir, {
      accounts: {},
      instances: {
        bad: { id: 'bad', harness: 'claude', accountKey: 'bad', access: 'trusted' },
        good: {
          id: 'good',
          harness: 'claude',
          accountKey: 'good',
          access: 'trusted',
          rootSandbox: true,
        },
      },
    })
    const checks = await runDoctor(host, undefined, undefined, null, {
      isRoot: true,
      env: {},
    })
    const flagged = checks.filter((c) => c.name.includes('root sandbox'))
    expect(flagged.map((c) => c.name)).toEqual(['install bad root sandbox'])
    expect(flagged[0]?.ok).toBe(false)
  })
})
