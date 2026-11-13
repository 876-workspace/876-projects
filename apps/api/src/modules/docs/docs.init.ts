import {
  DOCS_INIT_MAX_STUBS,
  SOFTWARE_CONTAINER_SHAPE,
  docsInitResultSchema,
  docsUnitKey,
  normalizeRepositoryPath,
  type DocsInitInput,
  type DocsInitResult,
} from '@876/projects/contracts'
import { getError } from '../../http/errors.js'
import * as delivery from '../delivery/index.js'
import * as projects from '../projects/index.js'
import * as tenants from '../tenants/index.js'
import * as software from '../software/index.js'
import * as repository from './docs.init.repository.js'
import type { InitPlan } from './docs.init.repository.js'

export const STUB_SECTION = {
  key: 'not-yet-documented',
  title: 'Not yet documented',
  markdown:
    'This page fills in as agents change this code. Its source is mapped; nothing has been written about it yet.',
} as const

const slug = (value: string) =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

/** Strip an npm scope, then slugify; `@876/projects-api` becomes `projects-api`. */
export function entitySlug(name: string, path: string): string {
  const unscoped = name.replace(/^@[^/]+\//, '')
  return (
    slug(unscoped) ||
    slug(path.split('/').pop() ?? '') ||
    'project'
  ).slice(0, 80)
}

/** First meaningful path segment; versions and an `api` prefix are skipped. */
export function routeGroup(route: string): string {
  const segments = route
    .split(/[?#]/)[0]!
    .split('/')
    .filter(Boolean)
    .map((segment) => segment.replace(/[{}:]/g, ''))
  const meaningful = segments.find(
    (segment) => !/^(?:v\d+|api)$/i.test(segment) && slug(segment)
  )
  return meaningful ? slug(meaningful) : 'root'
}

export function planInit(input: DocsInitInput): InitPlan {
  const containers = input.profile.containers
  const hasNested = containers.some((c) => c.path !== '.')
  const names = new Map((input.names ?? []).map((n) => [n.container, n]))
  const skipped: DocsInitResult['skipped'] = []
  const used = new Set<string>()
  const entities: InitPlan['entities'] = []
  for (const container of containers) {
    if (container.path === '.' && hasNested) {
      skipped.push({
        container: container.path,
        reason: 'Workspace root; its packages are mapped individually.',
      })
      continue
    }
    const mapping = SOFTWARE_CONTAINER_SHAPE[container.type]
    if ('skip' in mapping) {
      skipped.push({ container: container.path, reason: mapping.skip })
      continue
    }
    if (container.path !== '.') {
      try {
        normalizeRepositoryPath(container.path)
      } catch {
        skipped.push({
          container: container.path,
          reason: 'Not a repository-relative directory.',
        })
        continue
      }
    }
    let key = entitySlug(container.name, container.path)
    if (used.has(key))
      key = `${key}-${slug(container.path) || 'root'}`.slice(0, 100)
    if (used.has(key)) {
      skipped.push({
        container: container.path,
        reason: `Entity key "${key}" is already used by another container.`,
      })
      continue
    }
    used.add(key)
    const given = names.get(container.path)
    const stubs: InitPlan['entities'][number]['stubs'] = [
      {
        kind: 'overview',
        unitKey: docsUnitKey('overview', container.path, 'overview'),
        title: container.name,
      },
    ]
    entities.push({
      container: container.path,
      name: container.name,
      key,
      kind: mapping.kind,
      profile: mapping.profile,
      anchor:
        given?.manifest ??
        (container.path === '.' ? 'package.json' : container.path),
      stubs,
    })
  }
  // Reserve container overviews, then catalog overviews, before detail pages.
  let budget = DOCS_INIT_MAX_STUBS - entities.length
  const containersPlanned = [...entities]
  for (const entity of containersPlanned) {
    const modules = names.get(entity.container)?.modules ?? []
    if (!modules.length) continue
    if (entity.kind !== 'application') {
      skipped.push({
        container: entity.container,
        reason: 'Product modules apply to applications only.',
      })
      continue
    }
    let omitted = 0
    let duplicates = 0
    for (const item of modules) {
      const key = `${entity.key}-${item.key}`
      if (used.has(key)) {
        duplicates++
        continue
      }
      if (budget <= 0) {
        omitted++
        continue
      }
      used.add(key)
      budget--
      entities.push({
        container: entity.container,
        name: item.label,
        key,
        kind: 'area',
        profile: 'product-feature',
        anchor: entity.anchor,
        parentKey: entity.key,
        summary: item.description,
        attributes: { moduleKey: item.key },
        stubs: [
          {
            kind: 'overview',
            unitKey: docsUnitKey(
              'overview',
              entity.container,
              `area-${item.key}`
            ),
            title: item.label,
          },
        ],
      })
    }
    if (omitted)
      skipped.push({
        container: entity.container,
        reason: `Stub cap of ${DOCS_INIT_MAX_STUBS} reached; ${omitted} product areas were not planned.`,
      })
    if (duplicates)
      skipped.push({
        container: entity.container,
        reason: `${duplicates} product modules had duplicate entity keys.`,
      })
  }
  for (const entity of containersPlanned) {
    const wanted = planDetails(input, entity.container)
    const kept = wanted.slice(0, Math.max(0, budget))
    budget -= kept.length
    entity.stubs.push(...kept)
    if (kept.length < wanted.length)
      skipped.push({
        container: entity.container,
        reason: `Stub cap of ${DOCS_INIT_MAX_STUBS} reached; ${wanted.length - kept.length} detail pages were not planned.`,
      })
  }
  return { entities, skipped }
}

function planDetails(input: DocsInitInput, container: string) {
  const given = (input.names ?? []).find((n) => n.container === container)
  const out: InitPlan['entities'][number]['stubs'] = []
  for (const model of new Set(given?.models ?? []))
    out.push({
      kind: 'data-model',
      unitKey: docsUnitKey('data-model', container, model),
      title: model,
    })
  for (const group of new Set((given?.routes ?? []).map(routeGroup)))
    out.push({
      kind: 'endpoint',
      unitKey: docsUnitKey('endpoint', container, group),
      title: `${group} endpoints`,
    })
  return out
}

export async function initDocs(
  organizationId: string,
  projectRef: string,
  input: DocsInitInput
) {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const project = await projects.resolveProject(tenant.id, projectRef)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  if (!(await software.softwareModuleEnabled(tenant.id)))
    return { data: null, error: getError('projects/software-disabled') }
  const repositoryId = input.repositoryId ?? null
  if (repositoryId) {
    const linked = await delivery.listProjectRepositories(
      organizationId,
      project.id
    )
    if (linked.error) return { data: null, error: linked.error }
    if (!linked.data.some((item) => item.repositoryId === repositoryId))
      return {
        data: null,
        error: getError('projects/project-repository-not-found'),
      }
  }
  const plan = planInit(input)
  const outcome = await repository.applyPlan({
    tenantId: tenant.id,
    projectId: project.id,
    repositoryId,
    plan,
    dryRun: input.dryRun === true,
    section: STUB_SECTION,
  })
  return {
    data: docsInitResultSchema.parse({
      entities: outcome.entities,
      stubs: outcome.stubs,
      skipped: plan.skipped,
      dryRun: input.dryRun === true,
    }),
    error: null,
  }
}
