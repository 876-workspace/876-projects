import {
  fleetAccountReadiness,
  sameAccountRef,
  type FleetAccount,
  type FleetStatus,
} from '@876/projects'

const OCCUPIED = new Set(['starting', 'connected', 'running', 'active'])

/** An advisory only: the daemon decides admission using its live process state. */
export function busyAccountWarning(
  fleet: FleetStatus | null,
  target: { account: string; machineId: string | null },
  now = Math.floor(Date.now() / 1000)
): string | null {
  if (!fleet || !target.machineId) return null
  const machine = fleet.machines.find((item) => item.id === target.machineId)
  if (!machine?.online || machine.draining) return null
  const installed = (candidate: FleetAccount) =>
    candidate.installs?.some(
      (install) =>
        install.machineId === machine.id && install.harnessKey === 'agy'
    )
  const accounts = fleet.accounts.filter(installed)
  const isAccount = (account: FleetAccount, ref: string | null) =>
    [account.accountRef, ...(account.aliasRefs ?? [])].some((own) =>
      sameAccountRef(own, ref)
    )
  const matches = accounts.filter(
    (account) =>
      isAccount(account, target.account) ||
      account.label === target.account ||
      account.duplicateLabels?.includes(target.account)
  )
  const selected = matches[0]
  if (!selected || matches.length !== 1) return null
  const busy = (account: FleetAccount) =>
    fleet.machines.some(
      (item) =>
        item.online &&
        item.agents.some(
          (agent) =>
            (agent.harness === 'agy' || agent.harness === 'antigravity') &&
            isAccount(account, agent.accountRef) &&
            OCCUPIED.has(agent.state)
        )
    )
  if (!busy(selected)) return null
  const alternatives = accounts
    .filter(
      (candidate) =>
        candidate.accountRef !== selected.accountRef &&
        !busy(candidate) &&
        !candidate.stale &&
        (
          candidate.readiness ??
          fleetAccountReadiness(candidate, fleet.suspendedRoutes, now)
        ).state === 'ready' &&
        accounts.filter((account) => account.label === candidate.label)
          .length === 1
    )
    .map((account) => account.label)
    .sort()
  return (
    `Antigravity account ${selected.label} is busy.` +
    (alternatives.length > 0
      ? ` Ready on ${machine.label}: ${alternatives.slice(0, 3).join(', ')}. Select an alternative with --account; the launch target was not changed.`
      : ' No confirmed ready alternative on this machine.')
  )
}
