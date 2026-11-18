import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { UsageLedger } from './usage-ledger.js'
import { ProbeBudget, localProbeLock } from './usage-probe.js'
import type { AgentRouteHealth } from '@876/projects/route-health'
import type { HostEnvironment } from '../env.js'
import {
  PREFLIGHT_ERROR_CODES,
  resolveHarnessModelAlias,
  resolveHarnessModels,
  runPreflight,
  runWorkspaceInstall,
  type PreflightCode,
} from './preflight.js'
import type { LaunchProfileEntry } from './profiles.js'

describe('runPreflight', () => {
  let tempDir: string
  let host: HostEnvironment
  const now = 1762640000

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), '876-preflight-test-'))
    host = {
      homeDir: tempDir,
      pathDirs: ['/usr/bin'],
      platform: 'linux',
      pathSeparator: ':',
    }
  })

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true })
  })

  it('lists models for the account in the profile env, not the default HOME', async () => {
    const bin = join(tempDir, 'bin')
    await mkdir(bin, { recursive: true })
    // A fake agy that prints the models of whichever HOME it runs under.
    await writeFile(
      join(bin, 'agy'),
      '#!/bin/sh\nif [ "$HOME" = "/accounts/four" ]; then echo "claude-sonnet-4-6\tSonnet"; else echo "gemini-4-argon-high\tArgon"; fi\n',
      { mode: 0o755 }
    )
    const h = { ...host, pathDirs: [bin, '/usr/bin'] }
    const four = await resolveHarnessModels('agy', undefined, h, undefined, {
      HOME: '/accounts/four',
    })
    const plain = await resolveHarnessModels('agy', undefined, h)
    expect(four).toContain('claude-sonnet-4-6')
    expect(plain).not.toContain('claude-sonnet-4-6')
  })

  it('verifies PREFLIGHT_ERROR_CODES mapping matches guidance/errors.md', () => {
    const expectedMappings: Record<PreflightCode, string> = {
      'route-suspended': 'projects/route-suspended',
      'no-quota': 'projects/no-quota',
      'invalid-model': 'projects/invalid-model',
      'harness-unavailable': 'projects/harness-unavailable',
      'auth-required': 'projects/auth-required',
      'access-unsupported': 'projects/access-unsupported',
      'workspace-missing': 'projects/workspace-missing',
      'workspace-not-installed': 'projects/workspace-not-installed',
      'mcp-unavailable': 'projects/mcp-unavailable',
      'profile-not-found': 'projects/profile-not-found',
      'no-healthy-route': 'projects/no-healthy-route',
      'policy-refused': 'projects/execution-policy-refused',
    }
    expect(PREFLIGHT_ERROR_CODES).toEqual(expectedMappings)
  })

  it('fails with workspace-missing when directory does not exist', async () => {
    const missingCwd = join(tempDir, 'does-not-exist')
    const profile: LaunchProfileEntry = {
      harness: 'agy',
      model: 'gemini-3.8-flash-high',
    }
    const result = await runPreflight({
      profile,
      cwd: missingCwd,
      env: host,
    })
    expect(result.ok).toBe(false)
    expect(result.code).toBe('workspace-missing')
    expect(result.message).toBe(
      `Working directory ${missingCwd} does not exist.`
    )
  })

  it('fails with workspace-not-installed when package.json is present without node_modules', async () => {
    const workspaceDir = join(tempDir, 'workspace')
    await mkdir(workspaceDir, { recursive: true })
    await writeFile(join(workspaceDir, 'package.json'), '{}')

    const profile: LaunchProfileEntry = {
      harness: 'agy',
      model: 'gemini-3.8-flash-high',
    }
    const result = await runPreflight({
      profile,
      cwd: workspaceDir,
      env: host,
    })
    expect(result.ok).toBe(false)
    expect(result.code).toBe('workspace-not-installed')
    expect(result.message).toBe(
      `${workspaceDir} has a package.json but no node_modules. Run the project's install command there, or delegate again with install: true.`
    )
  })

  it('refuses an exhausted bucket through the usage step before invoking the harness', async () => {
    const profile: LaunchProfileEntry = {
      harness: 'agy',
      model: 'gemini-3.8-flash-high',
    }
    const resetAt = now + 3600
    const suspendedRoutes: AgentRouteHealth[] = [
      {
        id: 'arth_1',
        scopeKey: 'agy|*|gemini-3.8-flash-high',
        harnessKey: 'agy',
        accountRef: null,
        model: 'gemini-3.8-flash-high',
        bucket: 'gemini',
        status: 'suspended',
        reason: 'quota',
        resetAt,
        detail: 'Quota exhausted',
        observedAt: now,
        observedByExecutionId: null,
        createdAt: now,
        updatedAt: now,
      },
    ]

    const result = await runPreflight({
      profile,
      cwd: tempDir,
      env: host,
      usage: {
        candidates: [{ name: 'agy', profile }],
        deps: {
          host,
          now,
          suspendedRoutes,
          ledger: new UsageLedger({ homeDir: tempDir }),
          run: vi.fn(),
          budget: new ProbeBudget(join(tempDir, 'budget.json')),
          lock: localProbeLock(tempDir),
        },
      },
      now,
      probes: {
        probeVersion: async () => '1.0.0',
        probeMcp: async () => null,
      },
    })
    expect(result.ok).toBe(false)
    expect(result.code).toBe('no-quota')
    expect(result.message).toContain('876-no-quota: gemini-3.8-flash-high')
    expect(result.message).toContain('(gemini)  exhausted')
  })

  it('fails with access-unsupported when trusted access is requested for unsupported harness', async () => {
    const profile: LaunchProfileEntry = {
      harness: 'agy',
      model: 'gemini-3.8-flash-high',
      access: 'trusted',
    }
    const result = await runPreflight({
      profile,
      profileName: 'fast-trusted',
      cwd: tempDir,
      env: host,
      probes: {
        probeVersion: async () => '1.0.0',
        probeMcp: async () => null,
      },
    })
    expect(result.ok).toBe(false)
    expect(result.code).toBe('access-unsupported')
    expect(result.message).toBe(
      'Profile fast-trusted needs trusted access, which agy cannot provide here (agy cannot represent trusted access). Choose another profile or access mode.'
    )
  })

  it('fails with harness-unavailable when harness version probe returns null', async () => {
    const profile: LaunchProfileEntry = {
      harness: 'agy',
      model: 'gemini-3.8-flash-high',
    }
    const result = await runPreflight({
      profile,
      cwd: tempDir,
      env: host,
      probes: {
        probeVersion: async () => null,
      },
    })
    expect(result.ok).toBe(false)
    expect(result.code).toBe('harness-unavailable')
    expect(result.message).toBe(
      'agy is not installed or did not start (binary not found or exited with failure). Install it or choose another profile.'
    )
  })

  it('fails with auth-required when profile authCheck fails', async () => {
    const profile: LaunchProfileEntry = {
      harness: 'claude',
      model: 'claude-3-7-sonnet',
      authCheck: ['claude', 'auth', 'status'],
    }
    const result = await runPreflight({
      profile,
      profileName: 'deep',
      machineLabel: 'claudebox',
      cwd: tempDir,
      env: host,
      probes: {
        probeVersion: async () => '1.0.0',
        runAuthCheck: async () => ({
          ok: false,
          detail: 'not logged in: token expired',
        }),
      },
    })
    expect(result.ok).toBe(false)
    expect(result.code).toBe('auth-required')
    expect(result.message).toBe('auth: ~/.claude on claudebox is signed out')
  })

  it('names the account instance from its config directory', async () => {
    const result = await runPreflight({
      profile: {
        harness: 'claude',
        model: 'claude-3-7-sonnet',
        env: { CLAUDE_CONFIG_DIR: `${host.homeDir}/.claude-account2` },
        authCheck: ['claude', 'auth', 'status'],
      },
      profileName: 'deep2',
      machineLabel: 'claudebox',
      cwd: tempDir,
      env: host,
      probes: {
        probeVersion: async () => '1.0.0',
        runAuthCheck: async () => ({ ok: false }),
      },
    })
    expect(result.message).toBe(
      'auth: ~/.claude-account2 on claudebox is signed out'
    )
  })

  it('fails with invalid-model when model is not available in harness listing or catalog', async () => {
    const profile: LaunchProfileEntry = {
      harness: 'agy',
      model: 'invalid-nonexistent-model',
    }
    const result = await runPreflight({
      profile,
      cwd: tempDir,
      env: host,
      probes: {
        probeVersion: async () => '1.0.0',
        listModels: async () => [
          'gemini-3.8-flash-high',
          'gemini-4-argon-high',
        ],
      },
    })
    expect(result.ok).toBe(false)
    expect(result.code).toBe('invalid-model')
    expect(result.message).toBe(
      'agy has no model "invalid-nonexistent-model". Valid models: gemini-3.8-flash-high, gemini-4-argon-high.'
    )
  })

  it('fails with mcp-unavailable when probeProjectsMcp reports failure', async () => {
    const profile: LaunchProfileEntry = {
      harness: 'claude',
      model: 'claude-3-7-sonnet',
    }
    const result = await runPreflight({
      profile,
      cwd: tempDir,
      env: host,
      probes: {
        probeVersion: async () => '1.0.0',
        listModels: async () => ['claude-3-7-sonnet'],
        probeMcp: async () => 'initialize timeout after 5000ms',
      },
    })
    expect(result.ok).toBe(false)
    expect(result.code).toBe('mcp-unavailable')
    expect(result.message).toBe(
      `The 876 MCP server does not start for claude in ${tempDir} (initialize timeout after 5000ms). Run eight76 doctor and fix what it reports.`
    )
  })

  it('succeeds when all preflight checks pass', async () => {
    const profile: LaunchProfileEntry = {
      harness: 'claude',
      model: 'claude-3-7-sonnet',
      access: 'trusted',
      authCheck: ['test-auth'],
    }
    const result = await runPreflight({
      profile,
      cwd: tempDir,
      env: host,
      probes: {
        probeVersion: async () => '1.2.3',
        runAuthCheck: async () => ({ ok: true }),
        listModels: async () => ['claude-3-7-sonnet', 'claude-3-5-haiku'],
        probeMcp: async () => null,
      },
    })
    expect(result.ok).toBe(true)
    expect(result.code).toBeUndefined()
  })

  it.each(['sonnet', 'opus', 'haiku', 'fable'])(
    'accepts documented Claude model alias "%s" against the catalog without custom listModels',
    async (alias) => {
      const result = await runPreflight({
        profile: { harness: 'claude', model: alias },
        cwd: tempDir,
        env: host,
        probes: {
          probeVersion: async () => '1.2.3',
          probeMcp: async () => null,
        },
      })
      expect(result.ok).toBe(true)
    }
  )

  it('resolves Claude family aliases against custom model lists and still rejects missing models', async () => {
    expect(
      resolveHarnessModelAlias('claude', 'sonnet', [
        'claude-3-7-sonnet',
        'claude-3-5-haiku',
      ])
    ).toBe('claude-3-7-sonnet')
    const okResult = await runPreflight({
      profile: { harness: 'claude', model: 'sonnet' },
      cwd: tempDir,
      env: host,
      probes: {
        probeVersion: async () => '1.2.3',
        listModels: async () => ['claude-3-7-sonnet', 'claude-3-5-haiku'],
        probeMcp: async () => null,
      },
    })
    expect(okResult.ok).toBe(true)

    const badResult = await runPreflight({
      profile: { harness: 'claude', model: 'opus' },
      cwd: tempDir,
      env: host,
      probes: {
        probeVersion: async () => '1.2.3',
        listModels: async () => ['claude-3-7-sonnet', 'claude-3-5-haiku'],
        probeMcp: async () => null,
      },
    })
    expect(badResult.ok).toBe(false)
    expect(badResult.code).toBe('invalid-model')
  })

  it('merges catalog models with cached model lists so new catalog models are not hidden by a stale cache', async () => {
    const cacheDir = join(tempDir, '.876', 'cache')
    await mkdir(cacheDir, { recursive: true })
    await writeFile(
      join(cacheDir, 'models-claude-default.json'),
      JSON.stringify({
        cachedAt: Date.now(),
        models: ['claude-sonnet-5-5', 'claude-opus-5-5'],
      })
    )
    const models = await resolveHarnessModels('claude', undefined, host)
    expect(models).toContain('claude-haiku-5-5')
    expect(models).toContain('claude-fable-5-1')
  })

  describe('runWorkspaceInstall', () => {
    it('executes pnpm install --frozen-lockfile and resolves ok: true on exit 0', async () => {
      const mockSpawn = ((cmd: string, args: string[]) => {
        expect(cmd).toBe('pnpm')
        expect(args).toEqual(['install', '--frozen-lockfile'])
        return {
          on: (event: string, cb: (code?: number) => void) => {
            if (event === 'exit') setImmediate(() => cb(0))
          },
          stderr: { on: () => {} },
          kill: () => {},
        }
      }) as unknown as typeof import('node:child_process').spawn

      const outcome = await runWorkspaceInstall(tempDir, {
        spawn: mockSpawn,
      })
      expect(outcome.ok).toBe(true)
    })

    it('resolves ok: false when pnpm install exits with non-zero code', async () => {
      const mockSpawn = (() => {
        return {
          on: (event: string, cb: (code?: number) => void) => {
            if (event === 'exit') setImmediate(() => cb(1))
          },
          stderr: {
            on: (event: string, cb: (d: Buffer) => void) =>
              cb(Buffer.from('ERR_PNPM_LOCKFILE_MISSING')),
          },
          kill: () => {},
        }
      }) as unknown as typeof import('node:child_process').spawn

      const outcome = await runWorkspaceInstall(tempDir, {
        spawn: mockSpawn,
      })
      expect(outcome.ok).toBe(false)
      expect(outcome.error).toContain('failed with code 1')
      expect(outcome.error).toContain('ERR_PNPM_LOCKFILE_MISSING')
    })
  })
})
