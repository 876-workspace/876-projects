import {
  DOCS_SETS,
  docsPublicationDetailSchema,
  requiredPublicationKinds,
  docsPublicationListSchema,
  docsPublicationSchema,
  type DocsProvisionPublicationInput,
  type DocsPublication,
  type DocsPublicationDetail,
  type DocsPublicationList,
  type DocsPublicationPageNode,
} from '@876/projects/contracts'
import { getError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import { prisma } from '../../db/index.js'
import * as projects from '../projects/index.js'
import * as software from '../software/index.js'
import * as tenants from '../tenants/index.js'
import { resolveDocsPolicy } from './docs.policy.js'
import {
  errorReference,
  loadContractItems,
  summarizeContractCoverage,
} from './docs.contract-coverage.js'
import {
  apiIntroductionEvidence,
  introductionWithPages,
  sdkSetupEvidence,
  setupWithPages,
  uncoveredEndpoints,
} from './docs.reference-contracts.js'
import * as repository from './docs.publications.repository.js'

async function scope(organizationId: string, projectRef: string) {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const project = await projects.resolveProject(tenant.id, projectRef)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  return { data: { tenantId: tenant.id, projectId: project.id }, error: null }
}

export function serializePublication(
  row: repository.PublicationRow,
  pageCount: number
): DocsPublication {
  return docsPublicationSchema.parse({
    object: 'projects.docs-publication',
    id: row.id,
    projectId: row.projectId,
    kind: row.kind,
    title: row.title,
    slug: row.slug,
    description: row.description,
    subjectEntityId: row.subjectEntityId,
    visibility: row.visibility,
    profile: row.profile,
    position: row.position,
    pageCount,
    createdAt: Number(row.createdAt),
    updatedAt: Number(row.updatedAt),
  })
}

/**
 * The publication's pages as a tree: a page whose parent is outside the
 * publication (or archived) is a root. Siblings follow navigation order,
 * then key.
 */
export function buildPageTree(
  pages: readonly repository.PublicationPageRow[]
): DocsPublicationPageNode[] {
  const ids = new Set(pages.map((page) => page.id))
  const children = new Map<string | null, repository.PublicationPageRow[]>()
  for (const page of pages) {
    const parent =
      page.parentPageId && ids.has(page.parentPageId) ? page.parentPageId : null
    const list = children.get(parent) ?? []
    list.push(page)
    children.set(parent, list)
  }
  const order = (
    a: repository.PublicationPageRow,
    b: repository.PublicationPageRow
  ) =>
    (a.navigationOrder ?? Number.MAX_SAFE_INTEGER) -
      (b.navigationOrder ?? Number.MAX_SAFE_INTEGER) ||
    a.key.localeCompare(b.key)
  const seen = new Set<string>()
  const walk = (parent: string | null): DocsPublicationPageNode[] =>
    [...(children.get(parent) ?? [])].sort(order).flatMap((page) => {
      if (seen.has(page.id)) return []
      seen.add(page.id)
      return [
        {
          id: page.id,
          key: page.key,
          title: page.title,
          unitKind: page.unitKind,
          unitKey: page.unitKey,
          navigationOrder: page.navigationOrder,
          children: walk(page.id),
        },
      ]
    })
  const tree = walk(null)
  // A parent cycle leaves pages unreached from any root; list them as roots.
  for (const page of [...pages].sort(order))
    if (!seen.has(page.id)) tree.push(...walk(page.parentPageId ?? null))
  return tree
}

export async function listPublications(
  organizationId: string,
  projectRef: string
): Promise<ServiceResult<DocsPublicationList>> {
  const resolved = await scope(organizationId, projectRef)
  if (!resolved.data) return resolved
  const { tenantId, projectId } = resolved.data
  const [rows, policy, counts, project] = await Promise.all([
    repository.listPublications(tenantId, projectId),
    resolveDocsPolicy(tenantId, projectId),
    software.countEntitiesByKind(tenantId, projectId),
    prisma.project.findFirst({
      where: { tenantId, id: projectId },
      select: { name: true },
    }),
  ])
  const data = rows.map((row) =>
    serializePublication(row.publication, row.pageCount)
  )
  const written = new Set(
    data.filter((row) => row.pageCount > 0).map((row) => row.kind)
  )
  const missing = requiredPublicationKinds(policy, counts)
    .filter((required) => !written.has(required.kind))
    .map((required) => {
      const label =
        DOCS_SETS.find((set) => set.key === required.kind)?.label ??
        required.kind
      return {
        kind: required.kind,
        title: project?.name ? `${project.name} ${label}` : label,
        reason: required.reason,
      }
    })
  return {
    data: docsPublicationListSchema.parse({ object: 'list', data, missing }),
    error: null,
  }
}

export async function retrievePublication(
  organizationId: string,
  projectRef: string,
  publicationRef: string
): Promise<ServiceResult<DocsPublicationDetail>> {
  const resolved = await scope(organizationId, projectRef)
  if (!resolved.data) return resolved
  const { tenantId, projectId } = resolved.data
  const publication = await repository.findPublication(
    tenantId,
    projectId,
    publicationRef
  )
  if (!publication)
    return {
      data: null,
      error: getError('projects/not-found', {
        description: `No documentation publication '${publicationRef}' in this project.`,
      }),
    }
  const pages = await repository.listPublicationPages(
    tenantId,
    projectId,
    publication.id
  )
  const introduction =
    publication.kind === 'api-reference'
      ? introductionWithPages(
          await apiIntroductionEvidence(
            tenantId,
            projectId,
            (
              await prisma.project.findFirst({
                where: { tenantId, id: projectId },
                select: { name: true },
              })
            )?.name ?? 'project'
          ),
          pages
        )
      : undefined
  const sdkReference =
    publication.kind === 'sdk-reference'
      ? await (async () => {
          const subject = publication.subjectEntityId
            ? await prisma.softwareEntity.findFirst({
                where: { tenantId, projectId, id: publication.subjectEntityId },
                select: { key: true },
              })
            : null
          const [evidence, uncovered] = await Promise.all([
            sdkSetupEvidence(tenantId, projectId, subject?.key ?? null),
            uncoveredEndpoints(tenantId, projectId),
          ])
          return {
            setup: setupWithPages(evidence, pages),
            uncoveredEndpoints: uncovered,
          }
        })()
      : null
  const reference =
    publication.kind === 'api-reference' ||
    publication.kind === 'sdk-reference' ||
    publication.kind === 'error-reference'
      ? await (async () => {
          const items = await loadContractItems(tenantId, projectId)
          const coverage =
            summarizeContractCoverage(items, {
              publication: publication.kind,
              limit: 1,
            }).byPublication.find((row) => row.publication === publication.kind)
              ?.counts ?? null
          return {
            ...(coverage ? { coverage } : {}),
            ...(publication.kind === 'error-reference'
              ? { errors: await errorReference(tenantId, projectId, items) }
              : {}),
          }
        })()
      : null
  return {
    data: docsPublicationDetailSchema.parse({
      ...serializePublication(publication, pages.length),
      pages: buildPageTree(pages),
      ...(introduction ? { introduction } : {}),
      ...(sdkReference ?? {}),
      ...(reference ?? {}),
    }),
    error: null,
  }
}

/** Idempotent upsert on (project, kind, subject entity) (D02). */
export async function provisionPublication(
  organizationId: string,
  projectRef: string,
  input: DocsProvisionPublicationInput
): Promise<ServiceResult<DocsPublication>> {
  const resolved = await scope(organizationId, projectRef)
  if (!resolved.data) return resolved
  try {
    const { publication } = await repository.provisionPublicationTx(prisma, {
      tenantId: resolved.data.tenantId,
      projectId: resolved.data.projectId,
      kind: input.kind,
      subjectEntityId: input.subjectEntityId ?? null,
      ...(input.title ? { title: input.title } : {}),
    })
    const pageCount = await prisma.docsPage.count({
      where: {
        tenantId: resolved.data.tenantId,
        projectId: resolved.data.projectId,
        publicationId: publication.id,
        archivedAt: null,
      },
    })
    return { data: serializePublication(publication, pageCount), error: null }
  } catch (error) {
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description:
          error instanceof Error
            ? error.message
            : 'Cannot provision publication.',
      }),
    }
  }
}
