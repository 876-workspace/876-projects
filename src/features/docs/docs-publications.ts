import {
  DOCS_SETS,
  apiOperationRank,
  type DocsMissingPublication,
  type DocsPublication,
  type DocsPublicationDetail,
  type DocsPublicationPageNode,
  type DocsSetMenu,
} from '@876/projects/contracts'

import type { DocsTab } from './docs-catalog.js'
import { docsPageHref } from './docs-tree.js'

/**
 * The segment for a page that belongs to no publication: the page route
 * reads it as "no publication" and opens the page by its key alone.
 */
export const NO_PUBLICATION = 'pages'

/** A publication's reader home: `/projects/{id}/docs/{slug}`. */
export function publicationBase(base: string, slug: string): string {
  return `${base}/${encodeURIComponent(slug)}`
}

/** A page inside its publication: `/projects/{id}/docs/{slug}/{key}`. */
export function publicationPageHref(
  base: string,
  slug: string,
  key: string
): string {
  return docsPageHref(publicationBase(base, slug), key)
}

/** The label a publication kind reads as, such as "API reference". */
export function publicationKindLabel(kind: string): string {
  return DOCS_SETS.find((set) => set.key === kind)?.label ?? kind
}

function isReferenceKind(kind: string): boolean {
  return DOCS_SETS.find((set) => set.key === kind)?.reference ?? false
}

/**
 * The publication a route segment names: its slug first, then its kind for
 * the project's own publication of that kind, so a link written as
 * `docs/api-reference` keeps working.
 */
export function findPublication<T extends DocsPublication>(
  publications: readonly T[],
  segment: string
): T | undefined {
  return (
    publications.find((publication) => publication.slug === segment) ??
    publications.find(
      (publication) =>
        publication.kind === segment && publication.subjectEntityId === null
    )
  )
}

/** The publication switcher's entries, in position order (D02). */
export function publicationTabs(
  base: string,
  publications: readonly DocsPublication[]
): DocsTab[] {
  return [...publications]
    .filter((publication) => publication.pageCount > 0)
    .sort((a, b) => a.position - b.position || a.title.localeCompare(b.title))
    .map((publication) => ({
      key: publication.slug,
      label: publication.title,
      layerKey: publication.kind,
      href: publicationBase(base, publication.slug),
    }))
}

export type DocsPublicationCard =
  | {
      state: 'written'
      key: string
      title: string
      kindLabel: string
      href: string
      pageCount: number
      updatedAt: number
      visibility: DocsPublication['visibility']
    }
  | {
      state: 'missing'
      key: string
      title: string
      kindLabel: string
      reason: string
    }

/**
 * The cards of the Docs landing page: written publications in position
 * order, then required ones that have no pages yet. A publication with no
 * pages is missing, never a link to an empty book.
 */
export function publicationCards(
  base: string,
  publications: readonly DocsPublication[],
  missing: readonly DocsMissingPublication[]
): DocsPublicationCard[] {
  const written: DocsPublicationCard[] = [...publications]
    .filter((publication) => publication.pageCount > 0)
    .sort((a, b) => a.position - b.position || a.title.localeCompare(b.title))
    .map((publication) => ({
      state: 'written',
      key: publication.id,
      title: publication.title,
      kindLabel: publicationKindLabel(publication.kind),
      href: publicationBase(base, publication.slug),
      pageCount: publication.pageCount,
      updatedAt: publication.updatedAt,
      visibility: publication.visibility,
    }))
  const writtenKinds = new Set(
    publications
      .filter((publication) => publication.pageCount > 0)
      .map((publication) => publication.kind)
  )
  return [
    ...written,
    ...missing
      .filter((entry) => !writtenKinds.has(entry.kind))
      .map((entry): DocsPublicationCard => ({
        state: 'missing',
        key: `missing:${entry.kind}`,
        title: entry.title,
        kindLabel: publicationKindLabel(entry.kind),
        reason: entry.reason,
      })),
  ]
}

/**
 * A publication's page tree as a set menu, so the reader shell's sidebar
 * shows it unchanged: top-level pages without children first, then one group
 * per top-level page that has children.
 */
const OBJECT_TITLE = /^the .+ object$/i

/**
 * Reference order on a resource (D04): the object first, then Create,
 * Retrieve, Update, Delete, List and Search, then the rest in stored order.
 */
export function referenceOrder(
  nodes: readonly DocsPublicationPageNode[]
): DocsPublicationPageNode[] {
  return nodes
    .map((node, index) => ({
      node: { ...node, children: referenceOrder(node.children) },
      index,
      rank: apiOperationRank(node.title, OBJECT_TITLE.test(node.title.trim())),
    }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map((entry) => entry.node)
}

export function publicationMenu(detail: DocsPublicationDetail): DocsSetMenu {
  type Item = DocsSetMenu['groups'][number]['items'][number]
  const item = (node: DocsPublicationPageNode, depth: number): Item => ({
    pageId: node.id,
    pageKey: node.key,
    title: node.title,
    summary: null,
    anchor: null,
    operation: null,
    method: null,
    depth,
  })
  const flatten = (node: DocsPublicationPageNode, depth: number): Item[] => [
    item(node, depth),
    ...node.children.flatMap((child) => flatten(child, depth + 1)),
  ]
  const roots = isReferenceKind(detail.kind)
    ? referenceOrder(detail.pages)
    : detail.pages
  const leaves = roots.filter((node) => node.children.length === 0)
  const parents = roots.filter((node) => node.children.length > 0)
  return {
    object: 'projects.docs-set',
    product: null,
    set: {
      key: detail.kind,
      label: detail.title,
      reference: isReferenceKind(detail.kind),
    },
    groups: [
      ...(leaves.length
        ? [
            {
              key: 'pages',
              title: 'Pages',
              items: leaves.map((node) => item(node, 0)),
            },
          ]
        : []),
      ...parents.map((node) => ({
        key: node.id,
        title: node.title,
        items: flatten(node, 0),
      })),
    ],
  }
}
