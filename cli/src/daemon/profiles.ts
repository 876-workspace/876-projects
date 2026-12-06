import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { z } from 'zod'
import { HARNESS_LAUNCH_PROFILES } from '@876/projects/ai-catalog/seed'
import type { AgentRouteHealth } from '@876/projects/route-health'
import {
  checkModelPolicy,
  type ModelPolicyRules,
} from '@876/projects/delegation-policy'
import { formatModelSelector, type BriefSize } from '@876/projects/preferences'
import { usageReadingAge } from '@876/projects/usage-ledger'
import { needsRootSandbox, rootSandboxSet } from './root-sandbox.js'
import type { HostEnvironment } from '../env.js'
import type { HarnessId } from '../harness.js'
import { headlessAccessFor } from '../harnesses/command.js'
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
    /** Root installs: set IS_SANDBOX=1 so Claude accepts trusted headless launches. */
    rootSandbox: z.boolean().optional(),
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

/**
 * A delegation names a profile; queue it with the profile's harness, model and
 * effort too, so the live view can name the worker before it starts. The
 * profile still decides the route; explicit flags are never overwritten.
 */
export function withProfileIdentity<
  T extends {
    profile?: string
    harness?: string
    model?: string
    effort?: string
  },
>(
  target: T | undefined,
  profiles: Record<string, LaunchProfileEntry>
): T | undefined {
  const entry = target?.profile ? profiles[target.profile] : undefined
  if (!target || !entry) return target
  return {
    ...target,
    harness: target.harness ?? entry.harness,
    model: target.model ?? entry.model,
    ...((target.effort ?? entry.effort)
      ? { effort: target.effort ?? entry.effort }
      : {}),
  }
}

export function checkStandardAccessWarning(
  entry: Pick<LaunchProfileEntry, 'harness' | 'access' | 'runtime'>
): string | null {
  if (entry.runtime === 't3') return null
  const flags = HARNESS_LAUNCH_PROFILES[entry.harness]?.fullAccessFlags
  if (!flags?.length || entry.access === 'trusted') return null
  return `Warning: ${entry.harness} profile uses standard access (writes require interactive approval). Pass --access trusted to allow writes without approval (headless eight76 run launches pass ${flags.join(' ')} automatically).`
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
  entry: LaunchProfileEntry,
  options: { isRoot?: boolean } = {}
): Promise<string[]> {
  const parsed = launchProfileEntrySchema.parse(entry)
  // Root installs launch Claude trusted, which Claude refuses without
  // IS_SANDBOX. Turning that on is the owner's choice (`--root-sandbox`), so
  // it is never written automatically; the profile is flagged instead.
  const validated = parsed
  const warnings = checkSecretLookingEnv(validated.env)
  if (
    parsed.runtime !== 't3' &&
    needsRootSandbox(parsed, options.isRoot) &&
    parsed.rootSandbox === undefined &&
    !rootSandboxSet(parsed)
  )
    warnings.push(
      `profile ${name} launches Claude as root without "rootSandbox": true; its workers will fail to start. Re-add it with --root-sandbox to allow trusted root launches.`
    )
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
    if (
      record.reason === 'quota' &&
      record.resetAt === null &&
      usageReadingAge(record.observedAt, now).stale
    )
      continue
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
        (record.reason === 'quota' &&
          !!record.model &&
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
      | 'no-healthy-route'
      | 'route-unavailable'
      | 'no-install'
      | 'effort-unsupported'
      | 'invalid-model',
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
  account?: string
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
   * Routes for a requested harness and model can differ by install.
   */
  candidates: Array<{ name: string; profile: LaunchProfileEntry }>
}

/** Whether the harness can be given a reasoning effort on its command line. */
export function harnessSupportsEffort(harness: string): boolean {
  const launch = Object.hasOwn(HARNESS_LAUNCH_PROFILES, harness)
    ? HARNESS_LAUNCH_PROFILES[harness as HarnessId]
    : undefined
  return Boolean(
    launch?.effortFlags[0] ||
    launch?.configEffortFlags[0] ||
    harness === 'opencode'
  )
}

/**
 * An explicit effort overrides the route's own effort for this launch. A
 * harness that cannot take an effort refuses it instead of dropping it.
 */
export function withRequestedEffort(
  profileName: string,
  profile: LaunchProfileEntry,
  effort: string | undefined
): LaunchProfileEntry {
  if (!effort || effort === profile.effort) return profile
  const unsupported =
    profile.runtime === 't3'
      ? 'the T3 runtime does not pass an effort'
      : harnessSupportsEffort(profile.harness)
        ? null
        : `${profile.harness} does not support effort selection`
  if (unsupported)
    throw new ProfileResolutionError(
      'effort-unsupported',
      `Effort "${effort}" was requested for ${profileName}, but ${unsupported}. Choose a profile that already runs at that effort, or omit effort.`,
      { profile: profileName, harness: profile.harness, effort }
    )
  return { ...profile, effort }
}

const MODEL_EFFORT_SUFFIX = /-(minimal|low|medium|high|xhigh|max)$/

/**
 * A model id that already names its effort cannot also take `--effort`: the
 * harness would run one of the two. Refuse the pair before launch.
 */
export function checkModelEffortPair(
  model: string,
  effort: string | undefined
): void {
  const suffix = MODEL_EFFORT_SUFFIX.exec(model)?.[1]
  if (!effort || !suffix) return
  throw new ProfileResolutionError(
    'invalid-model',
    `Model "${model}" already carries the effort "${suffix}", so effort "${effort}" cannot be added. Pass the model without its suffix, or omit effort.`,
    { model, effort }
  )
}

export function resolveLaunchProfile(
  input: ResolveLaunchProfileInput
): ResolvedProfileResult {
  const { alternatives, ...route } = resolveRoute(input)
  if (input.target?.model)
    checkModelEffortPair(input.target.model, input.target.effort)
  const resolved = {
    ...route,
    profile: withRequestedEffort(
      route.profileName,
      // An explicit model is launched exactly as given; the profile supplies the rest.
      input.target?.model
        ? { ...route.profile, model: input.target.model }
        : route.profile,
      input.target?.effort
    ),
  }
  const explicit = Boolean(
    input.target?.profile || input.target?.harness || input.target?.model
  )
  const roleNames = [
    ...new Set([
      ...(input.role ? (input.profilesByRole?.[input.role] ?? []) : []),
      ...(input.profilesByRole?.implementer ?? []),
      ...Object.keys(input.profilesConfig.profiles).sort(
        (a, b) =>
          (input.harnessOrder?.indexOf(
            input.profilesConfig.profiles[a]!.harness
          ) ?? 0) -
          (input.harnessOrder?.indexOf(
            input.profilesConfig.profiles[b]!.harness
          ) ?? 0)
      ),
    ]),
  ]
  const others = explicit
    ? (alternatives ?? []).map(({ name, profile }) => ({
        name,
        profile: withRequestedEffort(name, profile, input.target?.effort),
      }))
    : roleNames.flatMap((name) => {
        const profile = input.profilesConfig.profiles[name]
        const allowed =
          !input.rules ||
          (profile &&
            checkModelPolicy(
              {
                harnessKey: profile.harness,
                modelKey: profile.model,
                rawModel: profile.model,
                modelFamily: input.modelFamilies?.[profile.model] ?? null,
              },
              input.rules,
              input.briefSize ?? null
            ).ok)
        if (!profile || !allowed || name === resolved.profileName) return []
        // A requested effort holds for every fallback; skip routes that cannot take it.
        const effort = input.target?.effort
        if (!effort) return [{ name, profile }]
        if (profile.runtime === 't3' || !harnessSupportsEffort(profile.harness))
          return []
        return [{ name, profile: { ...profile, effort } }]
      })
  return {
    ...resolved,
    candidates: [
      { name: resolved.profileName, profile: resolved.profile },
      ...others,
    ],
  }
}

function resolveRoute(input: ResolveLaunchProfileInput): Omit<
  ResolvedProfileResult,
  'candidates'
> & {
  alternatives?: ResolvedProfileResult['candidates']
} {
  const profiles = input.profilesConfig.profiles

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
    if (
      !found ||
      (input.target.account && found.account !== input.target.account)
    ) {
      const available = Object.keys(profiles).join(', ') || 'none'
      throw new ProfileResolutionError(
        'profile-not-found',
        `No launch profile named "${requestedName}" on this machine. Available: ${available}. Add one with eight76 profiles add.`,
        { profile: requestedName, profiles: Object.keys(profiles) }
      )
    }

    const model = input.target.model ?? found.model
    if (!routeAllowed(found.harness, model)) throw routeUnavailable()

    return {
      profileName: requestedName,
      profile: { ...found, model },
      isAdHoc: false,
    }
  }

  // An explicit model without a harness must match a local profile.
  if (input.target?.model && !input.target.harness) {
    const matching = Object.entries(profiles).filter(
      ([, profile]) => profile.model === input.target?.model
    )
    const selected = matching.find(([, profile]) =>
      routeAllowed(profile.harness, profile.model)
    )
    if (selected)
      return { profileName: selected[0], profile: selected[1], isAdHoc: false }
    if (matching.length) throw routeUnavailable()
    throw new ProfileResolutionError(
      'profile-not-found',
      `No local launch profile matches model "${input.target.model}". Add one with eight76 profiles add.`
    )
  }

  // Case 2: Explicit target.harness (+ model)
  if (input.target?.harness) {
    const harness = input.target.harness
    const { account, model: targetModel } = input.target
    const matching = Object.entries(profiles).filter(
      ([, profile]) =>
        profile.harness === harness && (!account || profile.account === account)
    )
    const candidates: ResolvedProfileResult['candidates'] = []
    for (const [name, profile] of matching) {
      const model = targetModel ?? profile.model
      if (!routeAllowed(harness, model)) continue
      candidates.push({ name, profile: { ...profile, model } })
      if (!targetModel) break
    }
    const [selected, ...alternatives] = candidates
    if (selected) {
      return {
        profileName: selected.name,
        profile: selected.profile,
        isAdHoc: false,
        alternatives,
      }
    }
    if (matching.length) throw routeUnavailable()
    if (account)
      throw new ProfileResolutionError(
        'profile-not-found',
        `No local launch profile matches account "${account}" for "${harness}". Add one with eight76 profiles add.`
      )

    // Ad-hoc profile
    const adHocModel =
      targetModel ?? input.modelsByHarness?.[harness] ?? 'default'
    const adHocProfile: LaunchProfileEntry = {
      harness: harness as HarnessId,
      model: adHocModel,
      access: headlessAccessFor(harness as HarnessId),
    }
    if (!routeAllowed(harness, adHocModel)) throw routeUnavailable()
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
        return { profileName: name, profile: p, isAdHoc: false }
      }
    }

    if (model && routeAllowed(harness, model)) {
      return {
        profileName: `adhoc-${harness}`,
        profile: { harness: harness as HarnessId, model, access: 'standard' },
        isAdHoc: true,
      }
    }
  }

  if (policyChecked > 0 && policyBlocked === policyChecked)
    throw routeUnavailable()

  const role = input.role ?? 'implementer'
  throw new ProfileResolutionError(
    'no-healthy-route',
    `No matching local profile for role ${role}. Add a profile with eight76 profiles add.`,
    { role }
  )
}

type CatalogResolver = {
  resolve: (
    orgId: string,
    input: { harnessKey?: string | null; modelKey?: string | null }
  ) => Promise<{ data: { model: { familyKey?: string | null } | null } | null }>
}

export async function resolveProfileWithSdk(
  env: HostEnvironment,
  client: {
    delivery: {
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
    families[model] = resolved.data?.model?.familyKey ?? null
  }
  return families
}
