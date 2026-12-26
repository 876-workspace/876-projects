/**
 * Which account a request ran on and how it was paid. A tool may only claim
 * credits or a local model; everything else follows from the launch.
 */
import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import type { PricingRoute } from './delivery.usage-money.js'

export type UsageFunding =
  'subscription' | 'api' | 'gateway' | 'credits' | 'local' | 'unknown'

/** Providers that run a model on the person's own machine. */
const LOCAL_PROVIDERS: ReadonlySet<string> = new Set([
  'ollama',
  'lmstudio',
  'llama.cpp',
  'llamacpp',
  'vllm',
  'local',
])

/** The parts of the account that decide the payment. */
export type FundingAccount = {
  id: string
  /** `subscription`, `api` or `install`. */
  kind: string
  subscriptions: { startedAt: bigint; cancelledAt: bigint | null }[]
}

/** What the launch of an execution says about its account and its route. */
export type LaunchFunding = {
  account: FundingAccount | null
  route: PricingRoute | null
}

/** A route on which a company between the person and the developer charges. */
export function isMeteredRoute(route: PricingRoute | null): boolean {
  if (!route) return false
  return (
    route.kind === 'gateway' ||
    (route.kind === 'native' && route.gatewayProviderKey !== null)
  )
}

function runsLocally(
  rawModel: string | null | undefined,
  route: PricingRoute | null
): boolean {
  if (
    route?.gatewayProviderKey &&
    LOCAL_PROVIDERS.has(route.gatewayProviderKey)
  )
    return true
  const provider = rawModel?.includes('/') ? rawModel.split('/')[0]! : null
  return provider !== null && LOCAL_PROVIDERS.has(provider.toLowerCase())
}

/** The first rule that applies decides; see decision D06. */
export function fundingOf(input: {
  claimed?: 'credits' | 'local'
  rawModel?: string | null
  route: PricingRoute | null
  account: FundingAccount | null
  observedAt: bigint
}): UsageFunding {
  const { claimed, route, account, observedAt } = input
  if (claimed) return claimed
  const local = runsLocally(input.rawModel, route)
  if (isMeteredRoute(route) && !local) return 'gateway'
  if (local) return 'local'
  if (account?.kind === 'subscription' || account?.kind === 'api')
    return account.kind
  if (
    account?.kind === 'install' &&
    account.subscriptions.some(
      (subscription) =>
        subscription.startedAt <= observedAt &&
        (subscription.cancelledAt === null ||
          subscription.cancelledAt > observedAt)
    )
  )
    return 'subscription'
  return 'unknown'
}

const ACCOUNT_SELECT = {
  id: true,
  accountRef: true,
  label: true,
  displayName: true,
  kind: true,
  subscriptions: { select: { startedAt: true, cancelledAt: true } },
} satisfies Prisma.AccountSelect

type AccountRow = Prisma.AccountGetPayload<{ select: typeof ACCOUNT_SELECT }>

export async function accountsByRef(
  tenantId: string,
  refs: Iterable<string>
): Promise<Map<string, FundingAccount>> {
  const wanted = [...new Set(refs)]
  if (wanted.length === 0) return new Map()
  const rows = await prisma.account.findMany({
    where: { tenantId, accountRef: { in: wanted } },
    select: ACCOUNT_SELECT,
  })
  return new Map(rows.map((row) => [row.accountRef, row]))
}

/**
 * The account and route of each launch. A launch names its account by
 * reference or by the name that the machine shows; without either, the only
 * account that the tool has on that machine is the one it ran on.
 */
export async function launchFunding(
  tenantId: string,
  executionIds: readonly string[]
): Promise<Map<string, LaunchFunding>> {
  const executions = await prisma.execution.findMany({
    where: { tenantId, id: { in: [...executionIds] } },
    select: {
      id: true,
      routeKey: true,
      harnessKey: true,
      launchProvenance: { select: { resolvedAccount: true } },
      runtimeBinding: {
        select: { accountRef: true, account: true, machineId: true },
      },
    },
  })
  const names = executions.flatMap(({ launchProvenance, runtimeBinding }) =>
    [
      runtimeBinding?.accountRef,
      launchProvenance?.resolvedAccount,
      runtimeBinding?.account,
    ].filter((name): name is string => Boolean(name))
  )
  const machineIds = [
    ...new Set(
      executions.flatMap((row) => row.runtimeBinding?.machineId ?? [])
    ),
  ]
  const routeKeys = [
    ...new Set(executions.flatMap((row) => row.routeKey ?? [])),
  ]
  const [named, instances, routes] = await Promise.all([
    accountsByRef(tenantId, names),
    machineIds.length > 0
      ? prisma.accountInstance.findMany({
          where: { tenantId, machineId: { in: machineIds } },
          select: {
            machineId: true,
            harnessKey: true,
            account: { select: ACCOUNT_SELECT },
          },
        })
      : [],
    routeKeys.length > 0
      ? prisma.aiRoute.findMany({
          where: { key: { in: routeKeys } },
          select: { key: true, kind: true, gatewayProviderKey: true },
        })
      : [],
  ])
  const routeByKey = new Map(routes.map((route) => [route.key, route]))
  return new Map(
    executions.map((execution) => {
      const binding = execution.runtimeBinding
      const names = [
        binding?.accountRef,
        execution.launchProvenance?.resolvedAccount,
        binding?.account,
      ].filter((name): name is string => Boolean(name))
      const onMachine = new Map<string, AccountRow>(
        instances
          .filter(
            (instance) =>
              instance.machineId === binding?.machineId &&
              instance.harnessKey === execution.harnessKey
          )
          .map(({ account }) => [account.id, account])
      )
      const byName = [...onMachine.values()].filter((account) =>
        names.some(
          (name) => name === account.label || name === account.displayName
        )
      )
      const account =
        names.map((name) => named.get(name)).find(Boolean) ??
        (byName.length === 1
          ? byName[0]!
          : names.length === 0 && onMachine.size === 1
            ? [...onMachine.values()][0]!
            : null)
      return [
        execution.id,
        {
          account,
          route: execution.routeKey
            ? (routeByKey.get(execution.routeKey) ?? null)
            : null,
        },
      ]
    })
  )
}
