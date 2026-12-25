import { HARNESS_LAUNCH_PROFILES } from '@876/projects/ai-catalog/seed'
import {
  checkModelPolicy,
  type ModelPolicyRules,
} from '@876/projects/delegation-policy'
import { formatModelSelector, type BriefSize } from '@876/projects/preferences'
import type { HostEnvironment } from '../env.js'
import { type HarnessId } from '../harness.js'
import { launchHarnessId } from '@876/projects/ai-catalog/seed'
import { isValidModelToken } from '../model-token.js'
import { resolveModelFamilies } from '../model-catalog.js'
import { findBinary } from '../harnesses/shared.js'
import {
  installConfigEnv,
  readAccountsForLaunch,
  type AccountsConfig,
  type LocalInstanceEntry,
} from './accounts.js'
import { missingToolMessage, resolveHarnessModels } from './preflight.js'

export type LaunchTarget = {
  model?: string
  effort?: string
  harness?: string
  account?: string
  access?: 'standard' | 'trusted'
  /** Record `model` but do not pass a model flag; the tool uses its own default. */
  omitModelFlag?: boolean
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
  /** An owner-kept env file (mode 0600) whose values the worker gets; never the values themselves. */
  envFile?: string
  rootSandbox?: boolean
  args?: string[]
  minMemoryMb?: number
  authCheck?: string[]
  /** Environment variable that holds this install's provider API key. */
  apiKeyEnv?: string
  maxRuntimeMs?: number
  runtime?: 'process' | 't3' | 'rex'
  environmentUrl?: string
  providerInstanceId?: string
  workspaceStrategy?: 'worktree' | 'existing_worktree' | 'root'
  /** Record `model` but do not pass a model flag; the tool uses its own default. */
  omitModelFlag?: boolean
}
/** A launch route in the shape the launch path reads: one install, one model. */
export type InstallRoute = Omit<
  LaunchRoute,
  'instanceId' | 'accountKey' | 'rawModelIdentifier'
> & { account?: string }
export type ResolvedRoute = {
  /** Display label of the resolved route, such as `claude2·claude-sonnet-5-6·high`. */
  routeName: string
  route: InstallRoute
  /** True when no install matched, so the launch uses the machine's own login. */
  isAdHoc: boolean
  /** The routes the usage step may choose from, the resolved one first. */
  candidates: Array<{ name: string; route: InstallRoute }>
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
    message: string,
    public readonly details: Record<string, unknown> = {}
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

/**
 * An explicit effort overrides the route's own effort for this launch. A
 * harness that cannot take an effort refuses it instead of dropping it.
 */
export function withRequestedEffort(
  routeName: string,
  route: InstallRoute,
  effort: string | undefined
): InstallRoute {
  if (!effort || effort === route.effort) return route
  const unsupported =
    route.runtime === 't3'
      ? 'the T3 runtime does not pass an effort'
      : harnessSupportsEffort(route.harness)
        ? null
        : `${route.harness} does not support effort selection`
  if (unsupported)
    throw new LaunchTargetError(
      'effort-unsupported',
      `Effort "${effort}" was requested for ${routeName}, but ${unsupported}. Choose a harness that takes an effort, or omit effort.`,
      { route: routeName, harness: route.harness, effort }
    )
  return { ...route, effort }
}

type PolicyRoute = { model: string; effort?: string; harness?: string }
type Input = {
  target?: LaunchTarget
  role?: string
  /** The agent type's default route, tried before the role's routes. */
  typeRoute?: PolicyRoute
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
  /** Expands a saved `~` config directory into this home before it is put in the environment. */
  homeDir?: string
}
const suffix = /-(minimal|low|medium|high|xhigh|max)$/

export function resolveLaunchTarget(input: Input): ResolvedLaunch {
  const target = input.target ?? {}
  const instances = Object.values(input.accounts.instances)
  const explicitInstance =
    target.account &&
    (instances.find((i) => i.id === target.account) ??
      instances.find((i) => i.accountKey === target.account))
  const accountTool =
    target.account && !explicitInstance
      ? launchHarnessId(target.account)
      : undefined
  if (target.account && !explicitInstance && !accountTool)
    throw new LaunchTargetError(
      'no-install',
      `No install for account "${target.account}". Available: ${instances.map((i) => i.id).join(', ') || 'none'}.`
    )
  if (
    accountTool &&
    input.availableHarnesses &&
    !input.availableHarnesses.includes(accountTool)
  )
    throw new LaunchTargetError('no-install', missingToolMessage(accountTool), {
      harness: accountTool,
    })
  const explicitHarness = target.harness
    ? launchHarnessId(target.harness)
    : explicitInstance
      ? launchHarnessId(explicitInstance.harness)
      : accountTool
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
  // A named tool with no model starts on its own default: one choice with an
  // empty model, held to the same policy and account list as any other.
  const toolDefault = Boolean(
    explicitHarness && target.omitModelFlag && !target.model?.trim()
  )
  const choices: PolicyRoute[] =
    target.model !== undefined || toolDefault
      ? [
          {
            model: toolDefault ? '' : (target.model ?? ''),
            effort: target.effort,
            harness: explicitHarness,
          },
        ]
      : [
          // The agent type's own default route is tried first.
          ...(input.typeRoute ? [input.typeRoute] : []),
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
    if (!toolDefault && !isValidModelToken(choice.model))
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
      if (!toolDefault && !target.model && !hasInstall(harness)) continue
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
        const env = installConfigEnv(harness, instance, input.homeDir)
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
          ...(instance?.envFile ? { envFile: instance.envFile } : {}),
          ...(instance?.rootSandbox !== undefined
            ? { rootSandbox: instance.rootSandbox }
            : {}),
          ...(instance?.args ? { args: instance.args } : {}),
          ...(instance?.minMemoryMb
            ? { minMemoryMb: instance.minMemoryMb }
            : {}),
          ...(instance?.authCheck ? { authCheck: instance.authCheck } : {}),
          ...(instance?.apiKeyEnv ? { apiKeyEnv: instance.apiKeyEnv } : {}),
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
          ...(target.omitModelFlag ? { omitModelFlag: true } : {}),
        }
      }
      const candidates = matching.length ? matching.map(routeFor) : [routeFor()]
      const route = candidates[0]!
      return {
        route,
        candidates,
        label: `${route.instanceId ?? harness}${model ? `·${model}` : ''}${route.instanceId && effort ? `·${effort}` : ''}`,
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
    target?: LaunchTarget
    role?: string
    typeRoute?: PolicyRoute
    policy?: {
      routesByRole?: Record<string, PolicyRoute[]>
      harnessOrder?: string[]
      modelsByHarness?: Record<string, string>
    }
    rules?: ModelPolicyRules
    briefSize?: BriefSize | null
    now?: number
  }
): Promise<ResolvedRoute & { warnings: string[] }> {
  const accounts = await readAccountsForLaunch(env, input.target?.account)
  const localModels: Record<string, string[]> = {}
  for (const instance of Object.values(accounts.instances)) {
    const harness = launchHarnessId(instance.harness)
    if (!harness) continue
    const installEnv = installConfigEnv(harness, instance, env.homeDir)
    const models = await resolveHarnessModels(
      harness,
      instance.accountKey,
      env,
      undefined,
      installEnv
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
      ...Object.values(input.policy?.routesByRole ?? {}).flatMap((routes) =>
        routes.map((route) => route.model)
      ),
      ...(input.target?.model ? [input.target.model] : []),
      ...(input.typeRoute ? [input.typeRoute.model] : []),
    ])
    Object.assign(
      modelFamilies,
      await resolveModelFamilies({
        homeDir: env.homeDir,
        organizationId: orgId,
        models: [...models],
        lookup: async (model) => {
          const result = await client.delivery.catalog.resolve(orgId, {
            modelKey: model,
          })
          return result.data === null
            ? undefined
            : (result.data.model?.familyKey ?? null)
        },
      })
    )
  }
  const availableHarnesses = (
    await Promise.all(
      Object.entries(HARNESS_LAUNCH_PROFILES).map(async ([harness, config]) =>
        (await findBinary(env, config.binaries)) ? harness : null
      )
    )
  ).filter((harness): harness is HarnessId => harness !== null)
  return mapResolvedLaunch(
    resolveLaunchTarget({
      ...input,
      accounts,
      localModels,
      modelFamilies,
      availableHarnesses,
      homeDir: env.homeDir,
    })
  )
}

export function mapResolvedLaunch(
  resolved: ResolvedLaunch
): ResolvedRoute & { warnings: string[] } {
  const routeFor = (route: LaunchRoute): InstallRoute => {
    const { instanceId, accountKey, rawModelIdentifier, ...rest } = route
    return { ...rest, ...(accountKey ? { account: accountKey } : {}) }
  }
  const nameFor = (route: LaunchRoute) =>
    `${route.instanceId ?? route.harness}·${route.model}${route.instanceId && route.effort ? `·${route.effort}` : ''}`
  return {
    routeName: resolved.label,
    route: routeFor(resolved.route),
    isAdHoc: !resolved.route.instanceId,
    candidates: resolved.candidates.map((route) => ({
      name: nameFor(route),
      route: routeFor(route),
    })),
    warnings: resolved.warnings,
  }
}
