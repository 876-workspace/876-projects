import type { parsePlanningFolder } from '@876/projects/planning-folder'
import {
  listPlanAssociationsForTarget,
  resolvePlanById,
} from '../plans/index.js'
import { effectivePlanStatus } from '../plans/plan-status.js'
import * as planPhasesService from '../plans/plan-phases.service.js'
import * as planService from './delivery.plan-service.js'
import * as repository from './delivery.repository.js'

type ParsedFolder = ReturnType<typeof parsePlanningFolder>
type ParsedPlanBrief = ParsedFolder['briefs'][number]

/** A Plan an import may continue or supersede. */
export function isOpenPlanStatus(status: string | null): boolean {
  const effective = effectivePlanStatus(status)
  return effective === 'draft' || effective === 'active'
}

/** The title an import gives the phase of a top-level Brief. */
export function planPhaseTitle(
  plan: ParsedFolder['plan'],
  brief: ParsedPlanBrief
): string {
  return (
    plan?.phaseNames?.[brief.number] ||
    brief.title
      .replace(/^(?:Phase\s+\d+[:\s—–-]*|\d+[\s—–-]+)\s*/i, '')
      .trim() ||
    brief.title
  )
}

const itemKey = (kind: string, number: string | number, title: string) =>
  `${kind}:${String(number).toLowerCase()}:${title.trim().replace(/\s+/g, ' ').toLowerCase()}`

function folderItems(parsed: ParsedFolder): Set<string> {
  return new Set([
    ...parsed.decisions.map((d) =>
      itemKey('decision', d.sourceNumber ?? d.number, d.title)
    ),
    ...parsed.briefs
      .filter((b) => b.letter === null && !b.isSharedRules)
      .map((b) => itemKey('phase', b.number, planPhaseTitle(parsed.plan, b))),
    ...parsed.briefs
      .filter((b) => !b.isSharedRules)
      .map((b) => itemKey('brief', `${b.number}${b.letter ?? ''}`, b.title)),
  ])
}

async function storedItems(
  organizationId: string,
  tenantId: string,
  projectId: string,
  planId: string
): Promise<Set<string>> {
  const [decisions, phases] = await Promise.all([
    repository.listDecisionsByScope(tenantId, { planId }),
    planPhasesService.listPhases(organizationId, projectId, planId),
  ])
  const items = new Set<string>()
  for (const decision of decisions) {
    // The file number, not the number the Project assigned.
    const fileNumber = /\/D0*(\d+)$/.exec(decision.sourceRef ?? '')?.[1]
    items.add(
      itemKey(
        'decision',
        fileNumber ?? decision.number ?? '',
        decision.title ?? ''
      )
    )
  }
  if (phases.error) return items
  for (const phase of phases.data)
    items.add(itemKey('phase', phase.number, phase.title))
  const briefs = await planService.listBriefsForImport(
    organizationId,
    null,
    phases.data.map((phase) => phase.id)
  )
  for (const brief of briefs.data ?? []) {
    const number = /^0*(\d+[a-z]?)/i.exec(brief.key)?.[1]
    if (number) items.add(itemKey('brief', number, brief.title))
  }
  return items
}

/**
 * Another open imported Plan of the Issue whose Decision, phase and Brief files
 * mostly match the folder's by number and title: the sign of a renamed folder.
 */
export async function findMatchingPlan(params: {
  organizationId: string
  tenantId: string
  projectId: string
  issueId: string
  parsed: ParsedFolder
}): Promise<string | null> {
  const { organizationId, tenantId, projectId, issueId, parsed } = params
  const wanted = folderItems(parsed)
  if (wanted.size === 0) return null
  const links = await listPlanAssociationsForTarget(
    tenantId,
    projectId,
    { targetType: 'issue', targetId: issueId },
    50
  )
  const planIds = links.flatMap((link) => (link.planId ? [link.planId] : []))
  for (const planId of new Set(planIds)) {
    const plan = await resolvePlanById(tenantId, planId)
    if (!plan || !isOpenPlanStatus(plan.status)) continue
    if (!plan.sourceRef?.startsWith('plan:')) continue
    const stored = await storedItems(
      organizationId,
      tenantId,
      projectId,
      planId
    )
    const matched = [...wanted].filter((item) => stored.has(item)).length
    const smaller = Math.min(wanted.size, stored.size)
    if (matched >= Math.min(2, smaller) && matched * 2 > smaller) return planId
  }
  return null
}
