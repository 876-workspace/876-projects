import { DOC_GENERATOR_NAMES } from '@876/projects/contracts'
import { prisma } from '../../db/index.js'
import {
  errorCodesFrom,
  generatorForSections,
  mcpToolsFrom,
  openApiOperationsFrom,
  parseFieldsMarkdown,
  type CatalogEntity,
  type CatalogMenuPage,
  type CatalogPage,
} from './docs.catalog.js'
import { READER_PAGE, STUB_UNIT_PAGE } from './docs.reads.repository.js'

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
  projectId: string
): Promise<CatalogPage[]> {
  const rows = await prisma.docsPage.findMany({
    where: {
      tenantId,
      projectId,
      AND: [READER_PAGE, { NOT: STUB_UNIT_PAGE }],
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
  return rows.map(({ sections, ...page }) => ({
    ...page,
    generator: generatorForSections(sections),
  }))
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
            ? { mcpTools: mcpToolsFrom(generated.snapshotJson) ?? undefined }
            : null
    return {
      ...page,
      fields: parseFieldsMarkdown(fields?.bodyMarkdown ?? null),
      snapshot,
    }
  })
}
