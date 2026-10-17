import type {
  DocsContextInput,
  DocsContextResult,
  DocsObligation,
  DocsPage,
  DocsSection,
} from '@876/projects/contracts'
import { DOC_GENERATOR_NAMES } from '@876/projects/contracts'
import { getError, type ProjectsError } from '../../http/errors.js'
import * as projects from '../projects/index.js'
import * as software from '../software/index.js'
import * as tenants from '../tenants/index.js'
import * as repository from './docs.context.repository.js'
import {
  getProjectDocsCoverage,
  summarizeCoverageForContext,
} from './docs.coverage.js'
import { resolveDocsImpact } from './docs.resolver.js'

/**
 * M12 docs_context: one bounded read for agents. Resolves the change set
 * through the impact resolver in dry-run mode (context never persists;
 * M14 reconcile owns authoritative obligation writes), then gathers the
 * entities, proposed stubs, Docs pages, persisted obligations, stored
 * fingerprints, and draft state the agent needs to act.
 */
export type ServiceResult<T> =
  { data: T; error: null } | { data: null; error: ProjectsError }

export async function readDocsContext(
  organizationId: string,
  projectRef: string,
  input: DocsContextInput
): Promise<ServiceResult<DocsContextResult>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const project = await projects.resolveProject(tenant.id, projectRef)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }

  const impact = await resolveDocsImpact(organizationId, projectRef, {
    runId: input.runId ?? null,
    issueId: input.issueId ?? null,
    repositoryId: input.repositoryId ?? null,
    baseRevision: input.baseRevision ?? null,
    headRevision: input.headRevision ?? null,
    changedPaths: input.changedPaths,
    contracts: input.contracts,
    behavioralHints: input.behavioralHints,
    newFeature: input.newFeature,
    behaviorChange: input.behaviorChange,
    applicationEntityId: input.applicationEntityId ?? null,
    dryRun: true,
  })
  if (!impact.data) return impact

  const entityIds = [
    ...new Set(impact.data.obligations.map((item) => item.entityId)),
  ]
  const [entities, pages, persisted, fingerprints] = await Promise.all([
    Promise.all(
      entityIds.map((id) => software.findEntityById(tenant.id, project.id, id))
    ),
    repository.listPagesByEntityIds(tenant.id, project.id, entityIds),
    input.runId
      ? repository.listOpenObligationsForRun(tenant.id, project.id, input.runId)
      : Promise.resolve([]),
    repository.listBindingsForEntities(tenant.id, project.id, entityIds),
  ])
  // Draft lookup needs page ids, which only exist after the page read.
  const runDrafts =
    input.runId && pages.length > 0
      ? await repository.listDraftsForRunPages(
          tenant.id,
          project.id,
          input.runId,
          pages.map((page) => page.id)
        )
      : []
  const draftByPage = new Map(
    runDrafts.map((draft) => [draft.pageId, draft.id])
  )

  const serializeObligation = (row: {
    id: string
    tenantId: string
    projectId: string
    runId: string
    issueId: string | null
    entityId: string
    pageId: string | null
    tier: number
    impactKind: string
    sectionKeys: string[]
    modes: string[]
    audiences: string[]
    sourceRevision: string
    sourceFingerprint: string | null
    state: string
    reason: string
    createdAt: bigint
    resolvedAt: bigint | null
  }): DocsObligation =>
    ({
      object: 'projects.docs-obligation',
      id: row.id,
      tenantId: row.tenantId,
      projectId: row.projectId,
      runId: row.runId,
      issueId: row.issueId,
      entityId: row.entityId,
      pageId: row.pageId,
      tier: row.tier,
      impactKind: row.impactKind,
      sectionKeys: row.sectionKeys,
      modes: row.modes,
      audiences: row.audiences,
      sourceRevision: row.sourceRevision,
      sourceFingerprint: row.sourceFingerprint,
      state: row.state,
      reason: row.reason,
      createdAt: Number(row.createdAt),
      resolvedAt: row.resolvedAt === null ? null : Number(row.resolvedAt),
    }) as DocsObligation

  return {
    data: {
      object: 'projects.docs-context',
      changeScope: {
        changedPaths: input.changedPaths,
        contracts: input.contracts ?? [],
        baseRevision: input.baseRevision ?? null,
        headRevision: input.headRevision ?? null,
      },
      entities: entities
        .filter((entity) => entity !== null)
        .map((entity) => ({
          id: entity.id,
          key: entity.key,
          name: entity.name,
          kind: entity.kind,
          profile: entity.profile,
        })),
      proposedStubs: impact.data.proposedStubs.map((stub) => ({
        key: stub.key,
        name: stub.name,
        kind: stub.kind,
        profile: stub.profile,
        path: stub.path,
      })),
      unmappedPaths: impact.data.unmapped.map((entry) => entry.path),
      pages: pages.map((page) => ({
        page: {
          object: 'projects.docs-page' as const,
          id: page.id,
          tenantId: page.tenantId,
          projectId: page.projectId,
          key: page.key,
          title: page.title,
          summary: page.summary,
          entityId: page.entityId,
          mode: page.mode as DocsPage['mode'],
          audience: page.audience as DocsPage['audience'],
          visibility: page.visibility as DocsPage['visibility'],
          lifecycle: page.lifecycle as DocsPage['lifecycle'],
          parentPageId: page.parentPageId,
          navigationOrder: page.navigationOrder,
          publishedRevisionId: page.publishedRevisionId,
          createdAt: Number(page.createdAt),
          updatedAt: Number(page.updatedAt),
        },
        sections: page.sections.map((section) => ({
          object: 'projects.docs-section' as const,
          id: section.id,
          tenantId: section.tenantId,
          projectId: section.projectId,
          pageId: section.pageId,
          key: section.key,
          title: section.title,
          order: section.order,
          owner: section.owner as DocsSection['owner'],
          bodyMarkdown: section.bodyMarkdown,
          sourceFingerprint: section.sourceFingerprint,
          verifiedRevision: section.verifiedRevision,
          verifiedAt:
            section.verifiedAt === null ? null : Number(section.verifiedAt),
          visibility: section.visibility as DocsSection['visibility'],
          version: section.version,
          createdAt: Number(section.createdAt),
          updatedAt: Number(section.updatedAt),
        })),
        draftRevisionId: draftByPage.get(page.id) ?? null,
      })),
      obligations: persisted.map(serializeObligation),
      computedObligations: impact.data.obligations.map((item) => ({
        entityId: item.entityId,
        tier: item.tier,
        impactKind: item.impactKind,
        reason: item.reason,
      })),
      fingerprints,
      generatorsAvailable: [...DOC_GENERATOR_NAMES],
      unresolvedFlags: impact.data.unresolvedFlags,
      coverage: summarizeCoverageForContext(
        await getProjectDocsCoverage(tenant.id, project.id)
      ),
    },
    error: null,
  }
}
