import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { UsageLedger, normalizeLedgerRow } from './usage-ledger.js'
import { createUsageDependencies } from './usage-preflight.js'
import type { AgentRouteHealth } from '@876/projects/route-health'
import type { HostEnvironment } from '../env.js'
import {
  HARNESS_MODEL_ALIASES,
  PREFLIGHT_ERROR_CODES,
  checkLocalInstallBeforeLaunch,
  checkInstallMcpTools,
  computeHarnessLoginFingerprint,
  getCatalogModelsForHarness,
  getHarnessAuthCheckCommand,
  getHarnessModelListingCommand,
  isValidModelToken,
  parseModelProbe,
  parseModelsOutput,
  probeHarnessVersion,
  readConfiguredDefaultModel,
  recordLaunchedHarnessModel,
  resolveHarnessModelAlias,
  resolveHarnessModels,
  resolveModelCacheAccountKey,
  runPreflight,
  runWorkspaceInstall,
  validateHarnessModel,
  type PreflightCode,
} from './preflight.js'
import type { InstallRoute } from './launch-target.js'

describe('runPreflight', () => {
  let tempDir: string
  let host: HostEnvironment
  const now = 1762640000

  beforeEach(async () => {
    // Root detection must not depend on who runs the suite.
    vi.spyOn(process, 'getuid').mockReturnValue(1000)
    // A launched session names its own config directories; preflight must judge the temporary home.
    vi.stubEnv('CLAUDE_CONFIG_DIR', undefined)
    vi.stubEnv('CODEX_HOME', undefined)
    tempDir = await mkdtemp(join(tmpdir(), '876-preflight-test-'))
    host = {
      homeDir: tempDir,
      pathDirs: ['/usr/bin'],
      platform: 'linux',
      pathSeparator: ':',
    }
  })

  afterEach(async () => {
    vi.unstubAllEnvs()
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
      'invalid-model': 'projects/invalid-model',
      'harness-unavailable': 'projects/harness-unavailable',
      'auth-required': 'projects/auth-required',
      'auth-check-failed': 'projects/auth-check-failed',
      'access-unsupported': 'projects/access-unsupported',
      'workspace-missing': 'projects/workspace-missing',
      'workspace-not-installed': 'projects/workspace-not-installed',
      'mcp-unavailable': 'projects/mcp-unavailable',
      'no-install': 'projects/no-install',
      'no-healthy-route': 'projects/no-healthy-route',
      'policy-refused': 'projects/execution-policy-refused',
    }
    expect(PREFLIGHT_ERROR_CODES).toEqual(expectedMappings)
  })

  it('fails with workspace-missing when directory does not exist', async () => {
    const missingCwd = join(tempDir, 'does-not-exist')
    const profile: InstallRoute = {
      harness: 'agy',
      model: 'gemini-3.8-flash-high',
    }
    const result = await runPreflight({
      route: profile,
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

    const profile: InstallRoute = {
      harness: 'agy',
      model: 'gemini-3.8-flash-high',
    }
    const result = await runPreflight({
      route: profile,
      cwd: workspaceDir,
      env: host,
    })
    expect(result.ok).toBe(false)
    expect(result.code).toBe('workspace-not-installed')
    expect(result.message).toBe(
      `${workspaceDir} has a package.json but no node_modules. Run the project's install command there, or delegate again with install: true.`
    )
  })

  it('launches on trust when only a recorded quota suspension exists and no live check answers (PROJ-169)', async () => {
    const profile: InstallRoute = {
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
      route: profile,
      cwd: tempDir,
      env: host,
      usage: {
        candidates: [{ name: 'agy', route: profile }],
        deps: {
          host,
          now,
          suspendedRoutes,
          ledger: new UsageLedger({ homeDir: tempDir }),
          run: vi.fn(),
        },
      },
      now,
      probes: {
        probeVersion: async () => '1.0.0',
        probeMcp: async () => null,
      },
    })
    expect(result.ok).toBe(true)
    expect(result.warning).toContain('was recorded exhausted')
  })

  it('fails with access-unsupported when trusted access is requested for unsupported harness', async () => {
    const profile: InstallRoute = {
      harness: 'aider',
      model: 'test-model',
      access: 'trusted',
    }
    const result = await runPreflight({
      route: profile,
      routeName: 'fast-trusted',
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
      'Route fast-trusted needs trusted access, which aider cannot provide here (aider cannot represent trusted access). Choose another route or access mode.'
    )
  })

  it('fails with harness-unavailable when harness version probe returns null', async () => {
    const profile: InstallRoute = {
      harness: 'agy',
      model: 'gemini-3.8-flash-high',
    }
    const result = await runPreflight({
      route: profile,
      cwd: tempDir,
      env: host,
      probes: {
        probeVersion: async () => null,
      },
    })
    expect(result.ok).toBe(false)
    expect(result.code).toBe('harness-unavailable')
    expect(result.message).toBe(
      'agy is not installed or did not start (binary not found or exited with failure). Install it or choose another route.'
    )
  })

  it('fails with auth-required when profile authCheck fails', async () => {
    const profile: InstallRoute = {
      harness: 'claude',
      model: 'claude-3-7-sonnet',
      authCheck: ['claude', 'auth', 'status'],
    }
    const result = await runPreflight({
      route: profile,
      routeName: 'deep',
      machineLabel: 'worker-2',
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
    expect(result.message).toBe(
      'not logged in: token expired. Run claude auth login.'
    )
  })

  it('stops when a configured auth check fails without claiming the user is signed out', async () => {
    const result = await runPreflight({
      route: {
        harness: 'claude',
        model: 'claude-3-7-sonnet',
        env: { CLAUDE_CONFIG_DIR: `${host.homeDir}/.claude-account2` },
        authCheck: ['claude', 'auth', 'status'],
      },
      routeName: 'deep2',
      machineLabel: 'worker-2',
      cwd: tempDir,
      env: host,
      probes: {
        probeVersion: async () => '1.0.0',
        runAuthCheck: async () => ({ ok: false }),
      },
    })
    expect(result.ok).toBe(false)
    expect(result.code).toBe('auth-check-failed')
    expect(result.message).toContain('No worker was launched.')
  })

  it('treats a thrown configured check as failed and does not leak environment values', async () => {
    const secret = 'configured-secret-value'
    const result = await runPreflight({
      route: {
        harness: 'claude',
        model: 'sonnet',
        authCheck: ['claude', 'auth', 'status'],
        env: { TEST_TOKEN: secret },
      },
      cwd: tempDir,
      env: host,
      probes: {
        probeVersion: async () => '1.0.0',
        runAuthCheck: async () => {
          throw new Error(`probe timed out with ${secret}`)
        },
      },
    })
    expect(result).toMatchObject({ ok: false, code: 'auth-check-failed' })
    expect(result.message).toContain('probe timed out with [redacted]')
    expect(JSON.stringify(result)).not.toContain(secret)
  })

  it('reports an authoritative model rejection from an explicitly configured check', async () => {
    const result = await runPreflight({
      route: {
        harness: 'claude',
        model: 'fake-unavailable-model',
        authCheck: ['check-account'],
      },
      cwd: tempDir,
      env: host,
      probes: {
        probeVersion: async () => '1.0',
        runAuthCheck: async () => ({
          ok: false,
          detail: JSON.stringify({
            type: 'error',
            error: {
              code: 'model_not_found',
              message: 'Model fake-unavailable-model not found.',
            },
          }),
        }),
      },
    })
    expect(result).toMatchObject({ ok: false, code: 'invalid-model' })
  })

  it('allows a cached auth suspension without a fresh harness auth failure', async () => {
    expect(getHarnessAuthCheckCommand('codex')).toEqual([
      'codex',
      'login',
      'status',
    ])
    const bin = join(tempDir, 'bin')
    const codexHome = join(tempDir, 'codex-sol-home')
    await mkdir(bin, { recursive: true })
    await mkdir(codexHome, { recursive: true })
    await writeFile(
      join(bin, 'codex'),
      `#!/bin/sh\nif [ "$1" = "login" ] && [ "$2" = "status" ]; then\n  if [ "$CODEX_HOME" = "${codexHome}" ]; then echo "Logged in using ChatGPT"; exit 0; fi\n  echo "Not logged in"; exit 1\nfi\necho "codex 1.0.0"\n`,
      { mode: 0o755 }
    )
    const codexHost: HostEnvironment = {
      ...host,
      pathDirs: [bin, '/usr/bin'],
    }
    const usageDeps = createUsageDependencies({
      host: codexHost,
      machineId: 'worker-2',
    })
    await usageDeps.ledger.record([
      normalizeLedgerRow({
        harnessKey: 'codex',
        accountRef: 'codex-sol',
        bucket: 'codex',
        windowKind: 'weekly',
        windowMinutes: 10080,
        scopeModel: null,
        state: 'available',
        provenance: 'reported',
        usedPercent: 10,
        resetsAt: now + 7200,
        observedAt: now - 60,
      }),
    ])
    const suspendedRoute: AgentRouteHealth = {
      id: 'local:codex|codex-sol|*',
      scopeKey: 'codex|codex-sol|*',
      harnessKey: 'codex',
      accountRef: 'codex-sol',
      model: null,
      bucket: null,
      status: 'suspended',
      reason: 'auth',
      resetAt: null,
      detail: 'Not logged in',
      observedAt: now - 300,
      observedByExecutionId: null,
      createdAt: now - 300,
      updatedAt: now - 300,
    }
    const failingProfile: InstallRoute = {
      harness: 'codex',
      account: 'codex-sol',
      model: 'gpt-6.2-sol',
      env: { CODEX_HOME: join(tempDir, 'signed-out-home') },
    }
    const refused = await runPreflight({
      route: failingProfile,
      routeName: 'codex-sol',
      cwd: tempDir,
      env: codexHost,
      usage: {
        candidates: [{ name: 'codex-sol', route: failingProfile }],
        deps: { ...usageDeps, now, suspendedRoutes: [suspendedRoute] },
      },
      now,
      probes: {
        probeVersion: async () => '1.0.0',
        listModels: async () => ['gpt-6.2-sol'],
        probeMcp: async () => null,
      },
    })
    expect(refused.ok).toBe(true)

    const signedInProfile: InstallRoute = {
      harness: 'codex',
      account: 'codex-sol',
      model: 'gpt-6.2-sol',
      env: { CODEX_HOME: codexHome },
    }
    const recovered = await runPreflight({
      route: signedInProfile,
      routeName: 'codex-sol',
      cwd: tempDir,
      env: codexHost,
      usage: {
        candidates: [{ name: 'codex-sol', route: signedInProfile }],
        deps: { ...usageDeps, now, suspendedRoutes: [suspendedRoute] },
      },
      now,
      probes: {
        probeVersion: async () => '1.0.0',
        listModels: async () => ['gpt-6.2-sol'],
        probeMcp: async () => null,
      },
    })
    expect(recovered.ok).toBe(true)
  })

  it('allows an unknown model to launch with a warning and returns the model as typed', async () => {
    const profile: InstallRoute = {
      harness: 'agy',
      model: 'brand-new-unreleased-model',
    }
    const result = await runPreflight({
      route: profile,
      cwd: tempDir,
      env: host,
      probes: {
        probeVersion: async () => '1.0.0',
        listModels: async () => [
          'gemini-3.8-flash-high',
          'gemini-4-argon-high',
        ],
        probeMcp: async () => null,
      },
    })
    expect(result.ok).toBe(true)
    expect(result.code).toBeUndefined()
    expect(result.warning).toContain(
      'model "brand-new-unreleased-model" is not in the known models for agy'
    )
    expect(result.warning).toContain('launching anyway')

    const validated = await validateHarnessModel({
      harness: 'agy',
      model: 'Brand-New-Model-2',
      host,
      listModels: async () => ['gemini-3.8-flash-high'],
    })
    expect(validated).toMatchObject({
      ok: true,
      resolvedModel: 'Brand-New-Model-2',
      warning: expect.stringContaining('Brand-New-Model-2'),
    })
  })

  it('refuses empty, flag-like, or multi-token model values with invalid-model', async () => {
    for (const badModel of [
      '',
      '   ',
      '-p',
      '--model',
      '--dangerously-skip-permissions',
      'gpt-6.2-sol --extra-flag',
      'gpt-6.2-sol\n--evil',
    ]) {
      const check = await validateHarnessModel({
        harness: 'codex',
        model: badModel,
        host,
      })
      expect(check.ok).toBe(false)
      if (!check.ok) {
        expect(check.code).toBe('invalid-model')
      }

      const preflight = await runPreflight({
        route: { harness: 'codex', model: badModel },
        cwd: tempDir,
        env: host,
      })
      expect(preflight.ok).toBe(false)
      expect(preflight.code).toBe('invalid-model')
    }
  })

  it('starts a named tool with no model on the tool default', async () => {
    // Regression: PROJ-1243 — `eight76 delegate --harness grok` with no --model
    // must not be refused as Invalid model "" .
    const route: InstallRoute = {
      harness: 'grok',
      model: '',
      effort: 'high',
      omitModelFlag: true,
    }
    const result = await runPreflight({
      route,
      cwd: tempDir,
      env: host,
      probes: {
        probeVersion: async () => '1.0.0',
        listModels: async () => ['grok-4'],
        probeMcp: async () => null,
      },
    })
    expect(result.ok).toBe(true)
    expect(result.code).toBeUndefined()

    const usageOnly = await runPreflight({
      route,
      cwd: tempDir,
      env: host,
      usageOnly: true,
      probes: {
        probeVersion: async () => '1.0.0',
        listModels: async () => {
          throw new Error('model check ran')
        },
        probeMcp: async () => null,
      },
    })
    expect(usageOnly.ok).toBe(true)
  })

  it('fails with mcp-unavailable when probeProjectsMcp reports failure', async () => {
    const profile: InstallRoute = {
      harness: 'claude',
      model: 'claude-3-7-sonnet',
    }
    const result = await runPreflight({
      route: profile,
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
    const profile: InstallRoute = {
      harness: 'claude',
      model: 'claude-3-7-sonnet',
      access: 'trusted',
      authCheck: ['test-auth'],
    }
    const result = await runPreflight({
      route: profile,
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

  it.each([
    ['sonnet', 'claude-sonnet-5-6'],
    ['opus', 'claude-opus-5-6'],
    ['haiku', 'claude-haiku-5-5'],
    ['fable', 'claude-fable-5-2'],
  ])(
    'accepts documented Claude model alias "%s" -> "%s" and registers 876 MCP when it is missing',
    async (alias, expectedTarget) => {
      expect(resolveHarnessModelAlias('claude', alias)).toBe(expectedTarget)
      const result = await runPreflight({
        route: { harness: 'claude', model: alias },
        cwd: tempDir,
        env: host,
        probes: {
          probeVersion: async () => '1.2.3',
          probeMcp: async () => null,
        },
      })
      expect(result.ok).toBe(true)
      expect(result.warning).toMatch(/Registered the 876 MCP server for claude/)
    }
  )

  it('verifies every HARNESS_MODEL_ALIASES target is accepted by that harness catalog and agy never strips effort suffixes', async () => {
    for (const [harness, aliases] of Object.entries(HARNESS_MODEL_ALIASES)) {
      const catalog = new Set(
        getCatalogModelsForHarness(
          harness as keyof typeof HARNESS_MODEL_ALIASES
        )
      )
      for (const [alias, target] of Object.entries(aliases ?? {})) {
        expect(isValidModelToken(target), `${harness}:${alias}`).toBe(true)
        expect(catalog.has(target), `${harness}:${alias} -> ${target}`).toBe(
          true
        )
      }
    }

    // agy model IDs carry an effort suffix; global catalog aliases must not rewrite them.
    expect(resolveHarnessModelAlias('agy', 'anthropic/claude-sonnet-5-5')).toBe(
      'anthropic/claude-sonnet-5-5'
    )
    expect(resolveHarnessModelAlias('agy', 'claude-sonnet-5-5-high')).toBe(
      'claude-sonnet-5-5-high'
    )

    const agyModels = ['claude-sonnet-5-5-high', 'gemini-4-neon-high']
    const bareCheck = await validateHarnessModel({
      harness: 'agy',
      model: 'claude-sonnet-5-5',
      host,
      harnessVersion: '1.5.9',
      listModels: async () => agyModels,
    })
    expect(bareCheck.ok).toBe(true)
    if (bareCheck.ok) {
      expect(bareCheck.warning).toContain('claude-sonnet-5-5')
    }

    const suffixedCheck = await validateHarnessModel({
      harness: 'agy',
      model: 'claude-sonnet-5-5-high',
      host,
      harnessVersion: '1.5.9',
      listModels: async () => agyModels,
    })
    expect(suffixedCheck).toEqual({
      ok: true,
      resolvedModel: 'claude-sonnet-5-5-high',
    })
  })

  it('recognizes an advertised effort-qualified Antigravity model', async () => {
    const options = {
      harness: 'agy' as const,
      model: 'claude-sonnet-5-5',
      host,
      harnessVersion: '1.5.9',
      listModels: async () => ['claude-sonnet-5-5-medium'],
    }
    expect(
      await validateHarnessModel({ ...options, effort: 'medium' })
    ).toEqual({
      ok: true,
      resolvedModel: 'claude-sonnet-5-5',
    })
    expect(
      await validateHarnessModel({ ...options, effort: 'not-advertised' })
    ).toMatchObject({
      ok: true,
      warning: expect.stringContaining('not in the known models'),
    })
  })

  it('resolves only documented exact aliases and never substitutes a similar model', async () => {
    expect(resolveHarnessModelAlias('claude', 'sonnet')).toBe(
      'claude-sonnet-5-6'
    )
    expect(resolveHarnessModelAlias('claude', 'opus')).toBe('claude-opus-5-6')
    // 5.5 stays launchable by its full id.
    expect(resolveHarnessModelAlias('claude', 'claude-sonnet-5-5')).toBe(
      'claude-sonnet-5-5'
    )
    expect(resolveHarnessModelAlias('claude', 'claude-sonnet-9-9')).toBe(
      'claude-sonnet-9-9'
    )
    expect(resolveHarnessModelAlias('codex', 'gpt-6.2-sol-preview')).toBe(
      'gpt-6.2-sol-preview'
    )

    const unknownResult = await runPreflight({
      route: { harness: 'claude', model: 'claude-sonnet-9-9' },
      cwd: tempDir,
      env: host,
      probes: {
        probeVersion: async () => '1.2.3',
        listModels: async () => ['claude-3-7-sonnet', 'claude-3-5-haiku'],
        probeMcp: async () => null,
      },
    })
    expect(unknownResult.ok).toBe(true)
    expect(unknownResult.warning).toContain('claude-sonnet-9-9')
  })

  it('uses explicit listing probes for codex, opencode, agy and command-code and parses Codex JSON including malformed output', async () => {
    expect(getHarnessModelListingCommand('codex')).toEqual([
      'codex',
      'debug',
      'models',
    ])
    expect(getHarnessModelListingCommand('opencode')).toEqual([
      'opencode',
      'models',
    ])
    expect(getHarnessModelListingCommand('agy')).toEqual(['agy', 'models'])
    expect(getHarnessModelListingCommand('command-code')).toEqual([
      'command-code',
      '--list-models',
    ])
    expect(getHarnessModelListingCommand('claude')).toBeNull()

    expect(
      parseModelsOutput(
        JSON.stringify({
          models: [
            { slug: 'gpt-6.2-sol', display: 'GPT 6.2 Sol' },
            { slug: 'gpt-6.3-nova' },
            { slug: '' },
            { slug: '--bad-flag' },
            { slug: 42 },
            null,
          ],
        }),
        'json'
      )
    ).toEqual(['gpt-6.2-sol', 'gpt-6.3-nova'])

    // Leading log line before JSON object still parses
    expect(
      parseModelsOutput(
        'WARN codex: refreshing models\n{"models":[{"slug":"gpt-6.4-hyper"}]}\n',
        'json'
      )
    ).toEqual(['gpt-6.4-hyper'])

    // Malformed, truncated, or empty JSON never throws and returns []
    expect(parseModelsOutput('', 'json')).toEqual([])
    expect(parseModelsOutput('{broken json', 'json')).toEqual([])
    expect(parseModelsOutput('{"models":"not-an-array"}', 'json')).toEqual([])

    const grokModels = [
      'You are logged in as a person.',
      'Default model: grok-4.7',
      'Available models:',
      '* grok-4.7 (default)',
      '- grok-4.7-build-fast',
      '- grok-4.6',
      '- grok-4.5',
    ].join('\n')
    expect(parseModelProbe(grokModels, 'bullets')).toEqual({
      models: ['grok-4.7', 'grok-4.7-build-fast', 'grok-4.6', 'grok-4.5'],
      defaultModel: 'grok-4.7',
    })
    expect(parseModelsOutput(grokModels, 'bullets')).not.toContain('You')
    expect(parseModelsOutput(grokModels, 'bullets')).not.toContain('Default')

    // End-to-end discovery with fake codex binary
    const bin = join(tempDir, 'bin')
    await mkdir(bin, { recursive: true })
    await writeFile(
      join(bin, 'codex'),
      '#!/bin/sh\nif [ "$1" = "debug" ] && [ "$2" = "models" ]; then echo \'{"models":[{"slug":"gpt-6.9-discovered"}]}\'; exit 0; fi\necho "codex 1.0.0"\n',
      { mode: 0o755 }
    )
    const codexHost = { ...host, pathDirs: [bin, '/usr/bin'] }
    const discovered = await resolveHarnessModels('codex', undefined, codexHost)
    expect(discovered).toContain('gpt-6.9-discovered')

    const check = await validateHarnessModel({
      harness: 'codex',
      model: 'gpt-6.9-discovered',
      host: codexHost,
    })
    expect(check).toEqual({ ok: true, resolvedModel: 'gpt-6.9-discovered' })
  })

  it('does not block when a signed-out harness returns a short list or fails discovery', async () => {
    const bin = join(tempDir, 'bin')
    await mkdir(bin, { recursive: true })
    await writeFile(
      join(bin, 'codex'),
      '#!/bin/sh\nif [ "$1" = "debug" ] && [ "$2" = "models" ]; then echo \'{"models":[{"slug":"gpt-6-astra"}]}\'; exit 0; fi\necho "codex 1.0.0"\n',
      { mode: 0o755 }
    )
    const codexHost = { ...host, pathDirs: [bin, '/usr/bin'] }
    const result = await runPreflight({
      route: { harness: 'codex', model: 'gpt-6.9-brand-new' },
      cwd: tempDir,
      env: codexHost,
      probes: {
        probeVersion: async () => '1.0.0',
        probeMcp: async () => null,
      },
    })
    expect(result.ok).toBe(true)
    expect(result.warning).toContain('gpt-6.9-brand-new')
  })

  it('reads configured defaults only from documented harness settings files, never token or guessed files', async () => {
    const claudeDir = join(tempDir, '.claude')
    await mkdir(claudeDir, { recursive: true })
    await writeFile(
      join(tempDir, '.claude.json'),
      JSON.stringify({ model: 'should-not-read-token-file' })
    )
    await writeFile(
      join(claudeDir, '.claude.json'),
      JSON.stringify({ model: 'should-not-read-nested-token-file' })
    )
    await writeFile(
      join(claudeDir, 'config.json'),
      JSON.stringify({ model: 'should-not-read-claude-config-json' })
    )
    expect(await readConfiguredDefaultModel('claude', tempDir)).toBeNull()

    await writeFile(
      join(claudeDir, 'settings.json'),
      JSON.stringify({ model: 'claude-custom-configured-7' })
    )
    expect(await readConfiguredDefaultModel('claude', tempDir)).toBe(
      'claude-custom-configured-7'
    )
    const models = await resolveHarnessModels('claude', undefined, host)
    expect(models).toContain('claude-custom-configured-7')

    const customClaudeDir = join(tempDir, '.claude-work')
    await mkdir(customClaudeDir, { recursive: true })
    await writeFile(
      join(customClaudeDir, 'settings.json'),
      JSON.stringify({ model: 'claude-work-only-9' })
    )
    expect(
      await readConfiguredDefaultModel('claude', tempDir, {
        CLAUDE_CONFIG_DIR: customClaudeDir,
      })
    ).toBe('claude-work-only-9')

    const codexDir = join(tempDir, '.codex')
    await mkdir(codexDir, { recursive: true })
    await writeFile(
      join(codexDir, 'config.json'),
      JSON.stringify({ model: 'should-not-read-codex-json' })
    )
    expect(await readConfiguredDefaultModel('codex', tempDir)).toBeNull()
    await writeFile(
      join(codexDir, 'config.toml'),
      'model = "gpt-6.8-configured"\n'
    )
    expect(await readConfiguredDefaultModel('codex', tempDir)).toBe(
      'gpt-6.8-configured'
    )

    // Unverified harnesses must not read guessed config files.
    const cursorDir = join(tempDir, '.cursor')
    await mkdir(cursorDir, { recursive: true })
    await writeFile(
      join(cursorDir, 'config.json'),
      JSON.stringify({ model: 'guessed-cursor-model' })
    )
    const grokDir = join(tempDir, '.grok')
    await mkdir(grokDir, { recursive: true })
    await writeFile(
      join(grokDir, 'config.toml'),
      'model = "guessed-grok-model"\n'
    )
    expect(await readConfiguredDefaultModel('cursor', tempDir)).toBeNull()
    expect(await readConfiguredDefaultModel('grok', tempDir)).toBeNull()
  })

  it('refreshes the model cache on unknown model miss, harness version change, or login change (at most once per launch) and records models only after launch', async () => {
    const codexDir = join(tempDir, '.codex')
    await mkdir(codexDir, { recursive: true })
    const authFile = join(codexDir, 'auth.json')
    await writeFile(authFile, JSON.stringify({ account_id: 'acc_1' }))

    const fp = await computeHarnessLoginFingerprint('codex', tempDir)
    expect(fp).toBeTruthy()
    expect(fp).not.toContain('acc_1')

    let currentModels = ['gpt-6.1-sol']
    const listModels = vi.fn(async () => currentModels)
    let version = '1.0.0'

    // 1. Initial launch with known model populates cache
    const first = await validateHarnessModel({
      harness: 'codex',
      model: 'gpt-6.1-sol',
      account: 'codex',
      host,
      harnessVersion: version,
      listModels,
    })
    expect(first).toEqual({ ok: true, resolvedModel: 'gpt-6.1-sol' })
    expect(listModels).toHaveBeenCalledTimes(1)

    // 2. Second launch with same known model, version, and login hits cache
    const second = await validateHarnessModel({
      harness: 'codex',
      model: 'gpt-6.1-sol',
      account: 'codex',
      host,
      harnessVersion: version,
      listModels,
    })
    expect(second).toEqual({ ok: true, resolvedModel: 'gpt-6.1-sol' })
    expect(listModels).toHaveBeenCalledTimes(1)

    // 3. Unknown model miss (not in catalog or cache) triggers exactly one cache refresh per launch
    currentModels = ['gpt-6.1-sol', 'gpt-6.9-discovered']
    const onMissDiscovered = await validateHarnessModel({
      harness: 'codex',
      model: 'gpt-6.9-discovered',
      account: 'codex',
      host,
      harnessVersion: version,
      listModels,
    })
    expect(onMissDiscovered).toEqual({
      ok: true,
      resolvedModel: 'gpt-6.9-discovered',
    })
    expect(listModels).toHaveBeenCalledTimes(2)

    // Still-unknown model refreshes at most once and warns without recording into cache
    const onMissStillUnknown = await validateHarnessModel({
      harness: 'codex',
      model: 'gpt-6.9-unlisted',
      account: 'codex',
      host,
      harnessVersion: version,
      listModels,
    })
    expect(onMissStillUnknown.ok).toBe(true)
    if (onMissStillUnknown.ok) {
      expect(onMissStillUnknown.warning).toContain('gpt-6.9-unlisted')
    }
    expect(listModels).toHaveBeenCalledTimes(3)

    // Recording the model after real start adds it to the cache so next check does not warn or re-probe
    await recordLaunchedHarnessModel({
      harness: 'codex',
      model: 'gpt-6.9-unlisted',
      account: 'codex',
      host,
      harnessVersion: version,
    })
    const afterRecordedLaunch = await validateHarnessModel({
      harness: 'codex',
      model: 'gpt-6.9-unlisted',
      account: 'codex',
      host,
      harnessVersion: version,
      listModels,
    })
    expect(afterRecordedLaunch).toEqual({
      ok: true,
      resolvedModel: 'gpt-6.9-unlisted',
    })
    expect(listModels).toHaveBeenCalledTimes(3)

    // 4. Harness version change triggers cache refresh
    version = '1.1.0'
    currentModels = ['gpt-6.1-sol', 'gpt-6.9-discovered', 'gpt-6.3-versioned']
    const afterVersionChange = await validateHarnessModel({
      harness: 'codex',
      model: 'gpt-6.1-sol',
      account: 'codex',
      host,
      harnessVersion: version,
      listModels,
    })
    expect(afterVersionChange).toEqual({
      ok: true,
      resolvedModel: 'gpt-6.1-sol',
    })
    expect(listModels).toHaveBeenCalledTimes(4)

    // 5. Login fingerprint change triggers cache refresh
    await writeFile(
      authFile,
      JSON.stringify({ account_id: 'acc_2_different_size' })
    )
    const afterLoginChange = await validateHarnessModel({
      harness: 'codex',
      model: 'gpt-6.1-sol',
      account: 'codex',
      host,
      harnessVersion: version,
      listModels,
    })
    expect(afterLoginChange).toEqual({
      ok: true,
      resolvedModel: 'gpt-6.1-sol',
    })
    expect(listModels).toHaveBeenCalledTimes(5)
  })

  it('uses one cache and merge path for customRunner and real probes', async () => {
    const claudeDir = join(tempDir, '.claude')
    await mkdir(claudeDir, { recursive: true })
    await writeFile(
      join(claudeDir, 'settings.json'),
      JSON.stringify({ model: 'claude-configured-fallback' })
    )

    // Even when customRunner returns empty, the unified path falls back to configured default and merges catalog models.
    const fromEmptyRunner = await resolveHarnessModels(
      'claude',
      undefined,
      host,
      async () => [],
      {},
      { harnessVersion: '2.1.330' }
    )
    expect(fromEmptyRunner).toContain('claude-configured-fallback')
    expect(fromEmptyRunner).toContain('claude-sonnet-5-5')

    // Version matching checks the resolved version consistently without branching on whether probeVersion was injected.
    const bin = join(tempDir, 'bin')
    await mkdir(bin, { recursive: true })
    const versionFile = join(tempDir, 'codex-version.txt')
    await writeFile(versionFile, '1.0.0\n')
    await writeFile(
      join(bin, 'codex'),
      `#!/bin/sh\nif [ "$1" = "debug" ] && [ "$2" = "models" ]; then echo '{"models":[{"slug":"gpt-custom-v1"}]}'; exit 0; fi\ncat "${versionFile}"\n`,
      { mode: 0o755 }
    )
    const codexHost = { ...host, pathDirs: [bin, '/usr/bin'] }
    const runner = vi.fn(async () => ['gpt-custom-from-runner'])

    const first = await resolveHarnessModels(
      'codex',
      undefined,
      codexHost,
      runner
    )
    expect(first).toContain('gpt-custom-from-runner')
    expect(first).toContain('gpt-6.2-sol')
    expect(runner).toHaveBeenCalledTimes(1)

    // Same version hits cache without re-invoking runner
    const cached = await resolveHarnessModels(
      'codex',
      undefined,
      codexHost,
      runner
    )
    expect(cached).toContain('gpt-custom-from-runner')
    expect(runner).toHaveBeenCalledTimes(1)

    // Changing binary version invalidates cache even when probeVersion is not injected
    await writeFile(versionFile, '2.0.0\n')
    const refreshed = await resolveHarnessModels(
      'codex',
      undefined,
      codexHost,
      runner
    )
    expect(refreshed).toContain('gpt-custom-from-runner')
    expect(runner).toHaveBeenCalledTimes(2)
  })

  it('derives the same account cache key on write and read for HOME, CODEX_HOME, and CLAUDE_CONFIG_DIR installs', async () => {
    const agyHome1 = join(tempDir, 'agy-home-1')
    const agyHome2 = join(tempDir, 'agy-home-2')
    const codexHome = join(tempDir, 'codex-work')
    const claudeDir = join(tempDir, 'claude-work')

    expect(
      resolveModelCacheAccountKey('agy', 'agy', tempDir, { HOME: agyHome1 })
    ).toBe(
      resolveModelCacheAccountKey('agy', undefined, tempDir, { HOME: agyHome1 })
    )
    expect(
      resolveModelCacheAccountKey('agy', undefined, tempDir, { HOME: agyHome1 })
    ).not.toBe(
      resolveModelCacheAccountKey('agy', undefined, tempDir, { HOME: agyHome2 })
    )
    expect(resolveModelCacheAccountKey('agy', 'agy', tempDir, {})).toBe(
      'default'
    )
    expect(
      resolveModelCacheAccountKey('codex', 'codex', tempDir, {
        CODEX_HOME: codexHome,
        HOME: tempDir,
      })
    ).toBe(
      resolveModelCacheAccountKey('codex', undefined, tempDir, {
        CODEX_HOME: codexHome,
      })
    )
    expect(
      resolveModelCacheAccountKey('claude', 'claude', tempDir, {
        CLAUDE_CONFIG_DIR: claudeDir,
        HOME: tempDir,
      })
    ).toBe(
      resolveModelCacheAccountKey('claude', undefined, tempDir, {
        CLAUDE_CONFIG_DIR: claudeDir,
      })
    )

    // Recording under agyHome1 is visible only to agyHome1, not agyHome2 or default HOME.
    await recordLaunchedHarnessModel({
      harness: 'agy',
      model: 'gemini-private-1-high',
      account: 'agy',
      host,
      installEnv: { HOME: agyHome1 },
      harnessVersion: '1.5.9',
    })

    const probe1 = vi.fn(async () => ['gemini-4-argon-high'])
    const check1 = await validateHarnessModel({
      harness: 'agy',
      model: 'gemini-private-1-high',
      host,
      installEnv: { HOME: agyHome1 },
      harnessVersion: '1.5.9',
      listModels: probe1,
    })
    expect(check1).toEqual({ ok: true, resolvedModel: 'gemini-private-1-high' })
    expect(probe1).not.toHaveBeenCalled()

    const probe2 = vi.fn(async () => ['gemini-4-argon-high'])
    const check2 = await validateHarnessModel({
      harness: 'agy',
      model: 'gemini-private-1-high',
      host,
      installEnv: { HOME: agyHome2 },
      harnessVersion: '1.5.9',
      listModels: probe2,
    })
    expect(check2.ok).toBe(true)
    if (check2.ok) {
      expect(check2.warning).toContain('gemini-private-1-high')
    }
    expect(probe2).toHaveBeenCalledTimes(1)

    const probeDefault = vi.fn(async () => ['gemini-4-argon-high'])
    const checkDefault = await validateHarnessModel({
      harness: 'agy',
      model: 'gemini-private-1-high',
      host,
      harnessVersion: '1.5.9',
      listModels: probeDefault,
    })
    expect(checkDefault.ok).toBe(true)
    if (checkDefault.ok) {
      expect(checkDefault.warning).toContain('gemini-private-1-high')
    }
    expect(probeDefault).toHaveBeenCalledTimes(1)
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
          stdout: { on: () => {} },
          stderr: { on: () => {} },
          kill: () => {},
        }
      }) as unknown as typeof import('node:child_process').spawn

      await writeFile(join(tempDir, 'pnpm-lock.yaml'), '')
      const outcome = await runWorkspaceInstall(tempDir, {
        spawn: mockSpawn,
      })
      expect(outcome.ok).toBe(true)
    })

    it('kills the install of a canceled launch and answers at once', async () => {
      const kill = vi.fn()
      const mockSpawn = (() => ({
        on: () => {},
        stdout: { on: () => {} },
        stderr: { on: () => {} },
        kill,
      })) as unknown as typeof import('node:child_process').spawn
      const cancel = new AbortController()

      await writeFile(join(tempDir, 'pnpm-lock.yaml'), '')
      const installed = runWorkspaceInstall(tempDir, {
        spawn: mockSpawn,
        signal: cancel.signal,
      })
      cancel.abort()
      await expect(installed).resolves.toMatchObject({
        ok: false,
        error: 'the launch was canceled',
      })
      expect(kill).toHaveBeenCalledWith('SIGKILL')
    })

    it('resolves ok: false when pnpm install exits with non-zero code', async () => {
      const mockSpawn = (() => {
        return {
          on: (event: string, cb: (code?: number) => void) => {
            if (event === 'exit') setImmediate(() => cb(1))
          },
          stdout: { on: () => {} },
          stderr: {
            on: (event: string, cb: (d: Buffer) => void) =>
              cb(Buffer.from('ERR_PNPM_LOCKFILE_MISSING')),
          },
          kill: () => {},
        }
      }) as unknown as typeof import('node:child_process').spawn

      await writeFile(join(tempDir, 'pnpm-lock.yaml'), '')
      const outcome = await runWorkspaceInstall(tempDir, {
        spawn: mockSpawn,
      })
      expect(outcome.ok).toBe(false)
      expect(outcome.error).toContain('failed with code 1')
      expect(outcome.error).toContain('ERR_PNPM_LOCKFILE_MISSING')
    })
  })

  describe('custom HOME MCP tool detection and pre-launch profile checks', () => {
    it('registers missing 876 MCP tools for an agy profile with its own HOME before launch', async () => {
      const agyHome = join(tempDir, 'agy3-home')
      await mkdir(agyHome, { recursive: true })
      const profile: InstallRoute = {
        harness: 'agy',
        model: 'gemini-4-argon-high',
        env: { HOME: agyHome },
      }

      const missing = await runPreflight({
        route: profile,
        routeName: 'agy3',
        cwd: tempDir,
        env: host,
        probes: {
          probeVersion: async () => '1.5.9',
          listModels: async () => ['gemini-4-argon-high'],
          probeMcp: async () => null,
        },
      })
      expect(missing.ok).toBe(true)
      expect(missing.mcpToolsMissing).toBeUndefined()
      expect(missing.warning).toContain('Registered the 876 MCP server for agy')
      expect(missing.warning).toContain(agyHome)

      const cfgDir = join(agyHome, '.gemini', 'config')
      await mkdir(cfgDir, { recursive: true })
      const mcpFixture = join(tempDir, 'mcp-fixture')
      await writeFile(mcpFixture, '#!/bin/sh\nexit 0\n', { mode: 0o755 })
      await writeFile(
        join(cfgDir, 'mcp_config.json'),
        JSON.stringify({
          mcpServers: {
            '876-projects': {
              command: mcpFixture,
              args: [],
            },
          },
        })
      )
      const registered = await checkInstallMcpTools(profile, tempDir, host)
      expect(registered.status).toBe('registered')
      expect(registered.warning).toBeNull()
    })

    it('honors the install env PATH in probeHarnessVersion and rejects broken installs before launch', async () => {
      const customBin = join(tempDir, 'custom-bin')
      await mkdir(customBin, { recursive: true })
      await writeFile(join(customBin, 'agy'), '#!/bin/sh\necho "agy 2.3.4"\n', {
        mode: 0o755,
      })
      expect(
        await probeHarnessVersion(
          'agy',
          { ...host, pathDirs: [] },
          {
            PATH: customBin,
          }
        )
      ).toBe('2.3.4')

      const missingInstall = await checkLocalInstallBeforeLaunch({
        env: host,
        target: { account: 'does-not-exist', model: 'gemini-4-argon-high' },
      })
      expect(missingInstall).toMatchObject({
        ok: false,
        code: 'no-install',
      })

      const badHome = await checkLocalInstallBeforeLaunch({
        env: host,
        resolved: {
          routeName: 'agy3',
          route: {
            harness: 'agy',
            model: 'gemini-4-argon-high',
            env: { HOME: join(tempDir, 'no-such-home') },
          },
        },
      })
      expect(badHome).toMatchObject({
        ok: false,
        code: 'workspace-missing',
      })

      const badAccess = await checkLocalInstallBeforeLaunch({
        env: host,
        resolved: {
          routeName: 'agy_trusted',
          route: { harness: 'cursor', model: 'auto', access: 'trusted' },
        },
      })
      expect(badAccess).toMatchObject({
        ok: false,
        code: 'access-unsupported',
      })
    })
  })
})
