import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import type {
  ChangeEntry,
  Release,
  ReleaseUnit,
} from '@876/projects'

type BillOfMaterials = NonNullable<Release['billOfMaterials']>
type ReleaseArtifact = NonNullable<Release['artifact']>

import {
  checkLocalDependencies,
  collectBillOfMaterials,
  LocalDependencyError,
  type PnpmExecRunner,
} from './bill-of-materials.js'
import {
  changesetsByPackage,
  isolateChangesetsForPackages,
  readChangesets,
} from './changesets.js'
import type { CliOutput } from './cli.js'
import { resolveDelegationApi, type DelegationApi } from './daemon/delegations.js'
import { nonInteractiveGitEnv } from './daemon/git-env.js'
import type { HostEnvironment } from './env.js'
import { readCredentials, readCredentialsFile } from './integration/credentials.js'
import { runScopedTempPrefix } from './run-temp.js'

const execFileAsync = promisify(execFile)

const VERSION_REGEX =
  /^0\.(0|[1-9]\d*)\.(0|[1-9]\d*)(-(alpha|beta)\.(0|[1-9]\d*))?$/
const DEFAULT_MIGRATION_GLOBS = ['**/prisma/migrations/**']
const APP_DISTRIBUTIONS = new Set(['netlify', 'vercel', 'container', 'store'])

export type GitRunner = (args: string[], cwd: string) => Promise<string>
export type GitBufferRunner = (args: string[], cwd: string) => Promise<Buffer>
export type ShellRunner = (
  command: string,
  args: string[],
  options: { cwd: string; env?: Record<string, string | undefined>; shell?: boolean }
) => Promise<{ stdout: string; stderr: string; exitCode: number }>

export type ReleaseCommandDeps = {
  cwd?: string
  api?: DelegationApi | null
  originUrl?: string
  git?: GitRunner
  gitBuffer?: GitBufferRunner
  exec?: ShellRunner
  now?: () => number
  env?: Record<string, string | undefined>
}

export const defaultGit: GitRunner = async (args, cwd) => {
  const { stdout } = await execFileAsync('git', args, {
    cwd,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
    env: nonInteractiveGitEnv(),
  })
  return stdout
}

export const defaultGitBuffer: GitBufferRunner = async (args, cwd) => {
  const { stdout } = await execFileAsync('git', args, {
    cwd,
    encoding: 'buffer',
    maxBuffer: 64 * 1024 * 1024,
    env: nonInteractiveGitEnv(),
  })
  return stdout
}

export const defaultShellRunner: ShellRunner = async (command, args, options) => {
  try {
    const { stdout, stderr } = await execFileAsync(command, args, {
      cwd: options.cwd,
      env: options.env ?? process.env,
      shell: options.shell ?? false,
      encoding: 'utf8',
      maxBuffer: 32 * 1024 * 1024,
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

export function flagValue(args: string[], flag: string): string | undefined {
  const index = args.indexOf(flag)
  const value = index === -1 ? undefined : args[index + 1]
  return value === undefined || value.startsWith('--') ? undefined : value
}

export function positionalArgs(
  args: string[],
  valueFlags: ReadonlySet<string>
): string[] {
  const result: string[] = []
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!
    if (valueFlags.has(arg)) {
      i++
      continue
    }
    if (arg.startsWith('--')) continue
    result.push(arg)
  }
  return result
}

export type ParsedVersion = {
  minor: number
  patch: number
  pre: 'alpha' | 'beta' | null
  preNumber: number | null
}

export function parseV0Version(version: string): ParsedVersion | null {
  const match = VERSION_REGEX.exec(version)
  if (!match) return null
  return {
    minor: Number(match[1]),
    patch: Number(match[2]),
    pre: (match[4] as 'alpha' | 'beta' | undefined) ?? null,
    preNumber: match[5] === undefined ? null : Number(match[5]),
  }
}

export function compareV0Versions(a: string, b: string): number {
  const left = parseV0Version(a)
  const right = parseV0Version(b)
  if (!left || !right) return left ? 1 : right ? -1 : 0
  if (left.minor !== right.minor) return left.minor - right.minor
  if (left.patch !== right.patch) return left.patch - right.patch
  if (left.pre === right.pre) return (left.preNumber ?? 0) - (right.preNumber ?? 0)
  if (left.pre === null) return 1
  if (right.pre === null) return -1
  return left.pre === 'alpha' ? -1 : 1
}

function proposeLocalVersion(
  releasedVersions: readonly string[],
  entries: ReadonlyArray<{ bump: string; breaking?: boolean }>,
  pre?: 'alpha' | 'beta'
): string {
  const latest = releasedVersions
    .filter((v) => parseV0Version(v)?.pre === null)
    .sort(compareV0Versions)
    .at(-1)
  const parsed = latest ? parseV0Version(latest) : null
  const base = !parsed
    ? '0.1.0'
    : entries.some((e) => e.breaking || e.bump === 'minor')
      ? `0.${parsed.minor + 1}.0`
      : `0.${parsed.minor}.${parsed.patch + 1}`
  return pre ? `${base}-${pre}.0` : base
}

export type ReleaseContext = {
  api: DelegationApi
  projectId: string
  projectRef: string
  originUrl: string
  repoRoot: string
}

async function resolveProjectId(
  api: DelegationApi,
  projectRef: string
): Promise<{ id: string } | { error: string }> {
  if (projectRef.startsWith('prj_')) return { id: projectRef }
  let startingAfter: string | undefined
  do {
    const listed = await api.projects.projects.list(api.organizationId, {
      limit: 100,
      includeArchived: true,
      ...(startingAfter ? { startingAfter } : {}),
    })
    if (listed.error) return { error: listed.error.message }
    const found = listed.data.data.find(
      (p) => p.key.toUpperCase() === projectRef.toUpperCase()
    )
    if (found) return { id: found.id }
    if (!listed.data.has_more) break
    startingAfter = listed.data.data.at(-1)?.id
  } while (startingAfter)
  return { error: `Project ${projectRef} not found.` }
}

export async function resolveReleaseContext(params: {
  env: HostEnvironment
  args: string[]
  deps: ReleaseCommandDeps
  git: GitRunner
}): Promise<{ context: ReleaseContext } | { error: string }> {
  const { env, args, deps, git } = params
  const cwd = deps.cwd ?? process.cwd()

  const api = deps.api ?? (await resolveDelegationApi(env.homeDir))
  if (!api) {
    return { error: 'No credentials: run eight76 login or connect first.' }
  }

  let projectRef = flagValue(args, '--project')
  let originUrl = deps.originUrl ?? ''
  const [legacyCreds, credFile] = await Promise.all([
    readCredentials(env.homeDir).catch(() => null),
    readCredentialsFile(env.homeDir).catch(() => null),
  ])
  if (!projectRef) {
    projectRef =
      legacyCreds?.projectKey ??
      credFile?.connect?.projectId ??
      credFile?.connect?.projectKey ??
      deps.env?.PROJECTS_PROJECT_KEY
  }
  if (!originUrl) {
    originUrl =
      credFile?.connect?.origin ??
      legacyCreds?.apiUrl ??
      'https://projects.876.dev'
  }
  originUrl = originUrl.replace(/\/+$/, '')

  if (!projectRef) {
    return {
      error:
        'No project specified. Pass --project <id|key> or configure a default project via eight76 login.',
    }
  }

  const resolvedProject = await resolveProjectId(api, projectRef)
  if ('error' in resolvedProject) return resolvedProject

  let repoRoot = cwd
  try {
    repoRoot = (await git(['rev-parse', '--show-toplevel'], cwd)).trim()
  } catch {
    repoRoot = cwd
  }

  return {
    context: {
      api,
      projectId: resolvedProject.id,
      projectRef,
      originUrl,
      repoRoot,
    },
  }
}

export async function resolveUnitsByName(
  api: DelegationApi,
  projectId: string,
  names: readonly string[]
): Promise<{ units: ReleaseUnit[] } | { error: string }> {
  const listed = await api.projects.releaseUnits.list(api.organizationId, projectId)
  if (listed.error) return { error: listed.error.message }
  const allUnits = listed.data.items

  if (names.length === 0) return { units: allUnits }

  let entityKeyById: Map<string, string> | null = null
  const resolveEntityKeyMap = async () => {
    if (entityKeyById) return entityKeyById
    entityKeyById = new Map()
    const entities = await api.projects.software.list(api.organizationId, projectId)
    if (!entities.error) {
      for (const e of entities.data.data) {
        entityKeyById.set(e.id, e.key)
      }
    }
    return entityKeyById
  }

  const matched: ReleaseUnit[] = []
  for (const name of names) {
    let unit = allUnits.find(
      (u) => u.id === name || u.tagPrefix === name || u.packageName === name
    )
    if (!unit) {
      const keyMap = await resolveEntityKeyMap()
      unit = allUnits.find((u) => keyMap.get(u.softwareEntityId) === name)
    }
    if (!unit) {
      return {
        error: `No release unit ${name} in this Project. List units with projects_read resource release_unit.`,
      }
    }
    if (!matched.some((m) => m.id === unit!.id)) matched.push(unit)
  }
  return { units: matched }
}

export function unitDirectory(repoRoot: string, unit: ReleaseUnit): string {
  return unit.sourcePath ? path.resolve(repoRoot, unit.sourcePath) : repoRoot
}

function releaseUrl(ctx: ReleaseContext, releaseId: string): string {
  return `${ctx.originUrl}/projects/${ctx.projectId}/releases/${releaseId}`
}

/**
 * Commit magic-word parser matching `apps/api/src/modules/development-links/magic-words.ts`
 * (`referencesFromCommit`) so the CLI links the same Issue identifiers as webhook ingress.
 */
export function extractCommitIssueIdentifiers(message: string): string[] {
  const CLOSING = [
    'close', 'closes', 'closed', 'closing',
    'fix', 'fixes', 'fixed', 'fixing',
    'resolve', 'resolves', 'resolved', 'resolving',
    'complete', 'completes', 'completed', 'completing',
    'implement', 'implements', 'implemented', 'implementing',
  ]
  const NON_CLOSING = [
    'ref', 'refs', 'references', 'part of', 'contributes to', 'toward', 'towards',
  ]
  const RELATION = ['relates to', 'related to']
  const SKIP = ['skip', 'ignore']
  const tierOf = new Map<string, string>([
    ...CLOSING.map((w) => [w, 'closing'] as const),
    ...NON_CLOSING.map((w) => [w, 'non-closing'] as const),
    ...RELATION.map((w) => [w, 'relation'] as const),
    ...SKIP.map((w) => [w, 'skip'] as const),
  ])

  const lines = message.slice(0, 65_536).split(/\r?\n/)
  const kept: string[] = []
  let fence: string | null = null
  for (const line of lines) {
    const marker = /^\s{0,3}(`{3,}|~{3,})/.exec(line)?.[1]
    if (fence) {
      if (marker && marker[0] === fence[0] && marker.length >= fence.length) {
        fence = null
      }
      continue
    }
    if (marker) {
      fence = marker
      continue
    }
    if (/^\s{0,3}>/.test(line)) continue
    kept.push(line)
  }
  const clean = kept
    .join('\n')
    .replace(/<!--[\s\S]*?(?:-->|$)/g, ' ')
    .replace(/(`+)[\s\S]*?\1/g, ' ')

  const wordsPattern = [...tierOf.keys()]
    .sort((a, b) => b.length - a.length)
    .map((w) => w.replace(' ', '\\s+'))
    .join('|')
  const idToken = '[A-Za-z][A-Za-z0-9]{1,15}-[1-9][0-9]*'
  const keywordRegex = new RegExp(
    `(?<![A-Za-z0-9_-])(${wordsPattern})(?![A-Za-z0-9_])\\s*:?\\s+((?:${idToken})(?:(?:\\s*,\\s*|\\s+and\\s+|\\s*&\\s*|\\s+)(?:${idToken}))*)(?![A-Za-z0-9_-])`,
    'gi'
  )
  const idRegex = new RegExp(`\\b${idToken}\\b`, 'g')

  const skipped = new Set<string>()
  const referenced = new Set<string>()

  for (const match of clean.matchAll(keywordRegex)) {
    const word = match[1]!.toLowerCase().replace(/\s+/g, ' ')
    const tier = tierOf.get(word)
    if (!tier) continue
    for (const idMatch of match[2]!.matchAll(idRegex)) {
      const id = idMatch[0].toUpperCase()
      if (tier === 'skip') skipped.add(id)
      else referenced.add(id)
    }
  }

  return [...referenced].filter((id) => !skipped.has(id))
}

function globToRegex(glob: string): RegExp {
  const escaped = glob
    .replace(/\\/g, '/')
    .replace(/[.+^${}()|[\]]/g, '\\$&')
    .replace(/\*\*\//g, '\u0000')
    .replace(/\*\*/g, '\u0001')
    .replace(/\*/g, '[^/]*')
    .replace(/\?/g, '[^/]')
    .replace(/\u0000/g, '(?:.+/)?')
    .replace(/\u0001/g, '.*')
  return new RegExp(`^${escaped}$`)
}

function matchAnyGlob(filePath: string, globs: readonly string[]): boolean {
  const norm = filePath.replace(/\\/g, '/')
  return globs.some((glob) => globToRegex(glob).test(norm))
}

function migrationGlobsOf(unit: ReleaseUnit): string[] {
  const raw = (unit.deployConfig as { migrationGlobs?: unknown } | null)?.migrationGlobs
  if (Array.isArray(raw)) {
    const valid = raw.filter((g): g is string => typeof g === 'string' && g.length > 0)
    if (valid.length > 0) return valid
  }
  return DEFAULT_MIGRATION_GLOBS
}

async function latestUnitTag(
  git: GitRunner,
  repoRoot: string,
  tagPrefix: string
): Promise<string | null> {
  try {
    const out = await git(
      ['describe', '--tags', '--abbrev=0', '--match', `${tagPrefix}@*`, 'HEAD'],
      repoRoot
    )
    const trimmed = out.trim()
    return trimmed || null
  } catch {
    return null
  }
}

async function collectRangeMigrations(
  git: GitRunner,
  repoRoot: string,
  unit: ReleaseUnit,
  prevTag: string | null
): Promise<string[]> {
  const globs = migrationGlobsOf(unit)
  const paths = new Set<string>()

  try {
    const args = prevTag
      ? ['diff', '--name-only', '--diff-filter=A', `${prevTag}..HEAD`]
      : ['log', '--diff-filter=A', '--name-only', '--format=', 'HEAD']
    const out = await git(args, repoRoot)
    for (const line of out.split(/\r?\n/)) {
      const trimmed = line.trim()
      if (trimmed) paths.add(trimmed)
    }
  } catch {
    // empty history
  }

  try {
    const statusOut = await git(['status', '--porcelain'], repoRoot)
    for (const line of statusOut.split(/\r?\n/)) {
      if (line.length < 4) continue
      const status = line.slice(0, 2)
      if (status.includes('A') || status === '??') {
        const filePath = line.slice(3).trim()
        if (filePath) paths.add(filePath)
      }
    }
  } catch {
    // ignore
  }

  return [...paths]
    .filter((p) => {
      if (unit.sourcePath) {
        const prefix = unit.sourcePath.replace(/\\/g, '/').replace(/\/+$/, '') + '/'
        if (!p.replace(/\\/g, '/').startsWith(prefix)) return false
      }
      return matchAnyGlob(p, globs)
    })
    .sort((a, b) => a.localeCompare(b))
}

async function linkCommitsIssuesToRelease(params: {
  git: GitRunner
  repoRoot: string
  api: DelegationApi
  unit: ReleaseUnit
  releaseId: string
  prevTag: string | null
}): Promise<number> {
  const { git, repoRoot, api, unit, releaseId, prevTag } = params
  const range = prevTag ? `${prevTag}..HEAD` : 'HEAD'
  const args = ['log', '--format=%B%x1e', range]
  if (unit.sourcePath) args.push('--', unit.sourcePath)

  let raw = ''
  try {
    raw = await git(args, repoRoot)
  } catch {
    return 0
  }

  const identifiers = new Set<string>()
  for (const msg of raw.split('\x1e')) {
    const trimmed = msg.trim()
    if (!trimmed) continue
    for (const id of extractCommitIssueIdentifiers(trimmed)) {
      identifiers.add(id)
    }
  }

  let linked = 0
  for (const identifier of identifiers) {
    const res = await api.projects.issues.update(api.organizationId, identifier, {
      releaseId,
    })
    if (!res.error) linked++
  }
  return linked
}

function extractPrUrlFromMessage(
  message: string,
  originRemote: string | null
): string | null {
  const urlMatch = /https?:\/\/[^\s)]+\/pull\/\d+/i.exec(message)
  if (urlMatch) return urlMatch[0]
  if (originRemote) {
    const numMatch =
      /Merge pull request #(\d+)/i.exec(message) ?? /\(#(\d+)\)/.exec(message)
    if (numMatch) {
      const normalized = originRemote
        .replace(/^git@github\.com:/, 'https://github.com/')
        .replace(/\.git$/, '')
        .replace(/\/+$/, '')
      if (normalized.startsWith('http')) {
        return `${normalized}/pull/${numMatch[1]}`
      }
    }
  }
  return null
}

function inferCategory(summary: string): ChangeEntry['category'] {
  const lower = summary.trim().toLowerCase()
  if (lower.startsWith('fix') || lower.includes('bug')) return 'fixed'
  if (lower.startsWith('remove') || lower.startsWith('drop')) return 'removed'
  if (lower.startsWith('deprecate')) return 'deprecated'
  if (lower.startsWith('security') || lower.includes('cve')) return 'security'
  if (lower.startsWith('add') || lower.startsWith('support')) return 'added'
  return 'changed'
}

function isLocalEntrySynced(
  pending: readonly ChangeEntry[],
  file: string,
  unit: ReleaseUnit
): boolean {
  const candidates = new Set([
    `${file}:${unit.tagPrefix}`,
    `${file}:${unit.id}`,
    ...(unit.packageName ? [`${file}:${unit.packageName}`] : []),
  ])
  return pending.some((e) => candidates.has(e.source))
}

function readPackageVersion(unitDir: string): string | null {
  const pkgPath = path.join(unitDir, 'package.json')
  if (!fs.existsSync(pkgPath)) return null
  try {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { version?: unknown }
    return typeof pkg.version === 'string' ? pkg.version : null
  } catch {
    return null
  }
}

function writePackageVersion(unitDir: string, version: string): void {
  const pkgPath = path.join(unitDir, 'package.json')
  if (!fs.existsSync(pkgPath)) return
  const raw = fs.readFileSync(pkgPath, 'utf8')
  const pkg = JSON.parse(raw) as Record<string, unknown>
  pkg.version = version
  fs.writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8')
}

function extractChangelogSection(changelogPath: string, version: string): string | null {
  if (!fs.existsSync(changelogPath)) return null
  const raw = fs.readFileSync(changelogPath, 'utf8')
  const escaped = version.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const headingRegex = new RegExp(`^##\\s+(?:\\[)?${escaped}(?:\\])?(?:\\s|$)`)
  const lines = raw.split(/\r?\n/)
  const startIdx = lines.findIndex((line) => headingRegex.test(line))
  if (startIdx === -1) return null

  let endIdx = lines.length
  for (let i = startIdx + 1; i < lines.length; i++) {
    if (/^##\s+/.test(lines[i]!)) {
      endIdx = i
      break
    }
  }
  const section = lines.slice(startIdx, endIdx).join('\n').trim()
  return section || null
}

async function computeCommitArchiveSha(
  gitBuffer: GitBufferRunner,
  repoRoot: string,
  sourcePath: string | null
): Promise<string> {
  const archiveArgs = ['archive', 'HEAD', '--', sourcePath ?? '.']
  const buf = await gitBuffer(archiveArgs, repoRoot)
  return createHash('sha256').update(buf).digest('hex')
}

function buildCommitArtifact(params: {
  sha256: string
  commitSha: string
  nowSeconds: number
  migrations?: string[]
}): ReleaseArtifact {
  return {
    kind: 'commit',
    location: `git:${params.commitSha}`,
    sha256: params.sha256,
    builtAt: params.nowSeconds,
    builder: {
      machine: os.hostname() || 'local',
      actor: process.env.USER || 'eight76-cli',
    },
    ...(params.migrations && params.migrations.length > 0
      ? { migrations: params.migrations }
      : {}),
  }
}

async function detectHotfixBadges(
  git: GitRunner,
  repoRoot: string,
  unit: ReleaseUnit
): Promise<Array<{ version: string; ahead: number }>> {
  const badges: Array<{ version: string; ahead: number }> = []
  let branchesRaw = ''
  try {
    branchesRaw = await git(
      ['branch', '--list', 'release/*', '--format=%(refname:short)'],
      repoRoot
    )
  } catch {
    return badges
  }

  let baseBranch = 'main'
  try {
    await git(['rev-parse', '--verify', 'main'], repoRoot)
  } catch {
    try {
      await git(['rev-parse', '--verify', 'origin/main'], repoRoot)
      baseBranch = 'origin/main'
    } catch {
      return badges
    }
  }

  const prefix = `release/${unit.tagPrefix}-`
  for (const line of branchesRaw.split(/\r?\n/)) {
    const branch = line.trim()
    if (!branch || !branch.startsWith(prefix)) continue
    const version = branch.slice(prefix.length)
    try {
      const cherryOut = await git(['cherry', baseBranch, branch], repoRoot)
      const ahead = cherryOut
        .split(/\r?\n/)
        .filter((l) => l.startsWith('+')).length
      badges.push({ version, ahead })
    } catch {
      // ignore invalid branch
    }
  }
  return badges
}

async function commandReleaseStatus(
  env: HostEnvironment,
  out: CliOutput,
  args: string[],
  deps: ReleaseCommandDeps,
  git: GitRunner
): Promise<number> {
  const compareIdx = args.indexOf('--compare')
  const json = args.includes('--json')
  const valueFlags = new Set(['--project'])
  const positional: string[] = []

  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!
    if (arg === '--compare') {
      i += 2
      continue
    }
    if (valueFlags.has(arg)) {
      i++
      continue
    }
    if (arg.startsWith('--')) continue
    positional.push(arg)
  }

  const ctxResult = await resolveReleaseContext({ env, args, deps, git })
  if ('error' in ctxResult) {
    out.log(ctxResult.error)
    return 0
  }
  const ctx = ctxResult.context
  const unitNames = positional.slice(0, 1)
  const unitsResult = await resolveUnitsByName(ctx.api, ctx.projectId, unitNames)
  if ('error' in unitsResult) {
    out.log(unitsResult.error)
    return 0
  }

  if (compareIdx >= 0) {
    const fromRef = args[compareIdx + 1]
    const toRef = args[compareIdx + 2]
    const targetUnit = unitsResult.units[0]
    if (!targetUnit || !fromRef || !toRef) {
      out.log('Usage: eight76 release status <unit> --compare <a> <b>')
      return 0
    }
    const compared = await ctx.api.projects.releaseUnits.compare(
      ctx.api.organizationId,
      ctx.projectId,
      targetUnit.id,
      { from: fromRef, to: toRef }
    )
    if (compared.error) {
      out.log(compared.error.message)
      return 0
    }
    if (json) {
      out.log(JSON.stringify(compared.data, null, 2))
      return 0
    }
    const c = compared.data
    out.log(`${c.unit}: ${c.from} → ${c.to} (${c.entries.length} changes, ${c.breaking.length} breaking)`)
    for (const entry of c.entries) {
      out.log(`  [${entry.version}] ${entry.category}: ${entry.summary}${entry.breaking ? ' (breaking)' : ''}`)
    }
    if (c.migrations.length > 0) {
      out.log(`  Migrations: ${c.migrations.join(', ')}`)
    }
    for (const bom of c.billOfMaterials) {
      out.log(`  ${bom.package}: ${bom.change} (${bom.from ?? 'none'} → ${bom.to ?? 'none'})`)
    }
    return 0
  }

  let localByPackage = new Map<string, ReturnType<typeof readChangesets>[number][]>()
  try {
    const allLocal = readChangesets(ctx.repoRoot)
    const grouped = changesetsByPackage(allLocal)
    localByPackage = grouped as unknown as typeof localByPackage
  } catch {
    // ignore malformed local changesets in status
  }

  const jsonItems: unknown[] = []
  for (const unit of unitsResult.units) {
    const [statusRes, releasedRes] = await Promise.all([
      ctx.api.projects.releaseUnits.status(
        ctx.api.organizationId,
        ctx.projectId,
        unit.id
      ),
      ctx.api.projects.releases.list(ctx.api.organizationId, ctx.projectId, {
        unit: unit.id,
        status: 'released',
        limit: 50,
      }),
    ])
    if (statusRes.error) {
      out.log(`${unit.tagPrefix}: ${statusRes.error.message}`)
      continue
    }

    const status = statusRes.data
    const releasedVersions = (releasedRes.error ? [] : releasedRes.data.data)
      .map((r) => r.version)
      .sort(compareV0Versions)
    const latest =
      releasedVersions.at(-1) ??
      status.current.find((c) => c.environment === 'production')?.version ??
      status.current[0]?.version ??
      null

    const pkgChanges = unit.packageName
      ? ((localByPackage as unknown as Map<string, Array<{ file: string; bump: 'patch' | 'minor'; summary: string }>>).get(unit.packageName) ?? [])
      : []
    const localOnly = pkgChanges.filter(
      (entry) => !isLocalEntrySynced(status.pending, entry.file, unit)
    )

    const totalChanges = status.pending.length + localOnly.length
    const hasBreaking =
      status.pending.some((e) => e.breaking) ||
      localOnly.some((e) => e.bump === 'minor')

    const proposed =
      totalChanges === 0
        ? (latest ?? 'unreleased')
        : localOnly.length > 0
          ? proposeLocalVersion(releasedVersions, [
              ...status.pending,
              ...localOnly,
            ])
          : (status.proposedVersion ?? latest ?? 'unreleased')

    const hotfixes = await detectHotfixBadges(git, ctx.repoRoot, unit)

    if (json) {
      jsonItems.push({
        unit: unit.tagPrefix,
        latest,
        proposed,
        changes: totalChanges,
        breaking: hasBreaking,
        localChangesets: localOnly,
        consumers: status.consumers,
        hotfixes,
      })
      continue
    }

    out.log(
      `${unit.tagPrefix}  ${latest ?? 'unreleased'}  →  ${proposed}  (${totalChanges} changes${hasBreaking ? ', breaking' : ''})`
    )
    for (const local of localOnly) {
      out.log(`  ${local.summary} (local)`)
    }
    for (const consumer of status.consumers) {
      if (consumer.behind !== null && consumer.behind > 0) {
        out.log(
          `  ${consumer.unit.tagPrefix} runs ${consumer.installedVersion ?? 'unknown'} (${consumer.behind} behind)`
        )
      }
    }
    for (const hf of hotfixes) {
      out.log(`  hotfix ${hf.version} has ${hf.ahead} commits not on main`)
    }
  }

  if (json) {
    out.log(JSON.stringify(jsonItems, null, 2))
  }
  return 0
}

async function commandReleasePrepare(
  env: HostEnvironment,
  out: CliOutput,
  args: string[],
  deps: ReleaseCommandDeps,
  git: GitRunner,
  gitBuffer: GitBufferRunner,
  exec: ShellRunner
): Promise<number> {
  const valueFlags = new Set(['--version', '--pre', '--goal', '--at', '--project'])
  const unitNames = positionalArgs(args, valueFlags)
  if (unitNames.length === 0) {
    out.log('Usage: eight76 release prepare <unit...> [--version <0.x.y>] [--pre alpha] [--goal <goal>] [--commit] [--at <sha>]')
    return 2
  }

  const explicitVersion = flagValue(args, '--version')
  if (explicitVersion && unitNames.length > 1) {
    out.log('Error: --version can only be used with a single release unit.')
    return 1
  }
  if (explicitVersion && !parseV0Version(explicitVersion)) {
    out.log(
      `Version ${explicitVersion} is not a 0.x.y version. Every unit stays below 1.0.0 until a Decision says otherwise.`
    )
    return 1
  }

  const preRaw = flagValue(args, '--pre')
  if (preRaw && preRaw !== 'alpha' && preRaw !== 'beta') {
    out.log('Error: --pre must be alpha or beta.')
    return 1
  }
  const pre = preRaw as 'alpha' | 'beta' | undefined
  const goalRef = flagValue(args, '--goal')
  const shouldCommit = args.includes('--commit')
  const atSha = flagValue(args, '--at')

  const ctxResult = await resolveReleaseContext({ env, args, deps, git })
  if ('error' in ctxResult) {
    out.log(ctxResult.error)
    return 1
  }
  const ctx = ctxResult.context

  const unitsResult = await resolveUnitsByName(ctx.api, ctx.projectId, unitNames)
  if ('error' in unitsResult) {
    out.log(unitsResult.error)
    return 1
  }
  const units = unitsResult.units

  let workRoot = ctx.repoRoot
  let tempWorktree: string | null = null

  try {
    if (atSha) {
      let onMain = false
      for (const mainRef of ['main', 'origin/main']) {
        try {
          await git(['merge-base', '--is-ancestor', atSha, mainRef], ctx.repoRoot)
          onMain = true
          break
        } catch {
          // try next
        }
      }
      if (!onMain) {
        out.log(`Error: commit ${atSha} is not on main.`)
        return 1
      }
      tempWorktree = fs.mkdtempSync(
        path.join(
          os.tmpdir(),
          runScopedTempPrefix('prepare-at', deps.env ?? process.env)
        )
      )
      await git(['worktree', 'add', '--detach', tempWorktree, atSha], ctx.repoRoot)
      workRoot = tempWorktree
    } else {
      const dirty = (await git(['status', '--porcelain'], ctx.repoRoot)).trim()
      if (dirty.length > 0) {
        out.log('Error: working tree is not clean. Commit or stash changes before running release prepare.')
        return 1
      }
      const branch = (await git(['rev-parse', '--abbrev-ref', 'HEAD'], ctx.repoRoot)).trim()
      if (branch !== 'main' && !branch.startsWith('release/')) {
        out.log(`Error: HEAD is on "${branch}". Switch to main or a release/* branch before running release prepare.`)
        return 1
      }
    }

    // Local dependency guard (I39)
    for (const unit of units) {
      try {
        checkLocalDependencies({
          repoRoot: workRoot,
          unitDir: unitDirectory(workRoot, unit),
          unitLabel: unit.tagPrefix,
        })
      } catch (err) {
        if (err instanceof LocalDependencyError) {
          out.log(err.message)
          return 1
        }
        throw err
      }
    }

    const headSha = (await git(['rev-parse', 'HEAD'], workRoot)).trim()
    const headMessage = (await git(['log', '-1', '--format=%s', 'HEAD'], workRoot)).trim()
    const nowSeconds = deps.now ? deps.now() : Math.floor(Date.now() / 1000)

    // Second-run promotion: clean tree whose HEAD commit message matches `release: <unit>@<version>`.
    if (!atSha && !shouldCommit && units.length === 1) {
      const unit = units[0]!
      const draftsRes = await ctx.api.projects.releases.list(
        ctx.api.organizationId,
        ctx.projectId,
        { unit: unit.id, status: 'draft', limit: 10 }
      )
      if (!draftsRes.error) {
        const matchingDraft = draftsRes.data.data.find(
          (r) =>
            headMessage === `release: ${unit.tagPrefix}@${r.version}` ||
            (unit.packageName && headMessage === `release: ${unit.packageName}@${r.version}`)
        )
        if (matchingDraft) {
          const prevTag = await latestUnitTag(git, workRoot, unit.tagPrefix)
          const linkedIssues = await linkCommitsIssuesToRelease({
            git,
            repoRoot: workRoot,
            api: ctx.api,
            unit,
            releaseId: matchingDraft.id,
            prevTag,
          })
          const migrations = await collectRangeMigrations(git, workRoot, unit, prevTag)
          const commitArchiveSha = migrations.length
            ? await computeCommitArchiveSha(gitBuffer, workRoot, unit.sourcePath)
            : null
          const updated = await ctx.api.projects.releases.update(
            ctx.api.organizationId,
            ctx.projectId,
            matchingDraft.id,
            {
              expectedRevision: matchingDraft.revision,
              status: 'candidate',
              commitSha: headSha,
              ...(migrations.length > 0 && commitArchiveSha
                ? {
                    artifact: buildCommitArtifact({
                      sha256: commitArchiveSha,
                      commitSha: headSha,
                      nowSeconds,
                      migrations,
                    }),
                  }
                : {}),
            }
          )
          if (updated.error) {
            out.log(`Error: ${updated.error.message}`)
            return 1
          }
          const detail = await ctx.api.projects.releases.retrieve(
            ctx.api.organizationId,
            ctx.projectId,
            updated.data.id
          )
          const entryCount = detail.error ? 0 : detail.data.changeEntries.length
          out.log(
            `Prepared ${unit.tagPrefix} ${updated.data.version} (${entryCount} changes). Candidate: ${releaseUrl(ctx, updated.data.id)}`
          )
          if (linkedIssues > 0) {
            out.log(
              `Linked ${linkedIssues} Issues referenced in commits since ${prevTag ?? 'initial commit'}.`
            )
          }
          if (migrations.length > 0) {
            out.log(
              `This release includes ${migrations.length} migrations: ${migrations[0]}${migrations.length > 1 ? ', …' : ''}. Run them before deploying the service.`
            )
          }
          return 0
        }
      }
    }

    // Step 2: Sync local changesets to 876 Projects (idempotent by source).
    const allChangesets = readChangesets(workRoot)
    const grouped = changesetsByPackage(allChangesets)
    let originRemote: string | null = null
    try {
      originRemote = (await git(['remote', 'get-url', 'origin'], workRoot)).trim() || null
    } catch {
      originRemote = null
    }

    for (const unit of units) {
      if (!unit.packageName) continue
      const unitChangesets = grouped.get(unit.packageName) ?? []
      if (unitChangesets.length === 0) continue

      const existingRes = await ctx.api.projects.changeEntries.list(
        ctx.api.organizationId,
        ctx.projectId,
        unit.id,
        {}
      )
      const existingSources = new Set(
        existingRes.error ? [] : existingRes.data.map((e) => e.source)
      )

      for (const entry of unitChangesets) {
        const source = `${entry.file}:${unit.tagPrefix}`
        if (
          existingSources.has(source) ||
          existingSources.has(`${entry.file}:${unit.packageName}`) ||
          existingSources.has(`${entry.file}:${unit.id}`)
        ) {
          continue
        }

        let commitSha: string | null = null
        let pullRequestUrl: string | null = null
        try {
          const shaOut = await git(
            ['log', '--diff-filter=A', '--format=%H', '-1', '--', entry.filePath],
            workRoot
          )
          const parsedSha = shaOut.trim()
          if (parsedSha) {
            commitSha = parsedSha
            const commitBody = await git(['log', '-1', '--format=%B', parsedSha], workRoot)
            pullRequestUrl = extractPrUrlFromMessage(commitBody, originRemote)
            if (!pullRequestUrl) {
              const mergeOut = await git(
                ['log', '--merges', '--ancestry-path', '--format=%B', `${parsedSha}..HEAD`],
                workRoot
              ).catch(() => '')
              if (mergeOut) {
                pullRequestUrl = extractPrUrlFromMessage(mergeOut, originRemote)
              }
            }
          }
        } catch {
          // uncommitted changeset
        }

        const created = await ctx.api.projects.changeEntries.create(
          ctx.api.organizationId,
          ctx.projectId,
          unit.id,
          {
            summary: entry.summary || `Change from ${entry.file}`,
            bump: entry.bump,
            category: inferCategory(entry.summary),
            userVisible: true,
            breaking: entry.bump === 'minor',
            source,
            ...(commitSha ? { commitSha } : {}),
            ...(pullRequestUrl ? { pullRequestUrl } : {}),
          }
        )
        if (created.error) {
          out.log(`Error syncing changeset ${entry.file}: ${created.error.message}`)
          return 1
        }
      }
    }

    // Step 3: Version only the chosen units via changesets.
    const chosenPackages = new Set(
      units.map((u) => u.packageName).filter((p): p is string => Boolean(p))
    )
    const hasRelevantChangesets = allChangesets.some((entry) =>
      Object.keys(entry.packages).some((pkg) => chosenPackages.has(pkg))
    )

    if (chosenPackages.size > 0 && hasRelevantChangesets) {
      const isolation = isolateChangesetsForPackages(
        workRoot,
        chosenPackages,
        deps.env ?? process.env
      )
      let versionSucceeded = false
      try {
        if (pre) {
          const prePath = path.join(workRoot, '.changeset', 'pre.json')
          let alreadyInPre = false
          if (fs.existsSync(prePath)) {
            try {
              const preJson = JSON.parse(fs.readFileSync(prePath, 'utf8')) as {
                mode?: string
                tag?: string
              }
              alreadyInPre = preJson.mode === 'pre' && preJson.tag === pre
            } catch {
              alreadyInPre = false
            }
          }
          if (!alreadyInPre) {
            const preRes = await exec('pnpm', ['changeset', 'pre', 'enter', pre], {
              cwd: workRoot,
              env: deps.env,
            })
            if (preRes.exitCode !== 0) {
              out.log(
                `Error running pnpm changeset pre enter ${pre}: ${preRes.stderr || preRes.stdout}`
              )
              return 1
            }
          }
        }

        const verRes = await exec('pnpm', ['changeset', 'version'], {
          cwd: workRoot,
          env: deps.env,
        })
        if (verRes.exitCode !== 0) {
          out.log(
            `Error running pnpm changeset version: ${verRes.stderr || verRes.stdout}`
          )
          return 1
        }
        versionSucceeded = true
      } finally {
        isolation.restore(versionSucceeded)
      }
    }

    if (goalRef) {
      // Resolve goal to validate it exists when passed; the Release schema does not yet store goalId.
      const goalsRes = await ctx.api.projects.goals.list(
        ctx.api.organizationId,
        ctx.projectId
      )
      if (!goalsRes.error) {
        const foundGoal = goalsRes.data.data.find(
          (g) => g.id === goalRef || g.key.toUpperCase() === goalRef.toUpperCase()
        )
        if (!foundGoal) {
          out.log(`Warning: Goal ${goalRef} not found in Project; continuing without goal link.`)
        }
      }
    }

    // Step 4: Create draft Releases, link Issues, collect migrations, optionally commit & promote.
    const preparedReleases: Array<{
      unit: ReleaseUnit
      release: Release
      entryCount: number
      linkedIssues: number
      migrations: string[]
      prevTag: string | null
    }> = []

    for (const unit of units) {
      const unitDir = unitDirectory(workRoot, unit)
      if (explicitVersion) {
        writePackageVersion(unitDir, explicitVersion)
      }
      const pkgVersion = readPackageVersion(unitDir)

      const preparedRes = await ctx.api.projects.releases.prepare(
        ctx.api.organizationId,
        ctx.projectId,
        unit.id,
        { ...(pre ? { pre } : {}) }
      )
      if (preparedRes.error) {
        out.log(`Error preparing ${unit.tagPrefix}: ${preparedRes.error.message}`)
        return 1
      }
      let release = preparedRes.data

      const desiredVersion =
        explicitVersion ??
        (pkgVersion && parseV0Version(pkgVersion) ? pkgVersion : null)
      if (desiredVersion && desiredVersion !== release.version) {
        const patched = await ctx.api.projects.releases.update(
          ctx.api.organizationId,
          ctx.projectId,
          release.id,
          { expectedRevision: release.revision, version: desiredVersion }
        )
        if (patched.error) {
          out.log(`Error setting version ${desiredVersion} on ${unit.tagPrefix}: ${patched.error.message}`)
          return 1
        }
        release = patched.data
      }

      const prevTag = await latestUnitTag(git, workRoot, unit.tagPrefix)
      const linkedIssues = await linkCommitsIssuesToRelease({
        git,
        repoRoot: workRoot,
        api: ctx.api,
        unit,
        releaseId: release.id,
        prevTag,
      })
      const migrations = await collectRangeMigrations(git, workRoot, unit, prevTag)

      const detailRes = await ctx.api.projects.releases.retrieve(
        ctx.api.organizationId,
        ctx.projectId,
        release.id
      )
      const entryCount = detailRes.error ? 0 : detailRes.data.changeEntries.length

      preparedReleases.push({
        unit,
        release,
        entryCount,
        linkedIssues,
        migrations,
        prevTag,
      })
    }

    if (shouldCommit) {
      const commitLabel =
        preparedReleases.length === 1
          ? `${preparedReleases[0]!.unit.tagPrefix}@${preparedReleases[0]!.release.version}`
          : preparedReleases.map((p) => `${p.unit.tagPrefix}@${p.release.version}`).join(', ')

      const pendingChanges = (await git(['status', '--porcelain'], workRoot)).trim()
      if (pendingChanges.length > 0) {
        await git(['add', '-A'], workRoot)
        await git(['commit', '-m', `release: ${commitLabel}`], workRoot)
      }
      const newHeadSha = (await git(['rev-parse', 'HEAD'], workRoot)).trim()

      for (const item of preparedReleases) {
        const commitArchiveSha =
          item.migrations.length > 0
            ? await computeCommitArchiveSha(gitBuffer, workRoot, item.unit.sourcePath)
            : null
        const updated = await ctx.api.projects.releases.update(
          ctx.api.organizationId,
          ctx.projectId,
          item.release.id,
          {
            expectedRevision: item.release.revision,
            status: 'candidate',
            commitSha: newHeadSha,
            ...(item.migrations.length > 0 && commitArchiveSha
              ? {
                  artifact: buildCommitArtifact({
                    sha256: commitArchiveSha,
                    commitSha: newHeadSha,
                    nowSeconds,
                    migrations: item.migrations,
                  }),
                }
              : {}),
          }
        )
        if (updated.error) {
          out.log(`Error promoting ${item.unit.tagPrefix}: ${updated.error.message}`)
          return 1
        }
        item.release = updated.data
      }
    } else {
      for (const item of preparedReleases) {
        if (item.migrations.length > 0) {
          const commitArchiveSha = await computeCommitArchiveSha(
            gitBuffer,
            workRoot,
            item.unit.sourcePath
          )
          const updated = await ctx.api.projects.releases.update(
            ctx.api.organizationId,
            ctx.projectId,
            item.release.id,
            {
              expectedRevision: item.release.revision,
              artifact: buildCommitArtifact({
                sha256: commitArchiveSha,
                commitSha: headSha,
                nowSeconds,
                migrations: item.migrations,
              }),
            }
          )
          if (!updated.error) item.release = updated.data
        }
      }
    }

    for (const item of preparedReleases) {
      out.log(
        `Prepared ${item.unit.tagPrefix} ${item.release.version} (${item.entryCount} changes). Candidate: ${releaseUrl(ctx, item.release.id)}`
      )
      if (item.linkedIssues > 0) {
        out.log(
          `Linked ${item.linkedIssues} Issues referenced in commits since ${item.prevTag ?? 'initial commit'}.`
        )
      }
      if (item.migrations.length > 0) {
        out.log(
          `This release includes ${item.migrations.length} migrations: ${item.migrations[0]}${item.migrations.length > 1 ? ', …' : ''}. Run them before deploying the service.`
        )
      }
      if (!shouldCommit) {
        out.log('git add -A')
        out.log(`git commit -m "release: ${item.unit.tagPrefix}@${item.release.version}"`)
      }
    }

    return 0
  } finally {
    if (tempWorktree) {
      await git(['worktree', 'remove', '--force', tempWorktree], ctx.repoRoot).catch(
        () => {}
      )
      fs.rmSync(tempWorktree, { recursive: true, force: true })
    }
  }
}

async function commandReleasePublish(
  env: HostEnvironment,
  out: CliOutput,
  args: string[],
  deps: ReleaseCommandDeps,
  git: GitRunner,
  gitBuffer: GitBufferRunner,
  exec: ShellRunner
): Promise<number> {
  const valueFlags = new Set(['--project'])
  const unitNames = positionalArgs(args, valueFlags)
  if (unitNames.length === 0) {
    out.log('Usage: eight76 release publish <unit...> [--npm]')
    return 2
  }
  const publishNpm = args.includes('--npm')

  const ctxResult = await resolveReleaseContext({ env, args, deps, git })
  if ('error' in ctxResult) {
    out.log(ctxResult.error)
    return 1
  }
  const ctx = ctxResult.context

  const unitsResult = await resolveUnitsByName(ctx.api, ctx.projectId, unitNames)
  if ('error' in unitsResult) {
    out.log(unitsResult.error)
    return 1
  }

  const headSha = (await git(['rev-parse', 'HEAD'], ctx.repoRoot)).trim()
  const nowSeconds = deps.now ? deps.now() : Math.floor(Date.now() / 1000)

  const lockPath = path.join(ctx.repoRoot, '.agents', '876.lock')
  let standardsSnapshot: Record<string, unknown> | null = null
  if (fs.existsSync(lockPath)) {
    try {
      standardsSnapshot = JSON.parse(fs.readFileSync(lockPath, 'utf8')) as Record<
        string,
        unknown
      >
    } catch {
      standardsSnapshot = null
    }
  }

  for (const unit of unitsResult.units) {
    const unitDir = unitDirectory(ctx.repoRoot, unit)

    // Local dependency guard (I39)
    try {
      checkLocalDependencies({
        repoRoot: ctx.repoRoot,
        unitDir,
        unitLabel: unit.tagPrefix,
      })
    } catch (err) {
      if (err instanceof LocalDependencyError) {
        out.log(err.message)
        return 1
      }
      throw err
    }

    const candidatesRes = await ctx.api.projects.releases.list(
      ctx.api.organizationId,
      ctx.projectId,
      { unit: unit.id, status: 'candidate', limit: 10 }
    )
    if (candidatesRes.error) {
      out.log(`Error loading releases for ${unit.tagPrefix}: ${candidatesRes.error.message}`)
      return 1
    }
    const candidate = candidatesRes.data.data[0]
    if (!candidate) {
      const anyRes = await ctx.api.projects.releases.list(
        ctx.api.organizationId,
        ctx.projectId,
        { unit: unit.id, limit: 1 }
      )
      const latest = anyRes.error ? undefined : anyRes.data.data[0]
      if (latest && latest.status !== 'candidate') {
        out.log(
          `Release ${unit.tagPrefix} ${latest.version} is ${latest.status}. Only a candidate can be published.`
        )
      } else {
        out.log(`No candidate release found for ${unit.tagPrefix}. Run eight76 release prepare first.`)
      }
      return 1
    }

    if (candidate.commitSha && candidate.commitSha !== headSha) {
      out.log(
        `Error: HEAD (${headSha.slice(0, 7)}) does not match candidate commitSha (${candidate.commitSha.slice(0, 7)}) for ${unit.tagPrefix} ${candidate.version}.`
      )
      return 1
    }

    // Bill of materials
    let bom: BillOfMaterials = []
    if (unit.packageName) {
      const pnpmExec: PnpmExecRunner = (pnpmArgs, cwd) =>
        exec('pnpm', pnpmArgs, { cwd, env: deps.env })
      bom = await collectBillOfMaterials({
        repoRoot: ctx.repoRoot,
        packageName: unit.packageName,
        commitSha: headSha,
        unitDir,
        execPnpm: pnpmExec,
      })
    }

    // Artifact
    const existingMigrations = candidate.artifact?.migrations
    const isPackage =
      unit.distribution === 'npm' ||
      unit.distribution === 'tarball' ||
      (Boolean(unit.packageName) && !APP_DISTRIBUTIONS.has(unit.distribution))

    let artifact: ReleaseArtifact
    if (isPackage) {
      const packTmp = fs.mkdtempSync(
        path.join(os.tmpdir(), runScopedTempPrefix('pack', deps.env ?? process.env))
      )
      try {
        const packRes = await exec(
          'pnpm',
          ['pack', '--pack-destination', packTmp],
          { cwd: unitDir, env: deps.env }
        )
        if (packRes.exitCode !== 0) {
          out.log(`Error packing ${unit.tagPrefix}: ${packRes.stderr || packRes.stdout}`)
          return 1
        }
        const tarballs = fs
          .readdirSync(packTmp)
          .filter((name) => name.endsWith('.tgz'))
        const tgzName = tarballs[0]
        if (!tgzName) {
          out.log(`Error: pnpm pack produced no tarball for ${unit.tagPrefix}.`)
          return 1
        }
        const tgzBytes = fs.readFileSync(path.join(packTmp, tgzName))
        const sha256 = createHash('sha256').update(tgzBytes).digest('hex')
        artifact = {
          kind: 'tarball',
          location: tgzName,
          sha256,
          builtAt: nowSeconds,
          builder: {
            machine: os.hostname() || 'local',
            actor: process.env.USER || 'eight76-cli',
          },
          ...(existingMigrations?.length ? { migrations: existingMigrations } : {}),
        }
      } finally {
        fs.rmSync(packTmp, { recursive: true, force: true })
      }
    } else {
      const sha256 = await computeCommitArchiveSha(gitBuffer, ctx.repoRoot, unit.sourcePath)
      artifact = buildCommitArtifact({
        sha256,
        commitSha: headSha,
        nowSeconds,
        migrations: existingMigrations,
      })
    }

    // Tag & push (idempotent on same commit)
    const tag = `${unit.tagPrefix}@${candidate.version}`
    let existingTagCommit: string | null = null
    try {
      await git(['rev-parse', '-q', '--verify', `refs/tags/${tag}`], ctx.repoRoot)
      existingTagCommit = (
        await git(['rev-list', '-n', '1', `refs/tags/${tag}`], ctx.repoRoot)
      ).trim()
    } catch {
      existingTagCommit = null
    }

    if (existingTagCommit) {
      if (existingTagCommit !== headSha) {
        out.log(
          `Error: tag ${tag} already exists on commit ${existingTagCommit.slice(0, 7)}, not ${headSha.slice(0, 7)}.`
        )
        return 1
      }
    } else {
      await git(
        ['tag', '-a', tag, '-m', `${unit.tagPrefix} ${candidate.version}`],
        ctx.repoRoot
      )
    }

    await git(['push', 'origin', tag], ctx.repoRoot)

    // Optional npm publish
    if (unit.distribution === 'npm' && publishNpm) {
      const pkgPath = path.join(unitDir, 'package.json')
      const pkgJson = fs.existsSync(pkgPath)
        ? (JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { private?: boolean })
        : {}
      if (pkgJson.private === false) {
        const pubRes = await exec('pnpm', ['publish', '--no-git-checks'], {
          cwd: unitDir,
          env: deps.env,
        })
        if (pubRes.exitCode !== 0) {
          out.log(`Error publishing ${unit.tagPrefix} to npm: ${pubRes.stderr || pubRes.stdout}`)
          return 1
        }
      }
    }

    const changelogSection = extractChangelogSection(
      path.join(unitDir, 'CHANGELOG.md'),
      candidate.version
    )
    const nextNotes = changelogSection
      ? {
          ...(candidate.notes ?? {}),
          changelog: {
            state: 'approved',
            body: changelogSection,
            markdown: changelogSection,
          },
        }
      : undefined

    const updated = await ctx.api.projects.releases.update(
      ctx.api.organizationId,
      ctx.projectId,
      candidate.id,
      {
        expectedRevision: candidate.revision,
        status: 'released',
        commitSha: headSha,
        tag,
        artifact,
        billOfMaterials: bom,
        standardsSnapshot,
        ...(nextNotes ? { notes: nextNotes } : {}),
      }
    )
    if (updated.error) {
      out.log(`Error recording publish for ${unit.tagPrefix}: ${updated.error.message}`)
      return 1
    }

    out.log(
      `Published ${unit.tagPrefix} ${candidate.version}: tag ${tag}, sha256 ${artifact.sha256.slice(0, 12)}. Not deployed.`
    )
  }

  return 0
}

async function commandReleaseHotfix(
  env: HostEnvironment,
  out: CliOutput,
  args: string[],
  deps: ReleaseCommandDeps,
  git: GitRunner
): Promise<number> {
  const valueFlags = new Set(['--from', '--project'])
  const unitName = positionalArgs(args, valueFlags)[0]
  const fromTag = flagValue(args, '--from')
  if (!unitName || !fromTag) {
    out.log('Usage: eight76 release hotfix <unit> --from <tag>')
    return 2
  }

  const ctxResult = await resolveReleaseContext({ env, args, deps, git })
  if ('error' in ctxResult) {
    out.log(ctxResult.error)
    return 1
  }
  const ctx = ctxResult.context
  const unitsResult = await resolveUnitsByName(ctx.api, ctx.projectId, [unitName])
  if ('error' in unitsResult) {
    out.log(unitsResult.error)
    return 1
  }
  const unit = unitsResult.units[0]!

  const minorMatch = /(0\.\d+)\.\d+/.exec(fromTag)
  if (!minorMatch) {
    out.log(`Error: could not determine 0.minor version from tag ${fromTag}.`)
    return 1
  }
  const minor = minorMatch[1]!
  const branch = `release/${unit.tagPrefix}-${minor}`

  try {
    await git(['checkout', '-b', branch, fromTag], ctx.repoRoot)
  } catch (err) {
    out.log(
      `Error creating hotfix branch ${branch}: ${err instanceof Error ? err.message : String(err)}`
    )
    return 1
  }

  out.log(
    `Hotfix branch ${branch} from ${fromTag}. Make the fix, then run eight76 release prepare ${unit.tagPrefix} --commit. Remember to cherry-pick the fix to main.`
  )
  return 0
}

async function commandReleaseImpact(
  env: HostEnvironment,
  out: CliOutput,
  args: string[],
  deps: ReleaseCommandDeps,
  git: GitRunner
): Promise<number> {
  const valueFlags = new Set(['--project'])
  const unitName = positionalArgs(args, valueFlags)[0]
  const createGoal = args.includes('--create-goal')
  const json = args.includes('--json')
  if (!unitName) {
    out.log('Usage: eight76 release impact <unit> [--create-goal]')
    return 2
  }

  const ctxResult = await resolveReleaseContext({ env, args, deps, git })
  if ('error' in ctxResult) {
    out.log(ctxResult.error)
    return 1
  }
  const ctx = ctxResult.context
  const unitsResult = await resolveUnitsByName(ctx.api, ctx.projectId, [unitName])
  if ('error' in unitsResult) {
    out.log(unitsResult.error)
    return 1
  }
  const unit = unitsResult.units[0]!

  const impactRes = await ctx.api.projects.releaseUnits.impact(
    ctx.api.organizationId,
    ctx.projectId,
    unit.id
  )
  if (impactRes.error) {
    out.log(impactRes.error.message)
    return 1
  }

  let goalResult: unknown = undefined
  if (createGoal) {
    const goalRes = await ctx.api.projects.releaseUnits.createImpactGoal(
      ctx.api.organizationId,
      ctx.projectId,
      unit.id
    )
    if (goalRes.error) {
      out.log(goalRes.error.message)
      return 1
    }
    goalResult = goalRes.data
  }

  if (json) {
    out.log(
      JSON.stringify(
        goalResult ? { ...impactRes.data, goal: goalResult } : impactRes.data,
        null,
        2
      )
    )
    return 0
  }

  const { consumers } = impactRes.data
  const direct = consumers.filter((c) => c.depth === 1).length
  const transitive = consumers.filter((c) => c.depth > 1).length
  out.log(
    `${impactRes.data.unit} is used by ${consumers.length} units (${direct} direct, ${transitive} transitive):`
  )
  for (const c of consumers) {
    out.log(
      `  ${c.unit} (${c.projectName}) runs ${c.productionVersion ?? 'unreleased'} in production [${c.source ?? 'registry'}]`
    )
  }
  if (goalResult && typeof goalResult === 'object' && 'goalId' in goalResult) {
    const g = goalResult as { goalId: string; issues: Array<{ identifier: string; unit: string }> }
    out.log(
      `Created Goal ${g.goalId} with ${g.issues.length} Issues (${g.issues.map((i) => `${i.identifier}:${i.unit}`).join(', ')}).`
    )
  }
  return 0
}

async function commandReleaseVerify(
  env: HostEnvironment,
  out: CliOutput,
  args: string[],
  deps: ReleaseCommandDeps,
  git: GitRunner
): Promise<number> {
  const valueFlags = new Set(['--project'])
  const [unitName, version] = positionalArgs(args, valueFlags)
  if (!unitName || !version) {
    out.log('Usage: eight76 release verify <unit> <version>')
    return 2
  }

  const ctxResult = await resolveReleaseContext({ env, args, deps, git })
  if ('error' in ctxResult) {
    out.log(ctxResult.error)
    return 1
  }
  const ctx = ctxResult.context
  const unitsResult = await resolveUnitsByName(ctx.api, ctx.projectId, [unitName])
  if ('error' in unitsResult) {
    out.log(unitsResult.error)
    return 1
  }
  const unit = unitsResult.units[0]!

  const listRes = await ctx.api.projects.releases.list(
    ctx.api.organizationId,
    ctx.projectId,
    { unit: unit.id, limit: 100 }
  )
  if (listRes.error) {
    out.log(listRes.error.message)
    return 1
  }
  const release = listRes.data.data.find((r) => r.version === version)
  if (!release) {
    out.log(`Release ${unit.tagPrefix} ${version} not found.`)
    return 1
  }
  if (!release.artifact) {
    out.log(`Release ${unit.tagPrefix} ${version} has no recorded artifact.`)
    return 1
  }

  out.log(`shasum -a 256 ${release.artifact.location}`)
  out.log(`expected: ${release.artifact.sha256}`)
  return 0
}

function releaseUsage(out: CliOutput): number {
  out.log('Usage: eight76 release status [unit]')
  out.log('       eight76 release status <unit> --compare <a> <b>')
  out.log('       eight76 release prepare <unit...> [--version <0.x.y>] [--pre alpha] [--goal <goal>] [--commit] [--at <sha>]')
  out.log('       eight76 release publish <unit...> [--npm]')
  out.log('       eight76 release hotfix <unit> --from <tag>')
  out.log('       eight76 release impact <unit> [--create-goal]')
  out.log('       eight76 release verify <unit> <version>')
  return 2
}

/** Dispatches `eight76 release <status|prepare|publish|hotfix|impact|verify>`. */
export async function commandRelease(
  env: HostEnvironment,
  out: CliOutput,
  args: string[],
  deps: ReleaseCommandDeps = {}
): Promise<number> {
  const [subcommand, ...rest] = args
  if (!subcommand || subcommand === '--help' || subcommand === '-h') {
    releaseUsage(out)
    return subcommand ? 0 : 2
  }

  const git = deps.git ?? defaultGit
  const gitBuffer = deps.gitBuffer ?? defaultGitBuffer
  const exec = deps.exec ?? defaultShellRunner

  switch (subcommand) {
    case 'status':
      return commandReleaseStatus(env, out, rest, deps, git)
    case 'prepare':
      return commandReleasePrepare(env, out, rest, deps, git, gitBuffer, exec)
    case 'publish':
      return commandReleasePublish(env, out, rest, deps, git, gitBuffer, exec)
    case 'hotfix':
      return commandReleaseHotfix(env, out, rest, deps, git)
    case 'impact':
      return commandReleaseImpact(env, out, rest, deps, git)
    case 'verify':
      return commandReleaseVerify(env, out, rest, deps, git)
    default:
      return releaseUsage(out)
  }
}
