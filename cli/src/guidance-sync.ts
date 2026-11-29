import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

import type {
  GuidanceForRepositoryItem,
  StandardsCheckFinding,
  StandardsCheckLock,
  StandardsCheckLockEntry,
} from '@876/projects'
import { standardsCheckLockSchema } from '@876/projects'

import { resolveDelegationApi, type DelegationApi } from './daemon/delegations.js'
import { checkCharterBlock, syncCharterBlock } from './charter-block.js'
import type { HostEnvironment } from './env.js'
import { PROJECT_MANIFEST_RELATIVE_PATH } from './project-manifest.js'
import {
  defaultGitRunner,
  type CliOutput,
  type GitRunner,
} from './guidance-archive.js'

const LOCK_RELATIVE_PATH = '.agents/876.lock'
const SHARED_HEADER_LINE_RE = /^<!--\s*876:shared\s+([^>]+?)-->\r?$/
const HEADER_ATTR_RE = /\b(slug|revision|sha256)=([^\s]+)/g

export type GuidanceSyncDeps = {
  env: HostEnvironment
  out: CliOutput
  git?: GitRunner
  api?: DelegationApi | null
  cwd?: string
  now?: () => Date
  runCheckInstructions?: (repoRoot: string) => { ok: boolean; output: string }
  canonicalCharterPath?: string | null
}

type ParsedSharedFile =
  | {
      isShared: true
      slug: string | null
      revision: number | null
      sha256: string | null
      body: string
    }
  | {
      isShared: false
      body: string
    }

export function sha256Hex(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

export function formatSharedHeader(
  slug: string,
  revision: number,
  sha256: string
): string {
  return `<!-- 876:shared slug=${slug} revision=${revision} sha256=${sha256} — edit in 876 Projects, not here -->`
}

export function formatSharedFileContent(
  slug: string,
  revision: number,
  body: string
): { content: string; sha256: string } {
  const sha256 = sha256Hex(body)
  return {
    sha256,
    content: `${formatSharedHeader(slug, revision, sha256)}\n${body}`,
  }
}

export function parseSharedFile(content: string): ParsedSharedFile {
  const newlineIndex = content.indexOf('\n')
  const firstLine =
    newlineIndex === -1 ? content : content.slice(0, newlineIndex)
  const match = SHARED_HEADER_LINE_RE.exec(firstLine.trimEnd())
  if (!match) {
    return { isShared: false, body: content }
  }
  const attrs = new Map<string, string>()
  let attrMatch: RegExpExecArray | null
  HEADER_ATTR_RE.lastIndex = 0
  while ((attrMatch = HEADER_ATTR_RE.exec(match[1] ?? '')) !== null) {
    attrs.set(attrMatch[1]!, attrMatch[2]!)
  }
  const rawRev = attrs.get('revision')
  const revision =
    rawRev && /^\d+$/.test(rawRev) ? Number.parseInt(rawRev, 10) : null
  const body = newlineIndex === -1 ? '' : content.slice(newlineIndex + 1)
  return {
    isShared: true,
    slug: attrs.get('slug') ?? null,
    revision,
    sha256: attrs.get('sha256') ?? null,
    body,
  }
}

function normalizePosix(relPath: string): string {
  return relPath.replaceAll('\\', '/').replace(/^\.\//, '')
}

function flagValue(args: string[], flag: string): string | undefined {
  const index = args.indexOf(flag)
  return index >= 0 ? args[index + 1] : undefined
}

function resolveRepoRoot(
  args: string[],
  cwd: string,
  git: GitRunner
): string {
  const repoFlag = flagValue(args, '--repo')
  if (repoFlag) return path.resolve(cwd, repoFlag)
  try {
    return git(['rev-parse', '--show-toplevel'], cwd).trim()
  } catch {
    return cwd
  }
}

function resolveRepositoryIdentifier(
  repoRoot: string,
  git: GitRunner
): string | null {
  try {
    const remote = git(['remote', 'get-url', 'origin'], repoRoot).trim()
    if (remote.length > 0) return remote
  } catch {
    // No origin remote configured.
  }
  return null
}

function walkManagedFiles(repoRoot: string): string[] {
  const result: string[] = []
  const roots = ['.agents/rules', '.agents/skills']
  for (const dirRel of roots) {
    const startDir = path.join(repoRoot, dirRel)
    if (!fs.existsSync(startDir)) continue
    const visit = (dir: string) => {
      const entries = fs.readdirSync(dir, { withFileTypes: true })
      entries.sort((a, b) => a.name.localeCompare(b.name))
      for (const entry of entries) {
        const full = path.join(dir, entry.name)
        if (entry.isDirectory()) {
          visit(full)
        } else if (entry.isFile()) {
          const rel = normalizePosix(path.relative(repoRoot, full))
          if (rel !== LOCK_RELATIVE_PATH) {
            result.push(rel)
          }
        }
      }
    }
    visit(startDir)
  }
  return result.sort()
}

function pruneEmptyParents(startFile: string, stopDirs: string[]): void {
  let current = path.dirname(startFile)
  while (!stopDirs.includes(current)) {
    try {
      const entries = fs.readdirSync(current)
      if (entries.length > 0) break
      fs.rmdirSync(current)
      current = path.dirname(current)
    } catch {
      break
    }
  }
}

function defaultRunCheckInstructions(repoRoot: string): {
  ok: boolean
  output: string
} {
  try {
    const stdout = execFileSync('pnpm', ['check:instructions'], {
      cwd: repoRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    return { ok: true, output: stdout.trim() }
  } catch (err) {
    const e = err as { stdout?: string; stderr?: string; message?: string }
    const combined = [e.stdout, e.stderr, e.message]
      .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
      .join('\n')
      .trim()
    return { ok: false, output: combined }
  }
}

function readLockFile(repoRoot: string): StandardsCheckLock | null {
  const lockPath = path.join(repoRoot, LOCK_RELATIVE_PATH)
  if (!fs.existsSync(lockPath)) return null
  try {
    const raw = JSON.parse(fs.readFileSync(lockPath, 'utf8'))
    const parsed = standardsCheckLockSchema.safeParse(raw)
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

/**
 * Strip fenced code blocks and inline code spans before scanning Markdown links
 * so example snippets in documentation do not trigger false broken-link findings.
 */
function stripCodeFromMarkdown(body: string): string {
  const lines = body.split(/\r?\n/)
  const kept: string[] = []
  let activeFence: string | null = null
  for (const line of lines) {
    const fenceMatch = /^\s*(`{3,}|~{3,})/.exec(line)
    if (fenceMatch) {
      const marker = fenceMatch[1]!
      if (!activeFence) {
        activeFence = marker[0]!
        kept.push('')
        continue
      }
      if (marker[0] === activeFence) {
        activeFence = null
        kept.push('')
        continue
      }
    }
    if (activeFence) {
      kept.push('')
      continue
    }
    kept.push(line.replace(/`[^`\n]*`/g, ''))
  }
  return kept.join('\n')
}

export function findBrokenRelativeLinks(
  repoRoot: string,
  filePath: string,
  body: string
): Array<{ target: string }> {
  const stripped = stripCodeFromMarkdown(body)
  const linkRe = /!?\[[^\]]*\]\(([^)\n]+)\)/g
  const broken: Array<{ target: string }> = []
  let match: RegExpExecArray | null
  while ((match = linkRe.exec(stripped)) !== null) {
    let rawTarget = (match[1] ?? '').trim()
    if (!rawTarget) continue
    // Drop optional Markdown link title: path "title"
    const titleSplit = /^(\S+)\s+["'(]/.exec(rawTarget)
    if (titleSplit) rawTarget = titleSplit[1]!
    if (rawTarget.startsWith('<') && rawTarget.endsWith('>')) {
      rawTarget = rawTarget.slice(1, -1).trim()
    }
    if (!rawTarget || /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(rawTarget)) {
      continue
    }
    const cleanTarget = rawTarget.split(/[?#]/)[0] ?? ''
    if (!cleanTarget) continue
    const resolved = cleanTarget.startsWith('/')
      ? path.resolve(repoRoot, cleanTarget.replace(/^\/+/, ''))
      : path.resolve(repoRoot, path.posix.dirname(filePath), cleanTarget)
    const insideRepo =
      resolved === repoRoot || resolved.startsWith(repoRoot + path.sep)
    if (!insideRepo || !fs.existsSync(resolved)) {
      broken.push({ target: rawTarget })
    }
  }
  return broken
}

export function createUnifiedDiff(
  filePath: string,
  upstreamText: string,
  localText: string,
  contextLines = 3
): string {
  if (upstreamText === localText) return ''
  const oldLines = upstreamText === '' ? [] : upstreamText.split('\n')
  const newLines = localText === '' ? [] : localText.split('\n')

  const n = oldLines.length
  const m = newLines.length
  const dp: Int32Array[] = Array.from(
    { length: n + 1 },
    () => new Int32Array(m + 1)
  )
  for (let i = n - 1; i >= 0; i--) {
    const row = dp[i]!
    const nextRow = dp[i + 1]!
    for (let j = m - 1; j >= 0; j--) {
      row[j] =
        oldLines[i] === newLines[j]
          ? nextRow[j + 1]! + 1
          : Math.max(nextRow[j]!, row[j + 1]!)
    }
  }

  type DiffOp = { type: ' ' | '-' | '+'; line: string }
  const ops: DiffOp[] = []
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (oldLines[i] === newLines[j]) {
      ops.push({ type: ' ', line: oldLines[i]! })
      i++
      j++
    } else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) {
      ops.push({ type: '-', line: oldLines[i]! })
      i++
    } else {
      ops.push({ type: '+', line: newLines[j]! })
      j++
    }
  }
  while (i < n) {
    ops.push({ type: '-', line: oldLines[i++]! })
  }
  while (j < m) {
    ops.push({ type: '+', line: newLines[j++]! })
  }

  const changeIndices: number[] = []
  ops.forEach((op, idx) => {
    if (op.type !== ' ') changeIndices.push(idx)
  })
  if (changeIndices.length === 0) return ''

  const ranges: Array<[number, number]> = []
  for (const idx of changeIndices) {
    const start = Math.max(0, idx - contextLines)
    const end = Math.min(ops.length - 1, idx + contextLines)
    const last = ranges[ranges.length - 1]
    if (last && start <= last[1] + 1) {
      last[1] = Math.max(last[1], end)
    } else {
      ranges.push([start, end])
    }
  }

  const linesOut = [`--- a/${filePath}`, `+++ b/${filePath}`]
  for (const [start, end] of ranges) {
    let oldLine = 1
    let newLine = 1
    for (let k = 0; k < start; k++) {
      const t = ops[k]!.type
      if (t !== '+') oldLine++
      if (t !== '-') newLine++
    }
    let oldCount = 0
    let newCount = 0
    const bodyLines: string[] = []
    for (let k = start; k <= end; k++) {
      const op = ops[k]!
      if (op.type === ' ') {
        oldCount++
        newCount++
        bodyLines.push(` ${op.line}`)
      } else if (op.type === '-') {
        oldCount++
        bodyLines.push(`-${op.line}`)
      } else {
        newCount++
        bodyLines.push(`+${op.line}`)
      }
    }
    linesOut.push(`@@ -${oldLine},${oldCount} +${newLine},${newCount} @@`)
    linesOut.push(...bodyLines)
  }
  return linesOut.join('\n')
}

async function resolveClientAndRepo(
  args: string[],
  deps: GuidanceSyncDeps
): Promise<
  | {
      ok: true
      repoRoot: string
      repository: string
      api: DelegationApi
    }
  | { ok: false; code: number }
> {
  const cwd = deps.cwd ?? process.cwd()
  const git = deps.git ?? defaultGitRunner
  const repoRoot = resolveRepoRoot(args, cwd, git)
  const repository =
    flagValue(args, '--repository') ??
    resolveRepositoryIdentifier(repoRoot, git)
  if (!repository) {
    deps.out.log(
      'Error: could not determine git origin remote for repository.'
    )
    return { ok: false, code: 1 }
  }
  const api =
    deps.api !== undefined
      ? deps.api
      : await resolveDelegationApi(deps.env.homeDir)
  if (!api) {
    deps.out.log('No credentials: run eight76 login or connect first.')
    return { ok: false, code: 1 }
  }
  return { ok: true, repoRoot, repository, api }
}

export async function commandGuidanceSync(
  args: string[],
  deps: GuidanceSyncDeps
): Promise<number> {
  const channelArg = flagValue(args, '--channel') ?? 'stable'
  if (channelArg !== 'stable' && channelArg !== 'canary') {
    deps.out.log(`Error: invalid --channel value "${channelArg}" (use stable or canary).`)
    return 2
  }

  const resolved = await resolveClientAndRepo(args, deps)
  if (!resolved.ok) return resolved.code
  const { repoRoot, repository, api } = resolved

  const res = await api.projects.guidance.forRepository(api.organizationId, {
    repository,
    channel: channelArg,
  })
  if (res.error) {
    deps.out.log(`Error: ${res.error.message}`)
    return 1
  }

  const items = [...res.data.files].sort((a, b) =>
    a.targetPath.localeCompare(b.targetPath)
  )
  const writtenPaths = new Set<string>()
  const lockEntries: StandardsCheckLockEntry[] = []

  for (const item of items) {
    const relPath = normalizePosix(item.targetPath)
    const fullPath = path.join(repoRoot, relPath)
    fs.mkdirSync(path.dirname(fullPath), { recursive: true })
    const { content, sha256 } = formatSharedFileContent(
      item.slug,
      item.revision,
      item.body
    )
    fs.writeFileSync(fullPath, content, 'utf8')
    writtenPaths.add(relPath)
    lockEntries.push({
      path: relPath,
      slug: item.slug,
      revision: item.revision,
      sha256: item.sha256 || sha256,
      ...(item.channel === 'canary' ? { channel: 'canary' as const } : {}),
    })
  }

  let removed = 0
  let kept = 0
  const stopDirs = [
    path.join(repoRoot, '.agents/rules'),
    path.join(repoRoot, '.agents/skills'),
    path.join(repoRoot, '.agents'),
    repoRoot,
  ]
  for (const relPath of walkManagedFiles(repoRoot)) {
    if (writtenPaths.has(relPath)) continue
    const fullPath = path.join(repoRoot, relPath)
    if (relPath.endsWith('.md')) {
      const content = fs.readFileSync(fullPath, 'utf8')
      if (parseSharedFile(content).isShared) {
        fs.unlinkSync(fullPath)
        pruneEmptyParents(fullPath, stopDirs)
        removed++
        continue
      }
    }
    kept++
  }

  const lock: StandardsCheckLock = {
    organization: res.data.organizationId || api.organizationId,
    generatedAt: (deps.now ? deps.now() : new Date()).toISOString(),
    files: lockEntries.sort((a, b) => a.path.localeCompare(b.path)),
  }
  const lockPath = path.join(repoRoot, LOCK_RELATIVE_PATH)
  fs.mkdirSync(path.dirname(lockPath), { recursive: true })
  fs.writeFileSync(lockPath, JSON.stringify(lock, null, 2) + '\n', 'utf8')

  deps.out.log(
    `Wrote ${items.length} shared files, removed ${removed}, kept ${kept} local files. Lock: .agents/876.lock. Commit them in a pull request.`
  )

  if (fs.existsSync(path.join(repoRoot, 'AGENTS.md'))) {
    const charterSync = syncCharterBlock(repoRoot, deps.canonicalCharterPath)
    if (charterSync.status === 'updated') {
      deps.out.log('Updated 876 ecosystem charter block in AGENTS.md.')
    }
  }

  const pkgPath = path.join(repoRoot, 'package.json')
  if (fs.existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
        scripts?: Record<string, string>
      }
      if (pkg.scripts && typeof pkg.scripts['check:instructions'] === 'string') {
        const runner = deps.runCheckInstructions ?? defaultRunCheckInstructions
        const checkResult = runner(repoRoot)
        if (checkResult.output) {
          deps.out.log(checkResult.output)
        }
        if (!checkResult.ok) {
          return 1
        }
      }
    } catch (err) {
      deps.out.log(
        `Failed to run check:instructions: ${err instanceof Error ? err.message : String(err)}`
      )
      return 1
    }
  }

  return 0
}

export async function commandGuidanceCheck(
  args: string[],
  deps: GuidanceSyncDeps
): Promise<number> {
  const strict = args.includes('--strict')
  const resolved = await resolveClientAndRepo(args, deps)
  if (!resolved.ok) return resolved.code
  const { repoRoot, repository, api } = resolved

  const lock = readLockFile(repoRoot)
  const lockEntries = lock ? [...lock.files].sort((a, b) => a.path.localeCompare(b.path)) : []
  const hasCanary = lockEntries.some((entry) => entry.channel === 'canary')

  const stableRes = await api.projects.guidance.forRepository(
    api.organizationId,
    { repository, channel: 'stable' }
  )
  if (stableRes.error) {
    deps.out.log(`Error: ${stableRes.error.message}`)
    return 1
  }

  let canaryItems: GuidanceForRepositoryItem[] = []
  if (hasCanary) {
    const canaryRes = await api.projects.guidance.forRepository(
      api.organizationId,
      { repository, channel: 'canary' }
    )
    if (canaryRes.error) {
      deps.out.log(`Error: ${canaryRes.error.message}`)
      return 1
    }
    canaryItems = canaryRes.data.files
  }

  const stableByPath = new Map(
    stableRes.data.files.map((item) => [normalizePosix(item.targetPath), item])
  )
  const canaryByPath = new Map(
    canaryItems.map((item) => [normalizePosix(item.targetPath), item])
  )
  const assignedPaths = new Set([
    ...stableByPath.keys(),
    ...canaryByPath.keys(),
  ])

  const findings: StandardsCheckFinding[] = []
  const outputLines: string[] = []
  const checkedPaths = new Set<string>()
  const lockPaths = new Set(lockEntries.map((entry) => normalizePosix(entry.path)))

  for (const entry of lockEntries) {
    const relPath = normalizePosix(entry.path)
    checkedPaths.add(relPath)
    const fullPath = path.join(repoRoot, relPath)
    if (!fs.existsSync(fullPath)) {
      findings.push({
        kind: 'missing',
        path: relPath,
        slug: entry.slug,
        revision: entry.revision,
      })
      outputLines.push(`missing ${relPath}`)
      continue
    }

    const content = fs.readFileSync(fullPath, 'utf8')
    const parsed = parseSharedFile(content)
    const actualSha = sha256Hex(parsed.body)
    if (!parsed.isShared || actualSha !== entry.sha256) {
      findings.push({
        kind: 'edited',
        path: relPath,
        slug: entry.slug,
        revision: entry.revision,
      })
      outputLines.push(`edited  ${relPath} (local changes to a shared file)`)
    }

    const upstream =
      entry.channel === 'canary'
        ? (canaryByPath.get(relPath) ?? stableByPath.get(relPath))
        : stableByPath.get(relPath)

    if (!upstream) {
      findings.push({
        kind: 'unknown',
        path: relPath,
        slug: entry.slug,
      })
      outputLines.push(
        `unknown ${relPath} (shared header, not assigned to this repository)`
      )
    } else if (upstream.revision > entry.revision) {
      findings.push({
        kind: 'behind',
        path: relPath,
        slug: entry.slug,
        revision: entry.revision,
        latestRevision: upstream.revision,
      })
      outputLines.push(
        `behind  ${relPath} (revision ${entry.revision}, latest ${upstream.revision})`
      )
    }

    for (const broken of findBrokenRelativeLinks(
      repoRoot,
      relPath,
      parsed.body
    )) {
      findings.push({
        kind: 'broken',
        path: relPath,
        slug: entry.slug,
        target: broken.target,
      })
      outputLines.push(
        `broken  ${relPath} links to ${broken.target}, which does not exist in this repository`
      )
    }
  }

  for (const relPath of walkManagedFiles(repoRoot)) {
    if (lockPaths.has(relPath) || !relPath.endsWith('.md')) continue
    const fullPath = path.join(repoRoot, relPath)
    const content = fs.readFileSync(fullPath, 'utf8')
    const parsed = parseSharedFile(content)
    if (!parsed.isShared) continue
    checkedPaths.add(relPath)
    if (!assignedPaths.has(relPath)) {
      findings.push({
        kind: 'unknown',
        path: relPath,
        slug: parsed.slug,
      })
      outputLines.push(
        `unknown ${relPath} (shared header, not assigned to this repository)`
      )
    }
    for (const broken of findBrokenRelativeLinks(
      repoRoot,
      relPath,
      parsed.body
    )) {
      findings.push({
        kind: 'broken',
        path: relPath,
        slug: parsed.slug,
        target: broken.target,
      })
      outputLines.push(
        `broken  ${relPath} links to ${broken.target}, which does not exist in this repository`
      )
    }
  }

  // If upstream assigns files not yet in the lock file (for example before first sync), report missing.
  for (const [relPath, item] of stableByPath.entries()) {
    if (lockPaths.has(relPath) || checkedPaths.has(relPath)) continue
    checkedPaths.add(relPath)
    const fullPath = path.join(repoRoot, relPath)
    if (!fs.existsSync(fullPath)) {
      findings.push({
        kind: 'missing',
        path: relPath,
        slug: item.slug,
        revision: item.revision,
      })
      outputLines.push(`missing ${relPath}`)
    }
  }

  // Check the 876-ecosystem charter block in AGENTS.md when the repo carries AGENTS.md or a project manifest.
  const hasAgentsFile = fs.existsSync(path.join(repoRoot, 'AGENTS.md'))
  const hasManifest = fs.existsSync(
    path.join(repoRoot, PROJECT_MANIFEST_RELATIVE_PATH)
  )
  if (hasAgentsFile || hasManifest) {
    const charter = checkCharterBlock(repoRoot, deps.canonicalCharterPath)
    if (charter.status === 'differs') {
      findings.push({
        kind: 'edited',
        path: 'AGENTS.md',
        slug: '876-ecosystem',
        message: '876 ecosystem charter block differs from canonical.',
      })
      outputLines.push(
        'edited  AGENTS.md (876 ecosystem charter block differs from canonical)'
      )
    } else if (
      charter.status === 'missing-block' ||
      charter.status === 'missing-file'
    ) {
      findings.push({
        kind: 'missing',
        path: 'AGENTS.md',
        slug: '876-ecosystem',
        message: '876 ecosystem charter block is missing from AGENTS.md.',
      })
      outputLines.push('missing AGENTS.md (876 ecosystem charter block missing)')
    }
  }

  const repositoryId = stableRes.data.repositoryId
  if (repositoryId) {
    const recordRes = await api.projects.guidance.recordStandardsCheck(
      api.organizationId,
      repositoryId,
      {
        result: findings.length === 0 ? 'clean' : 'findings',
        findings,
        lock,
      }
    )
    if (recordRes.error) {
      deps.out.log(`Error: ${recordRes.error.message}`)
      return 1
    }
  }

  if (findings.length === 0) {
    deps.out.log(
      `Shared rules match 876 Projects (${checkedPaths.size} files).`
    )
    return 0
  }

  for (const line of outputLines) {
    deps.out.log(line)
  }
  deps.out.log(
    'Run eight76 guidance sync to update, or move local changes into a repository-only file.'
  )
  return strict ? 1 : 0
}

export async function commandGuidanceDiff(
  args: string[],
  deps: GuidanceSyncDeps
): Promise<number> {
  const all = args.includes('--all')
  const json = args.includes('--json')
  const proposeUpstream = args.includes('--propose-upstream')

  const positional: string[] = []
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!
    if (arg === '--repo' || arg === '--repository') {
      i++
      continue
    }
    if (
      arg === '--all' ||
      arg === '--json' ||
      arg === '--propose-upstream'
    ) {
      continue
    }
    if (!arg.startsWith('-')) {
      positional.push(arg)
    }
  }

  const slug = positional[0]
  if ((!all && !slug) || (all && proposeUpstream)) {
    deps.out.log(
      'Usage: eight76 guidance diff <slug> [--propose-upstream] [--repo <path>]'
    )
    deps.out.log('       eight76 guidance diff --all [--json] [--repo <path>]')
    return 2
  }

  const resolved = await resolveClientAndRepo(args, deps)
  if (!resolved.ok) return resolved.code
  const { repoRoot, repository, api } = resolved

  const lock = readLockFile(repoRoot)
  const lockBySlug = new Map(
    (lock?.files ?? []).map((entry) => [entry.slug, entry])
  )
  const needsCanary =
    (lock?.files ?? []).some((entry) => entry.channel === 'canary')

  const stableRes = await api.projects.guidance.forRepository(
    api.organizationId,
    { repository, channel: 'stable' }
  )
  if (stableRes.error) {
    deps.out.log(`Error: ${stableRes.error.message}`)
    return 1
  }

  let canaryBySlug = new Map<string, GuidanceForRepositoryItem>()
  if (needsCanary) {
    const canaryRes = await api.projects.guidance.forRepository(
      api.organizationId,
      { repository, channel: 'canary' }
    )
    if (canaryRes.error) {
      deps.out.log(`Error: ${canaryRes.error.message}`)
      return 1
    }
    canaryBySlug = new Map(
      canaryRes.data.files.map((item) => [item.slug, item])
    )
  }

  const stableBySlug = new Map(
    stableRes.data.files.map((item) => [item.slug, item])
  )

  const resolveUpstreamForSlug = (
    targetSlug: string
  ): GuidanceForRepositoryItem | undefined => {
    const lockEntry = lockBySlug.get(targetSlug)
    if (lockEntry?.channel === 'canary') {
      return canaryBySlug.get(targetSlug) ?? stableBySlug.get(targetSlug)
    }
    return stableBySlug.get(targetSlug)
  }

  if (all) {
    const allSlugs = [
      ...new Set([...stableBySlug.keys(), ...canaryBySlug.keys()]),
    ].sort()
    const entries: Array<{
      slug: string
      path: string
      revision: number
      status: 'modified' | 'missing'
      diff: string
    }> = []

    for (const s of allSlugs) {
      const upstream = resolveUpstreamForSlug(s)
      if (!upstream) continue
      const relPath = normalizePosix(upstream.targetPath)
      const fullPath = path.join(repoRoot, relPath)
      if (!fs.existsSync(fullPath)) {
        entries.push({
          slug: s,
          path: relPath,
          revision: upstream.revision,
          status: 'missing',
          diff: createUnifiedDiff(relPath, upstream.body, ''),
        })
        continue
      }
      const parsed = parseSharedFile(fs.readFileSync(fullPath, 'utf8'))
      const diffText = createUnifiedDiff(relPath, upstream.body, parsed.body)
      if (diffText) {
        entries.push({
          slug: s,
          path: relPath,
          revision: upstream.revision,
          status: 'modified',
          diff: diffText,
        })
      }
    }

    if (json) {
      deps.out.log(JSON.stringify({ files: entries }, null, 2))
      return 0
    }
    if (entries.length === 0) {
      deps.out.log('No differences.')
      return 0
    }
    for (const entry of entries) {
      deps.out.log(entry.diff)
    }
    return 0
  }

  const upstream = resolveUpstreamForSlug(slug!)
  if (!upstream) {
    deps.out.log(
      `Error: shared guidance "${slug}" does not apply to this repository.`
    )
    return 1
  }
  const relPath = normalizePosix(upstream.targetPath)
  const fullPath = path.join(repoRoot, relPath)

  if (proposeUpstream) {
    if (!fs.existsSync(fullPath)) {
      deps.out.log(`Error: local file ${relPath} does not exist.`)
      return 1
    }
    const parsed = parseSharedFile(fs.readFileSync(fullPath, 'utf8'))
    const propRes = await api.projects.guidance.proposeUpstream(
      api.organizationId,
      upstream.guidanceId,
      {
        body: parsed.body,
        repository,
      }
    )
    if (propRes.error) {
      deps.out.log(`Error: ${propRes.error.message}`)
      return 1
    }
    deps.out.log(
      `Sent your edit of ${slug} as draft revision ${propRes.data.revision.revision}. A maintainer publishes it in 876 Projects.`
    )
    return 0
  }

  const localBody = fs.existsSync(fullPath)
    ? parseSharedFile(fs.readFileSync(fullPath, 'utf8')).body
    : ''
  const diffText = createUnifiedDiff(relPath, upstream.body, localBody)
  if (!diffText) {
    deps.out.log('No differences.')
    return 0
  }
  deps.out.log(diffText)
  return 0
}
