import {
  DOCS_STATE_RULES,
  docsContainerOf,
  docsProjectProfileSchema,
  docsUnitKey,
  resolveDocsRequirements,
  type DocsDepth,
  type DocsProjectProfile,
  type DocsRequirement,
  type DocsRequirementTier,
  type DocsUnitKind,
} from '@876/projects/contracts'
import { prisma } from '../../db/index.js'
import { parseFieldsMarkdown } from './docs.catalog.js'
import {
  anchoredPathSet,
  evaluateRequirements,
  type RequirementPage,
} from './docs.requirements.js'
import * as requirementsRepository from './docs.requirements.repository.js'

const DOCS_COVERAGE_ENTITY_LIMIT = 500

export type DocsGapState = 'missing' | 'stub' | 'stale' | 'incomplete' | 'ok'

export interface DocsGap {
  entityId: string
  entityKey: string
  entityName: string
  kind: DocsUnitKind
  unitKey: string | null
  suggestedUnitKey: string
  state: DocsGapState
  reason: string
  missingFields: string[]
  paths: string[]
  rule: string
}

export interface DocsGapsResult {
  depth: DocsDepth
  totals: Record<DocsGapState, number>
  unbound: Array<{ entityId: string; entityKey: string }>
  gaps: DocsGap[]
  hasMore: boolean
  nextCursor: string | null
}

const GAP_STATE_RANK: Record<Exclude<DocsGapState, 'ok'>, number> = {
  stale: 0,
  missing: 1,
  stub: 2,
  incomplete: 3,
}

interface EntityRow {
  id: string
  key: string
  name?: string | null
  kind: string
  parentEntityId: string | null
}

function buildGapReason(
  state: Exclude<DocsGapState, 'ok'>,
  kind: DocsUnitKind,
  requires: string,
  missingFields: readonly string[]
): string {
  switch (state) {
    case 'missing':
      return requires.trim() || `No ${kind} documentation page covers this entity.`
    case 'stub':
      return 'Page exists only as a stub and has not been written yet.'
    case 'stale':
      return 'Source files changed since this page was last written.'
    case 'incomplete':
      return missingFields.length > 0
        ? `Missing required fields: ${missingFields.join(', ')}.`
        : 'Page is missing required documentation content.'
  }
}

function collectTargetEntities(
  allEntities: readonly EntityRow[],
  entityId?: string
): EntityRow[] {
  if (!entityId) {
    return allEntities.slice(0, DOCS_COVERAGE_ENTITY_LIMIT)
  }
  const root = allEntities.find(
    (entity) => entity.id === entityId || entity.key === entityId
  )
  if (!root) return []
  const childrenByParent = new Map<string, EntityRow[]>()
  for (const entity of allEntities) {
    if (!entity.parentEntityId) continue
    const list = childrenByParent.get(entity.parentEntityId) ?? []
    list.push(entity)
    childrenByParent.set(entity.parentEntityId, list)
  }
  const collected: EntityRow[] = []
  const seen = new Set<string>()
  const queue: EntityRow[] = [root]
  while (queue.length > 0 && collected.length < DOCS_COVERAGE_ENTITY_LIMIT) {
    const current = queue.shift()!
    if (seen.has(current.id)) continue
    seen.add(current.id)
    collected.push(current)
    const children = childrenByParent.get(current.id) ?? []
    for (const child of children) {
      if (!seen.has(child.id)) queue.push(child)
    }
  }
  return collected
}

function stateRequirementForEntity(
  entity: EntityRow,
  boundPaths: readonly string[],
  depth: DocsDepth,
  profile: DocsProjectProfile | null
): DocsRequirement | null {
  let kind: DocsUnitKind | null = null
  let rule = ''
  let tier: DocsRequirementTier = 'behaviour'
  let label = ''
  let requires = ''

  if (
    entity.kind === 'application' ||
    entity.kind === 'service' ||
    entity.kind === 'package'
  ) {
    kind = 'overview'
    rule = DOCS_STATE_RULES.containerOverview.id
    tier = DOCS_STATE_RULES.containerOverview.tier
    label = DOCS_STATE_RULES.containerOverview.label
    requires = DOCS_STATE_RULES.containerOverview.requires
  } else if (entity.kind === 'feature') {
    kind = 'feature'
    rule = DOCS_STATE_RULES.featureIssue.id
    tier = DOCS_STATE_RULES.featureIssue.tier
    label = DOCS_STATE_RULES.featureIssue.label
    requires = DOCS_STATE_RULES.featureIssue.requires
  } else if (entity.kind === 'workflow') {
    kind = 'workflow'
    rule = 'workflow'
    tier = 'behaviour'
    label = 'Workflow'
    requires = 'Publish or update the workflow page.'
  } else if (entity.kind === 'business-rule') {
    kind = 'business-rule'
    rule = 'business-rule'
    tier = 'behaviour'
    label = 'Business rule'
    requires = 'Publish or update the business-rule page.'
  } else if (entity.kind === 'ui-surface' && depth === 'extensive') {
    kind = 'ui-surface'
    rule = 'ui-surface'
    tier = 'behaviour'
    label = 'UI surface'
    requires = 'Publish or update the UI surface page.'
  }

  if (!kind) return null
  const container = docsContainerOf(boundPaths[0] ?? '.', profile)?.path ?? '.'
  const suggestedUnitKey = docsUnitKey(kind, container, entity.key)
  return {
    id: `${rule}:${suggestedUnitKey}`,
    rule,
    tier,
    kind,
    label,
    requires,
    paths: boundPaths.slice(0, 20),
    container,
    suggestedUnitKey,
    entityKey: entity.key,
  }
}

function findMatchingPage(
  req: DocsRequirement,
  pages: readonly RequirementPage[]
): RequirementPage | null {
  const matches = pages.filter(
    (page) =>
      page.unitKey === req.suggestedUnitKey ||
      (page.unitKind === req.kind &&
        req.paths.some((p) => page.anchoredPaths.has(p)))
  )
  if (matches.length === 0) return null
  return (
    matches.find(
      (page) => page.unitStatus !== 'stub' && page.unitStatus !== 'stale'
    ) ?? matches[0]!
  )
}

export function deriveEntityDocDepth(
  gapsOfEntity: readonly Pick<DocsGap, 'kind' | 'state'>[],
  hasOverviewContent = false
): 'stub' | 'outline' | 'documented' {
  const open = gapsOfEntity.filter((gap) => gap.state !== 'ok')
  if (open.length === 0) return 'documented'
  const overview = gapsOfEntity.find((gap) => gap.kind === 'overview')
  if (overview) {
    return overview.state === 'ok' || overview.state === 'incomplete'
      ? 'outline'
      : 'stub'
  }
  return hasOverviewContent ? 'outline' : 'stub'
}

export async function computeDocsGaps(input: {
  tenantId: string
  projectId: string
  entityId?: string
  depth: DocsDepth
  limit: number
  startingAfter?: string
}): Promise<DocsGapsResult> {
  const totals: Record<DocsGapState, number> = {
    missing: 0,
    stub: 0,
    stale: 0,
    incomplete: 0,
    ok: 0,
  }
  if (!prisma.softwareEntity?.findMany) {
    return {
      depth: input.depth,
      totals,
      unbound: [],
      gaps: [],
      hasMore: false,
      nextCursor: null,
    }
  }
  const [allEntities, pages, config] = await Promise.all([
    prisma.softwareEntity.findMany({
      where: {
        tenantId: input.tenantId,
        projectId: input.projectId,
        archivedAt: null,
      },
      select: {
        id: true,
        key: true,
        name: true,
        kind: true,
        parentEntityId: true,
      },
      orderBy: [{ key: 'asc' }, { id: 'asc' }],
      take: DOCS_COVERAGE_ENTITY_LIMIT,
    }),
    prisma.docsPage.findMany({
      where: {
        tenantId: input.tenantId,
        projectId: input.projectId,
        lifecycle: { not: 'archived' },
        archivedAt: null,
      },
      select: {
        id: true,
        entityId: true,
        key: true,
        unitKey: true,
        unitKind: true,
        unitStatus: true,
        sourceAnchors: true,
        sections: {
          where: { key: 'fields' },
          select: { bodyMarkdown: true },
        },
      },
    }),
    prisma.docsProjectConfig.findFirst({
      where: { tenantId: input.tenantId, projectId: input.projectId },
      select: { profile: true },
    }),
  ])

  const targetEntities = collectTargetEntities(allEntities, input.entityId)
  if (targetEntities.length === 0) {
    return {
      depth: input.depth,
      totals,
      unbound: [],
      gaps: [],
      hasMore: false,
      nextCursor: null,
    }
  }

  const parsedProfile = config?.profile
    ? docsProjectProfileSchema.safeParse(config.profile)
    : null
  const profile = parsedProfile?.success ? parsedProfile.data : null

  const pathsByEntity = await requirementsRepository.pathsForEntities(
    input.tenantId,
    input.projectId,
    targetEntities.map((entity) => entity.id)
  )

  const unbound: Array<{ entityId: string; entityKey: string }> = []
  const allGaps: DocsGap[] = []

  for (const entity of targetEntities) {
    const boundPaths = pathsByEntity.get(entity.id) ?? []
    if (boundPaths.length === 0) {
      unbound.push({ entityId: entity.id, entityKey: entity.key })
      continue
    }

    const requirements = resolveDocsRequirements({
      paths: boundPaths,
      depth: input.depth,
      profile,
    })

    const stateReq = stateRequirementForEntity(
      entity,
      boundPaths,
      input.depth,
      profile
    )
    if (
      stateReq &&
      !requirements.some((existing) => existing.kind === stateReq.kind)
    ) {
      requirements.push(stateReq)
    }

    const kindCounts = new Map<string, number>()
    for (const req of requirements) {
      kindCounts.set(req.kind, (kindCounts.get(req.kind) ?? 0) + 1)
    }

    const reqPages: RequirementPage[] = pages
      .filter((page) => page.entityId === null || page.entityId === entity.id)
      .map((page) => {
        const anchors = anchoredPathSet(page.sourceAnchors)
        if (
          page.entityId === entity.id &&
          anchors.size === 0 &&
          page.unitKind &&
          kindCounts.get(page.unitKind) === 1
        ) {
          for (const boundPath of boundPaths) anchors.add(boundPath)
        }
        const rawFields =
          'fields' in page && page.fields && typeof page.fields === 'object'
            ? (page.fields as Record<string, unknown>)
            : parseFieldsMarkdown(
                (page as { sections?: { bodyMarkdown: string | null }[] })
                  .sections?.[0]?.bodyMarkdown ?? null
              )
        return {
          unitKey: page.unitKey ?? page.key ?? null,
          unitKind: page.unitKind,
          unitStatus: page.unitStatus,
          anchoredPaths: anchors,
          fields: rawFields,
        }
      })

    const evaluated = evaluateRequirements(
      requirements,
      reqPages,
      () => true,
      input.depth
    )

    for (const evalReq of evaluated) {
      const matchingPage = findMatchingPage(evalReq, reqPages)
      let state: DocsGapState
      let missingFields: string[] = []

      if (evalReq.status === 'satisfied') {
        state = 'ok'
      } else if (evalReq.state === 'incomplete') {
        state = 'incomplete'
        missingFields = evalReq.missingFields ?? []
      } else if (matchingPage) {
        if (matchingPage.unitStatus === 'stale') {
          state = 'stale'
        } else if (matchingPage.unitStatus === 'stub') {
          state = 'stub'
        } else {
          state = 'incomplete'
          missingFields = evalReq.missingFields ?? []
        }
      } else {
        state = 'missing'
      }

      totals[state] += 1
      if (state !== 'ok') {
        allGaps.push({
          entityId: entity.id,
          entityKey: entity.key,
          entityName: entity.name?.trim() || entity.key,
          kind: evalReq.kind,
          unitKey: matchingPage?.unitKey ?? null,
          suggestedUnitKey: evalReq.suggestedUnitKey,
          state,
          reason: buildGapReason(
            state,
            evalReq.kind,
            evalReq.requires,
            missingFields
          ),
          missingFields,
          paths: evalReq.paths.slice(0, 20),
          rule: evalReq.rule,
        })
      }
    }
  }

  allGaps.sort((a, b) => {
    const stateDiff =
      GAP_STATE_RANK[a.state as Exclude<DocsGapState, 'ok'>] -
      GAP_STATE_RANK[b.state as Exclude<DocsGapState, 'ok'>]
    if (stateDiff !== 0) return stateDiff
    const entityDiff = a.entityKey.localeCompare(b.entityKey)
    if (entityDiff !== 0) return entityDiff
    const unitA = a.unitKey ?? a.suggestedUnitKey
    const unitB = b.unitKey ?? b.suggestedUnitKey
    const unitDiff = unitA.localeCompare(unitB)
    if (unitDiff !== 0) return unitDiff
    return a.entityId.localeCompare(b.entityId)
  })

  let startIndex = 0
  if (input.startingAfter) {
    const idx = allGaps.findIndex(
      (gap) => `${gap.entityId}:${gap.suggestedUnitKey}` === input.startingAfter
    )
    if (idx >= 0) startIndex = idx + 1
  }

  const limit = Math.max(1, Math.min(input.limit, 50))
  const pagedGaps = allGaps.slice(startIndex, startIndex + limit)
  const hasMore = startIndex + limit < allGaps.length
  const lastGap = pagedGaps[pagedGaps.length - 1]
  const nextCursor =
    hasMore && lastGap
      ? `${lastGap.entityId}:${lastGap.suggestedUnitKey}`
      : null

  return {
    depth: input.depth,
    totals,
    unbound,
    gaps: pagedGaps,
    hasMore,
    nextCursor,
  }
}
