import {
  docsDiscoveryResultSchema,
  type DocsContractEntity,
  type DocsDiscoveryAdapter,
  type DocsDiscoveryResult,
  type DocsDiscoverySettings,
} from '@876/projects/contracts'
import { ERRORS_ADAPTER, discoverErrors } from './errors.js'
import {
  EXPRESS_ROUTES_ADAPTER,
  discoverExpressRoutes,
  expressEntities,
} from './express-routes.js'
import { linkImplementations } from './link.js'
import {
  NEXTJS_ROUTES_ADAPTER,
  discoverNextRoutes,
  nextEntities,
} from './nextjs-routes.js'
import { OPENAPI_ADAPTER, openApiEntities } from './openapi.js'
import {
  DISCOVERY_IGNORED_DIRS,
  listSourceFiles,
  readSource,
  resolveRoot,
} from './shared.js'
import {
  TYPESCRIPT_SDK_ADAPTER,
  discoverTypescriptSdk,
  sdkEntities,
} from './typescript-sdk.js'

export const SOURCE_DISCOVERY_ADAPTERS = [
  TYPESCRIPT_SDK_ADAPTER,
  EXPRESS_ROUTES_ADAPTER,
  NEXTJS_ROUTES_ADAPTER,
  OPENAPI_ADAPTER,
  ERRORS_ADAPTER,
] as const satisfies readonly DocsDiscoveryAdapter[]
export type SourceDiscoveryAdapter = (typeof SOURCE_DISCOVERY_ADAPTERS)[number]

const OPENAPI_FILE = /(?:^|\/)openapi[^/]*\.(?:json|ya?ml)$/i

type PackageJson = {
  name?: string
  dependencies?: Record<string, string>
  devDependencies?: Record<string, string>
  peerDependencies?: Record<string, string>
}

function containerOf(path: string): string {
  return path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '.'
}

function within(path: string, container: string): boolean {
  return (
    container === '.' || path === container || path.startsWith(`${container}/`)
  )
}

/** The innermost package directory holding a path. */
export function owningContainer(path: string, containers: readonly string[]) {
  return (
    [...containers]
      .filter((container) => within(path, container))
      .sort((a, b) => b.length - a.length)[0] ?? '.'
  )
}

/** Which adapters run: policy switches win; every source adapter runs by default. */
export function enabledAdapters(
  requested: readonly string[] | undefined,
  policy?: Pick<DocsDiscoverySettings, 'adapters'> | null
): SourceDiscoveryAdapter[] {
  return SOURCE_DISCOVERY_ADAPTERS.filter(
    (adapter) =>
      (!requested || requested.includes(adapter)) &&
      policy?.adapters?.[adapter] !== false
  )
}

/**
 * Runs the source discovery adapters over a repository on this machine and
 * returns contract entities, their relations and what could not be linked.
 * No server, no credentials and no model calls.
 */
export async function runDiscovery(input: {
  directory: string
  adapters?: readonly string[]
  openapiFiles?: readonly string[]
  policy?: DocsDiscoverySettings | null
  /** Only containers holding one of these paths run (docs.check). */
  changedPaths?: readonly string[]
}): Promise<DocsDiscoveryResult> {
  const root = await resolveRoot(input.directory)
  const adapters = enabledAdapters(input.adapters, input.policy)
  const excluded = input.policy?.excludedPaths ?? []
  const manifests = (
    await listSourceFiles(root, '.', (path) =>
      /(?:^|\/)package\.json$/.test(path)
    )
  ).filter(
    (path) =>
      !path.split('/').some((segment) => DISCOVERY_IGNORED_DIRS.has(segment)) &&
      !excluded.some((prefix) => within(path, prefix))
  )
  const allContainers = manifests.map(containerOf)
  const sourceRoots = input.policy?.sourceRoots ?? []
  let containers = allContainers.filter(
    (container) =>
      sourceRoots.length === 0 ||
      sourceRoots.some((prefix) => within(container, prefix))
  )
  if (input.changedPaths) {
    const touched = new Set(
      input.changedPaths.map((path) => owningContainer(path, allContainers))
    )
    containers = containers.filter((container) => touched.has(container))
  }
  const entities: DocsContractEntity[] = []
  const packages: DocsDiscoveryResult['packages'] = []
  const warnings: string[] = []
  for (const container of containers) {
    const manifestPath =
      container === '.' ? 'package.json' : `${container}/package.json`
    let pkg: PackageJson = {}
    try {
      pkg = JSON.parse(
        (await readSource(root, manifestPath)) ?? '{}'
      ) as PackageJson
    } catch {
      warnings.push(`${manifestPath}: not valid JSON`)
      continue
    }
    const deps = {
      ...pkg.peerDependencies,
      ...pkg.devDependencies,
      ...pkg.dependencies,
    }
    const nested = (path: string) =>
      owningContainer(path, allContainers) === container
    if (adapters.includes(TYPESCRIPT_SDK_ADAPTER)) {
      try {
        const override = input.policy?.sdkOverrides?.[container]
        const sdk = await discoverTypescriptSdk({
          root,
          container,
          ...(override ? { override } : {}),
        })
        if (sdk) {
          packages.push({
            path: container,
            name: sdk.packageName,
            sdk: sdk.classification.sdk,
            reason: sdk.classification.reason,
          })
          warnings.push(...sdk.warnings)
          entities.push(...sdkEntities(sdk))
        }
      } catch (error) {
        warnings.push(
          `${container}: TypeScript SDK discovery failed: ${error instanceof Error ? error.message : 'unknown error'}`
        )
      }
    }
    if (adapters.includes(EXPRESS_ROUTES_ADAPTER) && deps.express) {
      const files = (await listSourceFiles(root, container)).filter(nested)
      const found = await discoverExpressRoutes({ root, container, files })
      warnings.push(...found.warnings)
      entities.push(...expressEntities(container, found.routes))
    }
    if (adapters.includes(NEXTJS_ROUTES_ADAPTER) && deps.next) {
      const routes = (await discoverNextRoutes({ root, container })).filter(
        (route) => nested(route.source)
      )
      entities.push(...nextEntities(container, routes))
    }
  }
  const configuredOpenApi = [
    ...(input.policy?.openapiFiles ?? []),
    ...(input.openapiFiles ?? []),
  ]
  const openapiFiles = [
    ...new Set(
      configuredOpenApi.length
        ? configuredOpenApi
        : (
            await listSourceFiles(root, '.', (path) => OPENAPI_FILE.test(path))
          ).filter((path) => !excluded.some((prefix) => within(path, prefix)))
    ),
  ]
  if (adapters.includes(OPENAPI_ADAPTER)) {
    for (const file of openapiFiles) {
      const container = owningContainer(file, allContainers)
      if (input.changedPaths && !containers.includes(container)) continue
      try {
        entities.push(...(await openApiEntities({ root, container, file })))
      } catch (error) {
        warnings.push(
          `${file}: ${error instanceof Error ? error.message : 'cannot read the OpenAPI file'}`
        )
      }
    }
  }
  const unique = new Map<string, DocsContractEntity>()
  for (const entity of entities)
    if (!unique.has(entity.key)) unique.set(entity.key, entity)
    else warnings.push(`${entity.key}: found twice; the first one is kept`)
  const linked = linkImplementations([...unique.values()])
  let contracts = linked.entities
  let references: DocsDiscoveryResult['references'] = []
  if (adapters.includes(ERRORS_ADAPTER)) {
    // Registries are read across the repository so a touched endpoint can
    // raise a code defined elsewhere; only touched containers' errors post.
    const files: string[] = []
    for (const container of allContainers)
      files.push(
        ...(await listSourceFiles(root, container)).filter(
          (path) =>
            owningContainer(path, allContainers) === container &&
            !excluded.some((prefix) => within(path, prefix))
        )
      )
    const found = await discoverErrors({
      root,
      files,
      openapiFiles,
      entities: contracts,
      ownedPrefixes: input.policy?.errorPrefixes ?? [],
      containerOf: (path) => owningContainer(path, allContainers),
      warnings,
    })
    contracts = found.entities.filter(
      (entity) =>
        entity.kind !== 'error' || containers.includes(entity.container)
    )
    references = found.references
  }
  const counts: Record<string, number> = {}
  for (const entity of contracts)
    counts[entity.kind] = (counts[entity.kind] ?? 0) + 1
  return docsDiscoveryResultSchema.parse({
    object: 'projects.docs-discovery',
    adapters,
    packages,
    containers,
    entities: contracts,
    unmatched: linked.unmatched,
    counts,
    references,
    warnings,
  })
}

export { discoverExpressRoutes } from './express-routes.js'
export { discoverNextRoutes } from './nextjs-routes.js'
export {
  discoverTypescriptSdk,
  sdkReferenceSnapshot,
} from './typescript-sdk.js'
