import { DOC_GENERATOR_NAMES } from '@876/projects/contracts'
import { prisma } from '../../db/index.js'
import {
  errorCodesFrom,
  generatorForSections,
  mcpOperationsFrom,
  mcpToolsFrom,
  openApiOperationsFrom,
  parseFieldsMarkdown,
  type CatalogEntity,
  type CatalogMenuPage,
  type CatalogPage,
} from './docs.catalog.js'
import {
  READER_PAGE,
  READER_PAGE_INCLUDING_ARCHIVED,
  STUB_UNIT_PAGE,
} from './docs.reads.repository.js'
import {
  endpointPlacement,
  operationKey,
  type EndpointPlacement,
} from './docs.catalog-labels.js'

/** Entities and pages a Project can have; the catalog reads them whole. */
const CATALOG_LIMIT = 5000

/** The Project's non-archived Software entities. */
export async function listCatalogEntities(
  tenantId: string,
  projectId: string
): Promise<CatalogEntity[]> {
  return prisma.softwareEntity.findMany({
    where: { tenantId, projectId, archivedAt: null },
    select: {
      id: true,
      key: true,
      name: true,
      kind: true,
      parentEntityId: true,
      summary: true,
    },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
    take: CATALOG_LIMIT,
  })
}

/**
 * The reader-visible pages: the same visibility as the reader listing, minus
 * stubs (D32), which readers can open but the catalog never counts or lists.
 */
export async function listCatalogPages(
  tenantId: string,
  projectId: string,
  options: { includeArchived?: boolean } = {}
): Promise<CatalogPage[]> {
  const gate = options.includeArchived
    ? READER_PAGE_INCLUDING_ARCHIVED
    : READER_PAGE
  const rows = await prisma.docsPage.findMany({
    where: {
      tenantId,
      projectId,
      AND: [gate, { NOT: STUB_UNIT_PAGE }],
    },
    select: {
      id: true,
      key: true,
      title: true,
      summary: true,
      entityId: true,
      unitKind: true,
      unitKey: true,
      parentPageId: true,
      navigationOrder: true,
      sourceAnchors: true,
      archivedAt: true,
      sections: {
        where: { visibility: 'internal', owner: { not: 'authored' } },
        select: {
          owner: true,
          generatedSource: { select: { rendererKey: true } },
        },
      },
    },
    orderBy: [{ navigationOrder: 'asc' }, { key: 'asc' }],
    take: CATALOG_LIMIT,
  })
  const pages = rows.map(({ sections, sourceAnchors, ...page }) => ({
    ...page,
    sourceAnchors,
    generator: generatorForSections(sections),
  }))
  const placements = await endpointPlacements(
    tenantId,
    projectId,
    pages.filter((page) => page.unitKind === 'endpoint' && !page.generator),
    pages.filter((page) => page.generator === 'openapi').map((page) => page.id)
  )
  return pages.map(({ sourceAnchors: _anchors, ...page }) => ({
    ...page,
    endpoint: placements.get(page.id) ?? null,
  }))
}

/**
 * Who can call each written endpoint page (D07), from its fields and source
 * anchors and the operations of the Project's generated OpenAPI pages.
 */
export async function endpointPlacements(
  tenantId: string,
  projectId: string,
  endpoints: readonly { id: string; sourceAnchors: unknown }[],
  openApiPageIds: readonly string[]
): Promise<Map<string, EndpointPlacement>> {
  const out = new Map<string, EndpointPlacement>()
  if (endpoints.length === 0) return out
  const [fieldSections, openApiSections] = await Promise.all([
    prisma.docsSection.findMany({
      where: {
        tenantId,
        projectId,
        pageId: { in: endpoints.map((page) => page.id) },
        key: 'fields',
      },
      select: { pageId: true, bodyMarkdown: true },
    }),
    openApiPageIds.length
      ? prisma.docsSection.findMany({
          where: {
            tenantId,
            projectId,
            pageId: { in: [...openApiPageIds] },
            generatedSource: { rendererKey: 'openapi' },
          },
          select: { generatedSource: { select: { snapshotJson: true } } },
        })
      : Promise.resolve([]),
  ])
  const operations = openApiSections.flatMap(
    (section) =>
      openApiOperationsFrom(section.generatedSource?.snapshotJson) ?? []
  )
  const openApi = operations.length
    ? new Set(
        operations.map((operation) =>
          operationKey(operation.method, operation.path)
        )
      )
    : null
  for (const page of endpoints) {
    const fields = parseFieldsMarkdown(
      fieldSections.find((section) => section.pageId === page.id)
        ?.bodyMarkdown ?? null
    )
    out.set(
      page.id,
      endpointPlacement({ fields, sourceAnchors: page.sourceAnchors, openApi })
    )
  }
  return out
}

/** The fields and generated snapshots a menu reads from its pages. */
export async function loadMenuPages(
  tenantId: string,
  projectId: string,
  pages: readonly CatalogPage[]
): Promise<CatalogMenuPage[]> {
  if (pages.length === 0) return []
  const sections = await prisma.docsSection.findMany({
    where: {
      tenantId,
      projectId,
      pageId: { in: pages.map((page) => page.id) },
      visibility: 'internal',
      OR: [
        { key: 'fields' },
        {
          generatedSource: {
            rendererKey: {
              in: ['openapi', 'error-catalog', 'mcp-tool-registry'],
            },
          },
        },
      ],
    },
    select: {
      pageId: true,
      key: true,
      bodyMarkdown: true,
      generatedSource: {
        select: { rendererKey: true, snapshotJson: true },
      },
    },
  })
  return pages.map((page) => {
    const own = sections.filter((section) => section.pageId === page.id)
    const fields = own.find((section) => section.key === 'fields')
    const generated = own.find((section) =>
      DOC_GENERATOR_NAMES.some(
        (name) => name === section.generatedSource?.rendererKey
      )
    )?.generatedSource
    const snapshot =
      page.generator === 'openapi' && generated?.rendererKey === 'openapi'
        ? {
            openapi: openApiOperationsFrom(generated.snapshotJson) ?? undefined,
          }
        : page.generator === 'error-catalog' &&
            generated?.rendererKey === 'error-catalog'
          ? { errors: errorCodesFrom(generated.snapshotJson) ?? undefined }
          : page.generator === 'mcp-tool-registry' &&
              generated?.rendererKey === 'mcp-tool-registry'
            ? {
                mcpTools: mcpToolsFrom(generated.snapshotJson) ?? undefined,
                mcpOperations:
                  mcpOperationsFrom(generated.snapshotJson) ?? undefined,
              }
            : null
    return {
      ...page,
      fields: parseFieldsMarkdown(fields?.bodyMarkdown ?? null),
      snapshot,
    }
  })
}

/** Ids of the Project's pages written by the OpenAPI generator. */
export async function openApiPageIds(
  tenantId: string,
  projectId: string
): Promise<string[]> {
  const sections = await prisma.docsSection.findMany({
    where: {
      tenantId,
      projectId,
      generatedSource: { rendererKey: 'openapi' },
      page: { AND: [READER_PAGE, { NOT: STUB_UNIT_PAGE }] },
    },
    select: { pageId: true },
    distinct: ['pageId'],
    take: CATALOG_LIMIT,
  })
  return sections.map((section) => section.pageId)
}
