import { basename, dirname, join, resolve } from 'node:path'
import { HARNESS_LAUNCH_PROFILES } from '@876/projects/ai-catalog/seed'
import type {
  RecordDiscoveredHarnessModelsInput,
  RecordDiscoveredHarnessModelsResult,
} from '@876/projects/ai-runtime'
import type { HostEnvironment } from '../env.js'
import type { HarnessId } from '../harness.js'
import {
  detectAccounts,
  expandConfigLocation,
  normalizeConfigLocation,
  readAccountsConfig,
  readProviderAccountMetadata,
  resolveAccountEntryRef,
  resolveAccountRefFromParts,
  resolveProfileAccount,
  type AccountsConfig,
} from './accounts.js'
import { readMachineCredential } from './machine-monitor.js'
import { accountInstance } from './observer.js'
import {
  discoverHarnessModels,
  probeHarnessVersion,
  type HarnessModelDiscoveryResult,
  type ProbeVersionFn,
  type RecordedLaunchedModel,
} from './preflight.js'
import {
  readProfilesConfig,
  type LaunchProfileEntry,
  type LaunchProfilesConfig,
} from './profiles.js'

export const DEFAULT_DISCOVERED_MODELS_REPUBLISH_MS = 6 * 3_600_000

export interface MachineDiscoveryTarget {
  harness: HarnessId
  accountRef: string
  accountLabel: string
  configLocation: string | null
  profileEnv: Record<string, string>
}

export interface PublishedDiscoveryState {
  signature: string
  publishedAt: number
}

export interface SyncDiscoveredModelsResult {
  targets: number
  synced: number
  unchanged: number
  skipped: number
  failed: number
}

function isKnownLaunchHarness(harness: string): harness is HarnessId {
  return Object.hasOwn(HARNESS_LAUNCH_PROFILES, harness)
}

/**
 * Reconstructs the harness-specific environment variables (`CLAUDE_CONFIG_DIR`,
 * `CODEX_HOME`, `HOME`) needed so model discovery probes and login fingerprints
 * inspect the same account instance.
 */
export function envForAccountLocation(
  harness: HarnessId,
  configLocation: string | null | undefined,
  homeDir: string,
  explicitEnv?: Record<string, string>
): Record<string, string> {
  const env: Record<string, string> = { ...(explicitEnv ?? {}) }
  if (!configLocation || configLocation.startsWith('env:')) {
    return env
  }
  const expanded = resolve(expandConfigLocation(configLocation, homeDir))
  const resolvedHome = resolve(homeDir)
  if (harness === 'claude') {
    if (
      !env.CLAUDE_CONFIG_DIR &&
      expanded !== resolve(join(resolvedHome, '.claude'))
    ) {
      env.CLAUDE_CONFIG_DIR = expanded
    }
  } else if (harness === 'codex') {
    if (
      !env.CODEX_HOME &&
      expanded !== resolve(join(resolvedHome, '.codex'))
    ) {
      env.CODEX_HOME = expanded
    }
  } else if (harness === 'agy') {
    const agyHome =
      basename(expanded) === '.gemini' ? dirname(expanded) : expanded
    if (!env.HOME && resolve(agyHome) !== resolvedHome) {
      env.HOME = agyHome
    }
  }
  return env
}

export function buildDiscoveredModelsPayload(input: {
  machineId: string
  accountRef: string
  configLocation: string | null
  discovery: HarnessModelDiscoveryResult
}): RecordDiscoveredHarnessModelsInput {
  const hasProbedModels = input.discovery.discoveredModels.some(
    (entry) => entry.source === 'probe'
  )
  return {
    machineId: input.machineId,
    harnessKey: input.discovery.harness,
    accountRef: input.accountRef,
    mode:
      input.discovery.completeSnapshot && hasProbedModels
        ? 'snapshot'
        : 'merge',
    models: input.discovery.discoveredModels,
    harnessVersion: input.discovery.harnessVersion,
    loginFingerprint: input.discovery.loginFingerprint,
    configLocation: input.configLocation,
    discoveredAt: input.discovery.discoveredAt,
  }
}

export function buildLaunchedModelsPayload(input: {
  machineId: string
  accountRef: string
  configLocation: string | null
  recorded: RecordedLaunchedModel
}): RecordDiscoveredHarnessModelsInput {
  return {
    machineId: input.machineId,
    harnessKey: input.recorded.harness,
    accountRef: input.accountRef,
    mode: 'merge',
    models: input.recorded.models.map((rawModelIdentifier) => ({
      rawModelIdentifier,
      source: 'launch' as const,
    })),
    harnessVersion: input.recorded.harnessVersion,
    loginFingerprint: input.recorded.loginFingerprint,
    configLocation: input.configLocation,
    discoveredAt: input.recorded.recordedAt,
  }
}

/** Stable signature for deduplicating unchanged discovery reports across heartbeats. */
export function discoveryPayloadSignature(
  payload: RecordDiscoveredHarnessModelsInput
): string {
  const models = [...payload.models]
    .map((entry) => ({
      rawModelIdentifier: entry.rawModelIdentifier,
      source: entry.source ?? 'probe',
    }))
    .sort((a, b) =>
      a.rawModelIdentifier.localeCompare(b.rawModelIdentifier) ||
      a.source.localeCompare(b.source)
    )
  return JSON.stringify({
    machineId: payload.machineId,
    harnessKey: payload.harnessKey,
    accountRef: payload.accountRef,
    mode: payload.mode ?? 'snapshot',
    harnessVersion: payload.harnessVersion ?? null,
    loginFingerprint: payload.loginFingerprint ?? null,
    configLocation: payload.configLocation ?? null,
    models,
  })
}

export async function collectMachineDiscoveryTargets(
  host: HostEnvironment,
  options: {
    machineId: string
    salt: string
    probeVersion?: ProbeVersionFn
    versionCache?: Map<HarnessId, string | null>
  }
): Promise<MachineDiscoveryTarget[]> {
  const byKey = new Map<string, MachineDiscoveryTarget>()
  const addTarget = (target: MachineDiscoveryTarget) => {
    if (!target.accountRef || target.accountRef.includes('|')) return
    const key = `${target.harness}\0${target.accountRef}`
    if (!byKey.has(key)) {
      byKey.set(key, target)
    }
  }

  // 1. Configured instances in ~/.876/accounts.json
  const accountsConfig = await readAccountsConfig(host.homeDir).catch(
    (): AccountsConfig => ({
      accounts: {},
      instances: {},
    })
  )
  for (const instance of Object.values(accountsConfig.instances)) {
    if (!isKnownLaunchHarness(instance.harness)) continue
    const account = Object.hasOwn(accountsConfig.accounts, instance.accountKey)
      ? accountsConfig.accounts[instance.accountKey]
      : undefined
    if (!account) continue
    const resolved = await resolveAccountEntryRef({
      homeDir: host.homeDir,
      account,
      instance,
      salt: options.salt,
      machineId: options.machineId,
    })
    if (!resolved.accountRef) continue
    const configLocation = instance.configDir
      ? normalizeConfigLocation(instance.configDir, host.homeDir)
      : instance.apiKeyEnv
        ? `env:${instance.apiKeyEnv}`
        : accountInstance(instance.harness, instance.env ?? {}, host.homeDir)
    const profileEnv = envForAccountLocation(
      instance.harness,
      instance.configDir ?? null,
      host.homeDir,
      instance.env
    )
    addTarget({
      harness: instance.harness,
      accountRef: resolved.accountRef,
      accountLabel: account.accountKey,
      configLocation,
      profileEnv,
    })
  }

  // 2. Launch profiles in ~/.876/profiles.json
  const profilesConfig = await readProfilesConfig(host).catch(
    (): LaunchProfilesConfig => ({
      profiles: {},
    })
  )
  for (const profile of Object.values(profilesConfig.profiles)) {
    if (profile.runtime === 't3' || !isKnownLaunchHarness(profile.harness)) {
      continue
    }
    const resolved = await resolveProfileAccount(host, profile, {
      salt: options.salt,
      machineId: options.machineId,
    })
    if (!resolved.accountRef) continue
    const configLocation = accountInstance(
      profile.harness,
      profile.env ?? {},
      host.homeDir
    )
    addTarget({
      harness: profile.harness,
      accountRef: resolved.accountRef,
      accountLabel: resolved.label,
      configLocation,
      profileEnv: { ...(profile.env ?? {}) },
    })
  }

  // 3. Auto-detected harness accounts on disk
  const detected = await detectAccounts(host, {
    machineId: options.machineId,
    salt: options.salt,
  }).catch(() => [])
  for (const item of detected) {
    if (!isKnownLaunchHarness(item.harness) || !item.accountRef) continue
    addTarget({
      harness: item.harness,
      accountRef: item.accountRef,
      accountLabel: item.accountKey,
      configLocation: item.configLocation,
      profileEnv: envForAccountLocation(
        item.harness,
        item.configLocation,
        host.homeDir
      ),
    })
  }

  // 4. Installed probe-capable harnesses without an explicit account directory yet
  const probeVersionFn = options.probeVersion ?? probeHarnessVersion
  const versionCache = options.versionCache ?? new Map<HarnessId, string | null>()
  const representedHarnesses = new Set(
    Array.from(byKey.values(), (target) => target.harness)
  )
  for (const [id, profile] of Object.entries(HARNESS_LAUNCH_PROFILES)) {
    if (!profile.probes?.models) continue
    const harness = id as HarnessId
    if (representedHarnesses.has(harness)) continue
    let version = versionCache.get(harness)
    if (version === undefined) {
      version = await probeVersionFn(harness, host).catch(() => null)
      versionCache.set(harness, version)
    }
    if (version === null) continue
    const configLocation = accountInstance(harness, {}, host.homeDir) ?? '~'
    const metadata = await readProviderAccountMetadata({
      harness,
      configDir: configLocation,
      homeDir: host.homeDir,
    })
    const resolved = resolveAccountRefFromParts({
      salt: options.salt,
      machineId: options.machineId,
      providerKey: metadata.providerKey,
      kind: metadata.kind,
      providerAccountId: metadata.providerAccountId,
      hashIdentity: metadata.hashIdentity,
      configLocation,
      accountKey: harness,
      confidence: metadata.confidence,
    })
    if (!resolved.accountRef) continue
    addTarget({
      harness,
      accountRef: resolved.accountRef,
      accountLabel: harness,
      configLocation,
      profileEnv: {},
    })
  }

  return Array.from(byKey.values())
}

/**
 * Discovers harness models per account on this machine (reusing `preflight.ts`
 * probes and cache) and pushes changed snapshots to the server model catalog.
 */
export async function syncDiscoveredModelsToApi(options: {
  host: HostEnvironment
  machineId: string
  salt: string
  recordDiscoveredModels: (
    input: RecordDiscoveredHarnessModelsInput
  ) => Promise<RecordDiscoveredHarnessModelsResult | null>
  probeVersion?: ProbeVersionFn
  listModels?: (
    harnessId: HarnessId,
    account?: string
  ) => Promise<string[] | null>
  forceRefresh?: boolean
  now?: () => number
  lastPublished?: Map<string, PublishedDiscoveryState>
  republishIntervalMs?: number
  log?: (message: string) => void
}): Promise<SyncDiscoveredModelsResult> {
  const probeVersionFn = options.probeVersion ?? probeHarnessVersion
  const versionCache = new Map<HarnessId, string | null>()
  const targets = await collectMachineDiscoveryTargets(options.host, {
    machineId: options.machineId,
    salt: options.salt,
    probeVersion: probeVersionFn,
    versionCache,
  })
  const nowMs = (options.now ?? Date.now)()
  const republishMs =
    options.republishIntervalMs ?? DEFAULT_DISCOVERED_MODELS_REPUBLISH_MS

  let synced = 0
  let unchanged = 0
  let skipped = 0
  let failed = 0

  for (const target of targets) {
    let version = versionCache.get(target.harness)
    if (version === undefined) {
      version = await probeVersionFn(target.harness, options.host).catch(
        () => null
      )
      versionCache.set(target.harness, version)
    }
    if (version === null) {
      skipped += 1
      continue
    }

    let discovery: HarnessModelDiscoveryResult
    try {
      discovery = await discoverHarnessModels(
        target.harness,
        target.accountLabel,
        options.host,
        options.listModels,
        target.profileEnv,
        {
          harnessVersion: version,
          ...(options.forceRefresh ? { forceRefresh: true } : {}),
        }
      )
    } catch (error) {
      failed += 1
      options.log?.(
        `Model discovery failed for ${target.harness}: ${error instanceof Error ? error.message : String(error)}`
      )
      continue
    }

    if (discovery.discoveredModels.length === 0) {
      skipped += 1
      continue
    }

    const payload = buildDiscoveredModelsPayload({
      machineId: options.machineId,
      accountRef: target.accountRef,
      configLocation: target.configLocation,
      discovery,
    })
    const key = `${target.harness}\0${target.accountRef}`
    const signature = discoveryPayloadSignature(payload)
    const previous = options.lastPublished?.get(key)
    if (
      previous &&
      previous.signature === signature &&
      nowMs - previous.publishedAt < republishMs
    ) {
      unchanged += 1
      continue
    }

    try {
      const result = await options.recordDiscoveredModels(payload)
      if (result) {
        options.lastPublished?.set(key, { signature, publishedAt: nowMs })
        synced += 1
      } else {
        failed += 1
      }
    } catch (error) {
      failed += 1
      options.log?.(
        `Model catalog sync failed for ${target.harness}: ${error instanceof Error ? error.message : String(error)}`
      )
    }
  }

  return {
    targets: targets.length,
    synced,
    unchanged,
    skipped,
    failed,
  }
}

/**
 * Best-effort single-profile reporter called after preflight refreshes models
 * on a miss, version change, or login change. Fails open when un-enrolled.
 */
export async function reportProfileDiscoveryToApi(options: {
  host: HostEnvironment
  profile: LaunchProfileEntry
  discovery: HarnessModelDiscoveryResult
  env?: Record<string, string | undefined>
  recordDiscoveredModels: (
    input: RecordDiscoveredHarnessModelsInput
  ) => Promise<unknown>
}): Promise<boolean> {
  if (options.discovery.discoveredModels.length === 0) {
    return false
  }
  const cred = await readMachineCredential(options.host.homeDir)
  if (!cred?.machineId || !cred.accountRefSalt) {
    return false
  }
  const resolvedAccount = await resolveProfileAccount(
    options.host,
    options.profile,
    {
      env: options.env,
      salt: cred.accountRefSalt,
      machineId: cred.machineId,
    }
  )
  if (!resolvedAccount.accountRef || resolvedAccount.accountRef.includes('|')) {
    return false
  }
  const configLocation = accountInstance(
    options.profile.harness,
    { ...(options.env ?? {}), ...(options.profile.env ?? {}) },
    options.host.homeDir
  )
  const payload = buildDiscoveredModelsPayload({
    machineId: cred.machineId,
    accountRef: resolvedAccount.accountRef,
    configLocation,
    discovery: options.discovery,
  })
  await options.recordDiscoveredModels(payload)
  return true
}
