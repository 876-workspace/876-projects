import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

export type PendingTrackingRecord = {
  version: 1
  sourceRef: string
  projectHint: string | null
  issueHint: string | null
  summary: string
  areasChanged: string[]
  verification: string[]
  developmentLinks: string[]
}

export function slugifySummary(summary: string): string {
  const slug = summary
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
  return slug || 'work'
}

export function buildSourceRef(input: {
  harness: string
  session: string
  slug: string
}): string {
  const harness = input.harness
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
  const session = input.session.trim().replace(/[^a-z0-9-]+/gi, '')
  return `pending:${harness || 'unknown'}:${session || 'unknown'}:${input.slug}`
}

function sourceRefHash(sourceRef: string): string {
  return createHash('sha256').update(sourceRef).digest('hex').slice(0, 10)
}

/**
 * The note filename derives from the stable sourceRef (via a short hash), not
 * from the summary alone: two agents sharing a date and summary but working
 * in different sessions must never target the same file.
 */
export function pendingTrackingFilename(
  now: Date,
  sourceRef: string,
  slug: string
): string {
  const stamp = now.toISOString().slice(0, 10).replace(/-/g, '')
  return `${stamp}-${slug}-${sourceRefHash(sourceRef)}.json`
}

/**
 * Resolves the repository root for deferred tracking notes. Package scripts
 * run in package context, so starting from the raw cwd would scatter notes
 * under app directories; walk upward to the enclosing repository instead.
 */
export function resolveTrackingRoot(startDir: string): string {
  let dir = resolve(startDir)
  while (true) {
    if (
      existsSync(join(dir, '.git')) ||
      existsSync(join(dir, 'pnpm-workspace.yaml'))
    )
      return dir
    const parent = dirname(dir)
    if (parent === dir) return resolve(startDir)
    dir = parent
  }
}

function union(existing: string[], incoming: string[]): string[] {
  return [...new Set([...existing, ...incoming])]
}

function readExistingRecord(path: string): PendingTrackingRecord | null {
  try {
    const parsed = JSON.parse(
      readFileSync(path, 'utf8')
    ) as Partial<PendingTrackingRecord>
    if (parsed?.version !== 1 || typeof parsed?.sourceRef !== 'string')
      return null
    return {
      version: 1,
      sourceRef: parsed.sourceRef,
      projectHint: parsed.projectHint ?? null,
      issueHint: parsed.issueHint ?? null,
      summary: parsed.summary ?? '',
      areasChanged: Array.isArray(parsed.areasChanged)
        ? parsed.areasChanged
        : [],
      verification: Array.isArray(parsed.verification)
        ? parsed.verification
        : [],
      developmentLinks: Array.isArray(parsed.developmentLinks)
        ? parsed.developmentLinks
        : [],
    }
  } catch {
    return null
  }
}

/**
 * Writes a deferred-tracking reconciliation note under the gitignored
 * `.876/pending-tracking/` directory. Never touches the network, never
 * fabricates Projects IDs, never commits anything. Returns the written path.
 *
 * Repeat invocations for the same sourceRef merge: accumulated areas,
 * verification, and links are preserved and unioned, never reset.
 */
export function writePendingTracking(input: {
  root: string
  harness: string
  session: string
  summary: string
  projectHint?: string | null
  issueHint?: string | null
  areasChanged?: string[]
  verification?: string[]
  developmentLinks?: string[]
  now?: Date
}): { path: string; record: PendingTrackingRecord; created: boolean } {
  const summary = input.summary.trim()
  if (!summary) throw new Error('A summary is required.')
  const slug = slugifySummary(summary)
  const sourceRef = buildSourceRef({
    harness: input.harness,
    session: input.session,
    slug,
  })
  const dir = resolve(input.root, '.876/pending-tracking')
  mkdirSync(dir, { recursive: true })
  const path = resolve(
    dir,
    pendingTrackingFilename(input.now ?? new Date(), sourceRef, slug)
  )

  const existing = readExistingRecord(path)
  const created = existing?.sourceRef !== sourceRef
  const record: PendingTrackingRecord = {
    version: 1,
    sourceRef,
    projectHint: input.projectHint?.trim() || existing?.projectHint || null,
    issueHint: input.issueHint?.trim() || existing?.issueHint || null,
    summary,
    areasChanged: union(existing?.areasChanged ?? [], input.areasChanged ?? []),
    verification: union(existing?.verification ?? [], input.verification ?? []),
    developmentLinks: union(
      existing?.developmentLinks ?? [],
      input.developmentLinks ?? []
    ),
  }
  writeFileSync(path, `${JSON.stringify(record, null, 2)}\n`)
  return { path, record, created }
}
