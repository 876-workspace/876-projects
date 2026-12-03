import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  RecordDiscoveredHarnessModelsInput,
  RecordDiscoveredHarnessModelsResult,
} from '@876/projects/ai-runtime'
import type { HostEnvironment } from '../env.js'
import type { HarnessId } from '../harness.js'
import {
  buildDiscoveredModelsPayload,
  collectMachineDiscoveryTargets,
  envForAccountLocation,
  reportProfileDiscoveryToApi,
  syncDiscoveredModelsToApi,
  type PublishedDiscoveryState,
} from './model-catalog-sync.js'
import {
  discoverHarnessModels,
  probeHarnessVersion,
  recordLaunchedHarnessModel,
} from './preflight.js'

let tempDir: string
let host: HostEnvironment

beforeEach(async () => {
  tempDir = await mkdtemp(join(tmpdir(), '876-model-sync-'))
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

function makeServerAck(
  input: RecordDiscoveredHarnessModelsInput
): RecordDiscoveredHarnessModelsResult {
  return {
    object: 'projects.ai-discovered-harness-models-sync',
    machineId: input.machineId,
    harnessKey: input.harnessKey,
    accountRef: input.accountRef,
    recorded: input.models.length,
    markedMissing: 0,
    observationsCreatedOrUpdated: 0,
    items: [],
  }
}

describe('model-catalog-sync', () => {
  it('reconstructs account-scoped env vars for claude, codex, and agy config locations', () => {
    expect(
      envForAccountLocation('claude', '~/.claude-account2', tempDir)
    ).toEqual({
      CLAUDE_CONFIG_DIR: join(tempDir, '.claude-account2'),
    })
    expect(envForAccountLocation('claude', '~/.claude', tempDir)).toEqual({})
    expect(envForAccountLocation('codex', '~/.codex-work', tempDir)).toEqual({
      CODEX_HOME: join(tempDir, '.codex-work'),
    })
    expect(
      envForAccountLocation('agy', '~/agy2-home/.gemini', tempDir)
    ).toEqual({
      HOME: join(tempDir, 'agy2-home'),
    })
    expect(envForAccountLocation('agy', '~/.gemini', tempDir)).toEqual({})
  })

  it('discovers and syncs models per machine and per account, excluding static compiled seed models', async () => {
    const bin = join(tempDir, 'bin')
    await mkdir(bin, { recursive: true })
    await mkdir(join(tempDir, '.codex'), { recursive: true })
    await mkdir(join(tempDir, '.codex-account2'), { recursive: true })
    await mkdir(join(tempDir, 'agy2-home', '.gemini'), { recursive: true })
    await mkdir(join(tempDir, '.claude'), { recursive: true })

    await writeFile(
      join(tempDir, '.codex', 'auth.json'),
      JSON.stringify({ tokens: { account_id: 'openai_acct_1' } })
    )
    await writeFile(
      join(tempDir, '.codex-account2', 'auth.json'),
      JSON.stringify({ tokens: { account_id: 'openai_acct_2' } })
    )
    await writeFile(
      join(tempDir, 'agy2-home', '.gemini', 'google_accounts.json'),
      JSON.stringify({ googleAccountId: 'google_acct_2' })
    )
    await writeFile(
      join(tempDir, '.claude', '.claude.json'),
      JSON.stringify({ oauthAccount: { accountUuid: 'anthropic_acct_1' } })
    )
    await writeFile(
      join(tempDir, '.claude', 'settings.json'),
      JSON.stringify({ model: 'claude-custom-unseen-6' })
    )

    // Codex binary returns different models depending on CODEX_HOME
    await writeFile(
      join(bin, 'codex'),
      `#!/bin/sh
if [ "$1" = "--version" ]; then echo "codex 1.4.0"; exit 0; fi
if [ "$1" = "debug" ] && [ "$2" = "models" ]; then
  if [ "$CODEX_HOME" = "${join(tempDir, '.codex-account2')}" ]; then
    echo '{"models":[{"slug":"gpt-6-astra"},{"slug":"gpt-7-account2-only"}]}'
  else
    echo '{"models":[{"slug":"gpt-6-astra"},{"slug":"gpt-7-account1-only"}]}'
  fi
  exit 0
fi
exit 1
`,
      { mode: 0o755 }
    )
    // Agy binary returns account-specific models based on HOME
    await writeFile(
      join(bin, 'agy'),
      `#!/bin/sh
if [ "$1" = "--version" ]; then echo "agy 2.1.0"; exit 0; fi
if [ "$1" = "models" ]; then
  if [ "$HOME" = "${join(tempDir, 'agy2-home')}" ]; then
    echo "gemini-4-neon-xhigh"
  else
    echo "gemini-4-argon-high"
  fi
  exit 0
fi
exit 1
`,
      { mode: 0o755 }
    )
    // Claude binary exists (no listing probe; uses settings.json + launched models)
    await writeFile(
      join(bin, 'claude'),
      `#!/bin/sh
if [ "$1" = "--version" ]; then echo "claude 2.5.0"; exit 0; fi
exit 0
`,
      { mode: 0o755 }
    )

    const testHost: HostEnvironment = {
      ...host,
      pathDirs: [bin, '/usr/bin'],
    }
    const hermeticProbeVersion = (harness: HarnessId, h: HostEnvironment) =>
      harness === 'codex' || harness === 'agy' || harness === 'claude'
        ? probeHarnessVersion(harness, h)
        : Promise.resolve(null)
    const recorded: RecordDiscoveredHarnessModelsInput[] = []
    const lastPublished = new Map<string, PublishedDiscoveryState>()
    const nowMs = 1_795_000_000_000

    const first = await syncDiscoveredModelsToApi({
      host: testHost,
      machineId: 'machine_hz_main',
      salt: 'tenant_salt_xyz',
      probeVersion: hermeticProbeVersion,
      recordDiscoveredModels: async (payload) => {
        recorded.push(payload)
        return makeServerAck(payload)
      },
      now: () => nowMs,
      lastPublished,
    })

    expect(first.failed).toBe(0)
    expect(first.synced).toBe(4) // 2 codex accounts + 1 agy2 account + 1 claude account

    const codexPayloads = recorded.filter((p) => p.harnessKey === 'codex')
    expect(codexPayloads).toHaveLength(2)
    expect(codexPayloads[0]!.accountRef).not.toBe(codexPayloads[1]!.accountRef)

    const codex1 = codexPayloads.find((p) => p.configLocation === '~/.codex')!
    const codex2 = codexPayloads.find(
      (p) => p.configLocation === '~/.codex-account2'
    )!
    expect(codex1.mode).toBe('snapshot')
    expect(codex1.harnessVersion).toBe('1.4.0')
    expect(codex1.models).toEqual([
      { rawModelIdentifier: 'gpt-6-astra', source: 'probe' },
      { rawModelIdentifier: 'gpt-7-account1-only', source: 'probe' },
    ])
    // Compiled static seed models (e.g. gpt-6-luna) must NOT be uploaded as discovered
    expect(
      codex1.models.some((m) => m.rawModelIdentifier === 'gpt-6-luna')
    ).toBe(false)

    expect(codex2.models).toEqual([
      { rawModelIdentifier: 'gpt-6-astra', source: 'probe' },
      { rawModelIdentifier: 'gpt-7-account2-only', source: 'probe' },
    ])

    const agy2 = recorded.find((p) => p.harnessKey === 'agy')!
    expect(agy2.mode).toBe('snapshot')
    expect(agy2.configLocation).toBe('~/agy2-home/.gemini')
    expect(agy2.models).toEqual([
      { rawModelIdentifier: 'gemini-4-neon-xhigh', source: 'probe' },
    ])

    const claude = recorded.find((p) => p.harnessKey === 'claude')!
    expect(claude.mode).toBe('merge')
    expect(claude.models).toEqual([
      { rawModelIdentifier: 'claude-custom-unseen-6', source: 'config' },
    ])

    // Repeating sync immediately without changes skips re-POSTing (signature dedupe)
    const second = await syncDiscoveredModelsToApi({
      host: testHost,
      machineId: 'machine_hz_main',
      salt: 'tenant_salt_xyz',
      probeVersion: hermeticProbeVersion,
      recordDiscoveredModels: async (payload) => {
        recorded.push(payload)
        return makeServerAck(payload)
      },
      now: () => nowMs + 60_000,
      lastPublished,
    })
    expect(second.synced).toBe(0)
    expect(second.unchanged).toBe(4)
    expect(recorded).toHaveLength(4)

    // Recording a newly launched model on Claude updates the cache and triggers a fresh sync
    await recordLaunchedHarnessModel({
      harness: 'claude',
      model: 'claude-opus-6-unseen',
      account: 'claude',
      host: testHost,
      harnessVersion: '2.5.0',
    })
    const third = await syncDiscoveredModelsToApi({
      host: testHost,
      machineId: 'machine_hz_main',
      salt: 'tenant_salt_xyz',
      probeVersion: hermeticProbeVersion,
      recordDiscoveredModels: async (payload) => {
        recorded.push(payload)
        return makeServerAck(payload)
      },
      now: () => nowMs + 120_000,
      lastPublished,
    })
    expect(third.synced).toBe(1)
    expect(third.unchanged).toBe(3)
    const updatedClaude = recorded.at(-1)!
    expect(updatedClaude.harnessKey).toBe('claude')
    expect(updatedClaude.models).toEqual(
      expect.arrayContaining([
        { rawModelIdentifier: 'claude-custom-unseen-6', source: 'config' },
        { rawModelIdentifier: 'claude-opus-6-unseen', source: 'launch' },
      ])
    )
  })

  it('skips uninstalled harnesses and handles probe-capable harnesses without accounts.json', async () => {
    const probeVersion = vi.fn(async (harness: HarnessId) =>
      harness === 'opencode' ? '0.9.0' : null
    )
    const listModels = vi.fn(async (harness: HarnessId) =>
      harness === 'opencode' ? ['openrouter/new-model-9'] : null
    )
    const targets = await collectMachineDiscoveryTargets(host, {
      machineId: 'machine_fresh',
      salt: 'salt_fresh',
      probeVersion,
    })
    expect(targets).toHaveLength(1)
    expect(targets[0]!.harness).toBe('opencode')

    const sent: RecordDiscoveredHarnessModelsInput[] = []
    const summary = await syncDiscoveredModelsToApi({
      host,
      machineId: 'machine_fresh',
      salt: 'salt_fresh',
      probeVersion,
      listModels,
      recordDiscoveredModels: async (payload) => {
        sent.push(payload)
        return makeServerAck(payload)
      },
    })
    expect(summary.synced).toBe(1)
    expect(sent[0]).toMatchObject({
      machineId: 'machine_fresh',
      harnessKey: 'opencode',
      mode: 'snapshot',
      models: [{ rawModelIdentifier: 'openrouter/new-model-9', source: 'probe' }],
    })
  })

  it('reports single-profile preflight discovery when enrolled and fails open when unenrolled', async () => {
    const discovery = await discoverHarnessModels(
      'codex',
      'codex',
      host,
      async () => ['gpt-7-fresh'],
      {},
      { harnessVersion: '1.5.0' }
    )
    const send = vi.fn(async () => ({}))

    // Unenrolled: fails open and returns false
    expect(
      await reportProfileDiscoveryToApi({
        host,
        profile: { harness: 'codex', model: 'gpt-7-fresh', account: 'codex' },
        discovery,
        recordDiscoveredModels: send,
      })
    ).toBe(false)
    expect(send).not.toHaveBeenCalled()

    // Enrolled: sends payload with machineId and salted accountRef
    await mkdir(join(tempDir, '.876'), { recursive: true })
    await writeFile(
      join(tempDir, '.876', 'machine-credential.json'),
      JSON.stringify({
        machineId: 'machine_enrolled',
        credential: 'machine_secret',
        accountRefSalt: 'tenant_salt_1',
      })
    )
    expect(
      await reportProfileDiscoveryToApi({
        host,
        profile: { harness: 'codex', model: 'gpt-7-fresh', account: 'codex' },
        discovery,
        recordDiscoveredModels: send,
      })
    ).toBe(true)
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        machineId: 'machine_enrolled',
        harnessKey: 'codex',
        mode: 'snapshot',
        models: [{ rawModelIdentifier: 'gpt-7-fresh', source: 'probe' }],
      })
    )
  })

  it('only sends snapshot mode when a probe succeeded with models, and uses merge or skips otherwise', async () => {
    const baseDiscovery = {
      harness: 'codex' as const,
      accountKey: 'default',
      harnessVersion: '1.5.0',
      loginFingerprint: 'fp_1',
      discoveredAt: 1_795_000_000,
      allModels: [],
      refreshed: true,
    }

    // Successful probe -> snapshot
    expect(
      buildDiscoveredModelsPayload({
        machineId: 'machine_1',
        accountRef: 'acct_1',
        configLocation: '~/.codex',
        discovery: {
          ...baseDiscovery,
          completeSnapshot: true,
          discoveredModels: [
            { rawModelIdentifier: 'gpt-6-astra', source: 'probe' },
          ],
        },
      }).mode
    ).toBe('snapshot')

    // Empty discovery even with completeSnapshot: true -> merge (never empty snapshot)
    expect(
      buildDiscoveredModelsPayload({
        machineId: 'machine_1',
        accountRef: 'acct_1',
        configLocation: '~/.codex',
        discovery: {
          ...baseDiscovery,
          completeSnapshot: true,
          discoveredModels: [],
        },
      }).mode
    ).toBe('merge')

    // Only config/launch entries without probe entries -> merge
    expect(
      buildDiscoveredModelsPayload({
        machineId: 'machine_1',
        accountRef: 'acct_1',
        configLocation: '~/.codex',
        discovery: {
          ...baseDiscovery,
          completeSnapshot: true,
          discoveredModels: [
            { rawModelIdentifier: 'gpt-6-config', source: 'config' },
          ],
        },
      }).mode
    ).toBe('merge')

    // Failed probe (completeSnapshot: false) -> merge
    expect(
      buildDiscoveredModelsPayload({
        machineId: 'machine_1',
        accountRef: 'acct_1',
        configLocation: '~/.codex',
        discovery: {
          ...baseDiscovery,
          completeSnapshot: false,
          discoveredModels: [
            { rawModelIdentifier: 'gpt-6-config', source: 'config' },
          ],
        },
      }).mode
    ).toBe('merge')

    // reportProfileDiscoveryToApi skips empty snapshots even if completeSnapshot is true
    await mkdir(join(tempDir, '.876'), { recursive: true })
    await writeFile(
      join(tempDir, '.876', 'machine-credential.json'),
      JSON.stringify({
        machineId: 'machine_enrolled',
        credential: 'machine_secret',
        accountRefSalt: 'tenant_salt_1',
      })
    )
    const send = vi.fn(async () => ({}))
    expect(
      await reportProfileDiscoveryToApi({
        host,
        profile: { harness: 'codex', model: 'gpt-6-astra', account: 'codex' },
        discovery: {
          ...baseDiscovery,
          completeSnapshot: true,
          discoveredModels: [],
        },
        recordDiscoveredModels: send,
      })
    ).toBe(false)
    expect(send).not.toHaveBeenCalled()
  })

  it('sends merge when a probe fails or returns empty with config fallback, and skips when nothing is discovered', async () => {
    await mkdir(join(tempDir, '.codex'), { recursive: true })
    await writeFile(
      join(tempDir, '.codex', 'auth.json'),
      JSON.stringify({ tokens: { account_id: 'openai_acct_fail' } })
    )

    const probeVersion = vi.fn(async (harness: HarnessId) =>
      harness === 'codex' ? '1.6.0' : null
    )

    // 1. Failed probe (null) with no config/launch fallback -> skipped, nothing posted
    const postedWhenEmpty: RecordDiscoveredHarnessModelsInput[] = []
    const failedEmpty = await syncDiscoveredModelsToApi({
      host,
      machineId: 'machine_1',
      salt: 'salt_1',
      probeVersion,
      listModels: async () => null,
      recordDiscoveredModels: async (payload) => {
        postedWhenEmpty.push(payload)
        return makeServerAck(payload)
      },
    })
    expect(failedEmpty).toMatchObject({
      targets: 1,
      synced: 0,
      skipped: 1,
      failed: 0,
    })
    expect(postedWhenEmpty).toHaveLength(0)

    // 2. Empty probe ([]) with no config/launch fallback -> skipped, nothing posted
    const emptyProbe = await syncDiscoveredModelsToApi({
      host,
      machineId: 'machine_1',
      salt: 'salt_1',
      probeVersion,
      listModels: async () => [],
      recordDiscoveredModels: async (payload) => {
        postedWhenEmpty.push(payload)
        return makeServerAck(payload)
      },
    })
    expect(emptyProbe).toMatchObject({
      targets: 1,
      synced: 0,
      skipped: 1,
      failed: 0,
    })
    expect(postedWhenEmpty).toHaveLength(0)

    // 3. Failed probe (null) with local config.toml default model -> sends merge, never snapshot
    await writeFile(
      join(tempDir, '.codex', 'config.toml'),
      'model = "gpt-6-from-config"\n'
    )
    const postedOnFailedProbe: RecordDiscoveredHarnessModelsInput[] = []
    const failedWithConfig = await syncDiscoveredModelsToApi({
      host,
      machineId: 'machine_1',
      salt: 'salt_1',
      probeVersion,
      listModels: async () => null,
      forceRefresh: true,
      recordDiscoveredModels: async (payload) => {
        postedOnFailedProbe.push(payload)
        return makeServerAck(payload)
      },
    })
    expect(failedWithConfig).toMatchObject({
      targets: 1,
      synced: 1,
      skipped: 0,
      failed: 0,
    })
    expect(postedOnFailedProbe).toHaveLength(1)
    expect(postedOnFailedProbe[0]).toMatchObject({
      harnessKey: 'codex',
      mode: 'merge',
      models: [{ rawModelIdentifier: 'gpt-6-from-config', source: 'config' }],
    })

    // 4. Empty probe ([]) with local config.toml default model -> sends merge, never snapshot
    const postedOnEmptyProbe: RecordDiscoveredHarnessModelsInput[] = []
    const emptyWithConfig = await syncDiscoveredModelsToApi({
      host,
      machineId: 'machine_1',
      salt: 'salt_1',
      probeVersion,
      listModels: async () => [],
      forceRefresh: true,
      recordDiscoveredModels: async (payload) => {
        postedOnEmptyProbe.push(payload)
        return makeServerAck(payload)
      },
    })
    expect(emptyWithConfig.synced).toBe(1)
    expect(postedOnEmptyProbe).toHaveLength(1)
    expect(postedOnEmptyProbe[0]).toMatchObject({
      harnessKey: 'codex',
      mode: 'merge',
      models: [{ rawModelIdentifier: 'gpt-6-from-config', source: 'config' }],
    })

    // 5. Successful probe -> sends snapshot
    const postedOnSuccess: RecordDiscoveredHarnessModelsInput[] = []
    const succeeded = await syncDiscoveredModelsToApi({
      host,
      machineId: 'machine_1',
      salt: 'salt_1',
      probeVersion,
      listModels: async () => ['gpt-6-astra', 'gpt-7-live'],
      forceRefresh: true,
      recordDiscoveredModels: async (payload) => {
        postedOnSuccess.push(payload)
        return makeServerAck(payload)
      },
    })
    expect(succeeded.synced).toBe(1)
    expect(postedOnSuccess).toHaveLength(1)
    expect(postedOnSuccess[0]).toMatchObject({
      harnessKey: 'codex',
      mode: 'snapshot',
      models: [
        { rawModelIdentifier: 'gpt-6-astra', source: 'probe' },
        { rawModelIdentifier: 'gpt-7-live', source: 'probe' },
      ],
    })
  })
})
