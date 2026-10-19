import { completeRun, resolveEnabledTenant } from './delivery.service.js'
import {
  lifecycleDiagnostics,
  listInterruptionCandidates,
  listNonterminalRuntime,
  listLifecycleOrganizations,
  listFinalizationSnapshots,
} from './delivery.recovery-repository.js'
import { listRunReadiness } from './delivery.readiness-repository.js'
import { runtimeRecoveryClock } from './delivery.lifecycle.js'
import { nowUnixSeconds } from '../../platform/timestamps.js'
import { getLogger } from '../../platform/logger.js'
import { getError } from '../../http/errors.js'
import { withRunCompletionWrite } from './delivery.finalization-repository.js'
import { isTerminalRunStatus } from './delivery.lifecycle.js'
import { generateId } from '../../platform/ids.js'
import { resolveFinalizationReadiness } from './delivery.completion.js'
import { z } from 'zod'
import { runFinalizationSnapshotV1Schema } from '@876/projects/contracts'

export async function getLifecycleDiagnostics(organizationId: string) {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  const timestamp = nowUnixSeconds()
  const [health, nonterminal] = await Promise.all([
    lifecycleDiagnostics(tenant.data.id, timestamp),
    listNonterminalRuntime(tenant.data.id),
  ])
  let readyToFinalize = 0
  let finalizationSnapshotDecodeFailures = 0
  let afterSnapshot: string | undefined
  while (true) {
    const page = await listFinalizationSnapshots(tenant.data.id, afterSnapshot)
    for (const record of page)
      if (!runFinalizationSnapshotV1Schema.safeParse(record.metadata).success)
        finalizationSnapshotDecodeFailures += 1
    if (page.length < 100) break
    afterSnapshot = page.at(-1)!.id
  }
  let nonterminalRunBeyondInterruptionTtl = 0
  for (let offset = 0; offset < nonterminal.length; offset += 100) {
    const page = nonterminal.slice(offset, offset + 100)
    const readiness = await listRunReadiness(
      tenant.data.id,
      page.map((run) => run.id)
    )
    for (const run of page) {
      const live = run.executions.some((execution) => {
        const metadata = execution.harnessSession?.metadata
        return (
          execution.status === 'running' &&
          execution.harnessSession?.status === 'active' &&
          metadata &&
          typeof metadata === 'object' &&
          !Array.isArray(metadata) &&
          metadata.leaseExecutionId === execution.id &&
          typeof metadata.leaseObservedAt === 'number' &&
          metadata.leaseObservedAt <= timestamp &&
          metadata.leaseObservedAt >= timestamp - 90
        )
      })
      if (!live && readiness.get(run.id) === 'ready') readyToFinalize += 1
      const clock = runtimeRecoveryClock(
        run.createdAt,
        run.executions,
        timestamp
      )
      if (
        !live &&
        readiness.get(run.id) !== 'ready' &&
        !clock.startupPending &&
        timestamp - clock.latestEvidenceAt >= 86400 &&
        (run.waitExpectedUntil == null ||
          Number(run.waitExpectedUntil) <= timestamp)
      )
        nonterminalRunBeyondInterruptionTtl += 1
    }
  }
  return {
    data: {
      ...health,
      readyToFinalize,
      nonterminalRunBeyondInterruptionTtl,
      finalizationSnapshotDecodeFailures,
    },
    error: null,
  }
}

export async function requestRunResume(
  organizationId: string,
  runId: string,
  actorUserId: string
) {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  return (
    (await withRunCompletionWrite(tenant.data.id, runId, async (store) => {
      if (isTerminalRunStatus(store.run.status))
        return { data: null, error: getError('projects/run-immutable') }
      if (await store.hasLiveRuntime(nowUnixSeconds()))
        return {
          data: null,
          error: getError('projects/completion-blocked', {
            description:
              'This Run already has a fresh runtime. Continue with its active owner.',
          }),
        }
      await store.recordResume(
        generateId('deliveryEvent'),
        BigInt(nowUnixSeconds()),
        actorUserId
      )
      return { data: { runId, issueId: store.run.issueId }, error: null }
    })) ?? { data: null, error: getError('projects/run-not-found') }
  )
}

// Successful reconciliation is deliberately operator-assisted in the initial rollout.
export async function interruptAbandonedRuns(
  limit = 100,
  mode = z
    .enum(['off', 'dry-run', 'enforce'])
    .parse(process.env.DELIVERY_RECOVERY_MODE ?? 'off')
) {
  const result = { examined: 0, interrupted: 0, deferred: 0 }
  if (mode === 'off') return result
  let after: { id: string; createdAt: bigint } | undefined
  while (true) {
    const candidates = await listInterruptionCandidates(
      nowUnixSeconds(),
      limit,
      after
    )
    result.examined += candidates.length
    for (const candidate of candidates) {
      if (mode === 'dry-run') {
        await withRunCompletionWrite(
          candidate.tenantId,
          candidate.id,
          async (store) => {
            const state = await store.state('tracking')
            const readiness = resolveFinalizationReadiness(state)
            const evidence = await store.recoveryEvidence(nowUnixSeconds())
            const eligible =
              !isTerminalRunStatus(store.run.status) &&
              readiness !== 'ready' &&
              (await store.interruptionEligible(nowUnixSeconds(), 86400))
            getLogger('delivery-recovery').info(
              {
                runId: candidate.id,
                readiness,
                latestRuntimeEvidenceAt: evidence.latestEvidenceAt,
                startupPending: evidence.startupPending,
                waitExpectedUntil:
                  store.run.waitExpectedUntil == null
                    ? null
                    : Number(store.run.waitExpectedUntil),
                eligible,
                proposedResult: eligible ? 'interrupted' : null,
                reason: eligible
                  ? 'No trustworthy runtime or takeover within TTL'
                  : 'Readiness, runtime, wait or terminal state excludes interruption',
              },
              'delivery.recovery.dry_run'
            )
          },
          undefined,
          true
        )
        result.deferred += 1
        continue
      }
      const outcome = await completeRun(
        candidate.tenant.organizationId,
        candidate.id,
        {
          result: 'interrupted',
          completionSummary:
            'No runtime or valid takeover was observed within the interruption policy. The attempt ended without a trustworthy recorded outcome; unresolved work remains on the Issue.',
        },
        null,
        true
      )
      if (outcome.error || outcome.data.finalization?.idempotentReplay)
        result.deferred += 1
      else result.interrupted += 1
    }
    if (candidates.length < limit) break
    // Advance past deferred ready/live attempts as well as interrupted ones.
    // A prefix of legitimate waits must never starve older abandoned work.
    after = candidates.at(-1)!
  }
  for (const { tenant } of await listLifecycleOrganizations()) {
    const health = await getLifecycleDiagnostics(tenant.organizationId)
    if (health.error) continue
    const violation = Object.entries(health.data).some(
      ([key, count]) =>
        !['nonterminalRunWithoutRuntime', 'readyToFinalize'].includes(key) &&
        count > 0
    )
    if (violation)
      getLogger('delivery-recovery').warn(
        { organizationId: tenant.organizationId, health: health.data },
        'delivery.lifecycle_invariant_violation'
      )
  }
  return result
}
