import { getLogger } from '../../platform/logger.js'
import { toErrorClass } from './product-telemetry.catalog.js'
import {
  captureTelemetry,
  isTelemetryEnabled,
  type TelemetryCapture,
} from './product-telemetry.client.js'
import * as repository from './product-telemetry.repository.js'

const log = getLogger('product-telemetry')

type Decimalish = { toString(): string } | number | string | null | undefined

function decimal(value: Decimalish): number | null {
  if (value == null) return null
  const parsed = Number(value.toString())
  return Number.isFinite(parsed) ? parsed : null
}

function seconds(value: bigint | number | null | undefined): number | null {
  return value == null ? null : Number(value)
}

/** Runs a capture builder only when telemetry is on; never throws. */
async function safely(
  label: string,
  build: () => Promise<TelemetryCapture[]>
): Promise<void> {
  if (!isTelemetryEnabled()) return
  try {
    await captureTelemetry(await build())
  } catch (error) {
    log.warn({ err: error, label }, 'product telemetry was skipped')
  }
}

function executionModel(execution: repository.TelemetryExecution) {
  return (
    execution.canonicalModelKey ??
    execution.modelKey ??
    execution.rawModelIdentifier
  )
}

function executionErrorClass(execution: repository.TelemetryExecution) {
  if (execution.status === 'completed') return null
  return (
    toErrorClass(execution.terminationReason) ??
    (execution.exitCode != null ? 'exit_' + execution.exitCode : null) ??
    toErrorClass(execution.status)
  )
}

function usdCost(usage: {
  calculatedCost: Decimalish
  calculatedCurrency: string | null
  reportedCost: Decimalish
  reportedCurrency: string | null
}): number | null {
  if (usage.calculatedCurrency?.toUpperCase() === 'USD')
    return decimal(usage.calculatedCost)
  if (usage.reportedCurrency?.toUpperCase() === 'USD')
    return decimal(usage.reportedCost)
  return null
}

/**
 * One `$ai_trace` and one `projects.agent.execution_completed` per Execution
 * that reached a terminal status. Call after the status change commits.
 */
export function trackExecutionsEnded(
  tenantId: string,
  executionIds: readonly string[]
): Promise<void> {
  return safely('execution-ended', async () => {
    const ids = [...new Set(executionIds)].filter(Boolean)
    if (ids.length === 0) return []
    const organizationId = await repository.organizationIdForTenant(tenantId)
    if (!organizationId) return []
    const [executions, usageRows, toolCalls] = await Promise.all([
      repository.findExecutions(tenantId, ids),
      repository.findExecutionUsage(tenantId, ids),
      repository.countToolCalls(tenantId, ids),
    ])
    const usageByExecution = new Map(
      usageRows.map((row) => [row.executionId, row])
    )
    return executions.flatMap((execution): TelemetryCapture[] => {
      const usage = usageByExecution.get(execution.id)
      const started = seconds(execution.startedAt)
      const finished = seconds(execution.finishedAt)
      const durationSeconds =
        usage?.durationMs != null
          ? usage.durationMs / 1000
          : started != null && finished != null && finished >= started
            ? finished - started
            : null
      const model = executionModel(execution)
      const errorClass = executionErrorClass(execution)
      const shared = {
        execution_id: execution.id,
        run_id: execution.runId,
        issue_id: execution.assignedIssueId,
        harness: execution.harnessKey,
        $ai_model: model,
      }
      return [
        {
          event: '$ai_trace',
          organizationId,
          dedupeKey: execution.id,
          occurredAt: finished,
          properties: {
            ...shared,
            $ai_trace_id: execution.id,
            $ai_span_name: execution.role,
            $ai_provider: execution.modelProviderKey,
            $ai_input_tokens: usage?.inputTokens ?? null,
            $ai_output_tokens: usage?.outputTokens ?? null,
            $ai_cache_read_input_tokens: usage?.cachedInputTokens ?? null,
            $ai_total_cost_usd: usage ? usdCost(usage) : null,
            $ai_latency: durationSeconds,
            $ai_is_error: execution.status !== 'completed',
            outcome: execution.status,
            error_class: errorClass,
            model_call_count: usage?.requestCount ?? null,
            tool_call_count: toolCalls.get(execution.id) ?? 0,
            delegation_depth: execution.delegationDepth,
          },
        },
        {
          event: 'projects.agent.execution_completed',
          organizationId,
          dedupeKey: execution.id,
          occurredAt: finished,
          properties: {
            ...shared,
            role: execution.role,
            outcome: execution.status,
            error_class: errorClass,
            duration_seconds: durationSeconds,
          },
        },
      ]
    })
  })
}

/**
 * One `$ai_generation` per model call the runtime observer recorded. Call
 * after the ingest transaction commits, with the model-call item ids.
 */
export function trackModelCalls(input: {
  tenantId: string
  executionId: string | null
  harnessKey: string
  itemIds: readonly string[]
}): Promise<void> {
  return safely('model-calls', async () => {
    if (!input.executionId || input.itemIds.length === 0) return []
    const organizationId = await repository.organizationIdForTenant(
      input.tenantId
    )
    if (!organizationId) return []
    const [calls, [execution]] = await Promise.all([
      repository.findModelCalls(input.tenantId, input.itemIds),
      repository.findExecutions(input.tenantId, [input.executionId]),
    ])
    return calls.map((call): TelemetryCapture => {
      const failed = call.item.status === 'failed'
      return {
        event: '$ai_generation',
        organizationId,
        dedupeKey: call.itemId,
        occurredAt: seconds(call.item.startedAt),
        properties: {
          $ai_trace_id: input.executionId,
          $ai_span_id: call.itemId,
          $ai_model:
            call.model ?? (execution ? executionModel(execution) : null),
          $ai_provider: execution?.modelProviderKey ?? null,
          $ai_input_tokens: call.tokensIn,
          $ai_output_tokens: call.tokensOut,
          $ai_cache_read_input_tokens: call.tokensCached,
          $ai_total_cost_usd: decimal(call.costUsd),
          $ai_latency: call.latencyMs == null ? null : call.latencyMs / 1000,
          $ai_is_error: failed,
          $ai_http_status:
            call.statusCode && /^\d{3}$/.test(call.statusCode)
              ? Number(call.statusCode)
              : null,
          error_class: failed ? (toErrorClass(call.statusCode) ?? 'failed') : null,
          harness: input.harnessKey,
          execution_id: input.executionId,
          run_id: execution?.runId ?? null,
          issue_id: execution?.assignedIssueId ?? null,
        },
      }
    })
  })
}

export function trackIssueCreated(input: {
  organizationId: string
  issueId: string
  projectId: string | null
  actorType: string
  source: string | null
  hasParent: boolean
  createdAt?: number | null
}): Promise<void> {
  return safely('issue-created', async () => [
    {
      event: 'projects.issue.created',
      organizationId: input.organizationId,
      dedupeKey: input.issueId,
      occurredAt: input.createdAt ?? null,
      properties: {
        issue_id: input.issueId,
        project_id: input.projectId,
        actor_type: input.actorType,
        source: input.source,
        has_parent: input.hasParent,
      },
    },
  ])
}

export function trackPlanImported(input: {
  organizationId: string
  projectId: string
  planId: string | null
  runId: string | null
  issueId: string | null
  itemCount: number
  problemCount: number
}): Promise<void> {
  return safely('plan-imported', async () => [
    {
      event: 'projects.plan.imported',
      organizationId: input.organizationId,
      // Every import is its own occurrence; re-imports are expected.
      dedupeKey: [input.planId ?? input.projectId, Date.now()].join(':'),
      properties: {
        plan_id: input.planId,
        run_id: input.runId,
        issue_id: input.issueId,
        project_id: input.projectId,
        item_count: input.itemCount,
        problem_count: input.problemCount,
      },
    },
  ])
}

export function trackDelegationStarted(input: {
  organizationId: string
  executionId: string
  runId: string
  harness: string | null
  model: string | null
  role: string | null
}): Promise<void> {
  return safely('delegation-started', async () => [
    {
      event: 'projects.agent.delegation_started',
      organizationId: input.organizationId,
      // A replayed delegation returns the same Execution and is deduplicated.
      dedupeKey: input.executionId,
      properties: {
        execution_id: input.executionId,
        run_id: input.runId,
        harness: input.harness,
        $ai_model: input.model,
        role: input.role,
      },
    },
  ])
}
