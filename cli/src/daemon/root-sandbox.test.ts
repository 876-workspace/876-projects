import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { HostEnvironment } from '../env.js'
import { runDoctor } from '../integration/doctor.js'
import { classifyExit } from './classify.js'
import { runPreflight } from './preflight.js'
import {
  addProfile,
  readProfilesConfig,
  type LaunchProfileEntry,
} from './profiles.js'
import { buildRecoveryReport } from './recovery-report.js'
import {
  headlessProfileEnv,
  rootSandboxFailure,
} from './root-sandbox.js'

const claude: LaunchProfileEntry = { harness: 'claude', model: 'sonnet' }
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
      headlessProfileEnv({ ...claude, rootSandbox: true, env: { A: 'b' } }, true)
    ).toEqual({ A: 'b', IS_SANDBOX: '1' })
    expect(headlessProfileEnv({ ...claude, rootSandbox: true }, false)).toEqual({})
    expect(headlessProfileEnv(claude, true)).toEqual({})
    expect(
      headlessProfileEnv({ harness: 'codex', model: 'm', rootSandbox: true }, true)
    ).toEqual({})
  })

  it('fails fast naming the setting without it, and accepts the profile env stopgap', () => {
    expect(rootSandboxFailure(claude, 'deep', true)).toContain('"rootSandbox": true')
    expect(rootSandboxFailure(claude, 'deep', false)).toBeNull()
    expect(rootSandboxFailure({ ...claude, rootSandbox: true }, 'deep', true)).toBeNull()
    expect(
      rootSandboxFailure({ ...claude, env: { IS_SANDBOX: '1' } }, 'deep', true)
    ).toBeNull()
  })

  it('preflight refuses a root trusted Claude profile without the setting', async () => {
    const result = await runPreflight({
      profile: claude,
      profileName: 'deep',
      cwd: dir,
      env: host,
      isRoot: true,
      skipMcp: true,
      probes,
    })
    expect(result.ok).toBe(false)
    expect(result.message).toContain('rootSandbox')
    const ok = await runPreflight({
      profile: { ...claude, rootSandbox: true },
      profileName: 'deep',
      cwd: dir,
      env: host,
      isRoot: true,
      skipMcp: true,
      probes,
    })
    expect(ok.ok).toBe(true)
  })

  it('profiles check probe fails when the headless launch would be refused', async () => {
    const seen: boolean[] = []
    const run = (probeLaunch: () => Promise<string | null>) =>
      runPreflight({
        profile: { ...claude, rootSandbox: true },
        profileName: 'deep',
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

  it('profiles add never turns rootSandbox on by itself, and warns at root', async () => {
    const deep = await addProfile(host, 'deep', claude, { isRoot: true })
    const plain = await addProfile(host, 'plain', claude, { isRoot: false })
    await addProfile(host, 'cx', { harness: 'codex', model: 'm' }, { isRoot: true })
    await addProfile(host, 'opted', { ...claude, rootSandbox: true }, { isRoot: true })
    const { profiles } = await readProfilesConfig(host)
    expect(profiles.deep?.rootSandbox).toBeUndefined()
    expect(deep.join('\n')).toContain('--root-sandbox')
    expect(plain.join('\n')).not.toContain('--root-sandbox')
    expect(profiles.cx?.rootSandbox).toBeUndefined()
    expect(profiles.opted?.rootSandbox).toBe(true)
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
    expect(report.title).toContain('cannot be used with root')
    expect(report.bodyMarkdown).toContain('cannot be used with root/sudo')
    expect(report.bodyMarkdown).toContain('## Launch command')
    expect(report.bodyMarkdown).toContain('claude --dangerously-skip-permissions')
    expect(report.bodyMarkdown).not.toContain('abcdef123456')
    expect(report.bodyMarkdown).toContain('"rootSandbox": true')
  })

  it('doctor flags a root trusted Claude profile without the setting', async () => {
    await mkdir(join(dir, '.876'), { recursive: true })
    await writeFile(
      join(dir, '.876', 'profiles.json'),
      JSON.stringify({
        profiles: {
          bad: claude,
          good: { ...claude, rootSandbox: true },
        },
      })
    )
    const checks = await runDoctor(host, undefined, undefined, null, {
      isRoot: true,
      env: {},
    })
    const flagged = checks.filter((c) => c.name.includes('root sandbox'))
    expect(flagged.map((c) => c.name)).toEqual(['profile bad root sandbox'])
    expect(flagged[0]?.ok).toBe(false)
  })
})
