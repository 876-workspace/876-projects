import type {
  DocsContextInput,
  DocsContextResult,
  DocsObligation,
  DocsPage,
  DocsSection,
} from '@876/projects/contracts'
import { DOC_GENERATOR_NAMES } from '@876/projects/contracts'
import { nowUnixSeconds } from '../../platform/timestamps.js'
import { getError, type ProjectsError } from '../../http/errors.js'
import * as projects from '../projects/index.js'
import * as software from '../software/index.js'
import * as tenants from '../tenants/index.js'
import { refreshRunChangeSet } from '../external-work-items/index.js'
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

  let runHeadRevision: string | null = null
  if (input.runId) {
    const run = await software.findRunForReconcile(
      tenant.id,
      project.id,
      input.runId
    )
    if (!run) return { data: null, error: getError('projects/run-not-found') }
    runHeadRevision = run.headRevision
  }
  let recorded = input.runId
    ? await software.listRunChanges(tenant.id, input.runId)
    : []
  const warnings: string[] = []
  const requiresRepositorySelection =
    !input.repositoryId &&
    new Set(recorded.map((change) => change.repositoryId)).size > 1
  const expectedHead = input.headRevision ?? runHeadRevision
  const cached = [...recorded]
    .reverse()
    .find(
      (change) =>
        change.source === 'github-pr' &&
        change.invalidatedAt == null &&
        (!input.repositoryId || change.repositoryId === input.repositoryId)
    )
  if (
    input.runId &&
    (requiresRepositorySelection ||
      !cached ||
      (expectedHead && cached.headRevision !== expectedHead) ||
      (!input.headRevision &&
        cached &&
        nowUnixSeconds() - Number(cached.observedAt) > 300))
  ) {
    const refresh = await refreshRunChangeSet(
      tenant.id,
      input.runId,
      input.repositoryId
    )
    if (refresh.warning) warnings.push(refresh.warning)
    else recorded = await software.listRunChanges(tenant.id, input.runId)
  }
  const scoped = recorded.filter(
    (change) =>
      !input.repositoryId || change.repositoryId === input.repositoryId
  )
  const usableScoped = scoped.filter(
    (change) => change.source !== 'github-pr' || change.invalidatedAt == null
  )
  const ambiguousRepositoryScope =
    !input.repositoryId &&
    new Set(scoped.map((change) => change.repositoryId)).size > 1
  if (ambiguousRepositoryScope)
    warnings.push(
      'This Run spans repositories; supply repositoryId for a repository-specific head observation.'
    )
  const serverPaths = scoped.flatMap((change) =>
    change.changedPaths.flatMap((path) =>
      path.oldPath ? [path.path, path.oldPath] : [path.path]
    )
  )
  const latestTrustedByRepository = new Map<string, (typeof scoped)[number]>()
  for (const change of usableScoped) {
    if (change.source === 'github-pr')
      latestTrustedByRepository.set(change.repositoryId, change)
  }
  const deletedPaths = [
    ...new Set(
      [...latestTrustedByRepository.values()].flatMap((change) =>
        change.changedPaths
          .filter((path) => path.status === 'deleted')
          .map((path) => path.path)
      )
    ),
  ]
  const callerPaths = new Set(input.changedPaths)
  const changedPaths = [...new Set([...serverPaths, ...callerPaths])]
  // A SHA and base/head pair belong to one repository. Keep the union of
  // paths for impact resolution, but never present one repository's head as
  // the authoritative head for an unselected multi-repository Run.
  const latest = ambiguousRepositoryScope ? undefined : usableScoped.at(-1)
  const headRevision = input.headRevision ?? latest?.headRevision ?? null
  const baseRevision =
    input.baseRevision ??
    (ambiguousRepositoryScope ? null : (scoped.at(0)?.baseRevision ?? null))
  const latestTrustedObservation = usableScoped
    .filter((change) => change.source === 'github-pr')
    .reduce<(typeof usableScoped)[number] | null>(
      (current, change) =>
        !current || Number(change.observedAt) > Number(current.observedAt)
          ? change
          : current,
      null
    )
  if (input.runId && scoped.length === 0)
    warnings.push(
      'No server-observed change set is available; scope uses caller hints only.'
    )
  if (
    latest &&
    input.headRevision &&
    latest.headRevision !== input.headRevision
  )
    warnings.push(
      'Recorded scope is older than the requested head; caller hints supplement it.'
    )
  if (scoped.some((change) => change.truncated))
    warnings.push(
      'The recorded change set is truncated; additional caller paths may be needed.'
    )
  if (
    scoped.length > 0 &&
    !scoped.some((change) => change.source === 'github-pr')
  )
    warnings.push(
      'Recorded Run paths are stored declarations, not trusted VCS observations.'
    )
  const latestObservation = usableScoped
    .filter((change) => change.source === 'github-pr')
    .at(-1)
  const latestInvalidation = scoped
    .filter(
      (change) => change.source === 'github-pr' && change.invalidatedAt != null
    )
    .reduce<(typeof scoped)[number] | null>(
      (latest, change) =>
        !latest || Number(change.invalidatedAt) > Number(latest.invalidatedAt)
          ? change
          : latest,
      null
    )
  if (
    latestInvalidation &&
    (!latestObservation ||
      Number(latestInvalidation.invalidatedAt) >
        Number(latestObservation.observedAt))
  )
    warnings.push(
      'A VCS observation was invalidated by a branch update; its known paths remain in scope until refresh.'
    )
  if (
    latestObservation &&
    !input.headRevision &&
    nowUnixSeconds() - Number(latestObservation.observedAt) > 300
  )
    warnings.push(
      'The cached VCS observation is stale and no current head is known; known paths remain in scope.'
    )

  const impact = await resolveDocsImpact(organizationId, projectRef, {
    runId: input.runId ?? null,
    issueId: input.issueId ?? null,
    repositoryId: input.repositoryId ?? null,
    baseRevision,
    headRevision,
    changedPaths,
    deletedPaths,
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
  const conceptualPages = await repository.listCoveredPages(
    tenant.id,
    project.id,
    entityIds
  )
  for (const page of conceptualPages)
    warnings.push(
      `Conceptual page '${page.key}' covers changed software; review for possible staleness. This advisory creates no obligation.`
    )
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
        changedPaths,
        contracts: input.contracts ?? [],
        baseRevision,
        headRevision,
        source:
          latest?.source === 'github-pr' || latestTrustedObservation
            ? 'github-pr'
            : latest || scoped.length > 0
              ? 'recorded-run'
              : 'caller',
        observedAt: latestTrustedObservation
          ? Number(latestTrustedObservation.observedAt)
          : latest
            ? Number(latest.observedAt)
            : null,
        serverOnlyPaths: [...new Set(serverPaths)].filter(
          (path) => !callerPaths.has(path)
        ),
        warnings,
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
          structureVersion: page.structureVersion,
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
