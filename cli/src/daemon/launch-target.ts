import { HARNESS_LAUNCH_PROFILES } from '@876/projects/ai-catalog/seed'
import {
  checkModelPolicy,
  type ModelPolicyRules,
} from '@876/projects/delegation-policy'
import { formatModelSelector, type BriefSize } from '@876/projects/preferences'
import type { HostEnvironment } from '../env.js'
import { launchHarnessId, type HarnessId } from '../harness.js'
import { isValidModelToken } from '../model-token.js'
import {
  ACCOUNT_CONFIG_VARIABLES,
  readAccountsConfig,
  type AccountsConfig,
  type LocalInstanceEntry,
} from './accounts.js'
import { resolveHarnessModels } from './preflight.js'
import {
  ProfileResolutionError,
  type LaunchProfileEntry,
  type ResolvedProfileResult,
} from './profiles.js'

export type LaunchTarget = {
  model?: string
  effort?: string
  harness?: string
  account?: string
  access?: 'standard' | 'trusted'
}
export type LaunchRoute = {
  harness: HarnessId
  instanceId: string | null
  accountKey: string | null
  model: string
  effort?: string
  rawModelIdentifier: string
  access?: 'standard' | 'trusted'
  env?: Record<string, string>
  rootSandbox?: boolean
  args?: string[]
  minMemoryMb?: number
  authCheck?: string[]
  maxRuntimeMs?: number
  runtime?: 'process' | 't3'
  environmentUrl?: string
  providerInstanceId?: string
  workspaceStrategy?: 'worktree' | 'existing_worktree' | 'root'
}
export type ResolvedLaunch = {
  route: LaunchRoute
  label: string
  candidates: LaunchRoute[]
  warnings: string[]
}
export class LaunchTargetError extends Error {
  constructor(
    public readonly code:
      | 'no-install'
      | 'effort-unsupported'
      | 'invalid-model'
      | 'route-unavailable',
    message: string
  ) {
    super(message)
    this.name = 'LaunchTargetError'
  }
}
export function harnessSupportsEffort(harness: string): boolean {
  const id = launchHarnessId(harness)
  const profile = id && HARNESS_LAUNCH_PROFILES[id]
  return Boolean(
    profile &&
    (profile.effortFlags[0] ||
      profile.configEffortFlags[0] ||
      id === 'opencode')
  )
}

type PolicyRoute = { model: string; effort?: string; harness?: string }
type Input = {
  target?: LaunchTarget
  role?: string
  accounts: AccountsConfig
  policy?: {
    routesByRole?: Record<string, PolicyRoute[]>
    harnessOrder?: string[]
    modelsByHarness?: Record<string, string>
  }
  rules?: ModelPolicyRules
  briefSize?: BriefSize | null
  catalog?: {
    aliases?: Readonly<Record<string, string>>
    bindings?: Readonly<Record<string, readonly string[]>>
  }
  localModels?: Readonly<Record<string, readonly string[]>>
  availableHarnesses?: readonly string[]
  modelFamilies?: Readonly<Record<string, string | null>>
  now?: number
}
const suffix = /-(minimal|low|medium|high|xhigh|max)$/

export function resolveLaunchTarget(input: Input): ResolvedLaunch {
  const target = input.target ?? {}
  const instances = Object.values(input.accounts.instances)
  const explicitInstance =
    target.account &&
    (instances.find((i) => i.id === target.account) ??
      instances.find((i) => i.accountKey === target.account))
  if (target.account && !explicitInstance)
    throw new LaunchTargetError(
      'no-install',
      `No install for account "${target.account}". Available: ${instances.map((i) => i.id).join(', ') || 'none'}.`
    )
  const explicitHarness = target.harness
    ? launchHarnessId(target.harness)
    : explicitInstance
      ? launchHarnessId(explicitInstance.harness)
      : undefined
  const allHarnesses = Object.keys(HARNESS_LAUNCH_PROFILES).map(
    (id) => id as HarnessId
  )
  const order = [
    ...new Set([
      ...(input.policy?.harnessOrder ?? [])
        .map(launchHarnessId)
        .filter((id): id is HarnessId => !!id),
      ...allHarnesses,
    ]),
  ]
  const hasInstall = (h: HarnessId) =>
    instances.some((i) => launchHarnessId(i.harness) === h)
  const available = (h: HarnessId) =>
    hasInstall(h) || Boolean(input.availableHarnesses?.includes(h))
  const warnings: string[] = []
  let policyChecked = 0
  let policyDenied = 0
  const allowed = (harness: HarnessId, model: string) => {
    if (!input.rules) return true
    policyChecked++
    const ok = checkModelPolicy(
      {
        harnessKey: harness,
        modelKey: model,
        rawModel: model,
        modelFamily: input.modelFamilies?.[model] ?? null,
      },
      input.rules,
      input.briefSize ?? null
    ).ok
    if (!ok) policyDenied++
    return ok
  }
  const choices: PolicyRoute[] =
    target.model !== undefined
      ? [
          {
            model: target.model,
            effort: target.effort,
            harness: explicitHarness,
          },
        ]
      : [
          ...(input.policy?.routesByRole?.[input.role ?? 'implementer'] ?? []),
          ...(input.role && input.role !== 'implementer'
            ? (input.policy?.routesByRole?.implementer ?? [])
            : []),
          ...(input.policy?.routesByRole
            ? []
            : order.flatMap((harness) =>
                input.policy?.modelsByHarness?.[harness]
                  ? [{ harness, model: input.policy.modelsByHarness[harness]! }]
                  : []
              )),
        ]
  for (const choice of choices) {
    if (!isValidModelToken(choice.model))
      throw new LaunchTargetError(
        'invalid-model',
        `Invalid model "${choice.model}".`
      )
    const resolvedModel = input.catalog?.aliases?.[choice.model] ?? choice.model
    let model = resolvedModel
    const fixedHarness =
      explicitHarness ??
      (choice.harness ? launchHarnessId(choice.harness) : undefined)
    if (
      explicitHarness &&
      choice.harness &&
      launchHarnessId(choice.harness) !== explicitHarness
    )
      continue
    let harnesses: HarnessId[]
    if (fixedHarness) harnesses = [fixedHarness]
    else {
      const bindings = input.catalog?.bindings?.[model] ?? []
      harnesses = order.filter(
        (h) =>
          available(h) &&
          (bindings.some((b) => launchHarnessId(b) === h) ||
            input.localModels?.[h]?.includes(model) ||
            (choice.effort &&
              HARNESS_LAUNCH_PROFILES[h].effortInModelId &&
              input.localModels?.[h]?.includes(`${model}-${choice.effort}`)))
      )
      if (!harnesses.length && target.model) {
        const fallback = order.find(hasInstall)
        if (fallback) {
          harnesses = [fallback]
          warnings.push(
            `Model "${model}" is not in the catalog or any harness model list; launching on ${fallback}.`
          )
        }
      }
    }
    for (const harness of harnesses) {
      model = resolvedModel
      if (!target.model && !hasInstall(harness)) continue
      let effort = target.effort ?? choice.effort
      const match =
        HARNESS_LAUNCH_PROFILES[harness].effortInModelId && !effort
          ? suffix.exec(model)
          : null
      if (match) {
        effort = match[1]
        model = model.slice(0, -match[0].length)
      }
      if (!allowed(harness, model)) continue
      if (effort && !harnessSupportsEffort(harness))
        throw new LaunchTargetError(
          'effort-unsupported',
          `${harness} does not support effort selection.`
        )
      const rawModelIdentifier =
        effort &&
        HARNESS_LAUNCH_PROFILES[harness].effortInModelId &&
        input.localModels?.[harness]?.includes(`${model}-${effort}`)
          ? `${model}-${effort}`
          : model
      const matching = explicitInstance
        ? launchHarnessId(explicitInstance.harness) === harness
          ? [explicitInstance]
          : []
        : instances.filter((i) => launchHarnessId(i.harness) === harness)
      if (explicitInstance && !matching.length) continue
      const routeFor = (instance?: LocalInstanceEntry): LaunchRoute => {
        const variable = ACCOUNT_CONFIG_VARIABLES[harness]
        const env = { ...(instance?.env ?? {}) }
        if (variable && instance?.configDir && !env[variable])
          env[variable] = instance.configDir
        return {
          harness,
          instanceId: instance?.id ?? null,
          accountKey: instance?.accountKey ?? null,
          model,
          rawModelIdentifier,
          ...(effort ? { effort } : {}),
          ...((target.access ?? instance?.access)
            ? { access: target.access ?? instance?.access }
            : {}),
          ...(Object.keys(env).length ? { env } : {}),
          ...(instance?.rootSandbox !== undefined
            ? { rootSandbox: instance.rootSandbox }
            : {}),
          ...(instance?.args ? { args: instance.args } : {}),
          ...(instance?.minMemoryMb
            ? { minMemoryMb: instance.minMemoryMb }
            : {}),
          ...(instance?.authCheck ? { authCheck: instance.authCheck } : {}),
          ...(instance?.maxRuntimeMs
            ? { maxRuntimeMs: instance.maxRuntimeMs }
            : {}),
          ...(instance?.runtime ? { runtime: instance.runtime } : {}),
          ...(instance?.environmentUrl
            ? { environmentUrl: instance.environmentUrl }
            : {}),
          ...(instance?.providerInstanceId
            ? { providerInstanceId: instance.providerInstanceId }
            : {}),
          ...(instance?.workspaceStrategy
            ? { workspaceStrategy: instance.workspaceStrategy }
            : {}),
        }
      }
      const candidates = matching.length ? matching.map(routeFor) : [routeFor()]
      const route = candidates[0]!
      return {
        route,
        candidates,
        label: `${route.instanceId ?? harness}·${model}${route.instanceId && effort ? `·${effort}` : ''}`,
        warnings,
      }
    }
  }
  const permitted = input.rules?.allowed.length
    ? input.rules.allowed.map(formatModelSelector).join(', ')
    : 'all except denied'
  if (policyChecked && policyDenied === policyChecked)
    throw new LaunchTargetError(
      'route-unavailable',
      `No allowed model route for this Brief. Allowed: ${permitted}.`
    )
  throw new LaunchTargetError(
    'no-install',
    'No install and model route available.'
  )
}

type CatalogResolver = {
  resolve: (
    orgId: string,
    input: { harnessKey?: string | null; modelKey?: string | null }
  ) => Promise<{ data: { model: { familyKey?: string | null } | null } | null }>
}

export async function resolveLaunchWithSdk(
  env: HostEnvironment,
  client: { delivery: { catalog: CatalogResolver } },
  orgId: string,
  input: {
    target?: LaunchTarget & { profile?: string }
    role?: string
    policy?: {
      harnessOrder?: string[]
      modelsByHarness?: Record<string, string>
    }
    rules?: ModelPolicyRules
    briefSize?: BriefSize | null
    now?: number
  }
): Promise<ResolvedProfileResult & { warnings: string[] }> {
  const accounts = await readAccountsConfig(env.homeDir)
  const localModels: Record<string, string[]> = {}
  for (const instance of Object.values(accounts.instances)) {
    const harness = launchHarnessId(instance.harness)
    if (!harness) continue
    const variable = ACCOUNT_CONFIG_VARIABLES[harness]
    const profileEnv = { ...instance.env }
    if (variable && instance.configDir && !profileEnv[variable])
      profileEnv[variable] = instance.configDir
    const models = await resolveHarnessModels(
      harness,
      instance.accountKey,
      env,
      undefined,
      profileEnv
    )
    if (models)
      localModels[harness] = [
        ...new Set([...(localModels[harness] ?? []), ...models]),
      ]
  }
  const modelFamilies: Record<string, string | null> = {}
  const rules = input.rules
  if (
    rules &&
    [
      ...rules.allowed,
      ...rules.denied,
      ...rules.sizeLimits.map((limit) => limit.selector),
    ].some((selector) => selector.family)
  ) {
    const models = new Set([
      ...Object.values(localModels).flat(),
      ...Object.values(input.policy?.modelsByHarness ?? {}),
      ...(input.target?.model ? [input.target.model] : []),
    ])
    for (const model of models) {
      const result = await client.delivery.catalog.resolve(orgId, {
        modelKey: model,
      })
      modelFamilies[model] = result.data?.model?.familyKey ?? null
    }
  }
  try {
    const resolved = resolveLaunchTarget({
      ...input,
      accounts,
      localModels,
      modelFamilies,
    })
    return mapResolvedLaunch(resolved, input.target)
  } catch (error) {
    if (error instanceof LaunchTargetError)
      throw new ProfileResolutionError(error.code, error.message)
    throw error
  }
}

export function mapResolvedLaunch(
  resolved: ResolvedLaunch,
  target?: LaunchTarget & { profile?: string }
): ResolvedProfileResult & { warnings: string[] } {
  const profileFor = (route: LaunchRoute): LaunchProfileEntry => {
    const { instanceId, accountKey, rawModelIdentifier, ...profile } = route
    return { ...profile, ...(accountKey ? { account: accountKey } : {}) }
  }
  const nameFor = (route: LaunchRoute) =>
    `${route.instanceId ?? route.harness}·${route.model}${route.instanceId && route.effort ? `·${route.effort}` : ''}`
  return {
    profileName: resolved.label,
    profile: profileFor(resolved.route),
    isAdHoc: !resolved.route.instanceId,
    candidates: resolved.candidates.map((route) => ({
      name: nameFor(route),
      profile: profileFor(route),
    })),
    warnings: [
      ...resolved.warnings,
      ...(target?.profile
        ? ['--profile is no longer used; pass --model, --effort and --account.']
        : []),
    ],
  }
}
