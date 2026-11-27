import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { z } from 'zod'
import { HARNESS_LAUNCH_PROFILES } from '@876/projects/ai-catalog/seed'
import {
  buildRouteHealthScopeKey,
  type AgentRouteHealth,
} from '@876/projects/route-health'
import {
  checkModelPolicy,
  type ModelPolicyRules,
} from '@876/projects/delegation-policy'
import { formatModelSelector, type BriefSize } from '@876/projects/preferences'
import type { HostEnvironment } from '../env.js'
import type { HarnessId } from '../harness.js'
import { TRUSTED_ACCESS_FLAGS } from '../harnesses/command.js'
import { isValidModelToken } from '../model-token.js'
import { inferAccountLabelFromEnv, resolveProfileAccount } from './accounts.js'
import { createBucketMap, type BucketMap } from './buckets.js'

export const launchProfileEntrySchema = z
  .strictObject({
    runtime: z.enum(['process', 't3']).optional(),
    environmentUrl: z.string().trim().url().optional(),
    providerInstanceId: z.string().trim().min(1).optional(),
    workspaceStrategy: z
      .enum(['worktree', 'existing_worktree', 'root'])
      .optional(),
    harness: z.string().min(1) as z.ZodType<HarnessId>,
    account: z.string().trim().min(1).optional(),
    model: z
      .string()
      .trim()
      .min(1)
      .refine(
        isValidModelToken,
        'Model must be a single non-empty value and must not start with "-".'
      ),
    effort: z.string().trim().min(1).optional(),
    access: z.enum(['standard', 'trusted']).optional(),
    env: z.record(z.string().min(1), z.string()).optional(),
    args: z.array(z.string()).optional(),
    minMemoryMb: z.number().int().positive().optional(),
    authCheck: z.array(z.string()).optional(),
    maxRuntimeMs: z.number().int().positive().optional(),
  })
  .refine((entry) => entry.runtime !== 't3' || entry.environmentUrl, {
    message: 'A t3 profile needs environmentUrl.',
    path: ['environmentUrl'],
  })
export type LaunchProfileEntry = z.infer<typeof launchProfileEntrySchema>

export const launchProfilesConfigSchema = z.strictObject({
  profiles: z.record(z.string().min(1), launchProfileEntrySchema).default({}),
})
export type LaunchProfilesConfig = z.infer<typeof launchProfilesConfigSchema>

const SECRET_VALUE_PATTERNS = [
  /\b(?:sk|pk|rk)[-_](?:live|test|ant|proj)?[-_]?[A-Za-z0-9_-]{16,}\b/i,
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/,
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bAIza[0-9A-Za-z_-]{30,}\b/,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}\b/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/i,
]

export function checkSecretLookingEnv(
  envMap: Record<string, string> | undefined
): string[] {
  if (!envMap) return []
  const warnings: string[] = []
  for (const [key, val] of Object.entries(envMap)) {
    if (!val || typeof val !== 'string') continue
    const looksLikeSecret =
      SECRET_VALUE_PATTERNS.some((pat) => pat.test(val)) ||
      (/(?:secret|token|password|api[_-]?key|credential)/i.test(key) &&
        val.length >= 8 &&
        !val.startsWith('/') &&
        !val.startsWith('.'))
    if (looksLikeSecret) {
      warnings.push(
        `Warning: env value for "${key}" looks like a secret. Profiles should use auth commands or standard config instead of hardcoded secrets.`
      )
    }
  }
  return warnings
}

export function getProfilesConfigPath(env: HostEnvironment): string {
  return join(env.homeDir, '.876', 'profiles.json')
}

export async function readProfilesConfig(
  env: HostEnvironment
): Promise<LaunchProfilesConfig> {
  const filePath = getProfilesConfigPath(env)
  try {
    const raw = await readFile(filePath, 'utf8')
    const parsed = JSON.parse(raw)
    return launchProfilesConfigSchema.parse(parsed)
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 'ENOENT'
    ) {
      return { profiles: {} }
    }
    throw error
  }
}

export async function writeProfilesConfig(
  env: HostEnvironment,
  config: LaunchProfilesConfig
): Promise<void> {
  const filePath = getProfilesConfigPath(env)
  const dir = dirname(filePath)
  await mkdir(dir, { recursive: true, mode: 0o700 })
  const content = JSON.stringify(config, null, 2) + '\n'
  await writeFile(filePath, content, { mode: 0o600 })
  await chmod(filePath, 0o600).catch(() => {})
}

export async function listProfiles(
  env: HostEnvironment
): Promise<Record<string, LaunchProfileEntry>> {
  const config = await readProfilesConfig(env)
  return config.profiles
}

export async function getProfile(
  env: HostEnvironment,
  name: string
): Promise<LaunchProfileEntry | null> {
  const config = await readProfilesConfig(env)
  return config.profiles[name] ?? null
}

export function checkStandardAccessWarning(
  entry: Pick<LaunchProfileEntry, 'harness' | 'access' | 'runtime'>
): string | null {
  if (entry.runtime === 't3') return null
  const trustedFlag = TRUSTED_ACCESS_FLAGS[entry.harness]
  if (!trustedFlag || entry.access === 'trusted') return null
  return `Warning: ${entry.harness} profile uses standard access (writes require interactive approval). Pass --access trusted to allow writes without approval (headless eight76 run launches pass ${trustedFlag} automatically).`
}

export function checkMissingAccountWarning(
  entry: Pick<LaunchProfileEntry, 'harness' | 'account' | 'env' | 'runtime'>,
  homeDir: string
): string | null {
  if (entry.runtime === 't3' || entry.account || !entry.env) return null
  const cleanHome = homeDir.replace(/\/+$/, '')
  const overrideVar =
    entry.harness === 'claude' && entry.env.CLAUDE_CONFIG_DIR?.trim()
      ? 'CLAUDE_CONFIG_DIR'
      : entry.harness === 'codex' && entry.env.CODEX_HOME?.trim()
        ? 'CODEX_HOME'
        : entry.env.HOME?.trim() &&
            entry.env.HOME.trim().replace(/\/+$/, '') !== cleanHome
          ? 'HOME'
          : null
  if (!overrideVar) return null
  const inferred =
    inferAccountLabelFromEnv(entry.harness, entry.env, homeDir) ?? entry.harness
  return `Warning: profile overrides ${overrideVar} without setting account (inferred "${inferred}"). Pass --account ${inferred} so quota and route tracking stay isolated.`
}

export async function addProfile(
  env: HostEnvironment,
  name: string,
  entry: LaunchProfileEntry
): Promise<string[]> {
  const validated = launchProfileEntrySchema.parse(entry)
  const warnings = checkSecretLookingEnv(validated.env)
  const accessWarning = checkStandardAccessWarning(validated)
  if (accessWarning) warnings.push(accessWarning)
  const accountWarning = checkMissingAccountWarning(validated, env.homeDir)
  if (accountWarning) warnings.push(accountWarning)
  const config = await readProfilesConfig(env)
  config.profiles[name] = validated
  await writeProfilesConfig(env, config)
  return warnings
}

export async function removeProfile(
  env: HostEnvironment,
  name: string
): Promise<boolean> {
  const config = await readProfilesConfig(env)
  if (!(name in config.profiles)) return false
  delete config.profiles[name]
  await writeProfilesConfig(env, config)
  return true
}

/**
 * Whether a route is suspended. A model matches through its bucket, so one
 * Sonnet failure suspends Opus on the same account but not a model in another
 * bucket; `null`/`*` account or model is a wildcard.
 */
export function isRouteSuspended(
  harness: string,
  accountRef: string | undefined | null,
  model: string | undefined | null,
  suspendedRoutes: AgentRouteHealth[] = [],
  now: number = Math.floor(Date.now() / 1000),
  buckets: BucketMap = createBucketMap()
): { suspended: boolean; record?: AgentRouteHealth } {
  const bucket = buckets.bucketOf(harness, model)
  for (const record of suspendedRoutes) {
    if (record.status !== 'suspended') continue
    if (record.resetAt !== null && record.resetAt <= now) continue
    if (record.reason === 'quota' && record.resetAt === null && now - record.observedAt >= 1800) continue
    if (record.harnessKey !== harness) continue

    const accountMatches =
      record.accountRef === null ||
      record.accountRef === '*' ||
      record.accountRef === (accountRef ?? null) ||
      (!record.accountRef && !accountRef)

    const modelMatches = record.bucket
      ? record.bucket === bucket
      : record.model === null ||
        record.model === '*' ||
        record.model === (model ?? null) ||
        (!record.model && !model) ||
        (record.reason === 'quota' && !!record.model &&
          !!model &&
          buckets.bucketOf(harness, record.model) === bucket)

    if (accountMatches && modelMatches) {
      return { suspended: true, record }
    }
  }
  return { suspended: false }
}

export class ProfileResolutionError extends Error {
  constructor(
    public readonly code:
      | 'profile-not-found'
      | 'route-suspended'
      | 'no-healthy-route'
      | 'route-unavailable',
    message: string,
    public readonly details: Record<string, unknown> = {}
  ) {
    super(message)
    this.name = 'ProfileResolutionError'
  }
}

export interface TargetSpec {
  profile?: string
  harness?: HarnessId | string
  model?: string
  effort?: string
  access?: 'standard' | 'trusted'
}

export interface ResolveLaunchProfileInput {
  target?: TargetSpec
  role?: string
  profilesConfig: LaunchProfilesConfig
  profilesByRole?: Record<string, string[]>
  harnessOrder?: string[]
  modelsByHarness?: Record<string, string>
  suspendedRoutes?: AgentRouteHealth[]
  /** Optional canonical accountRef per profile name or account label. */
  accountRefs?: Readonly<Record<string, string>>
  /** Model rules for the project; absent means nothing is filtered. */
  rules?: ModelPolicyRules
  briefSize?: BriefSize | null
  /** Catalog model family per model name, for family selectors in `rules`. */
  modelFamilies?: Readonly<Record<string, string | null>>
  now?: number
}

export interface ResolvedProfileResult {
  profileName: string
  profile: LaunchProfileEntry
  isAdHoc: boolean
  /**
   * The routes the usage step may choose from, the resolved one first. An
   * explicit target has only itself; otherwise the role's other profiles follow.
   */
  candidates: Array<{ name: string; profile: LaunchProfileEntry }>
  suspended?: {
    record: AgentRouteHealth
    nextProfile: string | null
  }
}

function accountRefFor(
  profileName: string,
  profile: LaunchProfileEntry,
  accountRefs?: Readonly<Record<string, string>>
): string | undefined {
  return (
    accountRefs?.[profileName] ??
    (profile.account ? accountRefs?.[profile.account] : undefined) ??
    profile.account
  )
}

function findNextHealthyProfile(
  profiles: Record<string, LaunchProfileEntry>,
  roleCandidates: string[] = [],
  suspendedRoutes: AgentRouteHealth[] = [],
  now: number = Math.floor(Date.now() / 1000),
  accountRefs?: Readonly<Record<string, string>>
): string | null {
  for (const name of roleCandidates) {
    const p = profiles[name]
    if (!p) continue
    if (
      !isRouteSuspended(
        p.harness,
        accountRefFor(name, p, accountRefs),
        p.model,
        suspendedRoutes,
        now
      ).suspended
    ) {
      return name
    }
  }
  for (const [name, p] of Object.entries(profiles)) {
    if (
      !isRouteSuspended(
        p.harness,
        accountRefFor(name, p, accountRefs),
        p.model,
        suspendedRoutes,
        now
      ).suspended
    ) {
      return name
    }
  }
  return null
}

export function resolveLaunchProfile(
  input: ResolveLaunchProfileInput
): ResolvedProfileResult {
  const resolved = resolveRoute(input)
  const explicit = Boolean(input.target?.profile || input.target?.harness)
  const roleNames = [...new Set([
    ...(input.role ? input.profilesByRole?.[input.role] ?? [] : []),
    ...(input.profilesByRole?.implementer ?? []),
    ...Object.keys(input.profilesConfig.profiles).sort((a, b) =>
      (input.harnessOrder?.indexOf(input.profilesConfig.profiles[a]!.harness) ?? 0) -
      (input.harnessOrder?.indexOf(input.profilesConfig.profiles[b]!.harness) ?? 0)),
  ])]
  const others = explicit
    ? []
    : roleNames.flatMap((name) => {
        const profile = input.profilesConfig.profiles[name]
        const allowed = !input.rules || (profile && checkModelPolicy({
          harnessKey: profile.harness, modelKey: profile.model, rawModel: profile.model,
          modelFamily: input.modelFamilies?.[profile.model] ?? null,
        }, input.rules, input.briefSize ?? null).ok)
        return profile && allowed && name !== resolved.profileName
          ? [{ name, profile }]
          : []
      })
  return {
    ...resolved,
    candidates: [
      { name: resolved.profileName, profile: resolved.profile },
      ...others,
    ],
  }
}

function resolveRoute(
  input: ResolveLaunchProfileInput
): Omit<ResolvedProfileResult, 'candidates'> {
  const now = input.now ?? Math.floor(Date.now() / 1000)
  const profiles = input.profilesConfig.profiles
  const suspendedRoutes = input.suspendedRoutes ?? []
  const roleCandidates = [
    ...(input.role && input.profilesByRole?.[input.role]
      ? input.profilesByRole[input.role]!
      : []),
    ...(input.profilesByRole?.['implementer'] ?? []),
  ]

  let policyChecked = 0
  let policyBlocked = 0
  const routeAllowed = (harness: string, model: string): boolean => {
    if (!input.rules) return true
    const verdict = checkModelPolicy(
      {
        harnessKey: harness,
        modelKey: model,
        rawModel: model,
        modelFamily: input.modelFamilies?.[model] ?? null,
      },
      input.rules,
      input.briefSize ?? null
    )
    policyChecked += 1
    if (!verdict.ok) policyBlocked += 1
    return verdict.ok
  }
  const routeUnavailable = (): ProfileResolutionError => {
    const allowed = input.rules?.allowed.length
      ? input.rules.allowed.map(formatModelSelector).join(', ')
      : 'all except denied'
    return new ProfileResolutionError(
      'route-unavailable',
      `No allowed model route for this Brief. Allowed: ${allowed}.`,
      { allowed }
    )
  }

  // Case 1: Explicit target.profile
  if (input.target?.profile) {
    const requestedName = input.target.profile
    const found = profiles[requestedName]
    if (!found) {
      const available = Object.keys(profiles).join(', ') || 'none'
      throw new ProfileResolutionError(
        'profile-not-found',
        `No launch profile named "${requestedName}" on this machine. Available: ${available}. Add one with eight76 profiles add.`,
        { profile: requestedName, profiles: Object.keys(profiles) }
      )
    }

    if (!routeAllowed(found.harness, found.model)) throw routeUnavailable()

    const foundAccountRef = accountRefFor(requestedName, found, input.accountRefs)
    const { suspended, record } = isRouteSuspended(
      found.harness,
      foundAccountRef,
      found.model,
      suspendedRoutes,
      now
    )
    if (suspended && record) {
      const nextProfile = findNextHealthyProfile(
        profiles,
        roleCandidates,
        suspendedRoutes,
        now,
        input.accountRefs
      )
      const route = buildRouteHealthScopeKey({
        harnessKey: found.harness,
        accountRef: foundAccountRef,
        model: found.model,
      })
      const resetTime =
        record.resetAt !== null
          ? new Date(record.resetAt * 1000).toISOString().replace('.000Z', 'Z')
          : 'unknown'
      const reasonText = record.reason ?? 'quota'
      const accountLabel = found.account ?? foundAccountRef ?? requestedName
      const message =
        reasonText === 'auth'
          ? `Route ${route} is suspended (auth: ${accountLabel} signed out). Sign in to ${accountLabel} (next launch re-checks login and clears the suspension). Next healthy profile: ${nextProfile ?? 'none'}.`
          : `Route ${route} is suspended until ${resetTime} (${reasonText}). Next healthy profile: ${nextProfile ?? 'none'}. Delegate without a target to use it, or wait for the reset.`
      throw new ProfileResolutionError('route-suspended', message, {
        route,
        resetAt: record.resetAt,
        reasonText,
        nextProfile: nextProfile ?? 'none',
      })
    }

    return { profileName: requestedName, profile: found, isAdHoc: false }
  }

  // Case 2: Explicit target.harness (+ model)
  if (input.target?.harness) {
    const harness = input.target.harness
    const targetModel = input.target.model
    for (const [name, p] of Object.entries(profiles)) {
      if (p.harness === harness) {
        if (targetModel && p.model !== targetModel) continue
        if (!routeAllowed(p.harness, p.model)) continue
        const { suspended } = isRouteSuspended(
          p.harness,
          accountRefFor(name, p, input.accountRefs),
          p.model,
          suspendedRoutes,
          now
        )
        if (!suspended) {
          return { profileName: name, profile: p, isAdHoc: false }
        }
      }
    }

    // Ad-hoc profile
    const adHocModel =
      targetModel ?? input.modelsByHarness?.[harness] ?? 'default'
    const adHocProfile: LaunchProfileEntry = {
      harness: harness as HarnessId,
      model: adHocModel,
      effort: input.target.effort,
      access: input.target.access ?? 'standard',
    }
    if (!routeAllowed(harness, adHocModel)) throw routeUnavailable()
    const { suspended, record } = isRouteSuspended(
      harness,
      undefined,
      adHocModel,
      suspendedRoutes,
      now
    )
    if (suspended && record) {
      const nextProfile = findNextHealthyProfile(
        profiles,
        roleCandidates,
        suspendedRoutes,
        now,
        input.accountRefs
      )
      const route = buildRouteHealthScopeKey({
        harnessKey: harness,
        model: adHocModel,
      })
      const resetTime =
        record.resetAt !== null
          ? new Date(record.resetAt * 1000).toISOString().replace('.000Z', 'Z')
          : 'unknown'
      const reasonText = record.reason ?? 'quota'
      const accountLabel = record.accountRef ?? harness
      const message =
        reasonText === 'auth'
          ? `Route ${route} is suspended (auth: ${accountLabel} signed out). Sign in to ${accountLabel} (next launch re-checks login and clears the suspension). Next healthy profile: ${nextProfile ?? 'none'}.`
          : `Route ${route} is suspended until ${resetTime} (${reasonText}). Next healthy profile: ${nextProfile ?? 'none'}. Delegate without a target to use it, or wait for the reset.`
      throw new ProfileResolutionError('route-suspended', message, {
        route,
        resetAt: record.resetAt,
        reasonText,
        nextProfile: nextProfile ?? 'none',
      })
    }
    return {
      profileName: `adhoc-${harness}`,
      profile: adHocProfile,
      isAdHoc: true,
    }
  }

  // Case 3: No target -> profilesByRole[role] order (fallback implementer, then harnessOrder/modelsByHarness)
  const candidateNames =
    (input.role && input.profilesByRole?.[input.role]?.length
      ? input.profilesByRole[input.role]
      : input.profilesByRole?.['implementer']) ?? []

  for (const name of candidateNames) {
    const p = profiles[name]
    if (!p) continue // skip non-local profiles
    if (!routeAllowed(p.harness, p.model)) continue
    const { suspended } = isRouteSuspended(
      p.harness,
      accountRefFor(name, p, input.accountRefs),
      p.model,
      suspendedRoutes,
      now
    )
    if (suspended) continue // skip suspended routes
    return { profileName: name, profile: p, isAdHoc: false }
  }

  // Fallback to old harnessOrder / modelsByHarness
  const harnessList =
    input.harnessOrder && input.harnessOrder.length
      ? input.harnessOrder
      : (Object.keys(HARNESS_LAUNCH_PROFILES) as HarnessId[])

  for (const harness of harnessList) {
    const model = input.modelsByHarness?.[harness]
    // Check local matching profile first
    for (const [name, p] of Object.entries(profiles)) {
      if (
        p.harness === harness &&
        (!model || p.model === model) &&
        routeAllowed(p.harness, p.model)
      ) {
        const { suspended } = isRouteSuspended(
          p.harness,
          accountRefFor(name, p, input.accountRefs),
          p.model,
          suspendedRoutes,
          now
        )
        if (!suspended) {
          return { profileName: name, profile: p, isAdHoc: false }
        }
      }
    }

    // Try ad-hoc if model exists
    if (model && routeAllowed(harness, model)) {
      const { suspended } = isRouteSuspended(
        harness,
        undefined,
        model,
        suspendedRoutes,
        now
      )
      if (!suspended) {
        return {
          profileName: `adhoc-${harness}`,
          profile: {
            harness: harness as HarnessId,
            model,
            access: 'standard',
          },
          isAdHoc: true,
        }
      }
    }
  }

  // Only when the rules excluded every route; otherwise the real cause (suspended routes) is reported.
  if (policyChecked > 0 && policyBlocked === policyChecked)
    throw routeUnavailable()

  // No healthy route found
  const suspendedForRole = suspendedRoutes.filter(
    (r) => r.status === 'suspended'
  )
  const earliestResetEpoch = suspendedForRole
    .map((r) => r.resetAt)
    .filter((r): r is number => r !== null && r > now)
    .sort((a, b) => a - b)[0]
  const earliestReset = earliestResetEpoch
    ? new Date(earliestResetEpoch * 1000).toISOString().replace('.000Z', 'Z')
    : 'the reset'
  const reasons =
    suspendedForRole.length > 0
      ? suspendedForRole
          .map(
            (r) =>
              `${r.harnessKey}${r.model ? `/${r.model}` : ''} (${r.reason ?? 'suspended'})`
          )
          .join(', ')
      : 'no matching local profiles configured'

  const allAuthSuspended =
    suspendedForRole.length > 0 &&
    suspendedForRole.every((r) => r.reason === 'auth')
  const authAccounts = allAuthSuspended
    ? [
        ...new Set(
          suspendedForRole.map((r) => r.accountRef ?? r.harnessKey)
        ),
      ].join(' / ')
    : null
  const effectiveRole = input.role ?? 'implementer'
  throw new ProfileResolutionError(
    'no-healthy-route',
    allAuthSuspended
      ? `No healthy route for role ${effectiveRole}: ${reasons}. Sign in to ${authAccounts} (next launch re-checks login and clears the suspension) or add a profile with eight76 profiles add.`
      : `No healthy route for role ${effectiveRole}: ${reasons}. Wait for ${earliestReset} or add a profile with eight76 profiles add.`,
    { role: effectiveRole, reasons, earliestReset }
  )
}

type CatalogResolver = {
  resolve: (
    orgId: string,
    input: { harnessKey?: string | null; modelKey?: string | null }
  ) => Promise<{ data: { model: { family?: string | null } | null } | null }>
}

export async function resolveProfileWithSdk(
  env: HostEnvironment,
  client: {
    delivery: {
      fleet: {
        retrieve: (
          orgId: string
        ) => Promise<{ data: { suspendedRoutes: AgentRouteHealth[] } | null }>
      }
      catalog: CatalogResolver
    }
  },
  orgId: string,
  input: {
    target?: TargetSpec
    role?: string
    policy?: {
      profilesByRole?: Record<string, string[]>
      harnessOrder?: string[]
      modelsByHarness?: Record<string, string>
    }
    rules?: ModelPolicyRules
    briefSize?: BriefSize | null
    now?: number
  }
): Promise<ResolvedProfileResult> {
  const profilesConfig = await readProfilesConfig(env)
  const accountRefs: Record<string, string> = {}
  for (const [name, p] of Object.entries(profilesConfig.profiles)) {
    const resolved = await resolveProfileAccount(env, p)
    accountRefs[name] = resolved.accountRef
    if (p.account) accountRefs[p.account] = resolved.accountRef
  }
  const modelFamilies = await catalogFamilies(client, orgId, input.rules, [
    ...Object.values(profilesConfig.profiles).map((p) => p.model),
    ...Object.values(input.policy?.modelsByHarness ?? {}),
    ...(input.target?.model ? [input.target.model] : []),
  ])
  return resolveLaunchProfile({
    target: input.target,
    role: input.role,
    profilesConfig,
    profilesByRole: input.policy?.profilesByRole,
    harnessOrder: input.policy?.harnessOrder,
    modelsByHarness: input.policy?.modelsByHarness,
    // Availability is decided once, inside runPreflight, including explicit targets.
    suspendedRoutes: [],
    accountRefs,
    rules: input.rules,
    briefSize: input.briefSize,
    modelFamilies,
    now: input.now,
  })
}

/** Family selectors need the catalog; looked up only when a rule uses one. */
async function catalogFamilies(
  client: { delivery: { catalog: CatalogResolver } },
  orgId: string,
  rules: ModelPolicyRules | undefined,
  models: string[]
): Promise<Record<string, string | null>> {
  const usesFamily =
    rules &&
    [
      ...rules.allowed,
      ...rules.denied,
      ...rules.sizeLimits.map((limit) => limit.selector),
    ].some((selector) => selector.family)
  const families: Record<string, string | null> = {}
  if (!usesFamily) return families
  for (const model of new Set(models)) {
    const resolved = await client.delivery.catalog.resolve(orgId, {
      modelKey: model,
    })
    families[model] = resolved.data?.model?.family ?? null
  }
  return families
}
