// Applies a project's execution rules to real delegations and acceptances:
// resolves the work (Brief scope, data level, Issue labels and type) and the
// worker route (providers, harness, Account data treatment), evaluates the
// rules, and records every decision on the Run.
import {
  executionRulesSchema,
  type ExecutionPolicyEligibility,
  type ExecutionPolicyEligibilityBody,
  type ExecutionPolicyViolation,
  type ExecutionRule,
} from '@876/projects/contracts'
import { getError, type ProjectsError } from '../../http/errors.js'
import { attributeExecutionRuntime } from '../ai-catalog/index.js'
import { retrieve as retrieveIssue } from '../issues/index.js'
import { getAttribution } from './delivery.attribution.js'
import { prisma } from '../../db/index.js'
import { emitDeliveryEvent } from './delivery.event-write.js'
import {
  describeViolation,
  evaluateExecutionRules,
  reviewerSatisfiesWithCatalog,
  type ExecutionEvaluation,
  type ExecutionSubject,
  type ExecutionWork,
} from './delivery.execution-policy.js'
import * as accountsRepository from './delivery.accounts-repository.js'
import {
  noPlanDataTreatment,
  resolveAccountTreatment,
  type PlanDataTreatmentSource,
} from './delivery.plan-data-treatment.js'
import * as policyRepository from './delivery.policy-repository.js'
import * as repository from './delivery.repository.js'
import { resolveEnabledTenant, type ServiceResult } from './delivery.service.js'

export type ExecutionPolicyDeps = { plans: PlanDataTreatmentSource }
const defaultDeps: ExecutionPolicyDeps = { plans: noPlanDataTreatment }

type RunScope = { id: string; projectId: string; issueId: string }

/** The project's rules, or `null` when the stored value cannot be read. */
async function loadRules(projectId: string): Promise<ExecutionRule[] | null> {
  const parsed = executionRulesSchema.safeParse(
    await policyRepository.retrieveExecutionRules(projectId)
  )
  return parsed.success ? parsed.data : null
}

const UNREADABLE_RULES =
  'The project execution rules could not be read, so no worker is eligible. Rewrite them with eight76 policy set.'

async function issueFacts(
  organizationId: string,
  issueId: string
): Promise<{ labels: string[]; issueType: string | null }> {
  const issue = await retrieveIssue(organizationId, issueId)
  if (issue.error !== null) return { labels: [], issueType: null }
  return {
    labels: issue.data.labels.map((label) => label.name),
    issueType: issue.data.type?.key ?? null,
  }
}

type Route = {
  harness: string | null
  model: string | null
  accountRef: string | null
  /** Providers the execution already recorded, when the route is read back. */
  recorded?: { providers: (string | null)[] }
}

async function resolveSubject(
  tenantId: string,
  route: Route,
  deferTreatment: boolean,
  deps: ExecutionPolicyDeps
): Promise<ExecutionSubject> {
  const account = route.accountRef
    ? await accountsRepository.findAccountByRef(tenantId, route.accountRef)
    : null
  const providers = route.recorded
    ? route.recorded.providers
    : await (async () => {
        const attribution = await attributeExecutionRuntime(tenantId, {
          harnessKey: route.harness,
          harnessVersion: null,
          routeKey: null,
          rawProfile: null,
          modelKey: null,
          rawModelIdentifier: route.model,
          reasoningEffort: null,
          rawReasoningEffort: null,
          modelProviderKey: null,
          gatewayProviderKey: null,
        })
        return [
          attribution.modelDeveloperOrgKey,
          attribution.modelProviderKey,
          attribution.gatewayProviderKey,
        ]
      })()
  return {
    providers: [
      ...new Set(
        [...providers, account?.providerKey ?? null].filter(
          (provider): provider is string => Boolean(provider)
        )
      ),
    ],
    harness: route.harness,
    treatment: deferTreatment
      ? 'deferred'
      : await resolveAccountTreatment(tenantId, account, deps.plans),
  }
}

function refusalError(
  phase: 'delegation' | 'acceptance',
  violations: ExecutionPolicyViolation[],
  summary?: string
): ProjectsError {
  const first = violations[0]
  return getError(
    phase === 'delegation'
      ? 'projects/execution-policy-refused'
      : 'projects/execution-policy-acceptance-blocked',
    {
      params: {
        summary:
          summary ??
          `${first ? describeViolation(first) : 'Refused.'}${
            violations.length > 1
              ? ` (${violations.length - 1} more rule violation${violations.length > 2 ? 's' : ''}.)`
              : ''
          }`,
      },
      details: { phase, violations },
    }
  )
}

async function recordDecision(
  tenantId: string,
  run: RunScope,
  scope: { executionId?: string; briefId?: string | null },
  decision: {
    outcome: 'allowed' | 'refused'
    phase: 'delegation' | 'acceptance'
    evaluation: Pick<
      ExecutionEvaluation,
      'matched' | 'violations' | 'reviewers'
    >
    subject: ExecutionSubject
    candidate?: string
  }
) {
  await emitDeliveryEvent(tenantId, {
    projectId: run.projectId,
    issueId: run.issueId,
    runId: run.id,
    subjectType: scope.executionId ? 'execution' : 'run',
    subjectId: scope.executionId ?? run.id,
    executionId: scope.executionId ?? null,
    briefId: scope.briefId ?? null,
    eventType:
      decision.outcome === 'allowed'
        ? 'execution-policy.allowed'
        : 'execution-policy.refused',
    actorType: 'system',
    metadata: {
      phase: decision.phase,
      ...(decision.candidate ? { candidate: decision.candidate } : {}),
      matchedRules: decision.evaluation.matched,
      violations: decision.evaluation.violations.map((v) => ({
        ruleIndex: v.ruleIndex,
        requirement: v.requirement,
        reason: v.reason,
        detail: v.detail,
      })),
      requiredReviewers: decision.evaluation.reviewers.map((r) => ({
        ruleIndex: r.ruleIndex,
        modelFamilies: r.modelFamilies,
      })),
      providers: [...decision.subject.providers],
      harness: decision.subject.harness,
      treatment: decision.subject.treatment,
    },
  })
}

/**
 * Before a Brief is released: refuses a requested worker route that a matching
 * rule forbids. Only the route's model and provider are known here; the account
 * and its data treatment are checked on the machine before launch.
 */
export async function checkDelegation(
  organizationId: string,
  input: {
    run: RunScope
    brief: {
      id: string | null
      scopePaths: readonly string[]
      dataLevel: ExecutionWork['dataLevel']
    }
    target: { harness: string | null; model: string | null }
  },
  deps: ExecutionPolicyDeps = defaultDeps
): Promise<ServiceResult<null>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return tenant
  const tenantId = tenant.data.id
  const rules = await loadRules(input.run.projectId)
  if (rules === null)
    return {
      data: null,
      error: refusalError('delegation', [], UNREADABLE_RULES),
    }
  if (rules.length === 0 || !input.target.model)
    return { data: null, error: null }
  const work: ExecutionWork = {
    scopePaths: input.brief.scopePaths,
    dataLevel: input.brief.dataLevel,
    ...(await issueFacts(organizationId, input.run.issueId)),
  }
  const subject = await resolveSubject(
    tenantId,
    { ...input.target, accountRef: null },
    true,
    deps
  )
  const evaluation = evaluateExecutionRules(rules, work, subject)
  if (evaluation.violations.length === 0) return { data: null, error: null }
  await recordDecision(
    tenantId,
    input.run,
    { briefId: input.brief.id },
    { outcome: 'refused', phase: 'delegation', evaluation, subject }
  )
  return {
    data: null,
    error: refusalError('delegation', evaluation.violations),
  }
}

/**
 * Before a worker launches: says which candidate routes the rules allow for an
 * Execution's work, with each refused route's rule and reason, and records the
 * decision on the Execution.
 */
export async function checkEligibility(
  organizationId: string,
  executionId: string,
  body: ExecutionPolicyEligibilityBody,
  deps: ExecutionPolicyDeps = defaultDeps
): Promise<ServiceResult<ExecutionPolicyEligibility>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return tenant
  const tenantId = tenant.data.id
  const execution = await repository.retrieveExecution(tenantId, executionId)
  if (!execution)
    return { data: null, error: getError('projects/execution-not-found') }
  const run = await repository.retrieveRun(tenantId, execution.runId)
  if (!run) return { data: null, error: getError('projects/run-not-found') }
  const brief = execution.briefId
    ? await repository.retrieveBrief(tenantId, execution.briefId)
    : null
  const rules = await loadRules(run.projectId)
  if (rules === null)
    return {
      data: null,
      error: refusalError('delegation', [], UNREADABLE_RULES),
    }
  const work: ExecutionWork = {
    scopePaths: brief?.scopePaths ?? [],
    dataLevel: (brief?.dataLevel as ExecutionWork['dataLevel']) ?? null,
    ...(await issueFacts(
      organizationId,
      execution.assignedIssueId ?? run.issueId
    )),
  }
  const results: ExecutionPolicyEligibility['results'] = []
  for (const candidate of body.candidates) {
    const subject = await resolveSubject(
      tenantId,
      {
        harness: candidate.harness,
        model: candidate.model ?? null,
        accountRef: candidate.accountRef ?? null,
      },
      false,
      deps
    )
    const evaluation = evaluateExecutionRules(rules, work, subject)
    const eligible = evaluation.violations.length === 0
    results.push({
      key: candidate.key,
      eligible,
      violations: evaluation.violations,
      reviewers: evaluation.reviewers,
    })
    if (evaluation.matched.length > 0)
      await recordDecision(
        tenantId,
        run,
        { executionId, briefId: execution.briefId },
        {
          outcome: eligible ? 'allowed' : 'refused',
          phase: 'delegation',
          evaluation,
          subject,
          candidate: candidate.key,
        }
      )
  }
  return {
    data: {
      object: 'projects.execution-policy-eligibility',
      executionId,
      results,
    },
    error: null,
  }
}

/**
 * Before an Execution is accepted: re-evaluates the paths its change touched
 * against the worker that produced them. A violation, or a matching rule that
 * names a reviewer, blocks acceptance unless an independent Execution of a
 * listed model family accepts it.
 */
export async function checkAcceptance(
  organizationId: string,
  executionId: string,
  actor: { acceptedByExecutionId?: string | null },
  deps: ExecutionPolicyDeps = defaultDeps
): Promise<ServiceResult<null>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error !== null) return tenant
  const tenantId = tenant.data.id
  const execution = await repository.retrieveExecution(tenantId, executionId)
  if (!execution)
    return { data: null, error: getError('projects/execution-not-found') }
  const run = await repository.retrieveRun(tenantId, execution.runId)
  if (!run) return { data: null, error: getError('projects/run-not-found') }
  const rules = await loadRules(run.projectId)
  if (rules === null)
    return {
      data: null,
      error: refusalError('acceptance', [], UNREADABLE_RULES),
    }
  if (rules.length === 0) return { data: null, error: null }
  const brief = execution.briefId
    ? await repository.retrieveBrief(tenantId, execution.briefId)
    : null
  const attribution = await getAttribution(organizationId, { executionId })
  const work: ExecutionWork = {
    changedPaths:
      attribution.error === null
        ? attribution.data.paths.map((entry: { path: string }) => entry.path)
        : [],
    dataLevel: (brief?.dataLevel as ExecutionWork['dataLevel']) ?? null,
    ...(await issueFacts(
      organizationId,
      execution.assignedIssueId ?? run.issueId
    )),
  }
  const binding = await prisma.executionRuntimeBinding.findUnique({
    where: { executionId },
    select: { accountRef: true },
  })
  const subject = await resolveSubject(
    tenantId,
    {
      harness: execution.harnessKey,
      model: execution.rawModelIdentifier,
      accountRef: binding?.accountRef ?? null,
      recorded: {
        providers: [
          execution.modelDeveloperOrgKey ?? null,
          execution.modelProviderKey,
          execution.gatewayProviderKey,
        ],
      },
    },
    false,
    deps
  )
  const evaluation = evaluateExecutionRules(rules, work, subject)
  if (evaluation.matched.length === 0) return { data: null, error: null }
  const refuse = async (summary: string) => {
    await recordDecision(
      tenantId,
      run,
      { executionId, briefId: execution.briefId },
      { outcome: 'refused', phase: 'acceptance', evaluation, subject }
    )
    return {
      data: null,
      error: refusalError('acceptance', evaluation.violations, summary),
    }
  }
  const needsReviewer =
    evaluation.violations.length > 0 || evaluation.reviewers.length > 0
  if (needsReviewer) {
    const violationText = evaluation.violations.length
      ? `${describeViolation(evaluation.violations[0]!)} `
      : ''
    if (evaluation.reviewers.length === 0)
      return refuse(
        `${violationText}Run the work again on an eligible worker; no reviewer is listed that could accept this change.`
      )
    const reviewer = actor.acceptedByExecutionId
      ? await repository.retrieveExecution(
          tenantId,
          actor.acceptedByExecutionId
        )
      : null
    if (
      !reviewer ||
      !(await reviewerSatisfiesWithCatalog(
        evaluation.reviewers,
        execution,
        reviewer
      ))
    )
      return refuse(
        `${violationText}Acceptance needs an independent reviewer of model family ${[
          ...new Set(evaluation.reviewers.flatMap((r) => r.modelFamilies)),
        ].join(', ')}: accept it from that reviewer's Execution.`
      )
  }
  await recordDecision(
    tenantId,
    run,
    { executionId, briefId: execution.briefId },
    { outcome: 'allowed', phase: 'acceptance', evaluation, subject }
  )
  return { data: null, error: null }
}
