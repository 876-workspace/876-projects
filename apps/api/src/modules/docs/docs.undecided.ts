import { createHash } from 'node:crypto'
import {
  docsUndecidedSchema,
  knowledgeRiskSchema,
  type KnowledgeRisk,
  type UndecidedItem,
} from '@876/projects/contracts'
import { extractSections, findTemplate } from '@876/projects/guidance'
import { getError } from '../../http/errors.js'
import { createDecision } from '../delivery/index.js'
import { updateDecisionReferences } from '../delivery/delivery.decision-references.js'
import { retrieveDecision } from '../delivery/delivery.plan-service.js'
import {
  canReadProject,
  canWriteProject,
  listUndecidedStatements,
  type KnowledgeActor,
} from '../software/index.js'
import * as tenants from '../tenants/index.js'
import * as projects from '../projects/index.js'
import { parseFieldsMarkdown } from './docs.catalog.js'
import * as repository from './docs.undecided.repository.js'

export const UNDECIDED_MAX_LIMIT = 50
/** A Decision proposed from an item carries this prefix in its `sourceRef`. */
export const UNDECIDED_SOURCE_REF_PREFIX = 'docs-undecided:'

const RISK_ORDER: Record<KnowledgeRisk, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
}

function parseRisk(value: string): KnowledgeRisk {
  const parsed = knowledgeRiskSchema.safeParse(value)
  return parsed.success ? parsed.data : 'low'
}

export function undecidedItemId(pageId: string, question: string): string {
  return createHash('sha256')
    .update(`${pageId}\n${question}`)
    .digest('hex')
    .slice(0, 24)
}

export function undecidedSourceRef(id: string): string {
  return `${UNDECIDED_SOURCE_REF_PREFIX}${id}`
}

function questionLines(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.replace(/^\s*(?:[-*+]|\d+[.)])\s+/, '').trim())
    .filter(Boolean)
}

function reportQuestions(bodyMarkdown: string): string[] {
  const section = findTemplate('report-documentation')!.sections.find(
    (item) => item.key === 'questions'
  )!
  const text = extractSections(bodyMarkdown, [
    section.heading,
    ...section.synonyms,
  ]).find((item) => item.text)?.text
  return text ? questionLines(text) : []
}

type Ranked = {
  rank: number
  riskRank: number
  at: number
  item: UndecidedItem
}

/** Every open item of the Project, ordered, with the Decision already proposed from it. */
async function collect(tenantId: string, projectId: string) {
  const [pages, reports, statements] = await Promise.all([
    repository.listUnitPagesWithFields(tenantId, projectId),
    repository.listDocumentationReports(tenantId, projectId),
    listUndecidedStatements(tenantId, projectId),
  ])
  const pageRuns = await repository.listLastPublishingRuns(
    tenantId,
    projectId,
    pages.map((page) => page.id)
  )
  const pageByEntity = new Map<string, (typeof pages)[number]>()
  for (const page of pages) {
    if (!page.entityId) continue
    const current = pageByEntity.get(page.entityId)
    if (
      !current ||
      (current.unitKind !== 'business-rule' &&
        page.unitKind === 'business-rule')
    )
      pageByEntity.set(page.entityId, page)
  }
  const ranked: Ranked[] = []
  const seen = new Set<string>()
  const push = (entry: Ranked) => {
    if (seen.has(entry.item.id)) return
    seen.add(entry.item.id)
    ranked.push(entry)
  }
  // Statements are the canonical home for rules and open questions (D15).
  for (const stmt of statements) {
    const questionText = stmt.question?.trim() || ''
    const statementText = stmt.statement.trim()
    const question = questionText || statementText
    if (!question) continue
    const page = pageByEntity.get(stmt.entityId) ?? null
    const isUnknown = stmt.kind === 'unknown'
    const isUndefinedRule = !isUnknown && stmt.intent === 'undecided'
    const risk = parseRisk(stmt.risk)
    push({
      rank: isUndefinedRule ? 0 : 1,
      riskRank: RISK_ORDER[risk],
      at: Number(stmt.updatedAt),
      item: {
        id: page
          ? undecidedItemId(page.id, question)
          : undecidedItemId(stmt.id, question),
        source: isUndefinedRule ? 'undefined-rule' : 'open-question',
        question,
        behaviour: isUnknown
          ? null
          : stmt.observedText?.trim() || statementText,
        pageKey: page?.unitKey ?? null,
        pageTitle: page?.title ?? null,
        entityId: stmt.entityId,
        sourcePath: page?.sourceReferences[0] ?? null,
        proposedDecisionId: stmt.decisionId ?? null,
        runId: page ? (pageRuns.get(page.id) ?? null) : null,
        statementId: stmt.id,
        recommendedAnswer: stmt.recommendedAnswer ?? null,
        risk,
      },
    })
  }
  for (const page of pages) {
    const fields = parseFieldsMarkdown(page.sections[0]?.bodyMarkdown ?? null)
    const base = {
      pageKey: page.unitKey,
      pageTitle: page.title,
      entityId: page.entityId,
      sourcePath: page.sourceReferences[0] ?? null,
      proposedDecisionId: null,
      runId: pageRuns.get(page.id) ?? null,
    }
    const rule = typeof fields.rule === 'string' ? fields.rule.trim() : ''
    if (
      page.unitKind === 'business-rule' &&
      fields.status === 'undefined' &&
      rule
    ) {
      push({
        rank: 0,
        riskRank: RISK_ORDER.low,
        at: Number(page.updatedAt),
        item: {
          ...base,
          id: undecidedItemId(page.id, rule),
          source: 'undefined-rule',
          question: rule,
          behaviour: rule,
        },
      })
    }
    if (Array.isArray(fields.openQuestions)) {
      for (const raw of fields.openQuestions) {
        const question = typeof raw === 'string' ? raw.trim() : ''
        if (!question) continue
        push({
          rank: 1,
          riskRank: RISK_ORDER.low,
          at: Number(page.updatedAt),
          item: {
            ...base,
            id: undecidedItemId(page.id, question),
            source: 'open-question',
            question,
            behaviour: null,
          },
        })
      }
    }
  }
  for (const report of reports) {
    for (const question of reportQuestions(report.bodyMarkdown)) {
      push({
        rank: 2,
        riskRank: RISK_ORDER.low,
        at: Number(report.finalizedAt ?? 0n),
        item: {
          id: undecidedItemId(report.id, question),
          source: 'report-question',
          question,
          behaviour: null,
          pageKey: null,
          pageTitle: null,
          entityId: null,
          sourcePath: null,
          proposedDecisionId: null,
          runId: report.execution.runId ?? null,
        },
      })
    }
  }
  const decisions = await repository.listDecisionsFromItems(
    tenantId,
    projectId,
    ranked.map((entry) => undecidedSourceRef(entry.item.id))
  )
  // A rejected Decision does not settle the question; an accepted one does.
  const proposed = new Map<string, string>()
  const settled = new Set<string>()
  for (const decision of decisions) {
    if (!decision.sourceRef || decision.status === 'rejected') continue
    const id = decision.sourceRef.slice(UNDECIDED_SOURCE_REF_PREFIX.length)
    if (decision.status === 'accepted') settled.add(id)
    else if (!proposed.has(id)) proposed.set(id, decision.id)
  }
  return ranked
    .filter((entry) => !settled.has(entry.item.id))
    .sort(
      (a, b) => a.rank - b.rank || a.riskRank - b.riskRank || b.at - a.at
    )
    .map((entry) => ({
      ...entry.item,
      proposedDecisionId:
        proposed.get(entry.item.id) ?? entry.item.proposedDecisionId,
    }))
}

async function resolveProjectRef(
  organizationId: string,
  projectRef: string,
  actor?: KnowledgeActor,
  access: 'read' | 'write' = 'read'
) {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const project = await projects.resolveProject(tenant.id, projectRef)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  if (actor) {
    const scopeRow = {
      id: project.id,
      tenantId: project.tenantId ?? tenant.id,
      visibility: project.visibility ?? 'organization',
    }
    if (access === 'write') {
      if (
        (scopeRow.visibility === 'private' || actor.delegatedProjectId) &&
        actor.kind !== 'service'
      ) {
        const write = await canWriteProject(scopeRow, actor)
        if (!write.ok) return { data: null, error: write.error }
      }
    } else if (
      actor.kind !== 'service' &&
      (scopeRow.visibility === 'private' || actor.delegatedProjectId)
    ) {
      if (!(await canReadProject(scopeRow, actor)))
        return { data: null, error: getError('projects/project-not-found') }
    }
  }
  return { data: { tenantId: tenant.id, projectId: project.id }, error: null }
}

export async function undecided(
  organizationId: string,
  projectRef: string,
  query: { limit?: number; startingAfter?: string },
  actor?: KnowledgeActor
) {
  const scope = await resolveProjectRef(organizationId, projectRef, actor)
  if (scope.error) return { data: null, error: scope.error }
  const items = await collect(scope.data.tenantId, scope.data.projectId)
  const limit = Math.max(
    1,
    Math.min(query.limit ?? UNDECIDED_MAX_LIMIT, UNDECIDED_MAX_LIMIT)
  )
  const start = query.startingAfter
    ? items.findIndex((item) => item.id === query.startingAfter) + 1
    : 0
  const page = items.slice(start, start + limit)
  const hasMore = start + limit < items.length
  return {
    data: docsUndecidedSchema.parse({
      object: 'projects.docs-undecided',
      items: page,
      hasMore,
      nextCursor: hasMore ? (page.at(-1)?.id ?? null) : null,
    }),
    error: null,
  }
}

/** Title and context come from `guidance/agent-text.md` section 7. */
const PROPOSED_TITLE = 'Decide: {question}'
const PROPOSED_CONTEXT =
  'The code currently does this: {behaviour}. No person stated it. Source: {path}.'

function fill(template: string, values: Record<string, string>) {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? '')
}

export async function proposeDecision(
  organizationId: string,
  projectRef: string,
  itemId: string,
  caller: {
    agentCaller?: boolean
    actorUserId?: string | null
    actor?: KnowledgeActor
  }
) {
  const scope = await resolveProjectRef(
    organizationId,
    projectRef,
    caller.actor,
    'write'
  )
  if (scope.error) return { data: null, error: scope.error }
  const item = (await collect(scope.data.tenantId, scope.data.projectId)).find(
    (entry) => entry.id === itemId
  )
  if (!item) return { data: null, error: getError('projects/invalid-request') }
  if (item.proposedDecisionId) {
    const existing = await retrieveDecision(
      organizationId,
      item.proposedDecisionId
    )
    return existing.error
      ? { data: null, error: existing.error }
      : { data: existing.data, error: null, created: false }
  }
  if (!item.runId)
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description: 'No Run to attach a decision to.',
      }),
    }
  const created = await createDecision(
    organizationId,
    item.runId,
    {
      title: fill(PROPOSED_TITLE, { question: item.question }),
      kind: 'decision',
      bodyMarkdown: `${fill(PROPOSED_CONTEXT, {
        behaviour: item.behaviour ?? item.question,
        path: item.sourcePath ?? item.pageKey ?? '',
      })}\n\n${item.question}`,
      status: 'proposed',
      sourceRef: undecidedSourceRef(item.id),
    },
    caller
  )
  if (created.error) return { data: null, error: created.error }
  if (item.entityId) {
    const referenced = await updateDecisionReferences(
      organizationId,
      created.data.id,
      {
        add: [
          {
            targetType: 'software-entity',
            targetId: item.entityId,
            relation: 'governs',
          },
        ],
      },
      { userId: caller.actorUserId ?? null, executionId: null }
    )
    if (referenced.error) return { data: null, error: referenced.error }
  }
  return { data: created.data, error: null, created: true }
}
