import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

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

export function pendingTrackingFilename(now: Date, slug: string): string {
  const stamp = now.toISOString().slice(0, 10).replace(/-/g, '')
  return `${stamp}-${slug}.json`
}

/**
 * Writes a deferred-tracking reconciliation note under the gitignored
 * `.876/pending-tracking/` directory. Never touches the network, never
 * fabricates Projects IDs, never commits anything. Returns the written path.
 */
export function writePendingTracking(input: {
  root: string
  harness: string
  session: string
  summary: string
  projectHint?: string | null
  issueHint?: string | null
  now?: Date
}): { path: string; record: PendingTrackingRecord } {
  const summary = input.summary.trim()
  if (!summary) throw new Error('A summary is required.')
  const slug = slugifySummary(summary)
  const record: PendingTrackingRecord = {
    version: 1,
    sourceRef: buildSourceRef({
      harness: input.harness,
      session: input.session,
      slug,
    }),
    projectHint: input.projectHint?.trim() || null,
    issueHint: input.issueHint?.trim() || null,
    summary,
    areasChanged: [],
    verification: [],
    developmentLinks: [],
  }
  const dir = resolve(input.root, '.876/pending-tracking')
  mkdirSync(dir, { recursive: true })
  const path = resolve(
    dir,
    pendingTrackingFilename(input.now ?? new Date(), slug)
  )
  writeFileSync(path, `${JSON.stringify(record, null, 2)}\n`)
  return { path, record }
}
