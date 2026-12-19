import { createHash } from 'node:crypto'
import { z } from 'zod'
import { fingerprintJsonContract } from '@876/projects/fingerprints'
import {
  DOCS_DEPTHS,
  docsProjectProfileSchema,
  docsUnitSourceSchema,
  docsWriteUnitsResultSchema,
  DOCS_TEMPLATES,
  missingDocsFields,
  type DocsDepth,
  type DocsProjectProfile,
  type DocsSourceEvidence,
  type DocsWriteUnitsInput,
  type DocsCheckUnitsInput,
  type DocsApplyPatchInput,
  type DocsUnitFinding,
  type ProjectSourceObservation,
} from '@876/projects/contracts'
import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import { getError } from '../../http/errors.js'
import { publishBatch } from './docs.unit-publication.repository.js'
import { advanceUnitEntityDocDepth } from './docs.unit-doc-depth.js'
import { resolveUnitEntity, unitContainerPath } from './docs.unit-entity.js'
import { lockDocsHierarchy } from './docs.hierarchy.repository.js'
import { resolveForProject } from '../preferences/index.js'
import {
  listEntityStatements,
  renderBusinessRuleFieldsFromStatements,
  stripBusinessRuleStatementFields,
  syncBusinessRulePageStatements,
} from '../software/index.js'
import { parseFieldsMarkdown } from './docs.catalog.js'
import {
  DOCS_INVALID_MARKDOC_CODE,
  DOCS_UNIT_ESCALATION_LINE,
  formatMarkdocRefusalMessage,
  lintDocsUnit,
  validateDocsUnitMarkdoc,
} from './docs.content-contracts.js'

function parseDocsDepth(value: unknown): DocsDepth {
  return typeof value === 'string' &&
    (DOCS_DEPTHS as readonly string[]).includes(value)
    ? (value as DocsDepth)
    : 'standard'
}

/** Activity on the Execution that counts a unit's refused writes (D09). */
const REFUSED_EVENT = 'docs.unit-refused'
const ESCALATED_EVENT = 'docs.unit-escalated'

/**
 * Records a refused unit on the writing Execution and returns the escalation
 * line from the second refusal of the same unit in that Execution on (D09).
 * Without a known Execution nothing is counted.
 */
async function recordRefusal(
  tx: Prisma.TransactionClient,
  tenantId: string,
  projectId: string,
  executionId: string | undefined,
  unitKey: string,
  findings: DocsUnitFinding[],
  extraRuleIds: string[] = []
): Promise<string | undefined> {
  if (!executionId) return undefined
  const execution = await tx.execution.findFirst({
    where: { id: executionId, tenantId },
    select: { id: true },
  })
  if (!execution) return undefined
  const where = {
    tenantId,
    entityType: 'execution',
    entityId: execution.id,
    eventType: REFUSED_EVENT,
    metadata: { path: ['unitKey'], equals: unitKey },
  }
  const earlier = await tx.activityEvent.count({ where })
  const event = (eventType: string, metadata: Prisma.InputJsonObject) =>
    tx.activityEvent.create({
      data: {
        id: generateId('activityEvent'),
        tenantId,
        actorType: 'agent',
        actorId: execution.id,
        entityType: 'execution',
        entityId: execution.id,
        eventType,
        metadata,
        createdAt: BigInt(Math.floor(Date.now() / 1000)),
      },
    })
  await event(REFUSED_EVENT, {
    projectId,
    unitKey,
    ruleIds: [
      ...new Set([
        ...extraRuleIds,
        ...findings.filter((f) => f.severity === 'error').map((f) => f.ruleId),
      ]),
    ],
  })
  if (earlier < 1) return undefined
  await event(ESCALATED_EVENT, {
    projectId,
    unitKey,
    refusals: earlier + 1,
  })
  return DOCS_UNIT_ESCALATION_LINE
}

const key = (value: string) =>
  `unit-${createHash('sha256').update(value).digest('hex').slice(0, 32)}`

/**
 * Builds a `ProjectSourceObservation` row payload for the `docs-units` source
 * so `software.sources` (`projectCapabilities`, `listProjectSources`) can parse
 * it with `projectSourceObservationSchema` without failing on fresh projects.
 */
export function docsUnitsSourceObservation(
  source: DocsSourceEvidence
): ProjectSourceObservation {
  return {
    key: source.key,
    kind: 'workspace',
    rootPath: source.rootPath,
    worktree: source.worktree ?? null,
    vcs: source.vcs
      ? {
          provider: source.vcs.provider,
          remoteUrl: null,
          branch: source.vcs.branch,
          revision: source.vcs.revision,
        }
      : null,
    packageIdentity: null,
    manifests: [],
    trust: source.trust,
    observedAt: source.observedAt,
  }
}
export async function checkState(
  tenantId: string,
  projectId: string,
  input: DocsCheckUnitsInput
) {
  return prisma.$transaction(async (tx) => {
    if (input.profile) {
      await tx.docsProjectConfig.upsert({
        where: { tenantId_projectId: { tenantId, projectId } },
        create: {
          id: generateId('docsProjectConfig'),
          tenantId,
          projectId,
          profile: input.profile,
          updatedAt: BigInt(Math.floor(Date.now() / 1000)),
        },
        update: {},
      })
      // Conditional update preserves the first profile even across concurrent checks.
      await tx.docsProjectConfig.updateMany({
        where: { tenantId, projectId, profile: { equals: Prisma.DbNull } },
        data: { profile: input.profile },
      })
    }
    const config = await tx.docsProjectConfig.findFirst({
      where: { tenantId, projectId },
    })
    const rawPages = await tx.docsPage.findMany({
      where: {
        tenantId,
        projectId,
        unitKey: { not: null },
        archivedAt: null,
      },
      select: {
        id: true,
        publishedRevisionId: true,
        unitKey: true,
        unitKind: true,
        title: true,
        unitStatus: true,
        sourceAnchors: true,
        entityId: true,
        sections: {
          where: { key: 'fields' },
          select: { bodyMarkdown: true },
        },
        revisions: {
          where: { state: 'draft', awaitingApproval: true },
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: {
            id: true,
            sections: {
              where: { key: 'fields' },
              select: { bodyMarkdown: true },
            },
          },
        },
      },
    })
    const ruleEntityIds = [
      ...new Set(
        rawPages.flatMap((page) =>
          page.unitKind === 'business-rule' && page.entityId
            ? [page.entityId]
            : []
        )
      ),
    ]
    const ruleStatements =
      ruleEntityIds.length > 0
        ? await listEntityStatements(tenantId, projectId, ruleEntityIds, 200)
        : []
    const statementsByEntity = new Map<string, typeof ruleStatements>()
    for (const stmt of ruleStatements) {
      const list = statementsByEntity.get(stmt.entityId) ?? []
      list.push(stmt)
      statementsByEntity.set(stmt.entityId, list)
    }
    const pages = rawPages.map(({ sections, revisions, ...page }) => {
      const baseFields = parseFieldsMarkdown(
        revisions?.[0]?.sections?.[0]?.bodyMarkdown ??
          sections?.[0]?.bodyMarkdown ??
          null
      )
      const entityStatements =
        page.unitKind === 'business-rule' && page.entityId
          ? (statementsByEntity.get(page.entityId) ?? [])
          : []
      return {
        ...page,
        pendingRevisionId: revisions[0]?.id ?? null,
        fields:
          entityStatements.length > 0
            ? renderBusinessRuleFieldsFromStatements(
                baseFields,
                entityStatements,
                page.unitKey
              )
            : baseFields,
      }
    })
    return {
      profile: config?.profile
        ? (docsProjectProfileSchema.parse(config.profile) as DocsProjectProfile)
        : null,
      repoWrites: config?.repoWrites ?? false,
      pages,
    }
  })
}

export async function writeBatch(
  organizationId: string,
  tenantId: string,
  projectId: string,
  input: DocsWriteUnitsInput,
  options: { draftOnly?: boolean } = {}
) {
  const draftOnly = options.draftOnly === true
  const preferences = await resolveForProject(organizationId, projectId, [
    'docs.approval',
    'docs.depth',
  ])
  const approvalEnabled =
    (preferences ?? []).find((preference) => preference.key === 'docs.approval')
      ?.value === 'on'
  const depth = parseDocsDepth(
    (preferences ?? []).find((preference) => preference.key === 'docs.depth')
      ?.value
  )
  const fingerprint = fingerprintJsonContract(
    'docs-unit-batch',
    input
  ).fingerprint
  const now = Math.floor(Date.now() / 1000)
  const source = {
    key: 'docs-units',
    rootPath: null,
    vcs: null,
    worktree: null,
    trust: 'client-observed' as const,
    observedAt: now,
  }
  const sourceObservation = docsUnitsSourceObservation(source)
  const accepted: DocsWriteUnitsInput['units'] = []
  const findingsByUnit = new Map<string, DocsUnitFinding[]>()
  const errors: Array<{
    unitKey: string
    code: string
    message: string
    httpStatus: number
    findings?: DocsUnitFinding[]
    escalation?: string
  }> = []
  const result = await publishBatch(
    organizationId,
    tenantId,
    projectId,
    { batchId: input.batchId, source, patches: [] },
    fingerprint,
    {
      approvalEnabled,
      draftOnly,
      executionId: input.executionId ?? null,
      prepare: async (tx) => {
        await lockDocsHierarchy(tx, tenantId, projectId)
        const src = await tx.projectSource.upsert({
          where: {
            tenantId_projectId_key: { tenantId, projectId, key: source.key },
          },
          create: {
            id: generateId('projectSource'),
            tenantId,
            projectId,
            key: source.key,
            kind: 'workspace',
            observation: sourceObservation,
            lastObservedAt: BigInt(now),
          },
          update: {
            observation: sourceObservation,
            lastObservedAt: BigInt(now),
          },
        })
        const config = await tx.docsProjectConfig.findFirst({
          where: { tenantId, projectId },
        })
        const profile = config?.profile
          ? docsProjectProfileSchema.parse(config.profile)
          : null
        const patches: DocsApplyPatchInput[] = []
        const resourceEntities = new Map<string, string>()
        // Resolve resources first so methods can refer to resources in this batch.
        const orderedUnits = [...input.units].sort(
          (a, b) =>
            Number(b.kind === 'sdk-resource') -
            Number(a.kind === 'sdk-resource')
        )
        for (const unit of orderedUnits) {
          // D03/D09: refuse invalid Markdoc with `docs/invalid-markdoc` and
          // teaching errors; a unit with any error is not stored while valid
          // sibling units in the batch still are.
          const markdocErrors = validateDocsUnitMarkdoc(unit)
          const findings = lintDocsUnit(unit, DOCS_TEMPLATES[unit.kind], depth)
          if (markdocErrors.length > 0) {
            const escalation = await recordRefusal(
              tx,
              tenantId,
              projectId,
              input.executionId,
              unit.unitKey,
              findings,
              [DOCS_INVALID_MARKDOC_CODE]
            )
            errors.push({
              unitKey: unit.unitKey,
              code: DOCS_INVALID_MARKDOC_CODE,
              message: formatMarkdocRefusalMessage(markdocErrors),
              httpStatus: 422,
              ...(findings.length > 0 ? { findings } : {}),
              ...(escalation ? { escalation } : {}),
            })
            continue
          }
          if (findings.some((finding) => finding.severity === 'error')) {
            const refused = getError('projects/invalid-request', {
              message:
                'The page failed the documentation checks and was not stored.',
            })
            const escalation = await recordRefusal(
              tx,
              tenantId,
              projectId,
              input.executionId,
              unit.unitKey,
              findings
            )
            errors.push({
              unitKey: unit.unitKey,
              code: refused.code,
              message: refused.message,
              httpStatus: refused.httpStatus,
              findings,
              ...(escalation ? { escalation } : {}),
            })
            continue
          }
          findingsByUnit.set(unit.unitKey, findings)
          const identity = unit.unitKey.slice(unit.kind.length + 1)
          const container = unitContainerPath(identity, profile)
          const containerKey = `module:${container}/index`
          const page = await tx.docsPage.findFirst({
            where: { tenantId, projectId, unitKey: unit.unitKey },
            include: { sections: true },
          })
          // Policy (F08): never silently write into or unarchive an archived page.
          if (page && page.archivedAt != null) {
            const refused = getError('projects/invalid-request', {
              message:
                'This documentation page is archived. Restore or delete it before writing to this unit key.',
            })
            errors.push({
              unitKey: unit.unitKey,
              code: refused.code,
              message: refused.message,
              httpStatus: refused.httpStatus,
            })
            continue
          }
          const dot = identity.lastIndexOf('.')
          const entity = page?.entityId
            ? { id: page.entityId }
            : await resolveUnitEntity(tx, {
                tenantId,
                projectId,
                now,
                entityKey: key(unit.unitKey),
                unit,
                profile,
                resourceEntityId:
                  dot < 0
                    ? undefined
                    : resourceEntities.get(identity.slice(0, dot)),
              })
          if (!entity) {
            const error = getError('projects/docs-unit-owner-not-found')
            errors.push({
              unitKey: unit.unitKey,
              code: error.code,
              message: error.message,
              httpStatus: error.httpStatus,
            })
            continue
          }
          if (page && !page.entityId)
            await tx.docsPage.update({
              where: { id: page.id },
              data: { entityId: entity.id },
            })
          accepted.push(unit)
          if (unit.kind === 'sdk-resource')
            resourceEntities.set(identity, entity.id)
          let parent = await tx.docsPage.findFirst({
            where: { tenantId, projectId, unitKey: containerKey },
          })
          if (!parent && unit.unitKey !== containerKey)
            parent = await tx.docsPage.create({
              data: {
                id: generateId('docsPage'),
                tenantId,
                projectId,
                key: key(containerKey),
                title: container,
                summary: `Documentation for ${container}`.slice(0, 160),
                mode: 'explanation',
                audience: 'developer',
                unitKind: 'module',
                unitKey: containerKey,
                unitStatus: 'stub',
                createdAt: BigInt(now),
                updatedAt: BigInt(now),
              },
            })
          const sources = unit.sources.map(({ path, symbol, hash }) => ({
            sourceId: src.id,
            path,
            ...(symbol ? { symbol } : {}),
            ...(hash ? { revision: hash } : {}),
          }))
          const storedFields =
            unit.kind === 'business-rule'
              ? stripBusinessRuleStatementFields(unit.fields)
              : unit.fields
          const sections = [
            {
              heading: 'Structured fields',
              markdown:
                '```json\n' + JSON.stringify(storedFields, null, 2) + '\n```',
            },
            ...unit.sections,
          ].map((section, order) => {
            const sectionKey = order === 0 ? 'fields' : `section-${order}`
            return {
              key: sectionKey,
              title: section.heading,
              order,
              owner: 'authored' as const,
              bodyMarkdown: section.markdown,
              contentFormat: 'markdown' as const,
              expectedVersion:
                page?.sections.find((s) => s.key === sectionKey)?.version ??
                null,
              provenance: {
                origin:
                  unit.confidence === 'observed'
                    ? ('code-derived' as const)
                    : ('agent-inferred' as const),
                trust: 'client-observed' as const,
                sources,
                verifiedAt: now,
                scope: 'area' as const,
                reviewState: 'unreviewed' as const,
              },
            }
          })
          patches.push({
            operation: 'patch',
            ...(page
              ? {
                  pageRef: page.id,
                  expectedStructureVersion: page.structureVersion,
                }
              : {
                  createPage: {
                    key: key(unit.unitKey),
                    title: unit.title,
                    summary: unit.summary,
                    entityId: entity.id,
                    mode: DOCS_TEMPLATES[unit.kind].mode,
                    audience: 'developer',
                    visibility: 'internal',
                    parentPageId:
                      parent && parent.archivedAt == null
                        ? parent.id
                        : undefined,
                  },
                }),
            sections,
            runId: null,
            ...(input.executionId ? { executionId: input.executionId } : {}),
            draftedBy: { kind: 'execution', id: input.executionId ?? null },
          })
        }
        return {
          batchId: input.batchId,
          sourceId: src.id,
          source,
          patches,
        }
      },
      finalize: async (tx, drafts) => {
        const published = []
        for (const unit of accepted) {
          const target = await tx.docsPage.findFirstOrThrow({
            where: {
              tenantId,
              projectId,
              OR: [{ unitKey: unit.unitKey }, { key: key(unit.unitKey) }],
            },
          })
          const page = await tx.docsPage.update({
            where: { id: target.id },
            data: {
              title: unit.title,
              summary: unit.summary,
              unitKind: unit.kind,
              unitKey: unit.unitKey,
              unitStatus: 'draft',
              sourceAnchors: unit.sources,
            },
          })
          await advanceUnitEntityDocDepth(tx, {
            tenantId,
            projectId,
            page: {
              id: page.id,
              entityId: page.entityId ?? target.entityId ?? null,
              publishedRevisionId:
                page.publishedRevisionId ?? target.publishedRevisionId ?? null,
              unitStatus: page.unitStatus ?? target.unitStatus ?? null,
            },
          })
          const owningEntityId = page.entityId ?? target.entityId ?? null
          if (unit.kind === 'business-rule' && owningEntityId) {
            await syncBusinessRulePageStatements(tx, {
              tenantId,
              projectId,
              entityId: owningEntityId,
              unitKey: unit.unitKey,
              title: unit.title,
              fields: unit.fields,
              executionId: input.executionId,
              at: BigInt(now),
            })
          }
          const draft = drafts.find((entry) => entry.pageId === page.id)
          if (!draft)
            throw new Error(
              'Unit publication has no staged revision for its page.'
            )
          published.push({
            unitKey: unit.unitKey,
            pageId: page.id,
            revisionId: draft.revisionId,
            status: approvalEnabled
              ? 'awaiting-approval'
              : draftOnly
                ? 'draft'
                : 'published',
            missingFields: missingDocsFields(unit.kind, unit.fields, depth),
            findings: findingsByUnit.get(unit.unitKey) ?? [],
          })
        }
        return {
          published,
          errors,
          replayed: false,
          approvalEnabled,
          depth,
        }
      },
    }
  )
  return docsWriteUnitsResultSchema.parse(result)
}

/**
 * Moves existing business-rule page facts (`rule`, `status`) and `openQuestions`
 * into SoftwareStatement rows and strips the duplicated fields from the page's
 * stored `fields` section so SoftwareStatement is the single source of truth (D15).
 */
export async function migrateBusinessRulePagesToStatements(
  tenantId: string,
  projectId: string
): Promise<{ pagesScanned: number; pagesMigrated: number }> {
  const pages = await prisma.docsPage.findMany({
    where: {
      tenantId,
      projectId,
      unitKind: 'business-rule',
      entityId: { not: null },
      archivedAt: null,
    },
    select: {
      id: true,
      entityId: true,
      unitKey: true,
      key: true,
      title: true,
      sections: {
        where: { key: 'fields' },
        select: { id: true, bodyMarkdown: true },
      },
      // `checkState` reads the pending draft's `fields` section before the
      // published one, so a draft awaiting approval is stripped too.
      revisions: {
        where: { state: 'draft', awaitingApproval: true },
        select: {
          sections: {
            where: { key: 'fields' },
            select: { id: true, bodyMarkdown: true },
          },
        },
      },
    },
    take: 500,
  })
  let pagesMigrated = 0
  const at = toDbUnixSeconds(nowUnixSeconds())
  for (const page of pages) {
    const fieldsSection = page.sections[0]
    if (!fieldsSection || !page.entityId) continue
    const parsed = parseFieldsMarkdown(fieldsSection.bodyMarkdown)
    const hasLegacyRule =
      typeof parsed.rule === 'string' && parsed.rule.trim().length > 0
    const hasLegacyStatus = typeof parsed.status === 'string'
    const hasLegacyQuestions =
      Array.isArray(parsed.openQuestions) && parsed.openQuestions.length > 0
    if (!hasLegacyRule && !hasLegacyStatus && !hasLegacyQuestions) continue
    const stripped = stripBusinessRuleStatementFields(parsed)
    await prisma.$transaction(async (tx) => {
      await syncBusinessRulePageStatements(tx, {
        tenantId,
        projectId,
        entityId: page.entityId!,
        unitKey: page.unitKey ?? page.key,
        title: page.title,
        fields: parsed,
        at,
      })
      await tx.docsSection.update({
        where: { id: fieldsSection.id },
        data: {
          bodyMarkdown: `\`\`\`json\n${JSON.stringify(stripped, null, 2)}\n\`\`\``,
          updatedAt: at,
        },
      })
      for (const revision of page.revisions) {
        for (const draft of revision.sections) {
          await tx.docsRevisionSection.update({
            where: { id: draft.id },
            data: {
              bodyMarkdown: `\`\`\`json\n${JSON.stringify(
                stripBusinessRuleStatementFields(
                  parseFieldsMarkdown(draft.bodyMarkdown)
                ),
                null,
                2
              )}\n\`\`\``,
            },
          })
        }
      }
    })
    pagesMigrated += 1
  }
  return { pagesScanned: pages.length, pagesMigrated }
}

export function anchors(
  value: unknown
): z.infer<typeof docsUnitSourceSchema>[] {
  return zAnchors(value)
}
function zAnchors(value: unknown) {
  return Array.isArray(value)
    ? value.flatMap((v) => {
        const parsed = docsUnitSourceSchema.safeParse(v)
        return parsed.success ? [parsed.data] : []
      })
    : []
}
