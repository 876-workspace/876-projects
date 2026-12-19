import {
  DOCS_SETS,
  DOCS_UNIT_KINDS,
  DOC_GENERATOR_NAMES,
  GENERATOR_OWNER,
  docsSetForPage,
  errorCatalogSnapshotSchema,
  mcpRegistrySnapshotSchema,
  openApiSnapshotSchema,
  type DocGeneratorName,
  type DocsCatalog,
  type DocsMenuOperation,
  type DocsPagePlacement,
  type DocsSet,
  type DocsSetKey,
  type DocsSetMenu,
  type DocsUnitKind,
} from '@876/projects/contracts'
import {
  INTERNAL_ROUTES,
  apiGroupTitle,
  apiOperationLabel,
  apiPathParts,
  endpointOperations,
  errorLabel,
  mcpToolLabel,
  operationAnchor,
  type EndpointPlacement,
} from './docs.catalog-labels.js'

/**
 * Pure catalog computation (D27, D28): products, placement, doc set menus.
 * Callers pass only reader-visible pages; nothing here reads a database.
 */

export type CatalogEntity = {
  id: string
  key: string
  name: string
  kind: string
  parentEntityId: string | null
  summary: string | null
}

export type CatalogPage = {
  id: string
  key: string
  title: string
  summary: string | null
  entityId: string | null
  /** The stored unit kind; an unknown value places the page like an editor page. */
  unitKind: string | null
  /** Set when the page is written by a generator, from its generated section. */
  generator: DocGeneratorName | null
  parentPageId: string | null
  navigationOrder: number | null
  /** Unit unitKey, for the operation name of an SDK method. */
  unitKey?: string | null
  /** Who can call an endpoint page (D07); null or absent for other pages. */
  endpoint?: EndpointPlacement | null
  /** Non-null when archived; excluded unless includeArchived is explicitly true. */
  archivedAt?: Date | null
}

/** What a set menu needs from one page beyond its listing row. */
export type CatalogMenuPage = CatalogPage & {
  fields: Record<string, unknown>
  /** The parsed generated snapshot of an `openapi`, `error-catalog` or `mcp-tool-registry` page. */
  snapshot: {
    openapi?: OpenApiOperation[]
    errors?: ErrorCode[]
    mcpTools?: McpTool[]
    mcpOperations?: McpOperation[]
  } | null
}

export type OpenApiOperation = {
  operationId: string
  method: string
  path: string
  summary: string | null
}
export type ErrorCode = { code: string; message: string | null }
export type McpTool = { name: string; description: string | null }
export type McpOperation = { id: string; resource: string; summary: string }

export type CatalogProduct = {
  entity: CatalogEntity
  kind: 'application' | 'service' | 'package'
}

const PRODUCT_KINDS = ['application', 'service', 'package'] as const
const MAX_WALK = 50
const GENERAL = { key: 'general', title: 'General' }

function isProductKind(kind: string): kind is CatalogProduct['kind'] {
  return (PRODUCT_KINDS as readonly string[]).includes(kind)
}
function isUnitKind(kind: string | null): kind is DocsUnitKind {
  return kind !== null && (DOCS_UNIT_KINDS as readonly string[]).includes(kind)
}
function compareText(a: string, b: string) {
  return a < b ? -1 : a > b ? 1 : 0
}
function compareName(a: string, b: string) {
  return a.localeCompare(b) || compareText(a, b)
}
function compareOrder(a: number | null, b: number | null) {
  if (a === b) return 0
  if (a === null) return 1
  if (b === null) return -1
  return a - b
}

/** The set definition for a key; the keys always come from DOCS_SETS. */
export function docsSetByKey(key: DocsSetKey): DocsSet {
  const set = DOCS_SETS.find((candidate) => candidate.key === key)
  if (!set) throw new Error(`Unknown doc set ${key}.`)
  return set
}

const GENERATOR_BY_UNAMBIGUOUS_OWNER: ReadonlyMap<string, DocGeneratorName> =
  (() => {
    const byOwner = new Map<string, DocGeneratorName[]>()
    for (const name of DOC_GENERATOR_NAMES)
      byOwner.set(GENERATOR_OWNER[name], [
        ...(byOwner.get(GENERATOR_OWNER[name]) ?? []),
        name,
      ])
    return new Map(
      [...byOwner].flatMap(([owner, names]) =>
        names.length === 1 && names[0] ? [[owner, names[0]] as const] : []
      )
    )
  })()

/**
 * The generator that wrote a page, from its generated sections: the renderer
 * of a stored snapshot, else an owner only one generator uses. `error-catalog`
 * sections are `hybrid`; `generated-schema` is shared by `config` and `schema`
 * and counts only with a renderer.
 */
export function generatorForSections(
  sections: readonly {
    owner: string
    generatedSource?: { rendererKey: string | null } | null
  }[]
): DocGeneratorName | null {
  for (const section of sections) {
    const renderer = section.generatedSource?.rendererKey
    const match = DOC_GENERATOR_NAMES.find((name) => name === renderer)
    if (match) return match
  }
  for (const section of sections) {
    const byOwner = GENERATOR_BY_UNAMBIGUOUS_OWNER.get(section.owner)
    if (byOwner) return byOwner
  }
  return null
}

/** Products: Applications, Services and Packages under a root Application, or the root alone. */
export function findProducts(
  entities: readonly CatalogEntity[]
): CatalogProduct[] {
  const roots = entities.filter(
    (entity) => entity.kind === 'application' && entity.parentEntityId === null
  )
  const rootIds = new Set(roots.map((root) => root.id))
  const children = entities.filter(
    (entity) =>
      isProductKind(entity.kind) &&
      entity.parentEntityId !== null &&
      rootIds.has(entity.parentEntityId)
  )
  const withChildren = new Set(children.map((child) => child.parentEntityId))
  const products: CatalogProduct[] = [
    ...children.flatMap((entity) =>
      isProductKind(entity.kind) ? [{ entity, kind: entity.kind }] : []
    ),
    ...roots
      .filter((root) => !withChildren.has(root.id))
      .map((entity) => ({ entity, kind: 'application' as const })),
  ]
  return products.sort(
    (a, b) =>
      compareName(a.entity.name, b.entity.name) ||
      compareText(a.entity.key, b.entity.key)
  )
}

export type Placement = {
  product: CatalogEntity | null
  setKey: DocsSetKey
}

/** Entity ancestors from `start`, bounded and cycle-safe, stopping before `stopId`. */
function* walkUp(
  byId: ReadonlyMap<string, CatalogEntity>,
  start: string | null,
  stopId: string | null
): Generator<CatalogEntity> {
  const seen = new Set<string>()
  let currentId = start
  for (let step = 0; step < MAX_WALK && currentId; step += 1) {
    if (seen.has(currentId) || currentId === stopId) return
    seen.add(currentId)
    const entity = byId.get(currentId)
    if (!entity) return
    yield entity
    currentId = entity.parentEntityId
  }
}

export type Placer = {
  products: readonly CatalogProduct[]
  place(page: CatalogPage): Placement
  byId: ReadonlyMap<string, CatalogEntity>
}

/** Placement of pages: by primary entity to a product, by kind or generator to a doc set. */
export function createPlacer(entities: readonly CatalogEntity[]): Placer {
  const byId = new Map(entities.map((entity) => [entity.id, entity]))
  const products = findProducts(entities)
  const productById = new Map(
    products.map((product) => [product.entity.id, product.entity])
  )
  return {
    products,
    byId,
    place(page) {
      let product: CatalogEntity | null = null
      for (const entity of walkUp(byId, page.entityId, null)) {
        const found = productById.get(entity.id)
        if (found) {
          product = found
          break
        }
      }
      const bySet =
        docsSetForPage({
          unitKind: isUnitKind(page.unitKind) ? page.unitKind : null,
          generator: page.generator,
        }) ?? 'guides'
      // An endpoint only this app's own pages call is documented for
      // maintainers, never in the API reference (D07).
      const setKey =
        bySet === 'api-reference' && page.endpoint?.audience === 'internal'
          ? 'internals'
          : bySet
      return { product, setKey }
    },
  }
}

export function toPlacement(
  placement: Placement
): NonNullable<DocsPagePlacement> {
  const set = docsSetByKey(placement.setKey)
  return {
    product: placement.product
      ? {
          entityId: placement.product.id,
          key: placement.product.key,
          name: placement.product.name,
        }
      : null,
    set: { key: set.key, label: set.label, reference: set.reference },
  }
}

function sortedByNavigation<T extends CatalogPage>(pages: readonly T[]): T[] {
  return [...pages].sort(
    (a, b) =>
      compareOrder(a.navigationOrder, b.navigationOrder) ||
      compareText(a.key, b.key)
  )
}

type SetCount = {
  key: DocsSetKey
  label: string
  pageCount: number
  reference: boolean
}

function setCounts(counts: ReadonlyMap<DocsSetKey, number>): SetCount[] {
  return DOCS_SETS.flatMap((set) => {
    const pageCount = counts.get(set.key) ?? 0
    return pageCount > 0
      ? [
          {
            key: set.key,
            label: set.label,
            pageCount,
            reference: set.reference,
          },
        ]
      : []
  })
}

/** Products with their doc sets and counts, and the Project's own pages. */
export function buildCatalog(input: {
  project: DocsCatalog['project']
  entities: readonly CatalogEntity[]
  pages: readonly CatalogPage[]
  includeArchived?: boolean
}): DocsCatalog {
  const pages = input.includeArchived
    ? input.pages
    : input.pages.filter((page) => page.archivedAt == null)
  const placer = createPlacer(input.entities)
  const counts = new Map<string | null, Map<DocsSetKey, number>>()
  const placed = new Map<string, Placement>()
  for (const page of pages) {
    const placement = placer.place(page)
    placed.set(page.id, placement)
    const owner = placement.product?.id ?? null
    const perSet = counts.get(owner) ?? new Map<DocsSetKey, number>()
    perSet.set(placement.setKey, (perSet.get(placement.setKey) ?? 0) + 1)
    counts.set(owner, perSet)
  }
  const overviews = sortedByNavigation(
    pages.filter((page) => page.unitKind === 'overview')
  )
  const rootIds = new Set(
    input.entities
      .filter(
        (entity) =>
          entity.kind === 'application' && entity.parentEntityId === null
      )
      .map((entity) => entity.id)
  )
  const docsHome = pages.find((page) => page.key === 'docs-home')
  return {
    object: 'projects.docs-catalog',
    project: input.project,
    products: placer.products.map(({ entity, kind }) => {
      const near = new Set([
        entity.id,
        ...input.entities
          .filter((child) => child.parentEntityId === entity.id)
          .map((child) => child.id),
      ])
      return {
        entityId: entity.id,
        key: entity.key,
        name: entity.name,
        kind,
        summary: entity.summary,
        overviewPageKey:
          overviews.find((page) => page.entityId && near.has(page.entityId))
            ?.key ?? null,
        sets: setCounts(counts.get(entity.id) ?? new Map()),
      }
    }),
    projectSets: setCounts(counts.get(null) ?? new Map()),
    projectOverviewPageKey:
      overviews.find((page) => page.entityId && rootIds.has(page.entityId))
        ?.key ??
      docsHome?.key ??
      null,
  }
}

/** The reader-visible pages of one product (null: the Project) and doc set. */
export function selectPlacedPages<T extends CatalogPage>(
  placer: Placer,
  pages: readonly T[],
  productId: string | null,
  setKey: DocsSetKey,
  options: { includeArchived?: boolean } = {}
): T[] {
  return pages.filter((page) => {
    if (!options.includeArchived && page.archivedAt != null) return false
    const placement = placer.place(page)
    return (
      (placement.product?.id ?? null) === productId &&
      placement.setKey === setKey
    )
  })
}

// ---------------------------------------------------------------------------
// Fields

const FIELDS_FENCE = /^\s*```(?:json)?[^\S\n]*\n([\s\S]*?)\n?```\s*$/

/**
 * Parse the `fields` section (a fenced JSON object); never throws. Matches the
 * web reader's `parseFieldsMarkdown`, which the API cannot import.
 */
export function parseFieldsMarkdown(
  markdown: string | null
): Record<string, unknown> {
  if (!markdown) return {}
  const match = FIELDS_FENCE.exec(markdown)
  try {
    const value: unknown = JSON.parse(match ? (match[1] ?? '') : markdown)
    if (value && typeof value === 'object' && !Array.isArray(value))
      return value as Record<string, unknown>
  } catch {
    // The section is not structured fields.
  }
  return {}
}

function text(fields: Record<string, unknown>, name: string): string | null {
  const value = fields[name]
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

// ---------------------------------------------------------------------------
// Menus

type GroupRef = { key: string; title: string; category?: string | null }
const OTHER_OPERATIONS: GroupRef = {
  key: 'other-operations',
  title: 'Other operations',
}

function slug(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'general'
  )
}
function groupRef(title: string): GroupRef {
  return { key: slug(title), title }
}
function titleCase(segment: string): string {
  return segment
    .split(/[-_]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
}

/** The group of an MCP tool from the first `_`-segment of its name, title-cased. */
export function mcpToolGroupFromName(name: string): GroupRef {
  const segment = name.split('_')[0] ?? ''
  const title = titleCase(segment)
  return title ? groupRef(title) : GENERAL
}

/**
 * The resource of an API path: its first segment after the mount prefixes
 * (`/v1`, `/api`, the organization and Project, `integration`), in Title Case
 * with reader words for mount names (D06).
 */
export function apiResourceFromPath(path: string | null): GroupRef | null {
  const parts = apiPathParts(path)
  if (!parts) return null
  const title = apiGroupTitle(parts.resource)
  return title ? groupRef(title) : null
}

const ENDS_IN_PARAM = /\{[^}/]+\}\/?$/

/** The standard operation of an HTTP method and path (D28). */
export function apiOperation(
  method: string | null,
  path: string | null
): DocsMenuOperation | null {
  if (!method || !path) return null
  const item = ENDS_IN_PARAM.test(path)
  switch (method.toUpperCase()) {
    case 'POST':
      return item ? null : 'create'
    case 'GET':
      return item ? 'retrieve' : /\/search$/i.test(path) ? 'search' : 'list'
    case 'PATCH':
    case 'PUT':
      return 'update'
    case 'DELETE':
      return 'delete'
    default:
      return null
  }
}

function sdkOperationFrom(value: string | null): DocsMenuOperation | null {
  const last = value
    ?.split('.')
    .pop()
    ?.replace(/[^a-zA-Z]/g, '')
    .toLowerCase()
  switch (last) {
    case 'create':
      return 'create'
    case 'get':
    case 'retrieve':
      return 'retrieve'
    case 'update':
      return 'update'
    case 'list':
      return 'list'
    case 'delete':
      return 'delete'
    case 'search':
      return 'search'
    default:
      return null
  }
}

function sdkOperation(page: CatalogMenuPage): DocsMenuOperation | null {
  const identity = page.unitKey?.split(':').slice(1).join(':') ?? null
  return (
    sdkOperationFrom(identity?.split('/').pop() ?? null) ??
    sdkOperationFrom(page.title)
  )
}

const OPERATION_RANK: Record<DocsMenuOperation, number> = {
  object: 0,
  create: 1,
  retrieve: 2,
  update: 3,
  delete: 4,
  list: 5,
  search: 6,
}

type MenuItem = DocsSetMenu['groups'][number]['items'][number]
type Draft = { group: GroupRef; item: MenuItem; page: CatalogMenuPage | null }

function isHandWritten(page: CatalogPage): boolean {
  return page.unitKind === null && page.generator === null
}

function item(
  page: CatalogPage,
  extra: Partial<MenuItem> = {},
  includeArchived = false
): MenuItem {
  const sidebarLabel =
    'fields' in page
      ? text((page as CatalogMenuPage).fields, 'sidebarLabel')
      : null
  return {
    pageId: page.id,
    pageKey: page.key,
    title: page.title,
    label: sidebarLabel ?? page.title,
    summary: page.summary,
    anchor: null,
    operation: null,
    method: null,
    depth: 0,
    ...(includeArchived
      ? { archivedAt: page.archivedAt ? page.archivedAt.toISOString() : null }
      : {}),
    ...extra,
  }
}

const labelOf = (entry: MenuItem) => entry.label ?? entry.title

export function buildSetMenu(input: {
  entities: readonly CatalogEntity[]
  product: CatalogEntity | null
  setKey: DocsSetKey
  /** The reader-visible pages already selected for this product and doc set. */
  pages: readonly CatalogMenuPage[]
  /** The Project's config, for the order of top-level Guides. */
  categoryGroups: readonly string[]
  includeArchived?: boolean
}): DocsSetMenu {
  const includeArchived = Boolean(input.includeArchived)
  const menuItem = (page: CatalogPage, extra: Partial<MenuItem> = {}) =>
    item(page, extra, includeArchived)
  const pages = includeArchived
    ? input.pages
    : input.pages.filter((page) => page.archivedAt == null)
  const set = docsSetByKey(input.setKey)
  const placer = createPlacer(input.entities)
  const productId = input.product?.id ?? null
  const entityGroup = (
    page: CatalogPage,
    kind: string,
    includeSelf: boolean
  ): GroupRef | null => {
    const start = includeSelf
      ? page.entityId
      : (placer.byId.get(page.entityId ?? '')?.parentEntityId ?? null)
    for (const entity of walkUp(placer.byId, start, productId))
      if (entity.kind === kind) return groupRef(entity.name)
    return null
  }
  /** The Product Area above an api-resource group, as its category (D06). */
  const categoryOf = (page: CatalogPage): string | null => {
    const start = placer.byId.get(page.entityId ?? '')?.parentEntityId ?? null
    let resourceSeen = false
    for (const entity of walkUp(placer.byId, start, productId)) {
      if (entity.kind === 'api-resource') resourceSeen = true
      else if (resourceSeen && entity.kind === 'area') return entity.name
    }
    return null
  }
  /**
   * One menu item per operation of an endpoint page (D07): several when its
   * fields list several method and path pairs, each with its own anchor.
   */
  const endpointEntries = (
    page: CatalogMenuPage,
    groupFor: (path: string | null) => GroupRef,
    resourceName: string | null
  ): [GroupRef, MenuItem][] => {
    const operations = endpointOperations(page.fields)
    const virtual = operations.length > 1
    const list = operations.length
      ? operations
      : [
          {
            method: text(page.fields, 'method')?.toUpperCase() ?? '',
            path: text(page.fields, 'path') ?? '',
          },
        ]
    return list.map(({ method, path }) => {
      const operation = apiOperation(method || null, path || null)
      const { label, review } = apiOperationLabel({
        sidebarLabel: text(page.fields, 'sidebarLabel'),
        method: method || null,
        path: path || null,
        operation,
        summary: null,
        title: page.title,
        virtual,
        resourceName,
      })
      const needsAudience = page.endpoint?.review ?? false
      return [
        review && set.reference ? OTHER_OPERATIONS : groupFor(path || null),
        menuItem(page, {
          label,
          method: method || null,
          operation,
          anchor: virtual ? operationAnchor(method, path) : null,
          audience: page.endpoint?.audience ?? null,
          review: review ? 'label' : needsAudience ? 'audience' : null,
        }),
      ]
    })
  }
  const pagesById = new Map(pages.map((page) => [page.id, page]))
  const resourcePages = pages.filter((page) => page.unitKind === 'sdk-resource')
  const sdkGroupOfResource = (page: CatalogMenuPage) =>
    groupRef(text(page.fields, 'name') ?? page.title)

  function menuEntry(page: CatalogMenuPage): [GroupRef, MenuItem] {
    switch (set.grouping) {
      case 'none':
        return [{ key: set.key, title: set.label }, menuItem(page)]
      case 'area':
        return [entityGroup(page, 'area', true) ?? GENERAL, menuItem(page)]
      case 'subsystem':
        return [entityGroup(page, 'subsystem', true) ?? GENERAL, menuItem(page)]
      case 'owner': {
        const owner = text(page.fields, 'owner')
        return [owner ? groupRef(owner) : GENERAL, menuItem(page)]
      }
      case 'command': {
        const usage = text(page.fields, 'usage')
        const word = usage?.split(/\s+/)[1]
        return [word ? groupRef(word) : GENERAL, menuItem(page)]
      }
      case 'api-resource': {
        const method = text(page.fields, 'method')?.toUpperCase() ?? null
        const path = text(page.fields, 'path')
        const entityRef = entityGroup(page, 'api-resource', false)
        const group = entityRef
          ? { ...entityRef, category: categoryOf(page) }
          : (apiResourceFromPath(path) ?? GENERAL)
        const object = page.unitKind === 'data-model'
        return [
          group,
          menuItem(page, {
            method,
            operation: object ? 'object' : apiOperation(method, path),
          }),
        ]
      }
      case 'sdk-resource': {
        if (page.unitKind === 'sdk-resource')
          return [
            sdkGroupOfResource(page),
            menuItem(page, { operation: 'object' }),
          ]
        const sibling = resourcePages.find(
          (candidate) => page.entityId && candidate.entityId === page.entityId
        )
        const named = text(page.fields, 'resource')
        const group = sibling
          ? sdkGroupOfResource(sibling)
          : named
            ? groupRef(named)
            : GENERAL
        return [group, menuItem(page, { operation: sdkOperation(page) })]
      }
      case 'tool-group':
        return [
          page.title.includes('_') ? mcpToolGroupFromName(page.title) : GENERAL,
          menuItem(page),
        ]
    }
  }

  const drafts: Draft[] = []
  const push = (group: GroupRef, entry: MenuItem, page: CatalogMenuPage) =>
    drafts.push({ group, item: entry, page })

  for (const page of pages) {
    if (page.generator === 'openapi' && page.snapshot?.openapi) {
      for (const operation of page.snapshot.openapi) {
        const kind = apiOperation(operation.method, operation.path)
        const title =
          operation.summary?.trim() ||
          `${operation.method.toUpperCase()} ${operation.path}`
        const { label, review } = apiOperationLabel({
          sidebarLabel: null,
          method: operation.method,
          path: operation.path,
          operation: kind,
          summary: operation.summary,
          title,
          virtual: false,
        })
        push(
          review
            ? OTHER_OPERATIONS
            : (apiResourceFromPath(operation.path) ?? GENERAL),
          menuItem(page, {
            title,
            label,
            summary: null,
            anchor: operation.operationId,
            method: operation.method.toUpperCase(),
            operation: kind,
            audience: 'public',
            review: review ? 'label' : null,
          }),
          page
        )
      }
      continue
    }
    if (page.generator === 'error-catalog' && page.snapshot?.errors) {
      for (const error of page.snapshot.errors)
        push(
          { key: 'errors', title: 'Errors' },
          menuItem(page, {
            title: error.code,
            label: errorLabel(error.code),
            summary: error.message,
            anchor: error.code,
          }),
          page
        )
      continue
    }
    if (page.generator === 'mcp-tool-registry' && page.snapshot?.mcpTools) {
      for (const tool of page.snapshot.mcpTools)
        push(
          mcpToolGroupFromName(tool.name),
          menuItem(page, {
            title: tool.name,
            label: mcpToolLabel(tool.name, tool.description),
            summary: tool.description,
            anchor: tool.name,
          }),
          page
        )
      for (const operation of page.snapshot.mcpOperations ?? [])
        push(
          groupRef(`Operations: ${titleCase(operation.resource)}`),
          menuItem(page, {
            title: operation.id,
            label: operation.id,
            summary: operation.summary,
            anchor: operation.id,
          }),
          page
        )
      continue
    }
    if (page.unitKind === 'endpoint' && set.key === 'api-reference') {
      const entityRef = entityGroup(page, 'api-resource', false)
      for (const [group, entry] of endpointEntries(
        page,
        (path) =>
          entityRef
            ? { ...entityRef, category: categoryOf(page) }
            : (apiResourceFromPath(path) ?? GENERAL),
        entityRef?.title ?? null
      ))
        push(group, entry, page)
      continue
    }
    if (page.unitKind === 'endpoint' && set.key === 'internals') {
      const group = groupRef(page.endpoint?.group ?? INTERNAL_ROUTES)
      for (const [, entry] of endpointEntries(page, () => group, null))
        push(group, entry, page)
      continue
    }
    push(...menuEntry(page), page)
  }

  // Hand-written pages keep their tree beneath the page they were written under.
  const eligibleParent = (page: CatalogPage): CatalogMenuPage | null => {
    if (!isHandWritten(page) || !page.parentPageId) return null
    const parent = pagesById.get(page.parentPageId)
    return parent && isHandWritten(parent) ? parent : null
  }
  const onCycle = (page: CatalogPage): boolean => {
    const seen = new Set<string>([page.id])
    let current = eligibleParent(page)
    for (let step = 0; current && step <= pages.length; step += 1) {
      if (current.id === page.id) return true
      if (seen.has(current.id)) return false
      seen.add(current.id)
      current = eligibleParent(current)
    }
    return false
  }
  const parentOf = (page: CatalogPage) =>
    onCycle(page) ? null : eligibleParent(page)

  const children = new Map<string, CatalogMenuPage[]>()
  for (const draft of drafts) {
    const parent = draft.page ? parentOf(draft.page) : null
    if (draft.page && parent)
      children.set(parent.id, [...(children.get(parent.id) ?? []), draft.page])
  }
  const draftOf = new Map<string, Draft>()
  for (const draft of drafts) if (draft.page) draftOf.set(draft.page.id, draft)
  const categoryRank = (draft: Draft): number => {
    if (productId !== null || set.key !== 'guides' || !draft.page)
      return Number.MAX_SAFE_INTEGER
    if (!isHandWritten(draft.page)) return Number.MAX_SAFE_INTEGER
    const index = input.categoryGroups.findIndex(
      (title) =>
        title.trim().toLowerCase() === labelOf(draft.item).trim().toLowerCase()
    )
    return index < 0 ? Number.MAX_SAFE_INTEGER : index
  }
  const operationRank = (entry: MenuItem) =>
    entry.operation === null ? 7 : OPERATION_RANK[entry.operation]
  const compareDraft = (a: Draft, b: Draft) => {
    if (set.reference)
      return (
        operationRank(a.item) - operationRank(b.item) ||
        compareName(labelOf(a.item), labelOf(b.item))
      )
    return (
      categoryRank(a) - categoryRank(b) ||
      compareOrder(
        a.page?.navigationOrder ?? null,
        b.page?.navigationOrder ?? null
      ) ||
      compareName(labelOf(a.item), labelOf(b.item))
    )
  }

  const byGroup = new Map<string, { ref: GroupRef; drafts: Draft[] }>()
  for (const draft of drafts) {
    if (draft.page && parentOf(draft.page)) continue
    const entry = byGroup.get(draft.group.key) ?? {
      ref: draft.group,
      drafts: [],
    }
    entry.drafts.push(draft)
    byGroup.set(draft.group.key, entry)
  }
  const subtree = (page: CatalogMenuPage, depth: number): MenuItem[] =>
    [...(children.get(page.id) ?? [])]
      .sort(
        (a, b) =>
          compareOrder(a.navigationOrder, b.navigationOrder) ||
          compareName(
            text(a.fields, 'sidebarLabel') ?? a.title,
            text(b.fields, 'sidebarLabel') ?? b.title
          )
      )
      .flatMap((child) => [
        { ...(draftOf.get(child.id)?.item ?? menuItem(child)), depth },
        ...subtree(child, depth + 1),
      ])

  const groups: DocsSetMenu['groups'] = [...byGroup.values()]
    .map(({ ref, drafts: members }) => ({
      key: ref.key,
      title: ref.title,
      ...(ref.category ? { category: ref.category } : {}),
      items: [...members]
        .sort(compareDraft)
        .flatMap((draft) => [
          draft.item,
          ...(draft.page ? subtree(draft.page, 1) : []),
        ]),
    }))
    .sort((a, b) => {
      const rank = (group: { key: string }) =>
        group.key === 'errors' && set.key === 'api-reference'
          ? 3
          : group.key === OTHER_OPERATIONS.key
            ? 2
            : group.key === GENERAL.key
              ? 1
              : 0
      // Categories (Product Areas) keep their resources together; resources
      // without one come first.
      const category = (group: { category?: string | null }) =>
        group.category ?? ''
      return (
        rank(a) - rank(b) ||
        compareName(category(a), category(b)) ||
        compareName(a.title, b.title)
      )
    })

  if (set.key === 'api-reference') {
    const basics = basicsGroup(pages, includeArchived)
    if (basics) groups.unshift(basics)
  }
  return {
    object: 'projects.docs-set',
    product: input.product
      ? {
          entityId: input.product.id,
          key: input.product.key,
          name: input.product.name,
        }
      : null,
    set: { key: set.key, label: set.label, reference: set.reference },
    groups,
  }
}

/** `Basics` (D28): generated Introduction and Authentication, and Errors when catalogued. */
function basicsGroup(
  pages: readonly CatalogMenuPage[],
  includeArchived = false
): DocsSetMenu['groups'][number] | null {
  const openapi = sortedByNavigation(
    pages.filter((page) => page.generator === 'openapi')
  )[0]
  if (!openapi) return null
  const errors = sortedByNavigation(
    pages.filter((page) => page.generator === 'error-catalog')
  )[0]
  return {
    key: 'basics',
    title: 'Basics',
    items: [
      item(
        openapi,
        {
          title: 'Introduction',
          label: 'Introduction',
          summary: null,
          anchor: 'introduction',
        },
        includeArchived
      ),
      item(
        openapi,
        {
          title: 'Authentication',
          label: 'Authentication',
          summary: null,
          anchor: 'authentication',
        },
        includeArchived
      ),
      ...(errors
        ? [
            item(
              errors,
              {
                title: 'Errors',
                label: 'Errors',
                summary: null,
                anchor: 'errors',
              },
              includeArchived
            ),
          ]
        : []),
    ],
  }
}

/** Operations of a stored OpenAPI snapshot, or null when it does not parse. */
export function openApiOperationsFrom(
  value: unknown
): OpenApiOperation[] | null {
  const parsed = openApiSnapshotSchema.safeParse(value)
  if (!parsed.success) return null
  return parsed.data.operations.map((operation) => ({
    operationId: operation.operationId,
    method: operation.method,
    path: operation.path,
    summary: operation.summary?.trim() || null,
  }))
}

/** Codes of a stored error catalog snapshot, without removed ones. */
export function errorCodesFrom(value: unknown): ErrorCode[] | null {
  const parsed = errorCatalogSnapshotSchema.safeParse(value)
  if (!parsed.success) return null
  return parsed.data.errors
    .filter((error) => error.state !== 'removed')
    .map((error) => ({ code: error.code, message: error.message }))
}

/** Tools of a stored MCP tool registry snapshot, or null when it does not parse. */
export function mcpToolsFrom(value: unknown): McpTool[] | null {
  const parsed = mcpRegistrySnapshotSchema.safeParse(value)
  if (!parsed.success) return null
  return parsed.data.tools.map((tool) => ({
    name: tool.name,
    description: tool.description?.trim() || null,
  }))
}

/** Operations of a stored MCP tool registry snapshot, or null when it does not parse. */
export function mcpOperationsFrom(value: unknown): McpOperation[] | null {
  const parsed = mcpRegistrySnapshotSchema.safeParse(value)
  if (!parsed.success) return null
  return (parsed.data.operations ?? []).map((operation) => ({
    id: operation.id,
    resource: operation.resource,
    summary: operation.summary.trim(),
  }))
}
