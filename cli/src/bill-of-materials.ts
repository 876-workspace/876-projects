import { execFile } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { promisify } from 'node:util'
import type { Release } from '@876/projects'

export type BillOfMaterials = NonNullable<Release['billOfMaterials']>

const execFileAsync = promisify(execFile)

export type PnpmExecRunner = (
  args: string[],
  cwd: string
) => Promise<{ stdout: string; stderr: string; exitCode: number }>

export const defaultPnpmRunner: PnpmExecRunner = async (args, cwd) => {
  try {
    const { stdout, stderr } = await execFileAsync('pnpm', args, {
      cwd,
      maxBuffer: 32 * 1024 * 1024,
      encoding: 'utf8',
    })
    return { stdout, stderr, exitCode: 0 }
  } catch (error) {
    const err = error as { stdout?: string; stderr?: string; code?: number }
    return {
      stdout: err.stdout ?? '',
      stderr: err.stderr ?? (error instanceof Error ? error.message : String(error)),
      exitCode: typeof err.code === 'number' ? err.code : 1,
    }
  }
}

export class LocalDependencyError extends Error {
  readonly code = 'projects/release-local-dependency'
  constructor(unit: string, pkg: string, spec: string) {
    super(
      `${unit} depends on ${pkg} through ${spec}, a path outside this repository. Releases must use workspace or registry versions.`
    )
    this.name = 'LocalDependencyError'
  }
}

function realOrResolved(target: string): string {
  const resolved = path.resolve(target)
  try {
    return fs.realpathSync(resolved)
  } catch {
    return resolved
  }
}

function isInsideRoot(repoRoot: string, candidatePath: string): boolean {
  const rootReal = realOrResolved(repoRoot)
  const targetReal = realOrResolved(candidatePath)
  const rel = path.relative(rootReal, targetReal)
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))
}

function extractLinkOrFileTarget(spec: string): string | null {
  if (spec.startsWith('link:')) return spec.slice('link:'.length)
  if (spec.startsWith('file:')) {
    const rest = spec.slice('file:'.length)
    return rest.startsWith('//') ? rest.slice(2) : rest
  }
  return null
}

function unquoteYamlKey(raw: string): string {
  const trimmed = raw.trim()
  if (
    (trimmed.startsWith("'") && trimmed.endsWith("'")) ||
    (trimmed.startsWith('"') && trimmed.endsWith('"'))
  ) {
    return trimmed.slice(1, -1)
  }
  return trimmed
}

export type LockfileImporterEntry = {
  specifier?: string
  version?: string
}

/**
 * Parses the `importers:` section of `pnpm-lock.yaml` for a specific importer path
 * (e.g. `.` or `cli` or `apps/api`) without adding a YAML dependency.
 */
export function parseLockfileImporter(
  lockfileRaw: string,
  importerRelPath: string
): Map<string, LockfileImporterEntry> {
  const result = new Map<string, LockfileImporterEntry>()
  const normalizedImporter = importerRelPath.replace(/\\/g, '/') || '.'
  const lines = lockfileRaw.split(/\r?\n/)

  let inImporters = false
  let inTargetImporter = false
  let targetIndent = -1
  let inDepGroup = false
  let depGroupIndent = -1
  let currentPkg: string | null = null
  let pkgIndent = -1

  for (const line of lines) {
    if (!line.trim() || line.trimStart().startsWith('#')) continue
    const indent = line.search(/\S/)
    const trimmed = line.trim()

    if (indent === 0) {
      inImporters = trimmed === 'importers:'
      inTargetImporter = false
      inDepGroup = false
      currentPkg = null
      continue
    }

    if (!inImporters) continue

    if (!inTargetImporter) {
      if (trimmed.endsWith(':')) {
        const key = unquoteYamlKey(trimmed.slice(0, -1))
        if (key === normalizedImporter) {
          inTargetImporter = true
          targetIndent = indent
        }
      }
      continue
    }

    if (indent <= targetIndent) {
      // Left target importer
      break
    }

    if (!inDepGroup || indent <= depGroupIndent) {
      currentPkg = null
      const groupName = trimmed.endsWith(':') ? unquoteYamlKey(trimmed.slice(0, -1)) : ''
      if (
        groupName === 'dependencies' ||
        groupName === 'devDependencies' ||
        groupName === 'optionalDependencies' ||
        groupName === 'peerDependencies'
      ) {
        inDepGroup = true
        depGroupIndent = indent
      } else {
        inDepGroup = false
      }
      continue
    }

    if (currentPkg === null || indent <= pkgIndent) {
      if (trimmed.endsWith(':')) {
        currentPkg = unquoteYamlKey(trimmed.slice(0, -1))
        pkgIndent = indent
        if (!result.has(currentPkg)) result.set(currentPkg, {})
      } else {
        // Inline format like `'@876/foo': 0.1.0`
        const colon = trimmed.indexOf(':')
        if (colon > 0) {
          const pkg = unquoteYamlKey(trimmed.slice(0, colon))
          const val = unquoteYamlKey(trimmed.slice(colon + 1))
          result.set(pkg, { version: val })
        }
        currentPkg = null
      }
      continue
    }

    const colon = trimmed.indexOf(':')
    if (colon > 0 && currentPkg) {
      const field = unquoteYamlKey(trimmed.slice(0, colon))
      const value = unquoteYamlKey(trimmed.slice(colon + 1))
      const entry = result.get(currentPkg) ?? {}
      if (field === 'specifier') entry.specifier = value
      else if (field === 'version') entry.version = value
      result.set(currentPkg, entry)
    }
  }

  return result
}

function assertSpecInsideRepo(
  unitLabel: string,
  pkgName: string,
  spec: string,
  unitDir: string,
  repoRoot: string
): void {
  const target = extractLinkOrFileTarget(spec)
  if (target === null) return
  const resolved = path.resolve(unitDir, target)
  if (!isInsideRoot(repoRoot, resolved)) {
    throw new LocalDependencyError(unitLabel, pkgName, spec)
  }
}

/**
 * Local dependency guard (I39): refuses when `package.json` or the lockfile of
 * the unit resolves an `@876/*` or any dependency through `link:` or `file:`
 * outside `repoRoot`.
 */
export function checkLocalDependencies(params: {
  repoRoot: string
  unitDir: string
  unitLabel: string
}): void {
  const { repoRoot, unitDir, unitLabel } = params
  const pkgJsonPath = path.join(unitDir, 'package.json')
  if (fs.existsSync(pkgJsonPath)) {
    const pkg = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8')) as Record<
      string,
      unknown
    >
    for (const section of [
      'dependencies',
      'devDependencies',
      'optionalDependencies',
      'peerDependencies',
    ]) {
      const deps = pkg[section]
      if (!deps || typeof deps !== 'object' || Array.isArray(deps)) continue
      for (const [depName, spec] of Object.entries(deps as Record<string, unknown>)) {
        if (typeof spec === 'string') {
          assertSpecInsideRepo(unitLabel, depName, spec, unitDir, repoRoot)
        }
      }
    }
  }

  const lockfilePath = path.join(repoRoot, 'pnpm-lock.yaml')
  if (fs.existsSync(lockfilePath)) {
    const lockRaw = fs.readFileSync(lockfilePath, 'utf8')
    const importerRel = path.relative(repoRoot, unitDir).replace(/\\/g, '/') || '.'
    const importerDeps = parseLockfileImporter(lockRaw, importerRel)
    for (const [depName, entry] of importerDeps) {
      if (entry.specifier) {
        assertSpecInsideRepo(unitLabel, depName, entry.specifier, unitDir, repoRoot)
      }
      if (entry.version) {
        // Lockfile `version` may carry peer suffix like `link:../foo(...)`
        const cleanVersion = entry.version.replace(/\(.*$/, '')
        assertSpecInsideRepo(unitLabel, depName, cleanVersion, unitDir, repoRoot)
      }
    }
  }
}

type PnpmListDepNode = {
  from?: string
  version?: string
  resolved?: string
  path?: string
  dependencies?: Record<string, PnpmListDepNode>
  optionalDependencies?: Record<string, PnpmListDepNode>
  peerDependencies?: Record<string, PnpmListDepNode>
}

type PnpmListProjectNode = {
  name?: string
  version?: string
  path?: string
  dependencies?: Record<string, PnpmListDepNode>
  optionalDependencies?: Record<string, PnpmListDepNode>
  peerDependencies?: Record<string, PnpmListDepNode>
}

function readPackageVersion(pkgDir: string): string | null {
  try {
    const pkgJson = JSON.parse(
      fs.readFileSync(path.join(pkgDir, 'package.json'), 'utf8')
    ) as { version?: unknown }
    return typeof pkgJson.version === 'string' && pkgJson.version.length > 0
      ? pkgJson.version
      : null
  } catch {
    return null
  }
}

function isPnpmStoreLink(depPath: string | undefined): boolean {
  if (!depPath) return false
  const normalized = depPath.replace(/\\/g, '/')
  return normalized.includes('/node_modules/.pnpm/') || normalized.includes('/node_modules/')
}

/**
 * Builds a Bill of Materials for `@876/*` packages using
 * `pnpm list --json --depth Infinity --filter <package>` and the lockfile.
 */
export async function collectBillOfMaterials(params: {
  repoRoot: string
  packageName: string
  commitSha: string
  unitDir?: string
  execPnpm?: PnpmExecRunner
}): Promise<BillOfMaterials> {
  const { repoRoot, packageName, commitSha, unitDir } = params
  const execPnpm = params.execPnpm ?? defaultPnpmRunner

  const result = await execPnpm(
    ['list', '--json', '--depth', 'Infinity', '--filter', packageName],
    repoRoot
  )
  if (result.exitCode !== 0) {
    throw new Error(
      `pnpm list failed for ${packageName}: ${result.stderr || result.stdout}`
    )
  }

  let parsed: PnpmListProjectNode[]
  try {
    parsed = JSON.parse(result.stdout) as PnpmListProjectNode[]
  } catch (err) {
    throw new Error(
      `Could not parse pnpm list output for ${packageName}: ${err instanceof Error ? err.message : String(err)}`
    )
  }
  if (!Array.isArray(parsed)) return []

  let lockImporter: Map<string, LockfileImporterEntry> | null = null
  const lockfilePath = path.join(repoRoot, 'pnpm-lock.yaml')
  const resolvedUnitDir = unitDir ?? parsed[0]?.path
  if (fs.existsSync(lockfilePath) && resolvedUnitDir) {
    const importerRel =
      path.relative(repoRoot, resolvedUnitDir).replace(/\\/g, '/') || '.'
    lockImporter = parseLockfileImporter(
      fs.readFileSync(lockfilePath, 'utf8'),
      importerRel
    )
  }

  const bomMap = new Map<
    string,
    { package: string; version: string; source: 'workspace' | 'registry'; commit: string }
  >()
  const visitedNodes = new Set<string>()

  function visitDepMap(deps: Record<string, PnpmListDepNode> | undefined): void {
    if (!deps) return
    for (const [depKey, node] of Object.entries(deps)) {
      const name = node.from ?? depKey
      const rawVersion = node.version ?? ''
      const visitKey = `${name}@${rawVersion}@${node.path ?? ''}`
      if (visitedNodes.has(visitKey)) continue
      visitedNodes.add(visitKey)

      if (name.startsWith('@876/') && name !== packageName) {
        const lockEntry = lockImporter?.get(name)
        const lockIsWorkspace =
          Boolean(lockEntry?.version?.startsWith('link:')) ||
          Boolean(lockEntry?.version?.startsWith('workspace:')) ||
          Boolean(lockEntry?.specifier?.startsWith('workspace:'))

        const listIsWorkspace =
          (rawVersion.startsWith('link:') || rawVersion.startsWith('workspace:')) &&
          !node.resolved &&
          !isPnpmStoreLink(node.path)

        const source: 'workspace' | 'registry' =
          lockIsWorkspace || listIsWorkspace ? 'workspace' : 'registry'

        let version = rawVersion
        if (
          version.startsWith('link:') ||
          version.startsWith('workspace:') ||
          version.startsWith('file:')
        ) {
          const fromPkgJson = node.path ? readPackageVersion(node.path) : null
          version = fromPkgJson ?? version
        }
        // Strip pnpm peer-dependency suffix if any (e.g. 0.1.0_react@19 -> 0.1.0)
        version = version.replace(/_.*$/, '')

        const existing = bomMap.get(name)
        if (!existing || (existing.source === 'registry' && source === 'workspace')) {
          bomMap.set(name, {
            package: name,
            version,
            source,
            commit: commitSha,
          })
        }
      }

      visitDepMap(node.dependencies)
      visitDepMap(node.optionalDependencies)
      visitDepMap(node.peerDependencies)
    }
  }

  for (const project of parsed) {
    visitDepMap(project.dependencies)
    visitDepMap(project.optionalDependencies)
    visitDepMap(project.peerDependencies)
  }

  return [...bomMap.values()].sort((a, b) => a.package.localeCompare(b.package))
}
