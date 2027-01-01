import { createHash } from 'node:crypto'
import {
  acceptedDecisionsProblem,
  checkPlanningFolderWriting,
  decisionPhaseNumbers,
  isPlanPhaseName,
  parsePlanningFolder,
  planImportGoal,
  planImportNewGoalName,
  stripFileHeaderMetadata,
  type ParsedFinding,
  type ParsedReport,
  type ParsedReview,
} from '@876/projects/planning-folder'
import type {
  PlanImportInput,
  PlanImportContent,
  PlanImportItem,
  PlanImportResult,
} from '@876/projects'
import type { DocumentLink } from '@876/projects/contracts'
import { PLAN_DOCUMENT_MAX_BYTES, PLAN_DOCUMENT_MAX_COUNT } from '@876/projects'
import { prisma } from '../../db/index.js'
import { getError, type ProjectsError } from '../../http/errors.js'
import * as tenants from '../tenants/index.js'
import * as reviewsService from '../reviews/index.js'
import * as runTasks from '../run-tasks/index.js'
import * as issuesService from '../issues/issues.service.js'
import * as workStructure from '../work-structure/index.js'
import * as plansService from '../plans/plans.service.js'
import {
  findPlanBySourceRef,
  getPlanDocument,
  planImportRevisionAt,
  upsertPlanDocument,
} from '../plans/index.js'
import type { PlanStatus } from '../plans/plan-status.js'
import * as planPhasesService from '../plans/plan-phases.service.js'
import * as deliveryService from './delivery.service.js'
import {
  isTerminalExecutionStatus,
  isTerminalRunStatus,
} from './delivery.lifecycle.js'
import { cascadePhaseIssuesClosedSafely } from './delivery.status-cascade.js'
import * as planService from './delivery.plan-service.js'
import { assertDecisionApprovalAllowed } from './delivery.decision-approval.js'
import { syncImportedPhaseReferences } from './delivery.decision-references.js'
import * as phaseService from './delivery.phase-service.js'
import * as executionService from './delivery.execution-service.js'
import * as reportService from './delivery.report-service.js'
import * as repository from './delivery.repository.js'
import type {
  SerializedBrief,
  SerializedRunStep,
} from './delivery.serializers.js'
import { writePlanningFile } from './delivery.plan-import-write.js'
import { resolveImportContent } from './delivery.plan-import-merge.js'

type ServiceResult<T> =
  { data: T; error: null } | { data: null; error: ProjectsError }

const sameList = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((value, index) => value === b[index])

const VALID_IMPORTED_PLAN_STATUSES: ReadonlySet<string> = new Set<PlanStatus>([
  'draft',
  'active',
  'superseded',
  'completed',
])

const PLAN_STATUS_LABEL_RE =
  /^(?:[-*]\s+)?(?:\*\*Status:\*\*|__Status__:|(?:\*\*Status\*\*|__Status__|Status)\s*:)\s*[*_`]*([a-z-]+)[*_`]*\s*$/i

function parsePlanStatusValue(raw: string | undefined): PlanStatus | null {
  const candidate = raw?.trim().toLowerCase()
  return candidate && VALID_IMPORTED_PLAN_STATUSES.has(candidate)
    ? (candidate as PlanStatus)
    : null
}

/**
 * Extracts an explicit Plan lifecycle status from `plan.md` front matter or
 * top-level header metadata (before the first `## ` section), defaulting to
 * `'draft'` so newly imported Plans always store a non-null status.
 */
function extractImportedPlanStatus(
  files: readonly { path: string; content: string }[]
): PlanStatus {
  const planFile = files.find(
    (file) => file.path.replace(/\\/g, '/').replace(/^\.?\//, '') === 'plan.md'
  )
  if (!planFile) return 'draft'

  const fmMatch = planFile.content.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/)
  let body = planFile.content
  if (fmMatch) {
    body = planFile.content.slice(fmMatch[0].length)
    const fmStatus = fmMatch[1]!.match(
      /^\s*status\s*:\s*['"]?([a-z-]+)['"]?\s*$/im
    )
    const parsed = parsePlanStatusValue(fmStatus?.[1])
    if (parsed) return parsed
  }

  let fence: string | null = null
  for (const rawLine of body.split(/\r?\n/)) {
    const fenceMatch = rawLine.match(/^\s*(`{3,}|~{3,})/)
    if (fenceMatch) {
      const marker = fenceMatch[1]![0]!
      if (fence === null) fence = marker
      else if (fence === marker) fence = null
      continue
    }
    if (fence !== null) continue
    const line = rawLine.trim()
    if (!line) continue
    if (/^##\s+/.test(line)) break
    const segments = line.includes('·') ? line.split(/\s+·\s+/) : [line]
    for (const segment of segments) {
      const statusMatch = segment.trim().match(PLAN_STATUS_LABEL_RE)
      const parsed = parsePlanStatusValue(statusMatch?.[1])
      if (parsed) return parsed
    }
  }
  return 'draft'
}

function letterPairs(text: string): Set<string> {
  const plain = text.toLowerCase().replace(/[^a-z0-9]+/g, ' ')
  return new Set(
    Array.from({ length: Math.max(plain.length - 1, 0) }, (_, index) =>
      plain.slice(index, index + 2)
    )
  )
}

/** Dice coefficient of two-letter runs, ignoring case and punctuation. */
function textCloseness(left: string, right: string): number {
  const a = letterPairs(left)
  const b = letterPairs(right)
  const shared = [...a].filter((pair) => b.has(pair)).length
  return a.size + b.size === 0 ? 0 : (2 * shared) / (a.size + b.size)
}

function goalNotFound(
  value: string,
  goals: readonly { key: string; name: string }[]
) {
  const closestGoals = goals
    .map(({ key, name }) => ({
      key,
      name,
      closeness: Math.max(
        textCloseness(value, key),
        textCloseness(value, name)
      ),
    }))
    .sort((a, b) => b.closeness - a.closeness)
    .slice(0, 3)
    .map(({ key, name }) => ({ key, name }))
  const listed = closestGoals.length
    ? `Closest Goals: ${closestGoals.map(({ key, name }) => `${key} (${name})`).join(', ')}.`
    : 'This Project has no Goals.'
  return getError('projects/goal-not-found', {
    message: `Goal "${value}" was not found in this Project. ${listed} To create a Goal, pass a plain-language name.`,
    details: { value, closestGoals },
  })
}

function goalKeyFromName(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  const prefixed = /^[a-z]/.test(slug)
    ? slug
    : `goal-${slug}`.replace(/-+$/, '')
  return prefixed.slice(0, 60).replace(/-+$/, '') || 'goal'
}

function dedupeDocumentLinks(links: readonly DocumentLink[]): DocumentLink[] {
  const seen = new Set<string>()
  const unique: DocumentLink[] = []
  for (const link of links) {
    const key = `${link.targetType}:${link.targetId}:${link.relation}`
    if (seen.has(key)) continue
    seen.add(key)
    unique.push({
      targetType: link.targetType,
      targetId: link.targetId,
      relation: link.relation,
    })
  }
  return unique
}

/** Whether a stored report source ref belongs to this report file (any revision). */
const isReportOfPath = (sourceRef: string | null, path: string) =>
  sourceRef === path || (sourceRef?.startsWith(`${path}#`) ?? false)

/** A short content hash: a changed report gets a new source ref, so the old one is superseded, not edited. */
const contentHash = (...parts: unknown[]) =>
  createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 12)

type PendingReviews = { report: ParsedReport; executionId: string | null }

const FILE_PATH_RE =
  /^[\w.@-]+(?:\/[\w.@-]+)+(?::\d+(?:-\d+)?)?$|^[\w-]+\.[a-z0-9]{1,10}$/i
const FINDING_STATUS_RANK = { open: 0, addressed: 1, verified: 2 } as const

/** The finding's state, from the best Correction that names it. */
function importedFindingStatus(
  review: ParsedReview,
  finding: ParsedFinding
): 'open' | 'addressed' | 'verified' {
  let best: keyof typeof FINDING_STATUS_RANK = 'open'
  for (const correction of review.corrections) {
    if (!correction.addresses.includes(finding.label)) continue
    const status =
      correction.status === 'verified'
        ? 'verified'
        : correction.status === 'done'
          ? 'addressed'
          : 'open'
    if (FINDING_STATUS_RANK[status] > FINDING_STATUS_RANK[best]) best = status
  }
  return best
}

function findingEvidence(finding: ParsedFinding) {
  const evidence: (
    | { kind: 'file'; path: string }
    | { kind: 'note'; text: string }
    | { kind: 'revision'; sha: string }
  )[] = finding.evidence.map((line) =>
    FILE_PATH_RE.test(line)
      ? { kind: 'file' as const, path: line }
      : { kind: 'note' as const, text: line }
  )
  if (finding.revision) {
    evidence.push({ kind: 'revision', sha: finding.revision })
  }
  if (finding.verification) {
    evidence.push({
      kind: 'note',
      text: `Verification: ${finding.verification}`,
    })
  }
  return evidence
}

type ImportReviewContext = {
  organizationId: string
  folder: string
  dryRun: boolean
  report: ParsedReport
  executionId: string | null
  review: ParsedReview
  runExecutions: { id: string; sourceRef: string | null }[]
  items: PlanImportItem[]
  problems: { path: string; message: string }[]
}

/** The one Execution a report reference names: by id, source ref or report path. */
function resolveExecutionReference(
  executions: ImportReviewContext['runExecutions'],
  reference: string
): { id: string } | { problem: string } {
  const ref = reference.replace(/^\.\//, '')
  const matches = executions.filter(
    (e) =>
      e.id === ref ||
      e.sourceRef === ref ||
      (e.sourceRef !== null &&
        (e.sourceRef.endsWith(`/${ref}`) || e.sourceRef.includes(`/${ref}#`)))
  )
  if (matches.length === 1) return { id: matches[0].id }
  return {
    problem:
      matches.length === 0
        ? `No Execution matches "${reference}".`
        : `More than one Execution matches "${reference}".`,
  }
}

async function importReview(
  ctx: ImportReviewContext
): Promise<{ error: ProjectsError } | null> {
  const { report, review, items, problems } = ctx
  const path = `${report.path}#review-${review.attempt}`
  const stage = (reason: string, itemPath = path) =>
    items.push({
      path: itemPath,
      kind: 'review',
      action: 'staged',
      id: null,
      reason,
    })
  for (const message of review.problems) problems.push({ path, message })

  if (!ctx.executionId) {
    items.push({ path, kind: 'review', action: 'created', id: null })
    return null
  }

  const findings: reviewsService.ImportedReviewFinding[] = []
  for (const finding of review.findings) {
    const findingPath = `${path}/${finding.label}`
    const corrections = review.corrections.filter((c) =>
      c.addresses.includes(finding.label)
    )
    const references: { label: string; value: string | undefined }[] = [
      { label: 'Source execution', value: finding.sourceExecution },
      {
        label: 'Corrective attempt',
        value:
          finding.correctiveAttempt ??
          corrections.find((c) => c.correctiveAttempt)?.correctiveAttempt,
      },
    ]
    const resolved: Record<string, string> = {}
    let blocked: string | null = null
    for (const { label, value } of references) {
      if (!value) continue
      const match = resolveExecutionReference(ctx.runExecutions, value)
      if ('problem' in match) {
        blocked = `${label} of ${finding.label}: ${match.problem}`
        break
      }
      resolved[label] = match.id
    }
    const taskId =
      finding.correctionTask ??
      corrections.find((c) => c.correctionTask)?.correctionTask
    if (!blocked && taskId) {
      const task = await runTasks.retrieveTask(ctx.organizationId, taskId)
      if (task.error)
        blocked = `Correction task ${taskId} of ${finding.label} is unknown.`
    }
    if (blocked) {
      stage(blocked, findingPath)
      problems.push({ path: findingPath, message: blocked })
      continue
    }

    const evidence = findingEvidence(finding)
    if (resolved['Source execution']) {
      evidence.push({
        kind: 'note',
        text: `Source execution: ${resolved['Source execution']}`,
      })
    }
    findings.push({
      title: finding.title,
      description: [
        finding.requiredFix ? `Required fix: ${finding.requiredFix}` : '',
        finding.expected ? `Expected: ${finding.expected}` : '',
      ]
        .filter(Boolean)
        .join('\n\n'),
      category: finding.category,
      severity: finding.severity,
      cause: finding.cause,
      attribution: 'unknown',
      evidence,
      status: importedFindingStatus(review, finding),
      remediationExecutionId: resolved['Corrective attempt'] ?? null,
    })
  }

  const sourceRef = `${ctx.folder}/${path}`
  if (ctx.dryRun) {
    items.push({ path, kind: 'review', action: 'created', id: null })
    return null
  }
  const result = await reviewsService.importExecutionReview(
    ctx.organizationId,
    {
      execution: ctx.executionId,
      sourceRef,
      verdict: review.verdict,
      summary: review.summary,
      findings,
    }
  )
  if (result.error) return { error: result.error }
  for (const message of result.data.problems) problems.push({ path, message })
  items.push({
    path,
    kind: 'review',
    action: result.data.action,
    id: result.data.review.id,
    ...(result.data.action === 'conflict'
      ? {
          reason:
            'The review text changed since the last import; reviews are append-only.',
        }
      : {}),
  })
  return null
}

/**
 * Move an Execution to the status its report records. A queued Execution
 * cannot go straight to completed or failed through a status update, and
 * starting it first would be refused while another imported Execution of the
 * Run is still queued (a start takes over a recently active one). Recording
 * the outcome as a report starts and finishes it in one step.
 */
function moveExecution(
  organizationId: string,
  executionId: string,
  from: string,
  to: 'running' | 'completed' | 'failed'
) {
  if (to !== 'running' && (from === 'queued' || from === 'running')) {
    return executionService.submitExecutionReport(organizationId, executionId, {
      status: to,
    })
  }
  return executionService.updateExecution(organizationId, executionId, {
    status: to,
  })
}

/** A decision file's context, decision, rationale and verification read as one body, in that order. */
function decisionBody(decision: {
  body: string
  sections: {
    context?: string
    decision?: string
    rationale?: string
    verification?: string
  }
}): string {
  const fallback = decision.body
    .replace(
      /^Status:[ \t]*(?:proposed|accepted|rejected|superseded)[ \t]*\r?$/gim,
      ''
    )
    .replace(
      /^##[ \t]+Status[ \t]*\r?\n(?:[ \t]*\r?\n)*(?:proposed|accepted|rejected|superseded)[ \t]*\r?\n?/gim,
      ''
    )
  return [
    decision.sections.context,
    decision.sections.decision ||
      (decision.sections.context ||
      decision.sections.rationale ||
      decision.sections.verification
        ? ''
        : fallback),
    decision.sections.rationale,
    decision.sections.verification,
  ]
    .map((part) => part?.trim())
    .filter((part): part is string => Boolean(part))
    .join('\n\n')
}

export type MirrorPlanPhaseInput = {
  id: string
  number: number
  title: string
  path?: string
}

export type MirroredRunStepEntry = {
  phaseId: string
  phaseNumber: number
  stepKey: string
  stepId: string | null
  title: string
}

export type MirrorPlanPhasesResult = {
  stepsByNumber: Map<number, string>
  stepsByPhaseId: Map<string, string>
  createdSteps: MirroredRunStepEntry[]
}

/**
 * Mirrors Plan phases into Run Steps for a Run when missing (matched by
 * Run and Phase or by the phase key). Shared between
 * `plan.import` and `plan.reconcile`.
 */
export async function mirrorPlanPhasesToRunSteps(
  organizationId: string,
  runId: string,
  phases: readonly MirrorPlanPhaseInput[],
  options: { dryRun?: boolean } = {}
): Promise<ServiceResult<MirrorPlanPhasesResult>> {
  const stepsByNumber = new Map<number, string>()
  const stepsByPhaseId = new Map<string, string>()
  const createdSteps: MirroredRunStepEntry[] = []
  if (phases.length === 0) {
    return {
      data: { stepsByNumber, stepsByPhaseId, createdSteps },
      error: null,
    }
  }

  const listStepsRes = await planService.listSteps(organizationId, runId)
  if (listStepsRes.error) return { data: null, error: listStepsRes.error }
  const existingSteps: SerializedRunStep[] = listStepsRes.data

  for (const phase of phases) {
    const stepKey = `phase-${phase.number}`
    // A Phase can be adopted by several Runs. Step refs are tenant-wide.
    const sourceRef = `${runId}:${phase.id}`
    const existingStep = existingSteps.find(
      (step) =>
        step.sourceRef === sourceRef ||
        step.sourceRef === phase.id ||
        step.key === stepKey
    )
    if (existingStep) {
      stepsByNumber.set(phase.number, existingStep.id)
      stepsByPhaseId.set(phase.id, existingStep.id)
      // A step mirrored from a title that was never a name takes the new one.
      if (
        !options.dryRun &&
        existingStep.title !== undefined &&
        !isPlanPhaseName(existingStep.title) &&
        isPlanPhaseName(phase.title)
      ) {
        const renamed = await writePlanningFile(
          phase.path ?? 'plan.md',
          'step-update',
          () =>
            planService.updateStep(organizationId, existingStep.id, {
              title: phase.title,
            })
        )
        if (renamed.error) return { data: null, error: renamed.error }
      }
    } else if (options.dryRun) {
      createdSteps.push({
        phaseId: phase.id,
        phaseNumber: phase.number,
        stepKey,
        stepId: null,
        title: phase.title,
      })
    } else {
      const createStepRes = await writePlanningFile(
        phase.path ?? 'plan.md',
        'step-create',
        () =>
          planService.createStep(organizationId, runId, {
            key: stepKey,
            title: phase.title,
            sourceRef,
            position: phase.number,
          })
      )
      if (createStepRes.error) {
        return { data: null, error: createStepRes.error }
      }
      stepsByNumber.set(phase.number, createStepRes.data.id)
      stepsByPhaseId.set(phase.id, createStepRes.data.id)
      createdSteps.push({
        phaseId: phase.id,
        phaseNumber: phase.number,
        stepKey,
        stepId: createStepRes.data.id,
        title: phase.title,
      })
    }
  }

  return {
    data: { stepsByNumber, stepsByPhaseId, createdSteps },
    error: null,
  }
}

type CanReadIssue = (issueId: string) => Promise<boolean>

/**
 * The Issues named in the phase table, by phase number, from any Project of the
 * organization the importer may read. Without a reader check only the plan's
 * Project links. A key that names no such Issue is a problem line, not a
 * failure, and the line does not say whether the Issue exists.
 */
async function resolvePhaseIssues(
  organizationId: string,
  projectId: string,
  keysByPhase: Record<number, string[]>,
  problems: { path: string; message: string }[],
  canReadIssue: CanReadIssue | undefined
): Promise<ServiceResult<Map<number, string[]>>> {
  const found = new Map<string, string | null>()
  const byPhase = new Map<number, string[]>()
  for (const [number, keys] of Object.entries(keysByPhase)) {
    const ids: string[] = []
    for (const key of keys) {
      if (!found.has(key)) {
        const resolved = await issuesService.retrieve(organizationId, key)
        if (
          resolved.error &&
          resolved.error.code !== 'projects/issue-not-found'
        )
          return { data: null, error: resolved.error }
        const issue = resolved.data
        const readable =
          issue !== null &&
          (canReadIssue
            ? await canReadIssue(issue.id)
            : issue.projectId === projectId)
        found.set(key, readable ? issue.id : null)
        if (!readable)
          // TODO(guidance): a phase table names an Issue the plan cannot link.
          problems.push({
            path: 'plan.md',
            message: `Issue ${key}: ${getError('projects/issue-not-found').message}`,
          })
      }
      const id = found.get(key)
      if (id) ids.push(id)
    }
    if (ids.length) byPhase.set(Number(number), ids)
  }
  return { data: byPhase, error: null }
}

export async function importPlanningFolder(
  organizationId: string,
  projectId: string,
  input: PlanImportInput & {
    expectRunId?: string
    expectPlanId?: string | null
    createdByUserId?: string | null
    /**
     * The server-verified person behind the request. Missing or null means
     * "not a person" (fail closed): under a `human` approval policy an
     * imported Decision then stays proposed instead of accepted.
     */
    verifiedPersonId?: string | null
    /** Whether the importer may read an Issue a phase names. */
    canReadIssue?: CanReadIssue
  }
): Promise<ServiceResult<PlanImportResult>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant) {
    return { data: null, error: getError('projects/tenant-not-found') }
  }
  const tenantId = tenant.id
  // Every lookup below is scoped to this Project, so it must belong to the organization first.
  if (!(await repository.retrieveProjectInTenant(tenantId, projectId))) {
    return { data: null, error: getError('projects/project-not-found') }
  }

  const parsed = parsePlanningFolder(input.files)
  const planFile = parsed.plan
  if (!planFile) {
    return {
      data: null,
      error: getError('projects/plan-import-invalid', {
        params: { reason: 'plan.md is missing.' },
      }),
    }
  }

  const items: PlanImportItem[] = []
  const sync: NonNullable<PlanImportResult['sync']> = Object.create(null)
  const bases = new Map(
    input.files.map((file) => [
      file.path.replace(/\\/g, '/').replace(/^\.?\//, ''),
      file.base,
    ])
  )
  const changedSinceImport = (updatedAt?: bigint | number) =>
    input.lastImportedAt !== undefined &&
    Number(updatedAt) > input.lastImportedAt
  const reconcileContent = async <T extends PlanImportContent>(
    path: string,
    repo: T,
    remote: T,
    updatedAt?: bigint | number,
    legacyBase?: (at: number) => Promise<PlanImportContent | undefined>
  ) => {
    const changed = changedSinceImport(updatedAt)
    const base =
      bases.get(path) ??
      (changed && legacyBase
        ? await legacyBase(input.lastImportedAt!)
        : undefined)
    const resolved = resolveImportContent(
      path,
      repo,
      remote,
      base,
      input.prefer,
      changed
    )
    sync[path] = resolved.sync
    return resolved
  }
  const problems = [...parsed.problems]
  const documents: PlanImportResult['documents'] = {
    created: 0,
    updated: 0,
    unchanged: 0,
    notUploaded: [],
  }

  // Step 4: Plan
  // Check plan/run immutability before ANY plan or document write.
  const planSourceRef = `plan:${input.folder}`
  // Run, Decision and Execution refs are unique per tenant, so they carry the Project.
  const runSourceRef = `plan-import:${projectId}:${planSourceRef}`
  const existingPlan = await findPlanBySourceRef(
    tenantId,
    projectId,
    planSourceRef
  )
  const existingRunBySourceRef = await repository.retrieveProjectRunBySourceRef(
    tenantId,
    projectId,
    runSourceRef
  )
  const existingRunByPlan = existingPlan
    ? await repository.findRunByPlan(tenantId, projectId, existingPlan.id)
    : null

  let handedOverFrom: Awaited<ReturnType<typeof repository.retrieveRun>> = null
  let planLocked = false
  // A Run that still pins the Plan outranks the one the folder first created:
  // an earlier handover unpinned that one.
  const lockedRun =
    (existingRunByPlan?.status === 'completed' ? existingRunByPlan : null) ??
    (existingPlan
      ? await repository.findCompletedRunForPlan(tenantId, existingPlan.id)
      : null) ??
    (existingRunBySourceRef?.status === 'completed'
      ? existingRunBySourceRef
      : null)
  if (existingPlan?.status === 'completed' || lockedRun) {
    // A Run that only planned hands its Plan on to the next Run on the same
    // Issue; a Run that delivered keeps its Plan locked.
    const lockedRunRow = lockedRun
      ? await repository.retrieveRun(tenantId, lockedRun.id)
      : null
    const handOver =
      existingPlan !== null &&
      existingPlan.status !== 'completed' &&
      lockedRunRow !== null &&
      lockedRunRow.id !== input.expectRunId &&
      !(await repository.runDeliveredWork(tenantId, lockedRunRow))
    if (handOver) handedOverFrom = lockedRunRow
    else planLocked = true
  }
  const existingRun = handedOverFrom
    ? null
    : (existingRunBySourceRef ?? existingRunByPlan)
  if (!handedOverFrom) {
    if (
      input.expectRunId &&
      existingRunBySourceRef &&
      existingRunBySourceRef.id !== input.expectRunId
    ) {
      return {
        data: null,
        error: getError('projects/plan-import-invalid', {
          params: {
            reason: `Plan folder ${input.folder} belongs to run ${existingRunBySourceRef.id}, not ${input.expectRunId}.`,
          },
        }),
      }
    }
    if (
      input.expectRunId &&
      existingRunByPlan &&
      existingRunByPlan.id !== input.expectRunId
    ) {
      return {
        data: null,
        error: getError('projects/plan-import-invalid', {
          params: {
            reason: `Plan folder ${input.folder} belongs to run ${existingRunByPlan.id}, not ${input.expectRunId}.`,
          },
        }),
      }
    }
    if (
      input.expectPlanId &&
      existingPlan &&
      existingPlan.id !== input.expectPlanId
    ) {
      return {
        data: null,
        error: getError('projects/plan-import-invalid', {
          params: {
            reason: `plan folder belongs to plan ${existingPlan.id}, not the Run's plan`,
          },
        }),
      }
    }
    if (input.expectPlanId && !existingPlan) {
      return {
        data: null,
        error: getError('projects/plan-import-invalid', {
          params: {
            reason: `plan folder ${input.folder} does not belong to the Run's plan ${input.expectPlanId}`,
          },
        }),
      }
    }
  }
  if (planLocked) return { data: null, error: getError('plan/completed') }

  // Resolve links before validation so an existing Issue or Goal stays a reference.
  const goalSpec = planImportGoal(parsed, input.goal)

  let issueId: string | null = null
  let resolvedIssue: {
    id: string
    identifier?: string | null
    projectId?: string | null
    goalId?: string | null
  } | null = null
  let issueAction: PlanImportItem['action'] = 'unchanged'
  const manifestHasIssue = Boolean(
    parsed.manifest &&
    typeof parsed.manifest === 'object' &&
    !Array.isArray(parsed.manifest) &&
    typeof (parsed.manifest as Record<string, unknown>).issue === 'string' &&
    String((parsed.manifest as Record<string, unknown>).issue).trim()
  )

  if (input.issue) {
    const resolved = await issuesService.retrieve(organizationId, input.issue)
    if (resolved.error) return { data: null, error: resolved.error }
    if (resolved.data.projectId !== projectId) {
      return {
        data: null,
        error: getError('projects/plan-import-invalid', {
          params: { reason: 'The Issue belongs to another Project.' },
        }),
      }
    }
    issueId = resolved.data.id
    resolvedIssue = resolved.data
    issueAction = 'unchanged'
  } else if (parsed.issueKey) {
    const resolved = await issuesService.retrieve(
      organizationId,
      parsed.issueKey
    )
    if (!resolved.error) {
      if (resolved.data.projectId !== projectId) {
        if (manifestHasIssue) {
          return {
            data: null,
            error: getError('projects/plan-import-invalid', {
              params: { reason: 'The Issue belongs to another Project.' },
            }),
          }
        }
        problems.push({
          path: 'plan.md',
          message: `Issue ${parsed.issueKey} in the plan title belongs to another Project; ignored it.`,
        })
      } else {
        issueId = resolved.data.id
        resolvedIssue = resolved.data
        issueAction = 'unchanged'
      }
    } else if (
      resolved.error.code !== 'projects/issue-not-found' ||
      manifestHasIssue
    ) {
      return { data: null, error: resolved.error }
    }
  }

  // The folder may still name the original planning Run after a handover.
  const owner = [
    existingRunByPlan,
    existingRunBySourceRef,
    handedOverFrom,
  ].find((run) => run && run.issueId !== issueId)
  if (issueId && owner) {
    const planName = existingPlan?.title ?? input.folder
    const planRef = existingPlan?.id ?? owner.planId
    return {
      data: null,
      error: getError('projects/plan-import-invalid', {
        params: {
          reason: `Folder ${input.folder} belongs to Plan ${planName} (${planRef}), Issue ${owner.issueId}, Run ${owner.id}. Choose another folder name.`,
        },
      }),
    }
  }
  if (!issueId && (existingRun ?? handedOverFrom)) {
    issueId = (existingRun ?? handedOverFrom)!.issueId
    issueAction = 'unchanged'
    if (goalSpec) {
      const existingIssueRes = await issuesService.retrieve(
        organizationId,
        issueId
      )
      if (existingIssueRes.error) {
        return { data: null, error: existingIssueRes.error }
      }
      resolvedIssue = existingIssueRes.data
    }
  }

  let goalId: string | null = null
  let newGoalName: string | null = null
  if (goalSpec) {
    const goalsRes = await workStructure.listGoals(organizationId, projectId)
    if (goalsRes.error) return { data: null, error: goalsRes.error }
    const projectGoals = goalsRes.data
    const matchedGoal =
      projectGoals.find(
        (g) =>
          (goalSpec.key !== null && g.id === goalSpec.key) ||
          (goalSpec.name !== null && g.id === goalSpec.name)
      ) ??
      projectGoals.find(
        (g) =>
          (goalSpec.key !== null && g.key === goalSpec.key) ||
          (goalSpec.name !== null && g.key === goalSpec.name)
      ) ??
      projectGoals.find(
        (g) =>
          (goalSpec.name !== null && g.name === goalSpec.name) ||
          (goalSpec.key !== null && g.name === goalSpec.key)
      ) ??
      null

    goalId = matchedGoal?.id ?? null
    if (!matchedGoal) {
      newGoalName = planImportNewGoalName(goalSpec)
      if (newGoalName === null)
        return {
          data: null,
          error: goalNotFound((goalSpec.key ?? goalSpec.name)!, projectGoals),
        }
    }
  }

  const writingFindings = checkPlanningFolderWriting(parsed, {
    createIssue: !issueId && !existingRun && !handedOverFrom,
    newGoalName,
  })
  if (writingFindings.some((finding) => finding.severity === 'error')) {
    return {
      data: null,
      error: getError('projects/plan-import-invalid', {
        params: {
          reason: 'Record text does not follow the engineering handbook.',
        },
        details: { violations: writingFindings },
      }),
    }
  }
  problems.push(
    ...writingFindings.map(({ path, message }) => ({ path, message }))
  )

  const indexKeys = new Set(
    parsed.briefs.flatMap((brief) => (brief.parentKey ? [brief.parentKey] : []))
  )
  const completeness = await plansService.checkPlanningCompleteness(
    organizationId,
    projectId,
    async () => [
      { document: 'plan.md', templateKey: 'plan', body: planFile.body },
      ...parsed.briefs.map((brief) => ({
        document: brief.path,
        templateKey: brief.size === 'small' ? 'brief-small' : 'brief',
        body: brief.body,
        ...(indexKeys.has(brief.key) ? { only: ['goal', 'scope'] } : {}),
      })),
    ]
  )
  if (completeness.error) return completeness

  const cleanedPlan = {
    title: planFile.title,
    body: stripFileHeaderMetadata(planFile.body),
  }

  // The planning Run delivered nothing: unpin the Plan so the next Run adopts
  // it. This comes before every write, which a pinning completed Run refuses.
  if (handedOverFrom && !input.dryRun && existingPlan)
    await repository.releasePlanFromCompletedRuns(tenantId, existingPlan.id)

  let planId: string | null = null
  let planRevisionId: string | null = null
  let existingPlanAssociations: DocumentLink[] = []

  if (!existingPlan) {
    sync['plan.md'] = { base: cleanedPlan }
    if (input.dryRun) {
      items.push({
        path: 'plan.md',
        kind: 'plan',
        action: 'created',
        id: null,
      })
    } else {
      const importedPlanStatus = extractImportedPlanStatus(input.files)
      const createResult = await writePlanningFile(
        'plan.md',
        'plan-create',
        () =>
          plansService.create(
            organizationId,
            projectId,
            {
              title: cleanedPlan.title,
              body: cleanedPlan.body,
              kind: 'project',
              status: importedPlanStatus,
            },
            undefined,
            planSourceRef
          )
      )
      if (createResult.error) return { data: null, error: createResult.error }
      planId = createResult.data.id
      planRevisionId = createResult.data.page?.currentRevisionId ?? null
      existingPlanAssociations = (createResult.data.associations ?? []).map(
        (link) => ({
          targetType: link.targetType,
          targetId: link.targetId,
          relation: link.relation,
        })
      )
      items.push({
        path: 'plan.md',
        kind: 'plan',
        action: 'created',
        id: planId,
      })
    }
  } else {
    planId = existingPlan.id
    const retrieved = await plansService.retrieve(
      organizationId,
      projectId,
      existingPlan.id
    )
    if (retrieved.error) return { data: null, error: retrieved.error }
    planRevisionId =
      retrieved.data.page.currentRevisionId ??
      existingPlan.currentRevisionId ??
      null
    existingPlanAssociations = (retrieved.data.associations ?? []).map(
      (link) => ({
        targetType: link.targetType,
        targetId: link.targetId,
        relation: link.relation,
      })
    )
    const remotePlan = {
      title: retrieved.data.title ?? existingPlan.title ?? planFile.title,
      body: retrieved.data.page.body,
    }
    const resolved = await reconcileContent(
      'plan.md',
      cleanedPlan,
      remotePlan,
      existingPlan.updatedAt,
      async (at) => {
        const revision = await planImportRevisionAt(
          tenantId,
          existingPlan.id,
          at
        )
        return revision
          ? { title: revision.title, body: revision.bodyMarkdown }
          : undefined
      }
    )
    if (resolved.action !== 'unchanged') {
      if (resolved.action === 'conflict') {
        items.push({
          path: 'plan.md',
          kind: 'plan',
          action: 'conflict',
          id: existingPlan.id,
          reason: 'Edited in 876 since the last import.',
        })
      } else if (input.dryRun) {
        items.push({
          path: 'plan.md',
          kind: 'plan',
          action: 'updated',
          id: null,
        })
      } else {
        const updateResult = await writePlanningFile(
          'plan.md',
          'plan-update',
          () =>
            plansService.update(organizationId, projectId, existingPlan.id, {
              expectedRevisionId:
                retrieved.data.page.currentRevisionId ?? undefined,
              ...(resolved.content.body !== remotePlan.body
                ? { body: resolved.content.body }
                : {}),
              title: resolved.content.title,
            })
        )
        if (updateResult.error) return { data: null, error: updateResult.error }
        planRevisionId =
          updateResult.data.page?.currentRevisionId ?? planRevisionId
        items.push({
          path: 'plan.md',
          kind: 'plan',
          action: 'updated',
          id: existingPlan.id,
        })
      }
    } else {
      items.push({
        path: 'plan.md',
        kind: 'plan',
        action: 'unchanged',
        id: existingPlan.id,
      })
    }
  }

  for (const [index, document] of parsed.documents.entries()) {
    const reason =
      index >= PLAN_DOCUMENT_MAX_COUNT
        ? 'More than 200 documents.'
        : !/\.(md|txt|json|yaml|yml|csv)$/i.test(document.path)
          ? 'Not a text file.'
          : Buffer.byteLength(document.content, 'utf8') >
              PLAN_DOCUMENT_MAX_BYTES
            ? 'Larger than 512 KB.'
            : null
    if (reason) {
      documents.notUploaded.push({ path: document.path, reason })
      continue
    }
    if (document.kind === 'runbook') {
      const existing = planId
        ? await getPlanDocument(tenantId, planId, document.path)
        : null
      const repo = { body: document.content }
      if (existing) {
        const resolved = await reconcileContent(
          document.path,
          repo,
          { body: existing.body },
          existing.updatedAt
        )
        if (resolved.action === 'conflict') {
          items.push({
            path: document.path,
            kind: 'document',
            action: 'conflict',
            id: existing.id,
            reason: 'Edited in 876 since the last import.',
          })
          continue
        }
        document.content = resolved.content.body
      } else {
        sync[document.path] = { base: repo }
      }
    }
    if (input.dryRun) {
      const existing = planId
        ? await getPlanDocument(tenantId, planId, document.path)
        : null
      const hash = createHash('sha256')
        .update(document.content, 'utf8')
        .digest('hex')
      const action = !existing
        ? 'created'
        : existing.contentHash === hash &&
            existing.kind === document.kind &&
            existing.title === document.title
          ? 'unchanged'
          : 'updated'
      documents[action]++
    } else if (planId) {
      const documentResult = await writePlanningFile(
        document.path,
        'document-upsert',
        async () => {
          const action = await prisma.$transaction((tx) =>
            upsertPlanDocument(tx, {
              tenantId,
              planId,
              path: document.path,
              kind: document.kind,
              title: document.title,
              body: document.content,
              now: Math.floor(Date.now() / 1000),
            })
          )
          if (action === 'completed-run') {
            return { data: null, error: getError('plan/completed') }
          }
          return { data: action, error: null }
        }
      )
      if (documentResult.error) return documentResult
      documents[documentResult.data]++
    }
  }

  // Step 5: Goal, Issue & Run
  if (goalSpec) {
    if (goalId) {
      items.push({
        path: 'plan.md#goal',
        kind: 'goal',
        action: 'unchanged',
        id: goalId,
      })
    } else if (input.dryRun) {
      items.push({
        path: 'plan.md#goal',
        kind: 'goal',
        action: 'created',
        id: null,
      })
    } else {
      const newName = newGoalName!
      const baseKey = goalKeyFromName(goalSpec.key ?? newName)
      let createGoalRes: ServiceResult<{ id: string }> | null = null
      for (let attempt = 0; attempt < 50; attempt += 1) {
        const candidateKey =
          attempt === 0 ? baseKey : `${baseKey}-${attempt + 1}`
        createGoalRes = await writePlanningFile('plan.md', 'goal-create', () =>
          workStructure.createGoal(organizationId, {
            projectId,
            key: candidateKey,
            name: newName,
          })
        )
        if (createGoalRes.error?.code !== 'projects/goal-key-taken') break
      }
      if (!createGoalRes || createGoalRes.error) {
        return {
          data: null,
          error: createGoalRes?.error ?? getError('projects/goal-key-taken'),
        }
      }
      goalId = createGoalRes.data.id
      items.push({
        path: 'plan.md#goal',
        kind: 'goal',
        action: 'created',
        id: goalId,
      })
    }
  }

  if (!issueId && !existingRun && !handedOverFrom) {
    issueAction = 'created'
    if (!input.dryRun) {
      const createIssueResult = await writePlanningFile(
        'plan.md',
        'issue-create',
        () =>
          issuesService.create(organizationId, {
            projectId,
            title: planFile.title,
            ...(goalId ? { goalId } : {}),
          })
      )
      if (createIssueResult.error) {
        return { data: null, error: createIssueResult.error }
      }
      issueId = createIssueResult.data.id
      resolvedIssue = createIssueResult.data
    }
  }

  if (issueAction !== 'created' && goalSpec) {
    const currentIssueGoalId = resolvedIssue?.goalId ?? null
    if (currentIssueGoalId && (!goalId || currentIssueGoalId !== goalId)) {
      problems.push({
        path: 'plan.md',
        message: `Issue ${resolvedIssue?.identifier ?? issueId} already belongs to Goal ${currentIssueGoalId}; kept existing Goal${goalId ? ` instead of moving to ${goalId}` : ''}.`,
      })
    } else if (!currentIssueGoalId) {
      if (input.dryRun) {
        issueAction = 'updated'
      } else if (issueId && goalId) {
        const updateIssueRes = await writePlanningFile(
          'plan.md',
          'issue-update',
          () => issuesService.update(organizationId, issueId, { goalId })
        )
        if (updateIssueRes.error) {
          return { data: null, error: updateIssueRes.error }
        }
        issueAction = 'updated'
      }
    }
  }

  items.push({
    path: 'plan.md#issue',
    kind: 'issue',
    action: issueAction,
    id: issueId,
  })

  let runId: string | null = null
  if (existingRun) {
    runId = existingRun.id
    // Active Runs follow the latest imported revision of their pinned Plan via
    // RunPlanAdoption (relation: 'adopted'), preserving immutable adoption history.
    if (
      !input.dryRun &&
      planId &&
      planRevisionId &&
      !isTerminalRunStatus(existingRun.status) &&
      (existingRun.planId === planId || existingRun.planId === null) &&
      existingRun.planRevisionId !== planRevisionId
    ) {
      const adoptResult = await writePlanningFile('plan.md', 'run-update', () =>
        deliveryService.updateRun(organizationId, existingRun.id, {
          planId,
          planRevisionId,
          expectedCurrentRevisionId: existingRun.planRevisionId ?? null,
          planAdoptionReason: 'Re-imported planning folder.',
        })
      )
      if (adoptResult.error) {
        return { data: null, error: adoptResult.error }
      }
    }
  } else if (!input.dryRun && issueId) {
    const issueRuns = await repository.listRunsByIssue(tenantId, issueId)
    const activeRuns = [...issueRuns]
      .reverse()
      .filter(
        (r) =>
          !isTerminalRunStatus(r.status) &&
          (!input.expectRunId || r.id === input.expectRunId)
      )
    const existingPinnedRun = activeRuns.find(
      (r) => planId !== null && r.planId === planId
    )
    const activePlanlessRun = activeRuns.find((r) => !r.planId)

    if (existingPinnedRun) {
      runId = existingPinnedRun.id
      if (
        planId &&
        planRevisionId &&
        existingPinnedRun.planRevisionId !== planRevisionId
      ) {
        const adoptResult = await writePlanningFile(
          'plan.md',
          'run-update',
          () =>
            deliveryService.updateRun(organizationId, existingPinnedRun.id, {
              planId,
              planRevisionId,
              expectedCurrentRevisionId:
                existingPinnedRun.planRevisionId ?? null,
              planAdoptionReason: 'Re-imported planning folder.',
            })
        )
        if (adoptResult.error) {
          return { data: null, error: adoptResult.error }
        }
      }
    } else if (activePlanlessRun) {
      const attachRunResult = await writePlanningFile(
        'plan.md',
        'run-update',
        () =>
          deliveryService.updateRun(organizationId, activePlanlessRun.id, {
            ...(planId ? { planId } : {}),
            ...(planRevisionId ? { planRevisionId } : {}),
            expectedCurrentRevisionId: null,
          })
      )
      if (attachRunResult.error) {
        return { data: null, error: attachRunResult.error }
      }
      runId = attachRunResult.data.id
    } else if (input.expectRunId) {
      runId = input.expectRunId
    } else {
      const createRunResult = await writePlanningFile(
        'plan.md',
        'run-create',
        () =>
          deliveryService.createRun(organizationId, issueId, {
            title: planFile.title,
            sourceRef: handedOverFrom
              ? `${runSourceRef}:handover:${handedOverFrom.id}`
              : runSourceRef,
            createdByUserId: input.createdByUserId,
            ...(planId ? { planId } : {}),
            ...(planRevisionId ? { planRevisionId } : {}),
            executionPattern: 'orchestrated',
          })
      )
      if (createRunResult.error) {
        return { data: null, error: createRunResult.error }
      }
      runId = createRunResult.data.run.id
    }
  }

  // Plan associations: goal primary_plan, issue plans, run plans (idempotent on re-import).
  if (!input.dryRun && planId) {
    const missingLinks: DocumentLink[] = []
    if (
      goalId &&
      !existingPlanAssociations.some(
        (link) =>
          link.targetType === 'goal' &&
          link.targetId === goalId &&
          (link.relation === 'primary_plan' || link.relation === 'plans')
      )
    ) {
      missingLinks.push({
        targetType: 'goal',
        targetId: goalId,
        relation: 'primary_plan',
      })
    }
    if (
      issueId &&
      !existingPlanAssociations.some(
        (link) =>
          link.targetType === 'issue' &&
          link.targetId === issueId &&
          link.relation === 'plans'
      )
    ) {
      missingLinks.push({
        targetType: 'issue',
        targetId: issueId,
        relation: 'plans',
      })
    }
    if (
      runId &&
      !existingPlanAssociations.some(
        (link) =>
          link.targetType === 'run' &&
          link.targetId === runId &&
          link.relation === 'plans'
      )
    ) {
      missingLinks.push({
        targetType: 'run',
        targetId: runId,
        relation: 'plans',
      })
    }

    if (missingLinks.length > 0) {
      const mergedLinks = dedupeDocumentLinks([
        ...existingPlanAssociations,
        ...missingLinks,
      ])
      let linksRes = await writePlanningFile(
        'plan.md',
        'plan-links-update',
        () =>
          plansService.linksUpdate(
            organizationId,
            projectId,
            planId,
            mergedLinks
          )
      )
      if (
        linksRes.error &&
        goalId &&
        missingLinks.some(
          (link) =>
            link.targetType === 'goal' && link.relation === 'primary_plan'
        ) &&
        `${linksRes.error.message} ${linksRes.error.description ?? ''}`.includes(
          'already has a primary plan'
        )
      ) {
        const fallbackLinks = dedupeDocumentLinks(
          mergedLinks.map((link) =>
            link.targetType === 'goal' &&
            link.targetId === goalId &&
            link.relation === 'primary_plan'
              ? { ...link, relation: 'plans' as const }
              : link
          )
        )
        linksRes = await writePlanningFile('plan.md', 'plan-links-update', () =>
          plansService.linksUpdate(
            organizationId,
            projectId,
            planId,
            fallbackLinks
          )
        )
        if (!linksRes.error) {
          problems.push({
            path: 'plan.md',
            message: `Goal ${goalId} already has a primary plan; attached this Plan with relation "plans" instead.`,
          })
        }
      }
      if (linksRes.error) return { data: null, error: linksRes.error }
    }
  }

  // Step 6: Phases & Run Steps mirror
  const phaseBriefs = parsed.briefs.filter(
    (b) => b.letter === null && !b.isSharedRules
  )
  const phasesByNumber = new Map<number, string>()
  const phaseMetaByNumber = new Map<number, { id: string; title: string }>()
  let existingPhases: Array<{
    id: string
    number: number
    title?: string
    issueIds?: string[]
  }> = []
  if (planId) {
    const listPhasesRes = await planPhasesService.listPhases(
      organizationId,
      projectId,
      planId
    )
    if (listPhasesRes.error) return { data: null, error: listPhasesRes.error }
    existingPhases = listPhasesRes.data
  }

  const phaseIssues = await resolvePhaseIssues(
    organizationId,
    projectId,
    planFile.phaseIssueKeys ?? {},
    problems,
    input.canReadIssue
  )
  if (phaseIssues.error !== null) return phaseIssues

  for (const pb of phaseBriefs) {
    const sharedPhaseId = phasesByNumber.get(pb.number)
    if (sharedPhaseId) {
      problems.push({
        path: pb.path,
        message: `Phase ${String(pb.number).padStart(2, '0')} already has a brief. One Brief per phase is allowed; use a child brief (${String(pb.number).padStart(2, '0')}a-slug.md).`,
      })
      continue
    }
    const phaseTitle =
      planFile.phaseNames?.[pb.number] ||
      pb.title
        .replace(/^(?:Phase\s+\d+[:\s—–-]*|\d+[\s—–-]+)\s*/i, '')
        .trim() ||
      pb.title
    const issueIds = phaseIssues.data.get(pb.number) ?? []
    const existingPhase = existingPhases.find((p) => p.number === pb.number)
    if (existingPhase) {
      const rename =
        existingPhase.title !== undefined &&
        !isPlanPhaseName(existingPhase.title) &&
        existingPhase.title !== phaseTitle
      const missing = issueIds.filter(
        (id) => !existingPhase.issueIds?.includes(id)
      )
      if (!input.dryRun && planId && rename) {
        const renamed = await writePlanningFile(pb.path, 'phase-update', () =>
          planPhasesService.updatePhase(
            organizationId,
            projectId,
            planId,
            existingPhase.id,
            { title: phaseTitle }
          )
        )
        if (renamed.error) return { data: null, error: renamed.error }
      }
      if (!input.dryRun && planId && missing.length) {
        const linked = await writePlanningFile(pb.path, 'phase-issues', () =>
          planPhasesService.addPhaseIssues(
            organizationId,
            projectId,
            planId,
            existingPhase.id,
            missing,
            { readableIssueIds: new Set(missing) }
          )
        )
        if (linked.error) return { data: null, error: linked.error }
      }
      phasesByNumber.set(pb.number, existingPhase.id)
      phaseMetaByNumber.set(pb.number, {
        id: existingPhase.id,
        title: rename ? phaseTitle : (existingPhase.title ?? phaseTitle),
      })
      items.push({
        path: pb.path,
        kind: 'phase',
        action: rename || missing.length ? 'updated' : 'unchanged',
        id: existingPhase.id,
      })
    } else {
      if (input.dryRun || !planId) {
        items.push({
          path: pb.path,
          kind: 'phase',
          action: 'created',
          id: null,
        })
      } else {
        const createPhaseRes = await writePlanningFile(
          pb.path,
          'phase-create',
          () =>
            planPhasesService.createPhase(
              organizationId,
              projectId,
              planId,
              {
                number: pb.number,
                title: phaseTitle,
                ...(issueIds.length ? { issueIds } : {}),
              },
              { readableIssueIds: new Set(issueIds) }
            )
        )
        if (createPhaseRes.error) {
          return { data: null, error: createPhaseRes.error }
        }
        phasesByNumber.set(pb.number, createPhaseRes.data.id)
        phaseMetaByNumber.set(pb.number, {
          id: createPhaseRes.data.id,
          title: phaseTitle,
        })
        items.push({
          path: pb.path,
          kind: 'phase',
          action: 'created',
          id: createPhaseRes.data.id,
        })
      }
    }
  }

  const stepsByNumber = new Map<number, string>()
  if (runId && phaseMetaByNumber.size > 0) {
    const mirrorPhases: MirrorPlanPhaseInput[] = [
      ...phaseMetaByNumber.entries(),
    ].map(([phaseNumber, phaseMeta]) => ({
      id: phaseMeta.id,
      number: phaseNumber,
      title: phaseMeta.title,
      path:
        phaseBriefs.find((b) => b.number === phaseNumber)?.path ?? 'plan.md',
    }))
    const mirrorRes = await mirrorPlanPhasesToRunSteps(
      organizationId,
      runId,
      mirrorPhases,
      { dryRun: input.dryRun }
    )
    if (mirrorRes.error) return { data: null, error: mirrorRes.error }
    for (const [phaseNumber, stepId] of mirrorRes.data.stepsByNumber) {
      stepsByNumber.set(phaseNumber, stepId)
    }
  }

  // Step 7: Briefs (2 passes)
  const pass1 = parsed.briefs.filter(
    (b) => b.letter === null || b.isSharedRules
  )
  const pass2 = parsed.briefs.filter(
    (b) => b.letter !== null && !b.isSharedRules
  )

  // A phase's Brief outlives any one Run, so the folder is compared with the
  // Briefs of its phases as well as those of this Run.
  const listBriefsRes = await planService.listBriefsForImport(
    organizationId,
    runId ?? null,
    [...phasesByNumber.values()]
  )
  if (listBriefsRes.error) return { data: null, error: listBriefsRes.error }
  const existingBriefs: SerializedBrief[] = listBriefsRes.data
  const existingBriefsByKey = new Map<string, (typeof existingBriefs)[number]>(
    existingBriefs.map((b) => [b.key, b])
  )
  const allBriefsByKey = new Map<
    string,
    {
      id: string | null
      key: string
      phaseId?: string | null
      parentBriefId?: string | null
    }
  >(existingBriefs.map((b) => [b.key, b]))
  const existingPhaseRootByPhaseId = new Map<
    string,
    {
      id: string | null
      key: string
      phaseId?: string | null
      parentBriefId?: string | null
    }
  >()
  for (const existing of existingBriefs) {
    if (existing.phaseId && !existing.parentBriefId) {
      existingPhaseRootByPhaseId.set(existing.phaseId, existing)
    }
  }
  const unknownParent = (brief: {
    key: string
    path: string
    parentKey: string | null
  }) => {
    problems.push({
      path: brief.path,
      message: `Brief ${brief.key} names parent ${brief.parentKey}, which is not in the folder.`,
    })
  }

  const blockedRootByKey = new Map<string, string>()
  for (const brief of [...pass1, ...pass2]) {
    const blockedRoot = brief.parentKey
      ? blockedRootByKey.get(brief.parentKey)
      : undefined
    if (blockedRoot !== undefined) {
      problems.push({
        path: brief.path,
        message: `Brief ${brief.key} was skipped because parent ${brief.parentKey} was blocked by the existing phase Brief ${blockedRoot}.`,
      })
      continue
    }
    const existingBrief = existingBriefsByKey.get(brief.key)
    const cleanedBriefBody = stripFileHeaderMetadata(brief.body)
    const briefContent = {
      title: brief.title,
      objective: brief.objective,
      body: cleanedBriefBody,
      size: brief.size,
      parent: brief.parentKey,
      parentSections: brief.parentSections,
      scopePaths: brief.scopePaths,
      forbiddenPaths: brief.forbiddenPaths,
    }
    if (!existingBrief) {
      const phaseId = brief.isSharedRules
        ? null
        : (phasesByNumber.get(brief.number) ?? null)
      const parentBriefId = brief.parentKey
        ? (allBriefsByKey.get(brief.parentKey)?.id ?? null)
        : null
      if (
        phaseId &&
        !brief.parentKey &&
        existingPhaseRootByPhaseId.has(phaseId)
      ) {
        const storedRoot = existingPhaseRootByPhaseId.get(phaseId)!
        blockedRootByKey.set(brief.key, storedRoot.key)
        problems.push({
          path: brief.path,
          message: `This phase already has Brief ${storedRoot.key}. Restore briefs/${storedRoot.key}.md at its current phase to preserve its history, or put new work in a child Brief or an unused phase. Preview with a dry run before importing again.`,
        })
        continue
      }
      if (input.dryRun || (!runId && !phaseId)) {
        allBriefsByKey.set(brief.key, {
          id: null,
          key: brief.key,
          phaseId,
          parentBriefId,
        })
        if (phaseId && !brief.parentKey) {
          existingPhaseRootByPhaseId.set(phaseId, {
            id: null,
            key: brief.key,
            phaseId,
            parentBriefId: null,
          })
        }
        items.push({
          path: brief.path,
          kind: 'brief',
          action: 'created',
          id: null,
        })
      } else {
        const stepId = brief.isSharedRules
          ? null
          : (stepsByNumber.get(brief.number) ?? null)
        if (brief.parentKey && !parentBriefId) unknownParent(brief)
        const kind = brief.isSharedRules ? 'other' : 'implementation'
        const createBriefRes = await writePlanningFile(
          brief.path,
          'brief-create',
          () =>
            runId
              ? planService.createBrief(
                  organizationId,
                  runId,
                  {
                    key: brief.key,
                    title: brief.title,
                    ...(brief.objective ? { objective: brief.objective } : {}),
                    bodyMarkdown: cleanedBriefBody,
                    phaseId,
                    stepId,
                    size: brief.size,
                    parentBriefId,
                    parentSections: brief.parentSections,
                    scopePaths: brief.scopePaths,
                    forbiddenPaths: brief.forbiddenPaths,
                    kind,
                    status: 'ready',
                  },
                  { isIndex: indexKeys.has(brief.key) }
                )
              : planService.createPhaseBrief(
                  organizationId,
                  phaseId!,
                  {
                    key: brief.key,
                    title: brief.title,
                    ...(brief.objective ? { objective: brief.objective } : {}),
                    bodyMarkdown: cleanedBriefBody,
                    size: brief.size,
                    parentBriefId,
                    parentSections: brief.parentSections,
                    scopePaths: brief.scopePaths,
                    forbiddenPaths: brief.forbiddenPaths,
                    kind,
                    status: 'ready',
                  },
                  { isIndex: indexKeys.has(brief.key) }
                )
        )
        if (createBriefRes.error) {
          if (createBriefRes.error.code === 'projects/brief-phase-has-brief') {
            problems.push({
              path: brief.path,
              message:
                'This phase already has a Brief. Edit it (each edit is a revision) or use a child brief (NNa-slug.md).',
            })
            continue
          }
          return { data: null, error: createBriefRes.error }
        }
        allBriefsByKey.set(brief.key, createBriefRes.data)
        if (createBriefRes.data.phaseId && !createBriefRes.data.parentBriefId) {
          existingPhaseRootByPhaseId.set(
            createBriefRes.data.phaseId,
            createBriefRes.data
          )
        }
        items.push({
          path: brief.path,
          kind: 'brief',
          action: 'created',
          id: createBriefRes.data.id,
        })
      }
      sync[brief.path] = { base: briefContent }
    } else {
      const parentKnown = brief.parentKey
        ? allBriefsByKey.has(brief.parentKey)
        : true
      const wantedParentId = brief.parentKey
        ? (allBriefsByKey.get(brief.parentKey)?.id ?? null)
        : null
      if (!parentKnown) unknownParent(brief)
      const wantedStepId = brief.isSharedRules
        ? null
        : (stepsByNumber.get(brief.number) ?? null)
      const needsStepBackfill =
        runId !== null &&
        existingBrief.runId === runId &&
        wantedStepId !== null &&
        existingBrief.stepId === null
      const remoteParent = existingBrief.parentBriefId
        ? ([...allBriefsByKey.values()].find(
            (candidate) => candidate.id === existingBrief.parentBriefId
          )?.key ?? brief.parentKey)
        : null
      // An unknown parent leaves the stored parent alone.
      const repo = parentKnown
        ? briefContent
        : { ...briefContent, parent: remoteParent }
      const resolved = await reconcileContent(brief.path, repo, {
        title: existingBrief.title,
        objective: existingBrief.objective ?? null,
        body: existingBrief.bodyMarkdown,
        size: existingBrief.size ?? null,
        parent: remoteParent,
        parentSections: existingBrief.parentSections ?? [],
        scopePaths: existingBrief.scopePaths,
        forbiddenPaths: existingBrief.forbiddenPaths,
      })
      if (resolved.action === 'conflict') {
        items.push({
          path: brief.path,
          kind: 'brief',
          action: 'conflict',
          id: existingBrief.id,
          reason: 'Edited in 876 since the last import.',
        })
      } else if (resolved.action === 'updated') {
        if (input.dryRun) {
          items.push({
            path: brief.path,
            kind: 'brief',
            action: 'updated',
            id: existingBrief.id,
          })
        } else {
          const updateBriefRes = await writePlanningFile(
            brief.path,
            'brief-update',
            () =>
              planService.updateBrief(
                organizationId,
                existingBrief.id,
                {
                  ...(resolved.content.title !== existingBrief.title
                    ? { title: resolved.content.title }
                    : {}),
                  ...(resolved.content.objective !==
                  (existingBrief.objective ?? null)
                    ? { objective: resolved.content.objective }
                    : {}),
                  ...(resolved.content.body !== existingBrief.bodyMarkdown
                    ? { bodyMarkdown: resolved.content.body }
                    : {}),
                  size: resolved.content.size,
                  ...(parentKnown
                    ? {
                        parentBriefId:
                          resolved.content.parent === brief.parentKey
                            ? wantedParentId
                            : existingBrief.parentBriefId,
                      }
                    : {}),
                  ...(needsStepBackfill ? { stepId: wantedStepId } : {}),
                  parentSections: resolved.content.parentSections,
                  scopePaths: resolved.content.scopePaths,
                  forbiddenPaths: resolved.content.forbiddenPaths,
                  revisionNote: 'Imported from planning folder.',
                },
                { isIndex: indexKeys.has(brief.key) }
              )
          )
          if (updateBriefRes.error) {
            return { data: null, error: updateBriefRes.error }
          }
          items.push({
            path: brief.path,
            kind: 'brief',
            action: 'updated',
            id: existingBrief.id,
          })
        }
      } else {
        if (needsStepBackfill && !input.dryRun) {
          const backfillRes = await writePlanningFile(
            brief.path,
            'brief-update',
            () =>
              planService.updateBrief(
                organizationId,
                existingBrief.id,
                { stepId: wantedStepId },
                { isIndex: indexKeys.has(brief.key) }
              )
          )
          if (backfillRes.error) {
            return { data: null, error: backfillRes.error }
          }
        }
        items.push({
          path: brief.path,
          kind: 'brief',
          action: 'unchanged',
          id: existingBrief.id,
        })
      }
    }
  }

  // Step 7b: Companion Brief notes (briefs/NN-slug.notes.md)
  for (const note of parsed.notes) {
    const targetBrief = allBriefsByKey.get(note.briefKey)
    if (!targetBrief) {
      problems.push({
        path: note.path,
        message: `Notes file names Brief ${note.briefKey}, which is not in the folder or Run.`,
      })
      continue
    }
    const digest = createHash('sha256')
      .update(`${note.kind}\0${note.briefRevision ?? ''}\0${note.body}`)
      .digest('hex')
      .slice(0, 16)
    // Scope sourceRef to the target Brief so copying an exported notes file
    // (carrying ref:<id>) into another Brief or Plan in the same organization
    // never collides on the tenant-wide unique index (S5).
    const rawRef = note.ref
      ? note.ref.startsWith('note:')
        ? note.ref.slice(5)
        : note.ref
      : null
    const legacySourceRef = rawRef
      ? `note:${rawRef}`
      : `note:${projectId}:${input.folder}/${note.path}#${digest}`
    const sourceRef = targetBrief.id
      ? rawRef
        ? `note:${targetBrief.id}:${rawRef}`
        : `note:${targetBrief.id}:${input.folder}/${note.path}#${digest}`
      : legacySourceRef
    const existingNote = targetBrief.id
      ? await repository.findBriefNoteByReference(
          tenantId,
          {
            briefId: targetBrief.id,
            phaseId: targetBrief.phaseId ?? null,
            parentBriefId: targetBrief.parentBriefId ?? null,
          },
          sourceRef === legacySourceRef
            ? [sourceRef]
            : [sourceRef, legacySourceRef],
          rawRef
        )
      : null
    if (existingNote) {
      const needsResolve =
        note.resolved &&
        existingNote.kind === 'blocker' &&
        existingNote.resolvedAt === null &&
        Boolean(targetBrief.id)
      if (needsResolve && !input.dryRun) {
        const resolveRes = await planService.resolveBriefNote(
          organizationId,
          targetBrief.id!,
          existingNote.id
        )
        if (resolveRes.error) {
          return { data: null, error: resolveRes.error }
        }
      }
      items.push({
        path: note.path,
        kind: 'note',
        action: needsResolve ? 'updated' : 'unchanged',
        id: existingNote.id,
      })
      continue
    }
    if (input.dryRun || !targetBrief.id) {
      items.push({
        path: note.path,
        kind: 'note',
        action: 'created',
        id: null,
      })
      continue
    }
    let createdNote: Awaited<ReturnType<typeof planService.addBriefNote>>
    try {
      createdNote = await writePlanningFile(
        note.path,
        'brief-note-create',
        () =>
          planService.addBriefNote(
            organizationId,
            targetBrief.id!,
            {
              kind: note.kind,
              bodyMarkdown: note.body,
              ...(note.briefRevision != null
                ? { briefRevision: note.briefRevision }
                : {}),
              sourceRef,
            },
            note.resolved ? { resolved: true } : undefined
          )
      )
    } catch (error) {
      if ((error as { code?: unknown })?.code === 'P2002') {
        const winner = await repository.findBriefNoteByReference(
          tenantId,
          {
            briefId: targetBrief.id!,
            phaseId: targetBrief.phaseId ?? null,
            parentBriefId: targetBrief.parentBriefId ?? null,
          },
          [sourceRef, legacySourceRef],
          rawRef
        )
        if (winner) {
          items.push({
            path: note.path,
            kind: 'note',
            action: 'unchanged',
            id: winner.id,
          })
          continue
        }
      }
      throw error
    }
    if (createdNote.error) {
      return { data: null, error: createdNote.error }
    }
    items.push({
      path: note.path,
      kind: 'note',
      action: 'created',
      id: createdNote.data.id,
    })
  }

  // Dependencies
  if (!input.dryRun && runId) {
    const existingDeps = await repository.listDependenciesByRun(tenantId, runId)
    for (const brief of parsed.briefs) {
      if (brief.dependsOn && brief.dependsOn.length > 0) {
        const fromBrief = allBriefsByKey.get(brief.key)
        if (fromBrief?.id) {
          for (const depKey of brief.dependsOn) {
            const toBrief = allBriefsByKey.get(depKey)
            if (toBrief?.id) {
              const alreadyExists = existingDeps.some(
                (e) =>
                  e.fromType === 'brief' &&
                  e.fromId === fromBrief.id &&
                  e.toType === 'brief' &&
                  e.toId === toBrief.id
              )
              if (!alreadyExists) {
                const dependencyRes = await planService.createDependency(
                  organizationId,
                  runId,
                  {
                    fromType: 'brief',
                    fromId: fromBrief.id,
                    toType: 'brief',
                    toId: toBrief.id,
                  }
                )
                if (dependencyRes.error) {
                  return { data: null, error: dependencyRes.error }
                }
              }
            }
          }
        }
      }
    }
  }

  // Step 8: Decisions
  const sortedDecisions = [...parsed.decisions].sort(
    (a, b) => a.number - b.number
  )
  const decisionsByNumber = new Map<number, string>()
  const ownPhaseByNumber = new Map<number, string>()
  let heldAccepted = 0
  let decisionApprovalBlocked: boolean | undefined
  const isDecisionApprovalBlocked = async (): Promise<boolean> => {
    if (decisionApprovalBlocked === undefined) {
      decisionApprovalBlocked =
        (await assertDecisionApprovalAllowed({
          projectId,
          status: 'accepted',
          executionId: null,
          verifiedPersonId: input.verifiedPersonId ?? null,
        })) !== null
    }
    return decisionApprovalBlocked
  }

  for (const d of sortedDecisions) {
    const decisionContent = {
      title: d.title,
      body: decisionBody(d),
      consequences: d.sections.consequences,
    }
    const decisionSourceRef = `decision:${projectId}:${input.folder}/D${String(d.sourceNumber ?? d.number).padStart(2, '0')}`
    // A Plan that does not exist yet has no Decisions.
    const recordedDecision =
      planId && d.recordId
        ? await repository.retrieveDecision(tenantId, d.recordId)
        : null
    const sourceMatchedDecision =
      recordedDecision?.planId === planId &&
      recordedDecision?.projectId === projectId
        ? recordedDecision
        : planId
          ? await repository.findPlanDecisionBySourceRef(
              tenantId,
              planId,
              decisionSourceRef
            )
          : null
    const numberMatchedDecision =
      !sourceMatchedDecision && planId
        ? await repository.retrieveDecisionByNumber(
            tenantId,
            { projectId },
            d.number
          )
        : null
    const existingDecision =
      sourceMatchedDecision ??
      // An assigned sequence number is not another import's file identity.
      (numberMatchedDecision?.planId === planId &&
      numberMatchedDecision?.projectId === projectId &&
      (!numberMatchedDecision?.sourceRef ||
        numberMatchedDecision.sourceRef === decisionSourceRef)
        ? numberMatchedDecision
        : null)

    if (
      d.status === 'accepted' &&
      existingDecision?.status !== 'accepted' &&
      (await isDecisionApprovalBlocked())
    )
      heldAccepted++

    if (!existingDecision) {
      sync[d.path] = { base: decisionContent }
      if (input.dryRun || !planId) {
        items.push({
          path: d.path,
          kind: 'decision',
          action: 'created',
          id: null,
        })
      } else {
        // An import without a verified person leaves Decisions proposed for review.
        const requestedStatus =
          d.status === 'superseded' ? 'accepted' : d.status
        const importedStatus =
          (requestedStatus === 'accepted' || requestedStatus === 'rejected') &&
          (await isDecisionApprovalBlocked())
            ? 'proposed'
            : requestedStatus
        const createDecRes = await writePlanningFile(
          d.path,
          'decision-create',
          () =>
            phaseService.createScopedDecision(
              organizationId,
              { planId },
              {
                kind: d.kind ?? 'decision',
                title: d.title,
                bodyMarkdown: decisionContent.body,
                consequencesMarkdown: d.sections.consequences || undefined,
                status: importedStatus,
                provenance: 'imported',
                sourceRef: decisionSourceRef,
              },
              { verifiedPersonId: input.verifiedPersonId ?? null }
            )
        )
        if (createDecRes.error) {
          return { data: null, error: createDecRes.error }
        }
        decisionsByNumber.set(d.number, createDecRes.data.id)
        items.push({
          path: d.path,
          kind: 'decision',
          action: 'created',
          id: createDecRes.data.id,
          decisionNumber: createDecRes.data.number ?? undefined,
        })
      }
    } else {
      decisionsByNumber.set(d.number, existingDecision.id)
      if (existingDecision.phaseId)
        ownPhaseByNumber.set(d.number, existingDecision.phaseId)
      const resolved = await reconcileContent(
        d.path,
        decisionContent,
        {
          title: existingDecision.title ?? d.title,
          body: existingDecision.bodyMarkdown,
          consequences: existingDecision.consequencesMarkdown ?? '',
        },
        existingDecision.updatedAt,
        async (at) => {
          const revisions = await repository.listDecisionRevisions(
            tenantId,
            existingDecision.id
          )
          const revision = revisions.find(
            (entry) => Number(entry.createdAt) <= at
          )
          return revision
            ? {
                title: revision.title,
                body: revision.bodyMarkdown,
                consequences: revision.consequencesMarkdown,
              }
            : undefined
        }
      )
      if (resolved.action !== 'unchanged') {
        if (resolved.action === 'conflict') {
          items.push({
            path: d.path,
            kind: 'decision',
            action: 'conflict',
            id: existingDecision.id,
            decisionNumber: existingDecision.number ?? undefined,
            reason: 'Edited in 876 since the last import.',
          })
        } else if (input.dryRun) {
          items.push({
            path: d.path,
            kind: 'decision',
            action: 'updated',
            id: null,
            decisionNumber: existingDecision.number ?? undefined,
          })
        } else {
          const updateDecRes = await writePlanningFile(
            d.path,
            'decision-update',
            () =>
              planService.updateDecision(organizationId, existingDecision.id, {
                title: resolved.content.title,
                bodyMarkdown: resolved.content.body,
                consequencesMarkdown: resolved.content.consequences,
              })
          )
          if (updateDecRes.error) {
            return { data: null, error: updateDecRes.error }
          }
          items.push({
            path: d.path,
            kind: 'decision',
            action: 'updated',
            id: existingDecision.id,
            decisionNumber: existingDecision.number ?? undefined,
          })
        }
      } else {
        items.push({
          path: d.path,
          kind: 'decision',
          action: 'unchanged',
          id: existingDecision.id,
          decisionNumber: existingDecision.number ?? undefined,
        })
      }
      // A file that now says open holds its phases back. An import never lifts that hold.
      if (
        d.kind === 'open-question' &&
        existingDecision.kind === 'decision' &&
        existingDecision.status === 'proposed'
      ) {
        const item = items.at(-1)!
        if (item.action === 'unchanged') item.action = 'updated'
        if (!input.dryRun) {
          const openRes = await writePlanningFile(
            d.path,
            'decision-update',
            () =>
              planService.updateDecision(organizationId, existingDecision.id, {
                kind: 'open-question',
              })
          )
          if (openRes.error) return { data: null, error: openRes.error }
        }
      }
    }
  }
  if (heldAccepted > 0) problems.push(acceptedDecisionsProblem(heldAccepted))

  // Supersedes
  if (!input.dryRun) {
    for (const d of sortedDecisions) {
      if (d.supersedes !== null) {
        const targetId = decisionsByNumber.get(d.supersedes)
        const currentId = decisionsByNumber.get(d.number)
        if (targetId && currentId) {
          const targetDec = await repository.retrieveDecision(
            tenantId,
            targetId
          )
          if (targetDec) {
            // A non-person caller may never set
            // `accepted` or `superseded`, and a `proposed` target cannot
            // transition directly to `superseded`. Record `supersededById`
            // without changing status so the link is preserved pending review.
            const canSupersede =
              targetDec.status === 'accepted' &&
              !(await isDecisionApprovalBlocked())
            const needsLink = targetDec.supersededById !== currentId
            if (needsLink || canSupersede) {
              const supersedeRes = canSupersede
                ? await planService.updateDecision(
                    organizationId,
                    targetId,
                    { status: 'superseded', supersededById: currentId },
                    { verifiedPersonId: input.verifiedPersonId ?? null }
                  )
                : await planService.updateDecision(organizationId, targetId, {
                    supersededById: currentId,
                  })
              if (supersedeRes.error) {
                return { data: null, error: supersedeRes.error }
              }
            }
          }
        }
      }
    }
  }

  // The phases each Decision applies to, now that both exist.
  if (sortedDecisions.length > 0) {
    const phaseIdsByNumber = new Map<number, string | null>([
      ...phaseBriefs.map((b) => [b.number, null] as const),
      ...existingPhases.map((p) => [p.number, p.id] as const),
      ...phasesByNumber,
    ])
    const namingBriefs = parsed.briefs
      .filter((b) => !b.isSharedRules)
      .map(({ number, body }) => ({ number, body }))
    // A large folder is sent in groups, so Decisions can arrive without their
    // Briefs: the stored Briefs of the other phases name them then.
    const sentNumbers = new Set(namingBriefs.map((b) => b.number))
    const unsent = new Map(
      existingPhases
        .filter((p) => !sentNumbers.has(p.number))
        .map((p) => [p.id, p.number])
    )
    if (unsent.size && sortedDecisions.some((d) => d.phases === null)) {
      const stored = await planService.listBriefsForImport(
        organizationId,
        null,
        [...unsent.keys()]
      )
      if (stored.error) return { data: null, error: stored.error }
      for (const brief of stored.data) {
        const number = brief.phaseId ? unsent.get(brief.phaseId) : undefined
        if (number) namingBriefs.push({ number, body: brief.bodyMarkdown })
      }
    }
    const changes = await syncImportedPhaseReferences(tenantId, {
      decisions: sortedDecisions.map((d) => ({
        path: d.path,
        decisionId: decisionsByNumber.get(d.number) ?? null,
        ownPhaseId: ownPhaseByNumber.get(d.number) ?? null,
        phases: decisionPhaseNumbers(d, namingBriefs, input.folder).flatMap(
          (number) => {
            const id = phaseIdsByNumber.get(number)
            if (id !== undefined) return [{ number, id }]
            problems.push({
              path: d.path,
              message: `The plan has no Phase ${number}, so the Decision is not linked to it.`,
            })
            return []
          }
        ),
      })),
      planPhases: existingPhases,
      createdByUserId: input.createdByUserId ?? null,
      dryRun: input.dryRun === true,
    })
    for (const item of items) {
      const phases =
        item.kind === 'decision' ? changes.get(item.path) : undefined
      if (!phases) continue
      item.phases = phases
      if (item.action === 'unchanged') item.action = 'updated'
    }
  }

  // Step 9: Reports
  const pendingReviews: PendingReviews[] = []
  const stageReviews = (report: ParsedReport, reason: string) => {
    for (const review of report.reviews) {
      items.push({
        path: `${report.path}#review-${review.attempt}`,
        kind: 'review',
        action: 'staged',
        id: null,
        reason,
      })
    }
  }
  for (const report of parsed.reports) {
    const brief = allBriefsByKey.get(report.briefKey)
    if (!brief) {
      items.push({
        path: report.path,
        kind: 'report',
        action: 'staged',
        id: null,
        reason: `No Brief with key ${report.briefKey}.`,
      })
      stageReviews(report, `No Brief with key ${report.briefKey}.`)
      continue
    }

    if (!report.worker) {
      const existingReports = runId
        ? await repository.listImportedReports(tenantId, { runId }, report.path)
        : []
      const existingReport = existingReports.find((r) =>
        isReportOfPath(r.sourceRef, report.path)
      )
      if (existingReport) {
        items.push({
          path: report.path,
          kind: 'report',
          action: 'unchanged',
          id: existingReport.id,
        })
        pendingReviews.push({ report, executionId: existingReport.executionId })
      } else {
        items.push({
          path: report.path,
          kind: 'report',
          action: 'staged',
          id: null,
          reason:
            'No worker recorded; attach it to the right execution in 876.',
        })
        stageReviews(
          report,
          'No worker recorded; attach it to the right execution in 876.'
        )
      }
      continue
    }

    const execSourceRef = `report:${projectId}:${input.folder}/${report.path}#${report.attempt}`
    const existingExec = runId
      ? await repository.retrieveRunExecutionBySourceRef(
          tenantId,
          runId,
          execSourceRef
        )
      : null
    let executionId: string | null = null
    const execStatus =
      report.status === 'complete'
        ? 'completed'
        : report.status === 'blocked'
          ? 'failed'
          : 'running'

    if (existingExec) {
      executionId = existingExec.id
      // A running import leaves the Execution queued or running.
      const sameStatus =
        execStatus === 'running'
          ? existingExec.status === 'queued' ||
            existingExec.status === 'running'
          : existingExec.status === execStatus
      if (sameStatus) {
        items.push({
          path: report.path,
          kind: 'execution',
          action: 'unchanged',
          id: existingExec.id,
        })
      } else if (
        (execStatus === 'running' &&
          isTerminalExecutionStatus(existingExec.status)) ||
        (input.lastImportedAt !== undefined &&
          Number(existingExec.updatedAt) > input.lastImportedAt)
      ) {
        items.push({
          path: report.path,
          kind: 'execution',
          action: 'conflict',
          id: existingExec.id,
          reason: 'Changed in 876 since the last import.',
        })
        stageReviews(report, 'Changed in 876 since the last import.')
        continue
      } else if (input.dryRun) {
        items.push({
          path: report.path,
          kind: 'execution',
          action: 'updated',
          id: null,
        })
      } else {
        const updateExecRes = await moveExecution(
          organizationId,
          existingExec.id,
          existingExec.status,
          execStatus
        )
        if (updateExecRes.error) {
          return { data: null, error: updateExecRes.error }
        }
        items.push({
          path: report.path,
          kind: 'execution',
          action: 'updated',
          id: existingExec.id,
        })
      }
    } else if (input.dryRun || !runId) {
      items.push({
        path: report.path,
        kind: 'execution',
        action: 'created',
        id: null,
      })
    } else {
      // The canonical scale names "no reasoning" `none`; the raw `off` stays in
      // rawReasoningEffort below.
      const effort =
        report.worker.effort === 'low' ||
        report.worker.effort === 'medium' ||
        report.worker.effort === 'high'
          ? report.worker.effort
          : report.worker.effort === 'off'
            ? ('none' as const)
            : undefined
      if (!brief.id) {
        return {
          data: null,
          error: getError('projects/plan-import-invalid', {
            params: { reason: `Brief ${report.briefKey} has no id.` },
          }),
        }
      }
      const createExecRes = await executionService.createExecution(
        organizationId,
        runId,
        {
          briefId: brief.id,
          role: 'implementer',
          harnessKey: report.worker.harness,
          rawModelIdentifier: report.worker.model,
          reasoningEffort: effort,
          rawReasoningEffort: report.worker.effort ?? undefined,
          sourceRef: execSourceRef,
        },
        {
          // The identity comes from the report file, not from an observed session.
          identitySources: {
            harness: 'reported',
            ...(report.worker.model ? { model: 'reported' } : {}),
            ...(report.worker.effort ? { reasoningEffort: 'reported' } : {}),
          },
        }
      )
      if (createExecRes.error) {
        return { data: null, error: createExecRes.error }
      }
      executionId = createExecRes.data.id
      if (execStatus !== 'running') {
        const finishRes = await moveExecution(
          organizationId,
          executionId,
          'queued',
          execStatus
        )
        if (finishRes.error) return { data: null, error: finishRes.error }
      }
      items.push({
        path: report.path,
        kind: 'execution',
        action: 'created',
        id: executionId,
      })
    }

    // Execution Report: a changed file adds a revision that supersedes the last one.
    const reportStatus = report.status === 'complete' ? 'final' : 'partial'
    const reportResult =
      report.status === 'complete'
        ? report.result === 'completed' ||
          report.result === 'partial' ||
          report.result === 'failed'
          ? report.result
          : 'completed'
        : null
    const reportSourceRef = `${report.path}#${contentHash(report.body, reportStatus, reportResult)}`
    const importedReports = executionId
      ? (
          await repository.listImportedReports(
            tenantId,
            { executionId },
            report.path
          )
        ).filter((r) => isReportOfPath(r.sourceRef, report.path))
      : []
    const latest = importedReports[0]
    if (latest?.sourceRef === reportSourceRef) {
      items.push({
        path: report.path,
        kind: 'report',
        action: 'unchanged',
        id: latest.id,
      })
    } else if (latest?.status === 'superseded') {
      items.push({
        path: report.path,
        kind: 'report',
        action: 'conflict',
        id: latest.id,
        reason: 'Superseded in 876 since the last import.',
      })
    } else if (input.dryRun || !executionId) {
      items.push({
        path: report.path,
        kind: 'report',
        action: latest ? 'updated' : 'created',
        id: null,
      })
    } else {
      const createReportRes = await reportService.createExecutionReport(
        organizationId,
        executionId,
        {
          bodyMarkdown: report.body,
          title: 'Execution Report',
          summary: report.result ?? '',
          status: reportStatus,
          result: reportResult,
          sourceRef: reportSourceRef,
          ...(latest ? { supersedesReportId: latest.id } : {}),
        }
      )
      if (createReportRes.error) {
        return { data: null, error: createReportRes.error }
      }
      items.push({
        path: report.path,
        kind: 'report',
        action: latest ? 'updated' : 'created',
        id: createReportRes.data.id,
      })
    }
    pendingReviews.push({ report, executionId })
  }

  // Step 10: Reviews, after every Execution of the folder exists, so a review can name another report's Execution.
  const runExecutions =
    runId && pendingReviews.some((p) => p.report.reviews.length > 0)
      ? await repository.listExecutionsByRun(tenantId, runId)
      : []
  for (const pending of pendingReviews) {
    for (const review of pending.report.reviews) {
      const result = await importReview({
        organizationId,
        folder: input.folder,
        dryRun: input.dryRun === true,
        report: pending.report,
        executionId: pending.executionId,
        review,
        runExecutions,
        items,
        problems,
      })
      if (result?.error) return { data: null, error: result.error }
    }
  }

  // After every Brief and report exists, so a running worker is seen.
  if (!input.dryRun) {
    for (const phaseId of phasesByNumber.values())
      await cascadePhaseIssuesClosedSafely(tenantId, phaseId)
  }

  return {
    data: {
      planId,
      runId,
      issueId,
      goalId,
      items,
      problems,
      sync,
      documents,
      skippedTools: parsed.skippedTools,
      ...(completeness.data.length
        ? { missingSections: completeness.data }
        : {}),
    },
    error: null,
  }
}
