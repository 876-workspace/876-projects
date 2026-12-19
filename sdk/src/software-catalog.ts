import { parse as parseYaml } from 'yaml'

import { normalizeRepositoryPath } from './software-path.js'
import {
  softwareSeedInputSchema,
  type SoftwareCatalogEntityInput,
  type SoftwareCatalogRelationInput,
  type SoftwareSeedInput,
  type SoftwareSeedRoot,
  type SoftwareSeedRootKind,
} from './types/software.js'

const MAX_ENTITIES = 500
const MAX_RELATIONS = 1000
const MAX_ROOTS = 200
const MAX_ROUTES_PER_ENTITY = 40

const IGNORED_SEGMENTS = new Set([
  'node_modules',
  '.git',
  '.next',
  '.turbo',
  'dist',
  'build',
  'coverage',
  '__fixtures__',
  '__mocks__',
  'generated',
])

export type CatalogSourceFile = {
  path: string
  content?: string
}

export type CollectSoftwareCatalogInput = {
  files: ReadonlyMap<string, string> | readonly CatalogSourceFile[]
  commit?: string | null
  repositoryId?: string | null
  complete?: boolean
  application?: {
    key?: string
    name?: string
    path?: string
  }
}

export type CollectSoftwareCatalogOutput = {
  payload: SoftwareSeedInput
  counts: {
    workspacePackages: number
    productModules: number
    expressRoutes: number
    prismaModels: number
    jobs: number
    nextjsRoutes: number
    importDependencies: number
  }
}

function isIgnoredPath(path: string): boolean {
  const segments = path.split('/')
  return segments.some((segment) => IGNORED_SEGMENTS.has(segment))
}

function isTestFile(path: string): boolean {
  return /(?:^|\/)(?:__tests__|tests?)\/|(?:\.(?:test|spec)|\.d)\.(?:ts|tsx|js|jsx|mjs|cjs)$/.test(
    path
  )
}

/**
 * Returns true when a changed path on the default branch can change the
 * discovered software catalog (workspace packages, Express routes, Prisma
 * models, jobs, Next.js routes, `modules.ts`, or module boundaries).
 */
export function isSoftwareCatalogTriggerPath(rawPath: string): boolean {
  const path = rawPath.trim().replace(/^\/+/, '')
  if (!path || isIgnoredPath(path) || isTestFile(path)) return false
  if (path === 'pnpm-workspace.yaml' || path === 'package.json') return true
  if (path.endsWith('/package.json')) return true
  if (path.endsWith('.prisma')) return true
  if (/(?:^|\/)modules\.ts$/.test(path)) return true
  if (/(?:^|\/)[^/]+\.routes\.(?:ts|js)$/.test(path)) return true
  if (/(?:^|\/)routes\/[^/]+\.(?:ts|js)$/.test(path)) return true
  if (
    /(?:^|\/)(?:workers?|jobs?|cron|queues?)\/[^/]+\.(?:ts|js|mjs|cjs)$/.test(
      path
    )
  ) {
    return true
  }
  if (
    /(?:^|\/)[^/]+(?:\.|[-_])(?:worker|job|cron|queue|scheduler|refresh)\.(?:ts|js|mjs|cjs)$/.test(
      path
    )
  ) {
    return true
  }
  if (
    /(?:^|\/)(?:src\/)?app\/(?:.+\/)?(?:page\.(?:tsx|ts|jsx|js)|route\.(?:ts|js))$/.test(
      path
    )
  ) {
    return true
  }
  return false
}

function slugKey(raw: string, fallback = 'entity'): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  const prefixed = /^[a-z]/.test(cleaned) ? cleaned : `m-${cleaned || fallback}`
  return prefixed.slice(0, 100).replace(/-+$/g, '') || fallback
}

const UPPERCASE_ACRONYMS = new Set([
  'ai',
  'api',
  'sdk',
  'cli',
  'ui',
  'mcp',
  'sso',
  'oidc',
  'mfa',
  'pdf',
  'csv',
  'sql',
  'http',
  'url',
  'id',
  'crm',
  'hr',
  'rbac',
  'sla',
])

function humanizeSegment(segment: string): string {
  const cleaned = segment
    .replace(/^@[^/]+\//, '')
    .replace(
      /(?:\.|[-_])(?:routes?|worker|job|cron|queue|scheduler|refresh|controller|service)$/i,
      ''
    )
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .trim()
  if (!cleaned) return 'Root'
  return cleaned
    .split(/\s+/)
    .map((word) => {
      const lower = word.toLowerCase()
      if (UPPERCASE_ACRONYMS.has(lower)) return lower.toUpperCase()
      return word.charAt(0).toUpperCase() + word.slice(1)
    })
    .join(' ')
}

function globMatchesDir(pattern: string, dirPath: string): boolean {
  const normalizedPattern = pattern
    .trim()
    .replace(/^\.\//, '')
    .replace(/\/+$/, '')
  if (!normalizedPattern || normalizedPattern.startsWith('!')) return false
  if (normalizedPattern === '.' || normalizedPattern === '*') {
    return !dirPath.includes('/')
  }
  const escaped = normalizedPattern
    .replace(/[.+?^${}()|*[\]\\]/g, '\\$&')
    .replace(/\\\*\\\*/g, '.*')
    .replace(/\\\*/g, '[^/]+')
  return new RegExp(`^${escaped}$`).test(dirPath)
}

function parseWorkspacePatterns(fileMap: ReadonlyMap<string, string>): string[] {
  const patterns: string[] = []
  const excluded: string[] = []

  const workspaceYaml = fileMap.get('pnpm-workspace.yaml')
  if (workspaceYaml) {
    try {
      const parsed = parseYaml(workspaceYaml) as { packages?: unknown } | null
      if (parsed && Array.isArray(parsed.packages)) {
        for (const item of parsed.packages) {
          if (typeof item !== 'string') continue
          const trimmed = item.trim()
          if (trimmed.startsWith('!')) excluded.push(trimmed.slice(1))
          else if (trimmed) patterns.push(trimmed)
        }
      }
    } catch {
      // Malformed workspace YAML is ignored deterministically.
    }
  }

  const rootPkgText = fileMap.get('package.json')
  if (rootPkgText) {
    try {
      const pkg = JSON.parse(rootPkgText) as {
        workspaces?: string[] | { packages?: string[] }
      }
      const list = Array.isArray(pkg.workspaces)
        ? pkg.workspaces
        : Array.isArray(pkg.workspaces?.packages)
          ? pkg.workspaces.packages
          : []
      for (const item of list) {
        if (typeof item !== 'string') continue
        const trimmed = item.trim()
        if (trimmed.startsWith('!')) excluded.push(trimmed.slice(1))
        else if (trimmed) patterns.push(trimmed)
      }
    } catch {
      // Malformed root package.json is ignored deterministically.
    }
  }

  return patterns.filter((p) => !excluded.includes(p))
}

type ParsedPackageJson = {
  dir: string
  path: string
  name: string
  description: string | null
  hasExports: boolean
  hasBin: boolean
  /** `"876": { "kind": "sdk" | "package" }` in package.json. */
  declaredKind: 'sdk' | 'package' | null
  deps: Record<string, string>
  devDeps: Record<string, string>
  peerDeps: Record<string, string>
}

function parsePackageJson(path: string, content: string): ParsedPackageJson | null {
  try {
    const raw = JSON.parse(content) as Record<string, unknown>
    const dir = path === 'package.json' ? '.' : path.replace(/\/package\.json$/, '')
    const name =
      typeof raw.name === 'string' && raw.name.trim()
        ? raw.name.trim()
        : dir === '.'
          ? 'app'
          : dir.split('/').at(-1) ?? 'package'
    const description =
      typeof raw.description === 'string' && raw.description.trim()
        ? raw.description.trim().slice(0, 600)
        : null
    const deps =
      raw.dependencies && typeof raw.dependencies === 'object'
        ? (raw.dependencies as Record<string, string>)
        : {}
    const devDeps =
      raw.devDependencies && typeof raw.devDependencies === 'object'
        ? (raw.devDependencies as Record<string, string>)
        : {}
    const peerDeps =
      raw.peerDependencies && typeof raw.peerDependencies === 'object'
        ? (raw.peerDependencies as Record<string, string>)
        : {}
    const hasExports = Boolean(
      raw.exports &&
        typeof raw.exports === 'object' &&
        Object.keys(raw.exports as Record<string, unknown>).length > 0
    )
    const hasBin = Boolean(
      typeof raw.bin === 'string' ||
        (raw.bin &&
          typeof raw.bin === 'object' &&
          Object.keys(raw.bin as Record<string, unknown>).length > 0)
    )
    const declared =
      raw['876'] && typeof raw['876'] === 'object'
        ? (raw['876'] as { kind?: unknown }).kind
        : undefined
    return {
      dir,
      path,
      name,
      description,
      hasExports,
      hasBin,
      declaredKind:
        declared === 'sdk' || declared === 'package' ? declared : null,
      deps,
      devDeps,
      peerDeps,
    }
  } catch {
    return null
  }
}

function classifyPackageRoot(pkg: ParsedPackageJson): {
  rootKind: SoftwareSeedRootKind
  kind: SoftwareCatalogEntityInput['kind']
  profile: SoftwareCatalogEntityInput['profile']
} {
  const allDeps = new Set([
    ...Object.keys(pkg.deps),
    ...Object.keys(pkg.peerDeps),
  ])
  // A package that declares `"876": { "kind": ... }` is taken at its word (D06).
  if (pkg.declaredKind === 'sdk')
    return { rootKind: 'sdk', kind: 'package', profile: 'sdk-library' }
  if (pkg.declaredKind === 'package')
    return { rootKind: 'package', kind: 'package', profile: 'sdk-library' }
  if (allDeps.has('next') || allDeps.has('react-native')) {
    return { rootKind: 'app', kind: 'application', profile: 'product-feature' }
  }
  if (
    allDeps.has('express') ||
    allDeps.has('fastify') ||
    allDeps.has('@modelcontextprotocol/server') ||
    /(?:^|\/)(?:api|server|mcp)$/.test(pkg.dir)
  ) {
    return { rootKind: 'service', kind: 'service', profile: 'http-api' }
  }
  if (pkg.hasBin && !pkg.hasExports) {
    return { rootKind: 'app', kind: 'application', profile: 'cli' }
  }
  if (/(?:^|\/)sdk$/.test(pkg.dir) || pkg.hasExports) {
    return { rootKind: 'sdk', kind: 'package', profile: 'sdk-library' }
  }
  if (pkg.dir.startsWith('apps/')) {
    return { rootKind: 'app', kind: 'application', profile: 'product-feature' }
  }
  return { rootKind: 'package', kind: 'package', profile: 'sdk-library' }
}

type DiscoveredProductModule = {
  key: string
  label: string
  description: string | null
  path: string
}

/**
 * Deterministically parses `modules.ts` catalogs declaring product modules
 * with `{ key: '...', label: '...', description: '...' }`.
 */
export function extractProductModules(
  path: string,
  content: string
): DiscoveredProductModule[] {
  const results: DiscoveredProductModule[] = []
  const seen = new Set<string>()
  const blockPattern = /\{([^{}]{10,1200})\}/g
  let match: RegExpExecArray | null
  while ((match = blockPattern.exec(content)) !== null) {
    const body = match[1] ?? ''
    const keyMatch = /\bkey\s*:\s*['"]([a-z][a-z0-9-]*)['"]/.exec(body)
    const labelMatch =
      /\b(?:label|name)\s*:\s*['"]([^'"\n]{1,120})['"]/.exec(body)
    if (!keyMatch?.[1] || !labelMatch?.[1]) continue
    const descMatch =
      /\bdescription\s*:\s*(?:\n\s*)?['"]([^'"\n]{1,400})['"]/.exec(body)
    const modKey = keyMatch[1].trim()
    if (seen.has(modKey)) continue
    seen.add(modKey)
    results.push({
      key: modKey,
      label: labelMatch[1].trim(),
      description: descMatch?.[1]?.trim() ?? null,
      path,
    })
  }
  return results
}

type DiscoveredExpressRoutes = {
  path: string
  routes: string[]
}

/**
 * Deterministically extracts HTTP route definitions from Express router files.
 */
export function extractExpressRoutes(
  path: string,
  content: string
): DiscoveredExpressRoutes | null {
  const routes: string[] = []
  const seen = new Set<string>()
  const singlePattern =
    /\b(?:router|app)\.(get|post|put|patch|delete|options|head)\s*\(\s*['"]([^'"\n]+)['"]/gi
  let match: RegExpExecArray | null
  while ((match = singlePattern.exec(content)) !== null) {
    const entry = `${match[1]!.toUpperCase()} ${match[2]!.trim()}`
    if (!seen.has(entry)) {
      seen.add(entry)
      routes.push(entry)
    }
  }
  const arrayPattern =
    /\b(?:router|app)\.(get|post|put|patch|delete)\s*\(\s*\[([^\]]+)\]/gi
  while ((match = arrayPattern.exec(content)) !== null) {
    const method = match[1]!.toUpperCase()
    const pathMatches = match[2]!.matchAll(/['"]([^'"\n]+)['"]/g)
    for (const item of pathMatches) {
      const entry = `${method} ${item[1]!.trim()}`
      if (!seen.has(entry)) {
        seen.add(entry)
        routes.push(entry)
      }
    }
  }
  if (routes.length === 0) return null
  routes.sort((a, b) => a.localeCompare(b))
  return { path, routes: routes.slice(0, MAX_ROUTES_PER_ENTITY) }
}

export type DiscoveredPrismaModel = {
  name: string
  table: string | null
  path: string
  relationTargets: string[]
}

function stripLineComment(line: string): string {
  let inQuotes = false
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i]
    if (ch === '"' && line[i - 1] !== '\\') {
      inQuotes = !inQuotes
      continue
    }
    if (!inQuotes && ch === '/' && line[i + 1] === '/') {
      return line.slice(0, i).trim()
    }
  }
  return line.trim()
}

/**
 * Deterministically parses Prisma model declarations (`model Name { ... }`),
 * their mapped database table (`@@map`), and referenced relation targets.
 */
export function extractPrismaModels(
  path: string,
  content: string
): DiscoveredPrismaModel[] {
  const lines = content.split(/\r?\n/).map(stripLineComment)
  const knownModels = new Set<string>()
  for (const line of lines) {
    const start = /^model\s+([A-Za-z_][A-Za-z0-9_]*)\s*\{/.exec(line)
    if (start?.[1]) knownModels.add(start[1])
  }

  const models: DiscoveredPrismaModel[] = []
  let current: {
    name: string
    table: string | null
    relationTargets: Set<string>
    depth: number
  } | null = null

  for (const line of lines) {
    if (!line) continue
    if (!current) {
      const start = /^model\s+([A-Za-z_][A-Za-z0-9_]*)\s*\{/.exec(line)
      if (!start?.[1]) continue
      const open = (line.match(/\{/g) ?? []).length
      const close = (line.match(/\}/g) ?? []).length
      current = {
        name: start[1],
        table: null,
        relationTargets: new Set<string>(),
        depth: open - close,
      }
      if (current.depth <= 0) {
        models.push({
          name: current.name,
          table: current.table,
          path,
          relationTargets: [],
        })
        current = null
      }
      continue
    }

    const mapMatch = /^@@map\(\s*"([^"]+)"\s*\)/.exec(line)
    if (mapMatch?.[1]) {
      current.table = mapMatch[1]
    } else if (!line.startsWith('@@') && !line.startsWith('}')) {
      const fieldMatch =
        /^[A-Za-z_][A-Za-z0-9_]*\s+([A-Za-z_][A-Za-z0-9_]*)(?:\?|\[\])?(?:\s+(.*))?$/.exec(
          line
        )
      if (fieldMatch?.[1]) {
        const fieldType = fieldMatch[1]
        const attrs = fieldMatch[2] ?? ''
        if (
          fieldType !== current.name &&
          (knownModels.has(fieldType) || /@relation\b/.test(attrs))
        ) {
          current.relationTargets.add(fieldType)
        }
      }
    }

    const open = (line.match(/\{/g) ?? []).length
    const close = (line.match(/\}/g) ?? []).length
    current.depth += open - close
    if (current.depth <= 0) {
      models.push({
        name: current.name,
        table: current.table,
        path,
        relationTargets: [...current.relationTargets].sort((a, b) =>
          a.localeCompare(b)
        ),
      })
      current = null
    }
  }

  return models
}

/**
 * Extracts static import / re-export module specifiers from TS/JS source text.
 */
export function extractImportSpecifiers(content: string): string[] {
  const specifiers: string[] = []
  const seen = new Set<string>()
  const pattern =
    /\b(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"\n]+)['"]/g
  let match: RegExpExecArray | null
  while ((match = pattern.exec(content)) !== null) {
    const spec = match[1]?.trim()
    if (spec && !seen.has(spec)) {
      seen.add(spec)
      specifiers.push(spec)
    }
  }
  return specifiers
}

function isJobFile(path: string, content: string): boolean {
  if (!/\.(?:ts|js|mjs|cjs)$/.test(path) || isTestFile(path)) return false
  if (
    /(?:^|\/)(?:workers?|jobs?|cron|queues?)\/[^/]+\.(?:ts|js|mjs|cjs)$/.test(
      path
    )
  ) {
    return true
  }
  if (
    /(?:^|\/)[^/]+(?:\.|[-_])(?:worker|job|cron|queue|scheduler|refresh)\.(?:ts|js|mjs|cjs)$/.test(
      path
    )
  ) {
    return true
  }
  return /\b(?:new\s+Worker|new\s+Queue|cron\.schedule)\s*\(/.test(content)
}

function nextRouteGroupFromPath(
  path: string
): {
  kind: 'ui-surface' | 'api-resource'
  groupKey: string
  groupName: string
  route: string
  appRoot: string
} | null {
  const apiMatch = /^(?:(.+?)\/)?(?:src\/)?app\/api\/(.+)\/route\.(?:ts|js)$/.exec(
    path
  )
  if (apiMatch) {
    const appRoot = apiMatch[1] ?? '.'
    const tail = apiMatch[2]!
    const first = tail.split('/')[0] ?? 'root'
    if (first.startsWith('_')) return null
    return {
      kind: 'api-resource',
      groupKey: first,
      groupName: `${humanizeSegment(first)} API`,
      route: `/api/${tail}`,
      appRoot,
    }
  }

  const pageMatch =
    /^(?:(.+?)\/)?(?:src\/)?app\/(?:(.+)\/)?page\.(?:tsx|ts|jsx|js)$/.exec(path)
  if (!pageMatch) return null
  const appRoot = pageMatch[1] ?? '.'
  const rawSegments = (pageMatch[2] ?? '').split('/').filter(Boolean)
  const visibleSegments = rawSegments.filter(
    (segment) =>
      !(segment.startsWith('(') && segment.endsWith(')')) &&
      !segment.startsWith('@')
  )
  const groupSegment = visibleSegments[0] ?? 'home'
  const route = `/${visibleSegments.join('/')}`
  return {
    kind: 'ui-surface',
    groupKey: groupSegment,
    groupName: humanizeSegment(groupSegment),
    route,
    appRoot,
  }
}

function owningWorkspaceKey(
  filePath: string,
  workspaces: readonly { dir: string; key: string }[],
  fallbackKey: string
): string {
  let best: { dir: string; key: string } | null = null
  for (const ws of workspaces) {
    if (ws.dir === '.') continue
    if (filePath === ws.dir || filePath.startsWith(`${ws.dir}/`)) {
      if (!best || ws.dir.length > best.dir.length) best = ws
    }
  }
  return best?.key ?? fallbackKey
}

/**
 * Deterministic repository catalog discovery (Item 0, D16).
 * Reads workspace packages, Express routes, Prisma models, jobs, Next.js routes,
 * `modules.ts` files and import dependencies with zero model calls.
 */
export function collectSoftwareCatalog(
  input: CollectSoftwareCatalogInput
): CollectSoftwareCatalogOutput {
  const fileMap = new Map<string, string>()
  if (input.files instanceof Map) {
    for (const [rawPath, content] of input.files.entries()) {
      try {
        const normalized = normalizeRepositoryPath(rawPath)
        if (!isIgnoredPath(normalized)) fileMap.set(normalized, content)
      } catch {
        // Ignore non-repository-relative paths.
      }
    }
  } else {
    for (const entry of input.files as readonly CatalogSourceFile[]) {
      try {
        const normalized = normalizeRepositoryPath(entry.path)
        if (!isIgnoredPath(normalized)) {
          fileMap.set(normalized, entry.content ?? '')
        }
      } catch {
        // Ignore non-repository-relative paths.
      }
    }
  }

  const sortedPaths = [...fileMap.keys()].sort((a, b) => a.localeCompare(b))
  const rootPkg = fileMap.has('package.json')
    ? parsePackageJson('package.json', fileMap.get('package.json')!)
    : null

  const appName =
    input.application?.name?.trim() ||
    (rootPkg ? humanizeSegment(rootPkg.name) : 'Application')
  const appKey =
    input.application?.key?.trim() || slugKey(rootPkg?.name ?? appName, 'app')
  const appPath = input.application?.path?.trim() || undefined

  const workspacePatterns = parseWorkspacePatterns(fileMap)
  const parsedPackages: ParsedPackageJson[] = []
  for (const path of sortedPaths) {
    if (path === 'package.json') continue
    if (!path.endsWith('/package.json')) continue
    const dir = path.replace(/\/package\.json$/, '')
    const matchesPattern =
      workspacePatterns.length === 0
        ? /^(?:apps|packages|services|libs)\/[^/]+$/.test(dir) ||
          !dir.includes('/')
        : workspacePatterns.some((pattern) => globMatchesDir(pattern, dir))
    if (!matchesPattern) continue
    const parsed = parsePackageJson(path, fileMap.get(path) ?? '')
    if (parsed) parsedPackages.push(parsed)
  }

  const roots: SoftwareSeedRoot[] = []
  const entitiesByKey = new Map<string, SoftwareCatalogEntityInput>()
  const relationsByKey = new Map<string, SoftwareCatalogRelationInput>()

  const addEntity = (entity: SoftwareCatalogEntityInput) => {
    if (entity.key === appKey) return
    if (entitiesByKey.size >= MAX_ENTITIES && !entitiesByKey.has(entity.key)) {
      return
    }
    if (!entitiesByKey.has(entity.key)) {
      entitiesByKey.set(entity.key, entity)
    }
  }

  const addRelation = (relation: SoftwareCatalogRelationInput) => {
    if (relation.fromKey === relation.toKey) return
    const id = `${relation.fromKey}|${relation.toKey}|${relation.type}`
    if (relationsByKey.size >= MAX_RELATIONS && !relationsByKey.has(id)) return
    if (!relationsByKey.has(id)) relationsByKey.set(id, relation)
  }

  const workspaceEntries: Array<{
    dir: string
    key: string
    packageName: string
    pkg: ParsedPackageJson
  }> = []
  const packageNameToKey = new Map<string, string>()

  if (rootPkg) {
    packageNameToKey.set(rootPkg.name, appKey)
    workspaceEntries.push({
      dir: '.',
      key: appKey,
      packageName: rootPkg.name,
      pkg: rootPkg,
    })
  }

  for (const pkg of parsedPackages) {
    if (roots.length >= MAX_ROOTS) break
    const classified = classifyPackageRoot(pkg)
    const key = slugKey(`seed-${classified.rootKind}-${pkg.dir}`)
    roots.push({
      path: pkg.dir,
      rootKind: classified.rootKind,
      name: humanizeSegment(pkg.name),
      kind: classified.kind,
      profile: classified.profile,
    })
    workspaceEntries.push({
      dir: pkg.dir,
      key,
      packageName: pkg.name,
      pkg,
    })
    packageNameToKey.set(pkg.name, key)
    addRelation({ fromKey: appKey, toKey: key, type: 'contains' })
  }

  let productModulesCount = 0
  let expressRoutesCount = 0
  let prismaModelsCount = 0
  let jobsCount = 0

  // Express route files, Prisma schemas, jobs, modules.ts, Next.js routes.
  const nextGroups = new Map<
    string,
    {
      kind: 'ui-surface' | 'api-resource'
      groupKey: string
      groupName: string
      appRoot: string
      ownerKey: string
      firstPath: string
      routes: Set<string>
    }
  >()
  const expressModuleKeys = new Map<string, string>()

  for (const path of sortedPaths) {
    const content = fileMap.get(path) ?? ''
    const ownerKey = owningWorkspaceKey(path, workspaceEntries, appKey)

    // 1. modules.ts product module catalogs -> Product Area entities
    if (
      /(?:^|\/)modules\.ts$/.test(path) &&
      !isTestFile(path) &&
      content.length > 0
    ) {
      const modules = extractProductModules(path, content)
      for (const mod of modules) {
        const key = slugKey(`area-${mod.key}`)
        addEntity({
          key,
          name: mod.label,
          kind: 'area',
          profile: 'product-feature',
          parentKey: appKey,
          summary: mod.description,
          path,
          sourceKind: 'product-module',
          bindingKind: 'path',
          bindingRole: 'config',
          symbolName: mod.key,
          attributes: { moduleKey: mod.key },
        })
        addRelation({ fromKey: appKey, toKey: key, type: 'contains' })
        productModulesCount += 1
      }
    }

    // 2. Prisma models -> Data Model entities
    if (path.endsWith('.prisma') && content.length > 0) {
      const models = extractPrismaModels(path, content)
      for (const model of models) {
        const key = slugKey(`model-${model.name}`)
        addEntity({
          key,
          name: model.name,
          kind: 'data-model',
          profile: 'data-model',
          parentKey: ownerKey,
          summary: model.table ? `Database table ${model.table}.` : null,
          path,
          sourceKind: 'prisma-model',
          bindingKind: 'path',
          bindingRole: 'contract',
          symbolName: model.name,
          attributes: {
            modelName: model.name,
            table: model.table,
            relations: model.relationTargets,
          },
        })
        addRelation({ fromKey: ownerKey, toKey: key, type: 'owns-data' })
        prismaModelsCount += 1
      }
    }

    // 3. Express route files -> API Resource entities
    if (
      !isTestFile(path) &&
      /\.(?:ts|js)$/.test(path) &&
      (/(?:^|\/)[^/]+\.routes\.(?:ts|js)$/.test(path) ||
        /(?:^|\/)routes\/[^/]+\.(?:ts|js)$/.test(path) ||
        /\bRouter\s*\(/.test(content))
    ) {
      const extracted = extractExpressRoutes(path, content)
      if (extracted) {
        const baseName = path.split('/').at(-1) ?? path
        const modMatch = /(?:^|\/)modules\/([^/]+)\//.exec(path)
        const key = slugKey(
          `api-${ownerKey === appKey ? '' : `${ownerKey}-`}${baseName.replace(/\.(?:ts|js)$/, '')}`
        )
        const baseLabel = humanizeSegment(baseName.replace(/\.(?:ts|js)$/, ''))
        const entityName = /\bAPI$/i.test(baseLabel)
          ? baseLabel
          : `${baseLabel} API`
        addEntity({
          key,
          name: entityName,
          kind: 'api-resource',
          profile: 'http-api',
          parentKey: ownerKey,
          summary: `HTTP API for ${baseLabel} (${extracted.routes.length} ${extracted.routes.length === 1 ? 'endpoint' : 'endpoints'}).`,
          path,
          sourceKind: 'express-route',
          bindingKind: 'path',
          bindingRole: 'entry-point',
          attributes: { routes: extracted.routes },
        })
        addRelation({ fromKey: ownerKey, toKey: key, type: 'exposes' })
        if (modMatch?.[1]) {
          expressModuleKeys.set(`${ownerKey}:${modMatch[1]}`, key)
        }
        expressRoutesCount += 1
      }
    }

    // 4. Jobs / workers -> Worker entities
    if (isJobFile(path, content)) {
      const fileName = (path.split('/').at(-1) ?? path).replace(
        /\.(?:ts|js|mjs|cjs)$/,
        ''
      )
      const key = slugKey(`job-${ownerKey === appKey ? '' : `${ownerKey}-`}${fileName}`)
      addEntity({
        key,
        name: humanizeSegment(fileName),
        kind: 'worker',
        profile: 'worker-job',
        parentKey: ownerKey,
        summary: `Background job or worker at ${path}.`,
        path,
        sourceKind: 'job',
        bindingKind: 'path',
        bindingRole: 'entry-point',
      })
      addRelation({ fromKey: ownerKey, toKey: key, type: 'contains' })
      jobsCount += 1
    }

    // 5. Next.js routes -> UI Surface & API Resource entities
    const nextGroup = nextRouteGroupFromPath(path)
    if (nextGroup) {
      const mapKey = `${nextGroup.appRoot}|${nextGroup.kind}|${nextGroup.groupKey}`
      const existing = nextGroups.get(mapKey)
      if (existing) {
        if (existing.routes.size < MAX_ROUTES_PER_ENTITY) {
          existing.routes.add(nextGroup.route)
        }
      } else {
        nextGroups.set(mapKey, {
          ...nextGroup,
          ownerKey,
          firstPath: path,
          routes: new Set([nextGroup.route]),
        })
      }
    }
  }

  let nextjsRoutesCount = 0
  for (const group of nextGroups.values()) {
    const routes = [...group.routes].sort((a, b) => a.localeCompare(b))
    const prefix = group.kind === 'api-resource' ? 'next-api' : 'ui'
    const key = slugKey(
      `${prefix}-${group.ownerKey === appKey ? '' : `${group.ownerKey}-`}${group.groupKey}`
    )
    addEntity({
      key,
      name: group.groupName,
      kind: group.kind,
      profile: group.kind === 'api-resource' ? 'http-api' : 'ui-surface',
      parentKey: group.ownerKey,
      summary:
        group.kind === 'api-resource'
          ? `Web API for ${group.groupName.replace(/\s+API$/i, '')}.`
          : `Web screens for ${group.groupName}.`,
      path: group.firstPath,
      sourceKind: 'nextjs-route',
      bindingKind: 'path',
      bindingRole: 'entry-point',
      attributes: { routes },
    })
    addRelation({
      fromKey: group.ownerKey,
      toKey: key,
      type: group.kind === 'api-resource' ? 'exposes' : 'contains',
    })
    nextjsRoutesCount += 1
  }

  // 6. Import dependencies (workspace package.json dependencies + TS/JS imports)
  let importDepCount = 0
  const beforeImportRelations = relationsByKey.size

  for (const ws of workspaceEntries) {
    const depNames = [
      ...Object.keys(ws.pkg.deps),
      ...Object.keys(ws.pkg.peerDeps),
    ]
    for (const depName of depNames) {
      const targetKey = packageNameToKey.get(depName)
      if (targetKey && targetKey !== ws.key) {
        addRelation({
          fromKey: ws.key,
          toKey: targetKey,
          type: 'depends-on',
          note: `Workspace dependency ${depName}`,
        })
      }
    }
  }

  const workspacePkgNames = [...packageNameToKey.keys()].sort(
    (a, b) => b.length - a.length
  )

  for (const path of sortedPaths) {
    if (isTestFile(path) || !/\.(?:ts|tsx|js|jsx|mjs|cjs)$/.test(path)) continue
    const content = fileMap.get(path)
    if (!content) continue
    const sourceWsKey = owningWorkspaceKey(path, workspaceEntries, appKey)
    const sourceModMatch = /(?:^|\/)modules\/([^/]+)\//.exec(path)
    const sourceModKey = sourceModMatch?.[1]
      ? expressModuleKeys.get(`${sourceWsKey}:${sourceModMatch[1]}`)
      : undefined

    for (const spec of extractImportSpecifiers(content)) {
      if (spec.startsWith('.')) {
        if (sourceModKey) {
          const targetMod = /^\.\.\/([^/]+)(?:\/|$)/.exec(spec)
          if (targetMod?.[1]) {
            const targetKey = expressModuleKeys.get(
              `${sourceWsKey}:${targetMod[1]}`
            )
            if (targetKey && targetKey !== sourceModKey) {
              addRelation({
                fromKey: sourceModKey,
                toKey: targetKey,
                type: 'uses',
              })
            }
          }
        }
        continue
      }

      for (const pkgName of workspacePkgNames) {
        if (spec === pkgName || spec.startsWith(`${pkgName}/`)) {
          const targetKey = packageNameToKey.get(pkgName)
          if (targetKey && targetKey !== sourceWsKey) {
            addRelation({
              fromKey: sourceWsKey,
              toKey: targetKey,
              type: 'uses',
            })
          }
          break
        }
      }
    }
  }
  importDepCount = relationsByKey.size - beforeImportRelations

  const knownKeys = new Set<string>([
    appKey,
    ...workspaceEntries.map((entry) => entry.key),
    ...entitiesByKey.keys(),
  ])
  const validRelations = [...relationsByKey.values()]
    .filter(
      (relation) =>
        knownKeys.has(relation.fromKey) && knownKeys.has(relation.toKey)
    )
    .sort(
      (a, b) =>
        a.fromKey.localeCompare(b.fromKey) ||
        a.toKey.localeCompare(b.toKey) ||
        a.type.localeCompare(b.type)
    )

  const sortedEntities = [...entitiesByKey.values()].sort((a, b) =>
    a.key.localeCompare(b.key)
  )

  // Ensure schema refinement passes even for a single-package repository.
  if (roots.length === 0 && sortedEntities.length === 0) {
    roots.push({
      path: appPath ?? (rootPkg ? 'package.json' : 'src'),
      rootKind: 'app',
      name: appName,
      kind: 'application',
      profile: 'product-feature',
    })
  }

  const payload = softwareSeedInputSchema.parse({
    repositoryId: input.repositoryId ?? undefined,
    commit: input.commit ?? undefined,
    complete: input.complete ?? true,
    application: {
      key: appKey,
      name: appName,
      ...(appPath ? { path: appPath } : {}),
    },
    roots,
    entities: sortedEntities,
    relations: validRelations,
  })

  return {
    payload,
    counts: {
      workspacePackages: roots.length,
      productModules: productModulesCount,
      expressRoutes: expressRoutesCount,
      prismaModels: prismaModelsCount,
      jobs: jobsCount,
      nextjsRoutes: nextjsRoutesCount,
      importDependencies: importDepCount,
    },
  }
}
