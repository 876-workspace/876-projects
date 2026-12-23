import {
  fleetAccountReadiness,
  type AgentRouteHealth,
  type FleetAccount,
} from '@876/projects/contracts'
import { nowUnixSeconds } from '../../platform/timestamps.js'
import { loadAccountPlansByIds } from './delivery.account-plan.js'
import * as accountsRepository from './delivery.accounts-repository.js'
import {
  canSee,
  hiddenAccountRefs,
  type FleetAccessRecord,
  type FleetViewer,
} from './delivery.fleet-access.js'
import {
  canonicalizeMachines,
  isMachineOnline,
  type MachineIdentityRow,
} from './delivery.machine-identity.js'
import * as machineRepository from './delivery.machine-repository.js'
import {
  buildFleetAccounts,
  type QuotaSnapshotRow,
} from './delivery.quota-windows.js'
import { listRouteHealth } from './delivery.route-health-service.js'
import type { ServiceResult } from './delivery.service.js'
import { readAccountTrends } from './delivery.usage-history.js'

type FleetMachineRow = MachineIdentityRow & FleetAccessRecord

/** The loaded rows every fleet read narrows to its viewer. */
type FleetRows<
  Machine extends FleetMachineRow,
  Limit extends QuotaSnapshotRow,
> = {
  machines: readonly Machine[]
  accounts: readonly accountsRepository.AccountWithInstancesRow[]
  limits: readonly Limit[]
  routes: readonly AgentRouteHealth[]
}

/**
 * What one viewer may see of the fleet: private machines, accounts and their
 * usage never leave the service for other users, and duplicate machine rows
 * collapse onto one canonical machine.
 */
export function viewFleet<
  Machine extends FleetMachineRow,
  Limit extends QuotaSnapshotRow,
>(
  rows: FleetRows<Machine, Limit>,
  viewer: FleetViewer | undefined,
  now: number
) {
  const visibleMachines = rows.machines.filter((row) => canSee(viewer, row))
  const { machines, aliasToCanonical } = canonicalizeMachines(visibleMachines, {
    isOnline: (row) => isMachineOnline(row, now),
  })
  const canonicalIdOf = (id: string) => aliasToCanonical.get(id) ?? id
  const hiddenRefs = hiddenAccountRefs(viewer, [...rows.accounts])
  return {
    machines,
    visibleMachineIds: new Set(visibleMachines.map((row) => row.id)),
    canonicalIdOf,
    accounts: rows.accounts
      .filter((account) => canSee(viewer, account))
      .map((account) => ({
        ...account,
        instances: account.instances.map((instance) => ({
          ...instance,
          machineId: canonicalIdOf(instance.machineId),
        })),
      })),
    limits: rows.limits.filter((row) => !hiddenRefs.has(row.accountRef)),
    suspendedRoutes: rows.routes.filter(
      (route) =>
        route.status === 'suspended' &&
        (!route.accountRef ||
          route.accountRef === '*' ||
          !hiddenRefs.has(route.accountRef))
    ),
  }
}

/** Every account of a fleet view with its plan, history, collector and state. */
export async function buildViewAccounts(
  tenantId: string,
  view: Pick<
    ReturnType<typeof viewFleet>,
    'accounts' | 'limits' | 'suspendedRoutes' | 'visibleMachineIds'
  >,
  options: { includeDisabled?: boolean; now: number }
): Promise<FleetAccount[]> {
  const { now } = options
  const [trends, plansById] = await Promise.all([
    readAccountTrends(
      tenantId,
      view.accounts.map((account) => account.accountRef),
      now
    ),
    loadAccountPlansByIds(
      tenantId,
      view.accounts
        .map((account) => account.planId)
        .filter((id): id is string => Boolean(id))
    ),
  ])
  return buildFleetAccounts({
    accounts: view.accounts,
    snapshots: view.limits,
    suspendedRoutes: view.suspendedRoutes,
    plansById,
    includeDisabled: options.includeDisabled,
    now,
  }).map((account) => {
    const trend = trends.get(account.accountRef)
    return {
      ...account,
      history: trend?.history ?? [],
      collector:
        trend?.collector &&
        view.visibleMachineIds.has(trend.collector.machineId)
          ? trend.collector
          : null,
      readiness: fleetAccountReadiness(account, view.suspendedRoutes, now),
    }
  })
}

/**
 * The accounts of the fleet alone, for the usage summary: stored readings and
 * history, without the bindings, locks and executions the whole fleet needs.
 */
export async function readFleetAccounts(input: {
  organizationId: string
  tenantId: string
  now?: number
  viewer?: FleetViewer
  includeDisabled?: boolean
}): Promise<ServiceResult<FleetAccount[]>> {
  const now = input.now ?? nowUnixSeconds()
  const [machines, routes, limits, accounts] = await Promise.all([
    machineRepository.listMachineIdentities(input.tenantId),
    listRouteHealth(input.organizationId, { active: true }, now),
    machineRepository.listLimitSnapshots(input.tenantId),
    accountsRepository.listAccounts(input.tenantId),
  ])
  if (routes.error) return routes
  const view = viewFleet(
    { machines, accounts, limits, routes: routes.data },
    input.viewer,
    now
  )
  return {
    data: await buildViewAccounts(input.tenantId, view, {
      includeDisabled: input.includeDisabled,
      now,
    }),
    error: null,
  }
}
