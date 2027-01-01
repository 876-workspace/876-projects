import {
  formatModelSelector,
  type UsageBudget,
} from '@876/projects/preferences'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { getError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import {
  fromDbUnixSeconds,
  nowUnixSeconds,
  nullableFromDbUnixSeconds,
  toDbUnixSeconds,
} from '../../platform/timestamps.js'
import {
  checkModelPolicy,
  DELEGATION_RULE_KEYS,
  delegationRulesFromPreferences,
} from '@876/projects/delegation-policy'
import type { EndClass } from '@876/projects/agent-end-reason'
import {
  HARNESS_REFUSAL_MAX_CHARS,
  sanitizeActivityText,
  sanitizeHarnessRefusal,
} from '@876/projects/agent-activity'
import type { ExecutionNotice, ListNoticesQuery } from '@876/projects/notices'
import {
  readLaunchSettings,
  resolveRuleModel,
} from './delivery.launch-settings.js'
import type { DelegationCallerPrincipal } from './delivery.managed-delegation-service.js'
import { UNPLANNED_ACTOR_ID } from './delivery.lifecycle.js'
import * as repository from './delivery.repository.js'
import { resolveEnabledTenant, type ServiceResult } from './delivery.service.js'

/** Room for a whole refusal and what to do next. */
const END_NOTICE_MAX_CHARS = 2000

export function formatResetTime(
  resetAt: bigint | number | null | undefined
): string | null {
  if (resetAt === null || resetAt === undefined) return null
  const seconds = typeof resetAt === 'bigint' ? Number(resetAt) : resetAt
  const d = new Date(seconds * 1000)
  const hours = String(d.getUTCHours()).padStart(2, '0')
  const minutes = String(d.getUTCMinutes()).padStart(2, '0')
  return `${hours}:${minutes} UTC`
}

export function buildChildSubject(params: {
  harness?: string | null
  model?: string | null
  briefKey?: string | null
  taskId?: string | null
  executionId: string
}): string {
  const harness = params.harness?.trim() || 'worker'
  const model = params.model?.trim() || 'unknown'
  const briefKey = params.briefKey?.trim()
  const taskId = params.taskId?.trim() || params.executionId

  if (briefKey && briefKey !== 'unknown') {
    return `${harness}/${model} worker on Brief ${briefKey} (${taskId})`
  }
  return `${harness}/${model} worker (${taskId})`
}

type NoticeIssue = { identifier: string; creatorActorId: string | null }

/** The Issue a worker was on; the no-Issue bucket is not one. */
function noticeIssueKey(execution: {
  assignedIssue?: NoticeIssue | null
  run?: { issue?: NoticeIssue | null } | null
}): string | null {
  const issue = [execution.assignedIssue, execution.run?.issue].find(
    (entry) => entry && entry.creatorActorId !== UNPLANNED_ACTOR_ID
  )
  return issue?.identifier ?? null
}

export function buildRouteSubject(scopeKey: string): string {
  return `route ${scopeKey}`
}

export function serializeExecutionNotice(
  row: repository.ExecutionNoticeRow
): ExecutionNotice {
  return {
    id: row.id,
    tenantId: row.tenantId,
    recipientExecutionId: row.recipientExecutionId,
    subjectExecutionId: row.subjectExecutionId,
    kind: row.kind,
    summary: row.summary,
    payload: (row.payload as Record<string, unknown>) ?? {},
    dedupeKey: row.dedupeKey,
    createdAt: fromDbUnixSeconds(row.createdAt),
    seenAt: nullableFromDbUnixSeconds(row.seenAt),
  }
}

export async function produceChildConnectedNotice(params: {
  tenantId: string
  execution: {
    id: string
    parentExecutionId: string | null
    taskId?: string | null
    briefId?: string | null
    harnessKey?: string | null
    modelKey?: string | null
    canonicalModelKey?: string | null
    runtimeBinding?: { harness?: string | null; model?: string | null } | null
    brief?: { key: string } | null
  }
  timestamp?: bigint
}): Promise<repository.ExecutionNoticeRow | null> {
  const parentExecutionId = params.execution.parentExecutionId
  if (!parentExecutionId) return null

  const subject = buildChildSubject({
    harness:
      params.execution.runtimeBinding?.harness ?? params.execution.harnessKey,
    model:
      params.execution.runtimeBinding?.model ??
      params.execution.modelKey ??
      params.execution.canonicalModelKey,
    briefKey: params.execution.brief?.key ?? params.execution.briefId,
    taskId: params.execution.taskId,
    executionId: params.execution.id,
  })

  const text = 'connected and working.'
  const summary = `${subject}: ${text}`.slice(0, 300)
  const createdAt = params.timestamp ?? toDbUnixSeconds(nowUnixSeconds())

  return repository.createExecutionNotice({
    id: generateId('executionNotice'),
    tenantId: params.tenantId,
    recipientExecutionId: parentExecutionId,
    subjectExecutionId: params.execution.id,
    kind: 'child.connected',
    summary,
    payload: {
      childExecutionId: params.execution.id,
      runtimeStatus: 'connected',
    },
    dedupeKey: `connected:${params.execution.id}`,
    createdAt,
  })
}

/**
 * A child attached on a model the project does not allow. The child is never
 * stopped or changed; the parent is told once.
 */
export async function producePolicyModelDeniedNotice(params: {
  organizationId: string
  tenantId: string
  execution: {
    id: string
    runId: string
    parentExecutionId: string | null
    harnessKey?: string | null
    modelKey?: string | null
    rawModelIdentifier?: string | null
    canonicalModelKey?: string | null
    runtimeBinding?: { harness?: string | null; model?: string | null } | null
    brief?: { key: string } | null
  }
  timestamp?: bigint
}): Promise<repository.ExecutionNoticeRow | null> {
  const { execution } = params
  const parentExecutionId = execution.parentExecutionId
  if (!parentExecutionId) return null

  const run = await repository.retrieveRun(params.tenantId, execution.runId)
  if (!run) return null
  // The worker runs already, and a launch has checked the rules: a failed read
  // is in the log and only costs this notice.
  const settings = await readLaunchSettings(
    params.organizationId,
    run.projectId
  )
  if (settings.error !== null) return null
  const { rules } = settings.data
  // Without allow or deny rules nothing can be denied: skip the catalog lookup.
  if (rules.allowed.length === 0 && rules.denied.length === 0) return null
  const harnessKey =
    execution.runtimeBinding?.harness ?? execution.harnessKey ?? null
  const rawModel =
    execution.runtimeBinding?.model ?? execution.rawModelIdentifier ?? null
  const catalog = await resolveRuleModel({
    tenantId: params.tenantId,
    modelKey: execution.modelKey,
    rawModelIdentifier: rawModel,
    harnessKey,
    recordObservation: false,
  })
  const verdict = checkModelPolicy(
    {
      harnessKey,
      modelKey:
        catalog.given.canonicalModelKey ?? execution.canonicalModelKey ?? null,
      rawModel,
      modelFamily: catalog.family.modelFamily,
    },
    rules,
    null
  )
  if (verdict.ok || verdict.code === 'brief-too-large') return null

  const child = execution.brief?.key ?? execution.id
  const model =
    rawModel ?? execution.canonicalModelKey ?? execution.modelKey ?? ''
  // An unknown family is not a yes: the parent is told, and a catalog that
  // knows the model without a family names the rule.
  const familyDetail =
    verdict.code === 'family-unknown'
      ? catalog.family.canonicalModelKey && catalog.family.modelFamily == null
        ? `The catalog has no family for it, so the rule ${formatModelSelector(verdict.rule)} cannot be applied.`
        : `Its family could not be read, so the rule ${formatModelSelector(verdict.rule)} was not checked.`
      : null
  const summary = (
    familyDetail
      ? `${child} runs on ${model}. ${familyDetail} It was not stopped; review its work.`
      : `${child} runs on ${model}, which this project does not allow. It was not stopped; review its work.`
  ).slice(0, 300)
  return repository.createExecutionNotice({
    id: generateId('executionNotice'),
    tenantId: params.tenantId,
    recipientExecutionId: parentExecutionId,
    subjectExecutionId: execution.id,
    kind: 'policy.model-denied',
    summary,
    payload: { childExecutionId: execution.id, model },
    dedupeKey: `model-denied:${execution.id}`,
    createdAt: params.timestamp ?? toDbUnixSeconds(nowUnixSeconds()),
  })
}

export async function produceChildExitedNotice(params: {
  tenantId: string
  execution: {
    id: string
    parentExecutionId: string | null
    taskId?: string | null
    briefId?: string | null
    harnessKey?: string | null
    modelKey?: string | null
    canonicalModelKey?: string | null
    runtimeBinding?: {
      harness?: string | null
      model?: string | null
      exitCode?: number | null
    } | null
    brief?: { key: string } | null
    assignedIssue?: NoticeIssue | null
    run?: { issue?: NoticeIssue | null } | null
  }
  status: 'exited' | 'startup_failed' | 'cancelled' | 'lost'
  endClass?: EndClass
  endNotice?: string
  quotaResetAt?: number | null
  causeText?: string | null
  fixText?: string | null
  reasonText?: string | null
  report?: {
    id: string
    status: string
    result?: string | null
    kind?: string
  } | null
  timestamp?: bigint
}): Promise<repository.ExecutionNoticeRow | null> {
  const parentExecutionId = params.execution.parentExecutionId
  if (!parentExecutionId) return null

  const subject = buildChildSubject({
    harness:
      params.execution.runtimeBinding?.harness ?? params.execution.harnessKey,
    model:
      params.execution.runtimeBinding?.model ??
      params.execution.modelKey ??
      params.execution.canonicalModelKey,
    briefKey: params.execution.brief?.key ?? params.execution.briefId,
    taskId: params.execution.taskId,
    executionId: params.execution.id,
  })

  // Both texts can hold raw harness output. The branches below use only these.
  const refused = params.endClass === 'quota' || params.endClass === 'auth'
  const reasonText = refused
    ? sanitizeHarnessRefusal(params.reasonText ?? '')
    : sanitizeActivityText(params.reasonText, HARNESS_REFUSAL_MAX_CHARS)
  const causeText = sanitizeActivityText(
    params.causeText,
    HARNESS_REFUSAL_MAX_CHARS
  )

  let text = ''
  if (params.status === 'startup_failed') {
    const cause = reasonText || causeText || 'startup error'
    const fix = params.fixText ? ` ${params.fixText}` : ''
    text = `failed to start (${cause}). Nothing ran.${fix}`
  } else if (params.status === 'cancelled') {
    const reason = reasonText || causeText || 'cancelled'
    text = `was stopped (${reason}).`
  } else if (params.status === 'lost') {
    const reason = reasonText || causeText || 'process gone'
    text = `was lost: ${reason}. No exit status was seen. Inspect the working tree, then restart with eight76 restart --execution ${params.execution.id}.`
  } else if (params.endClass === 'quota') {
    const limit = reasonText ? ` ("${reasonText}")` : ''
    const reset = formatResetTime(params.quotaResetAt)
    text = `hit its usage limit${limit}. ${reset ? `Resets ${reset}.` : 'Reset time unknown.'} Its route is suspended until then; re-delegate on another account or wait.`
  } else if (params.endClass === 'oom') {
    text =
      'was killed by the kernel for running out of memory. Nothing was finished. Retry when this machine has capacity, or use another machine.'
  } else if (params.endClass === 'killed') {
    const reason = reasonText || 'by a signal'
    text = `was killed (${reason}). Recovery report ${params.report?.id ?? 'pending'}. Inspect the working tree before re-delegating.`
  } else {
    // exited
    if (
      params.execution.runtimeBinding?.exitCode === 0 &&
      (!params.report || params.report.kind === 'recovery')
    ) {
      text = 'exited with code 0 without a report. Review the working tree.'
    } else if (params.report && params.report.status === 'final') {
      const result = params.report.result || 'completed'
      text = `finished: ${result}. Report ${params.report.id}. Review it and the diff before accepting.`
    } else {
      const cause = causeText || 'exited'
      const reportPhrase = params.report
        ? `Report ${params.report.id} (${params.report.status}).`
        : 'Recovery report (synthetic; no checks observed).'
      text = `exited without finishing (${cause}). ${reportPhrase} Review it and decide: accept after verification, finish yourself, or re-delegate the same Brief.`
    }
  }

  const issueKey = noticeIssueKey(params.execution)
  const briefKey = params.execution.brief?.key ?? params.execution.briefId
  const work = [
    issueKey ? `issue: ${issueKey}` : '',
    briefKey ? `brief: ${briefKey}` : '',
  ]
    .filter(Boolean)
    .join(' ')
  // The Issue and Brief go under the daemon's parseable first line.
  const [head = '', ...rest] = params.endNotice
    ? params.endNotice
        .split('\n')
        .map((line) =>
          line.startsWith('evidence: ') &&
          (params.endClass === 'quota' || params.endClass === 'auth')
            ? `evidence: ${sanitizeHarnessRefusal(line.slice('evidence: '.length))}`
            : sanitizeActivityText(line, 600)
        )
    : []
  const summary = params.endNotice
    ? [head, ...(work && head?.startsWith('876-ended:') ? [work] : []), ...rest]
        .join('\n')
        .slice(0, END_NOTICE_MAX_CHARS)
    : `${subject}${issueKey ? `, Issue ${issueKey}` : ''}: ${text}`.slice(
        0,
        END_NOTICE_MAX_CHARS
      )
  const createdAt = params.timestamp ?? toDbUnixSeconds(nowUnixSeconds())

  return repository.createExecutionNotice({
    id: generateId('executionNotice'),
    tenantId: params.tenantId,
    recipientExecutionId: parentExecutionId,
    subjectExecutionId: params.execution.id,
    kind: 'child.exited',
    summary,
    payload: {
      childExecutionId: params.execution.id,
      status: params.status,
      endClass: params.endClass ?? null,
      quotaResetAt: params.quotaResetAt ?? null,
      causeText,
      reportId: params.report?.id ?? null,
    },
    dedupeKey: `terminal:${params.execution.id}`,
    createdAt,
  })
}

export const REPORT_STABLE_SECONDS = 60

export async function produceChildReportReadyNotice(params: {
  tenantId: string
  execution: {
    id: string
    parentExecutionId?: string | null
    taskId?: string | null
    briefId?: string | null
    harnessKey?: string | null
    modelKey?: string | null
    canonicalModelKey?: string | null
    runtimeBinding?: { harness?: string | null; model?: string | null } | null
    brief?: { key: string } | null
  }
  path: string
  exited: boolean
  timestamp?: bigint
}): Promise<repository.ExecutionNoticeRow | null> {
  const parentExecutionId = params.execution.parentExecutionId
  if (!parentExecutionId) return null
  const subject = buildChildSubject({
    harness:
      params.execution.runtimeBinding?.harness ?? params.execution.harnessKey,
    model:
      params.execution.runtimeBinding?.model ??
      params.execution.modelKey ??
      params.execution.canonicalModelKey,
    briefKey: params.execution.brief?.key ?? params.execution.briefId,
    taskId: params.execution.taskId,
    executionId: params.execution.id,
  })
  const why = params.exited
    ? 'The process has exited.'
    : `It has not changed for ${REPORT_STABLE_SECONDS} s and no child processes are running.`
  return repository.createExecutionNotice({
    id: generateId('executionNotice'),
    tenantId: params.tenantId,
    recipientExecutionId: parentExecutionId,
    subjectExecutionId: params.execution.id,
    kind: 'child.report-ready',
    summary: `${subject}: report ready at ${params.path}. ${why}`.slice(0, 300),
    payload: {
      childExecutionId: params.execution.id,
      path: params.path,
      exited: params.exited,
    },
    dedupeKey: `report-ready:${params.execution.id}`,
    createdAt: params.timestamp ?? toDbUnixSeconds(nowUnixSeconds()),
  })
}

export async function produceChildLostNotice(params: {
  tenantId: string
  execution: {
    id: string
    parentExecutionId?: string | null
    taskId?: string | null
    briefId?: string | null
    harnessKey?: string | null
    modelKey?: string | null
    canonicalModelKey?: string | null
    runtimeBinding?: { harness?: string | null; model?: string | null } | null
    brief?: { key: string } | null
    assignedIssue?: NoticeIssue | null
    run?: { issue?: NoticeIssue | null } | null
  }
  recoveryReportId: string
  minutes?: number
  timestamp?: bigint
  txClient?: Prisma.TransactionClient
}): Promise<repository.ExecutionNoticeRow | null> {
  const parentExecutionId = params.execution.parentExecutionId
  if (!parentExecutionId) return null

  const subject = buildChildSubject({
    harness:
      params.execution.runtimeBinding?.harness ?? params.execution.harnessKey,
    model:
      params.execution.runtimeBinding?.model ??
      params.execution.modelKey ??
      params.execution.canonicalModelKey,
    briefKey: params.execution.brief?.key ?? params.execution.briefId,
    taskId: params.execution.taskId,
    executionId: params.execution.id,
  })

  const minutes = params.minutes ?? 10
  const text = `stopped responding ${minutes} min ago and is marked lost. Recovery report ${params.recoveryReportId}. Inspect the working tree, then restart with eight76 restart --execution ${params.execution.id}.`
  const issueKey = noticeIssueKey(params.execution)
  const summary =
    `${subject}${issueKey ? `, Issue ${issueKey}` : ''}: ${text}`.slice(0, 300)
  const createdAt = params.timestamp ?? toDbUnixSeconds(nowUnixSeconds())

  return repository.createExecutionNotice(
    {
      id: generateId('executionNotice'),
      tenantId: params.tenantId,
      recipientExecutionId: parentExecutionId,
      subjectExecutionId: params.execution.id,
      kind: 'child.lost',
      summary,
      payload: {
        childExecutionId: params.execution.id,
        reportId: params.recoveryReportId,
        minutes,
      },
      dedupeKey: `terminal:${params.execution.id}`,
      createdAt,
    },
    params.txClient
  )
}

export async function produceChildReportNotice(params: {
  tenantId: string
  execution: {
    id: string
    parentExecutionId?: string | null
    taskId?: string | null
    briefId?: string | null
    harnessKey?: string | null
    modelKey?: string | null
    canonicalModelKey?: string | null
    runtimeBinding?: { harness?: string | null; model?: string | null } | null
    brief?: { key: string } | null
  }
  report: {
    id: string
    status: string
    summary?: string | null
    title?: string | null
  }
  /** The report replaces an earlier final one. */
  updated?: boolean
  timestamp?: bigint
  txClient?: Prisma.TransactionClient
}): Promise<repository.ExecutionNoticeRow | null> {
  const parentExecutionId = params.execution.parentExecutionId
  if (!parentExecutionId) return null

  const subject = buildChildSubject({
    harness:
      params.execution.runtimeBinding?.harness ?? params.execution.harnessKey,
    model:
      params.execution.runtimeBinding?.model ??
      params.execution.modelKey ??
      params.execution.canonicalModelKey,
    briefKey: params.execution.brief?.key ?? params.execution.briefId,
    taskId: params.execution.taskId,
    executionId: params.execution.id,
  })

  const reportSummary = params.report.summary || params.report.title || ''
  const filed = params.updated
    ? 'updated its final report'
    : `filed a ${params.report.status} report`
  const text = `${filed} ${params.report.id}: ${reportSummary}`
  const summary = `${subject}: ${text}`.slice(0, 300)
  const createdAt = params.timestamp ?? toDbUnixSeconds(nowUnixSeconds())

  return repository.createExecutionNotice(
    {
      id: generateId('executionNotice'),
      tenantId: params.tenantId,
      recipientExecutionId: parentExecutionId,
      subjectExecutionId: params.execution.id,
      kind: 'child.report',
      summary,
      payload: {
        childExecutionId: params.execution.id,
        reportId: params.report.id,
        status: params.report.status,
      },
      dedupeKey: `report:${params.report.id}`,
      createdAt,
    },
    params.txClient
  )
}

export async function produceChildQuestionNotice(params: {
  tenantId: string
  execution: {
    id: string
    parentExecutionId?: string | null
    taskId?: string | null
    briefId?: string | null
    harnessKey?: string | null
    modelKey?: string | null
    canonicalModelKey?: string | null
    runtimeBinding?: { harness?: string | null; model?: string | null } | null
    brief?: { key: string } | null
  }
  request: {
    id: string
    capability: string
    reason: string
  }
  issueKey: string
  timestamp?: bigint
}): Promise<repository.ExecutionNoticeRow | null> {
  const parentExecutionId = params.execution.parentExecutionId
  if (!parentExecutionId) return null

  const subject = buildChildSubject({
    harness:
      params.execution.runtimeBinding?.harness ?? params.execution.harnessKey,
    model:
      params.execution.runtimeBinding?.model ??
      params.execution.modelKey ??
      params.execution.canonicalModelKey,
    briefKey: params.execution.brief?.key ?? params.execution.briefId,
    taskId: params.execution.taskId,
    executionId: params.execution.id,
  })

  const text = `requests ${params.request.capability} on ${params.issueKey}: ${params.request.reason}. Grant it with projects_write resource access_request action grant or decline.`
  const summary = `${subject}: ${text}`.slice(0, 300)
  const createdAt = params.timestamp ?? toDbUnixSeconds(nowUnixSeconds())

  return repository.createExecutionNotice({
    id: generateId('executionNotice'),
    tenantId: params.tenantId,
    recipientExecutionId: parentExecutionId,
    subjectExecutionId: params.execution.id,
    kind: 'child.question',
    summary,
    payload: {
      childExecutionId: params.execution.id,
      requestId: params.request.id,
      capability: params.request.capability,
      issueKey: params.issueKey,
      reason: params.request.reason,
    },
    dedupeKey: `question:${params.request.id}`,
    createdAt,
  })
}

export async function produceChildUnconfirmedNotice(params: {
  tenantId: string
  execution: {
    id: string
    parentExecutionId?: string | null
    taskId?: string | null
    briefId?: string | null
    harnessKey?: string | null
    modelKey?: string | null
    canonicalModelKey?: string | null
    runtimeBinding?: { harness?: string | null; model?: string | null } | null
    brief?: { key: string } | null
  }
  minutes?: number
  timestamp?: bigint
}): Promise<repository.ExecutionNoticeRow | null> {
  const parentExecutionId = params.execution.parentExecutionId
  if (!parentExecutionId) return null

  const subject = buildChildSubject({
    harness:
      params.execution.runtimeBinding?.harness ?? params.execution.harnessKey,
    model:
      params.execution.runtimeBinding?.model ??
      params.execution.modelKey ??
      params.execution.canonicalModelKey,
    briefKey: params.execution.brief?.key ?? params.execution.briefId,
    taskId: params.execution.taskId,
    executionId: params.execution.id,
  })

  const minutes = params.minutes ?? 4
  const text = `has not connected to 876 after ${minutes} min. It may be working without 876 tools; check projects_read resource delegation before relying on it.`
  const summary = `${subject}: ${text}`.slice(0, 300)
  const createdAt = params.timestamp ?? toDbUnixSeconds(nowUnixSeconds())

  return repository.createExecutionNotice({
    id: generateId('executionNotice'),
    tenantId: params.tenantId,
    recipientExecutionId: parentExecutionId,
    subjectExecutionId: params.execution.id,
    kind: 'child.unconfirmed',
    summary,
    payload: {
      childExecutionId: params.execution.id,
      minutes,
    },
    dedupeKey: `unconfirmed:${params.execution.id}`,
    createdAt,
  })
}

export async function produceScopeViolationNotice(params: {
  tenantId: string
  execution: {
    id: string
    parentExecutionId?: string | null
    taskId?: string | null
    briefId?: string | null
    harnessKey?: string | null
    modelKey?: string | null
    canonicalModelKey?: string | null
    runtimeBinding?: { harness?: string | null; model?: string | null } | null
    brief?: { key: string } | null
  }
  scopeViolations: string[]
  timestamp?: bigint
}): Promise<repository.ExecutionNoticeRow | null> {
  const parentExecutionId = params.execution.parentExecutionId
  if (!parentExecutionId || params.scopeViolations.length === 0) return null

  const subject = buildChildSubject({
    harness:
      params.execution.runtimeBinding?.harness ?? params.execution.harnessKey,
    model:
      params.execution.runtimeBinding?.model ??
      params.execution.modelKey ??
      params.execution.canonicalModelKey,
    briefKey: params.execution.brief?.key ?? params.execution.briefId,
    taskId: params.execution.taskId,
    executionId: params.execution.id,
  })

  const paths = params.scopeViolations.slice(0, 3).join(', ')
  const remaining = params.scopeViolations.length - 3
  const suffix = remaining > 0 ? ` (+${remaining} more)` : ''
  const text = `changed files outside its scope: ${paths}${suffix}. Nothing was reverted; review them before accepting.`
  const summary = `${subject}: ${text}`.slice(0, 300)
  const createdAt = params.timestamp ?? toDbUnixSeconds(nowUnixSeconds())

  return repository.createExecutionNotice({
    id: generateId('executionNotice'),
    tenantId: params.tenantId,
    recipientExecutionId: parentExecutionId,
    subjectExecutionId: params.execution.id,
    kind: 'scope.violation',
    summary,
    payload: {
      childExecutionId: params.execution.id,
      scopeViolations: params.scopeViolations,
    },
    dedupeKey: `scope:${params.execution.id}`,
    createdAt,
  })
}

export async function produceRouteHealthNotices(params: {
  tenantId: string
  scopeKey: string
  harnessKey: string
  accountRef?: string | null
  model?: string | null
  status: 'suspended' | 'healthy'
  reason?: string | null
  resetAt?: bigint | null
  timestamp?: bigint
}): Promise<number> {
  const createdAt = params.timestamp ?? toDbUnixSeconds(nowUnixSeconds())
  const recipients = await repository.findOpenParentExecutionIds({
    tenantId: params.tenantId,
    sinceCreatedAt: createdAt - 86400n,
    limit: 50,
  })

  if (recipients.length === 0) return 0

  const subject = buildRouteSubject(params.scopeKey)
  let text = ''
  if (params.status === 'healthy') {
    text = 'available again.'
  } else {
    const reasonText = params.reason ? `${params.reason}` : 'quota reached'
    const resetTime = formatResetTime(params.resetAt)
    if (resetTime) {
      text = `suspended until ${resetTime} (${reasonText}). New delegations skip it; delegate without a target for the next healthy route, and tell the user.`
    } else {
      text = `suspended (${reasonText}). New delegations skip it; delegate without a target for the next healthy route, and tell the user.`
    }
  }

  const summary = `${subject}: ${text}`.slice(0, 300)
  const kind =
    params.status === 'suspended' ? 'route.suspended' : 'route.restored'
  const resetAtKey = params.resetAt != null ? params.resetAt.toString() : 'none'

  let createdCount = 0
  for (const recipientId of recipients) {
    const notice = await repository.createExecutionNotice({
      id: generateId('executionNotice'),
      tenantId: params.tenantId,
      recipientExecutionId: recipientId,
      subjectExecutionId: null,
      kind,
      summary,
      payload: {
        scopeKey: params.scopeKey,
        harnessKey: params.harnessKey,
        accountRef: params.accountRef ?? null,
        model: params.model ?? null,
        status: params.status,
        reason: params.reason ?? null,
        resetAt:
          params.resetAt != null ? fromDbUnixSeconds(params.resetAt) : null,
      },
      dedupeKey: `route:${params.scopeKey}:${params.status}:${resetAtKey}:${recipientId}`,
      createdAt,
    })
    if (notice) createdCount++
  }

  return createdCount
}

/**
 * Notifies every open orchestrator Execution of the budget's project (or of the
 * tenant for an organization budget). The recipient is part of the dedupe key,
 * so each orchestrator gets each percentage and measure once per month.
 */
export async function produceBudgetWarningNotice(params: {
  tenantId: string
  /** Null for a budget of the whole organization. */
  projectId: string | null
  /** The name of the project, or `organization`. */
  scope: string
  month: string
  percent: number
  budget: UsageBudget
  /** Requests that a budget for paid usage leaves out. */
  unknownFundingRequests: number
  timestamp?: bigint
}): Promise<repository.ExecutionNoticeRow[]> {
  const { tenantId, projectId, scope, month, percent, budget } = params
  const { period, amount, currency, measure } = budget
  const createdAt = params.timestamp ?? toDbUnixSeconds(nowUnixSeconds())
  const recipients = await repository.findOpenParentExecutionIds({
    tenantId,
    sinceCreatedAt: createdAt - 86400n,
    limit: 50,
    ...(projectId ? { projectId } : {}),
  })

  const name = measure === 'cash' ? 'Paid usage' : 'API-price value'
  const unknown = params.unknownFundingRequests
  const summary = [
    `${name} reached ${percent}% of ${amount} ${currency} this month${projectId ? ` in ${scope}` : ''}.`,
    ...(unknown > 0
      ? [
          `${unknown} ${unknown === 1 ? 'request with unknown payment is' : 'requests with unknown payment are'} not included.`,
        ]
      : []),
  ].join(' ')
  const scopeKey = projectId ?? 'org'
  const created: repository.ExecutionNoticeRow[] = []
  for (const recipientId of recipients) {
    const notice = await repository.createExecutionNotice({
      id: generateId('executionNotice'),
      tenantId,
      recipientExecutionId: recipientId,
      subjectExecutionId: null,
      kind: 'usage.budget-warning',
      summary: summary.slice(0, 300),
      payload: {
        scope,
        scopeKey,
        month,
        percent,
        period,
        amount,
        currency,
        measure,
      },
      dedupeKey: `budget:${scopeKey}:${month}:${percent}:${measure}:${recipientId}`,
      createdAt,
    })
    if (notice) created.push(notice)
  }
  return created
}

export async function produceBriefChangedNotices(params: {
  tenantId: string
  brief: { id: string; key: string; title: string }
  toRevision: number
  note?: string | null
  actorExecutionId?: string | null
  timestamp?: bigint
}): Promise<repository.ExecutionNoticeRow[]> {
  const workers = await repository.listLiveBriefExecutions(
    params.tenantId,
    params.brief.id
  )
  if (workers.length === 0) return []
  const createdAt = params.timestamp ?? toDbUnixSeconds(nowUnixSeconds())
  const noteSuffix = params.note?.trim() ? ` (${params.note.trim()})` : ''
  const created: repository.ExecutionNoticeRow[] = []
  for (const worker of workers) {
    if (params.actorExecutionId && worker.id === params.actorExecutionId)
      continue
    const fromRevision = worker.briefRevision?.revision ?? null
    const pinnedText = fromRevision
      ? `r${fromRevision}`
      : 'its original revision'
    const summary =
      `Brief ${params.brief.key} moved to r${params.toRevision}${noteSuffix}. Your attempt stays pinned to ${pinnedText}; instructions were not silently replaced.`.slice(
        0,
        300
      )
    const notice = await repository.createExecutionNotice({
      id: generateId('executionNotice'),
      tenantId: params.tenantId,
      recipientExecutionId: worker.id,
      subjectExecutionId: params.actorExecutionId ?? null,
      kind: 'brief.changed',
      summary,
      payload: {
        briefId: params.brief.id,
        briefKey: params.brief.key,
        fromRevision,
        toRevision: params.toRevision,
        note: params.note ?? null,
      },
      dedupeKey: `brief-changed:${params.brief.id}:r${params.toRevision}:${worker.id}`,
      createdAt,
    })
    if (notice) created.push(notice)
  }
  return created
}

export async function listExecutionNotices(
  organizationId: string,
  executionId: string,
  query: ListNoticesQuery = {},
  callerPrincipal?: DelegationCallerPrincipal | null
): Promise<ServiceResult<ExecutionNotice[]>> {
  if (
    callerPrincipal &&
    callerPrincipal.executionId &&
    callerPrincipal.executionId !== executionId
  ) {
    return { data: null, error: getError('projects/forbidden') }
  }

  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant

  const execution = await repository.retrieveExecution(
    tenant.data.id,
    executionId
  )
  if (!execution) {
    return { data: null, error: getError('projects/execution-not-found') }
  }

  const unseenOnly =
    query.unseen === true ||
    query.unseen === 1 ||
    query.unseen === '1' ||
    query.unseen === 'true'

  const rows = await repository.listExecutionNotices({
    tenantId: tenant.data.id,
    recipientExecutionId: executionId,
    unseen: unseenOnly,
    limit: query.limit ?? 20,
  })

  return {
    data: rows.map(serializeExecutionNotice),
    error: null,
  }
}

export async function markExecutionNoticesSeen(
  organizationId: string,
  executionId: string,
  ids: string[],
  callerPrincipal?: DelegationCallerPrincipal | null
): Promise<ServiceResult<{ seen: string[]; count: number }>> {
  if (
    callerPrincipal &&
    callerPrincipal.executionId &&
    callerPrincipal.executionId !== executionId
  ) {
    return { data: null, error: getError('projects/forbidden') }
  }

  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant

  const execution = await repository.retrieveExecution(
    tenant.data.id,
    executionId
  )
  if (!execution) {
    return { data: null, error: getError('projects/execution-not-found') }
  }

  const timestamp = toDbUnixSeconds(nowUnixSeconds())
  const result = await repository.markExecutionNoticesSeen({
    tenantId: tenant.data.id,
    recipientExecutionId: executionId,
    ids,
    seenAt: timestamp,
  })

  return { data: result, error: null }
}
