import type { DocsDepth } from '@876/projects/contracts'
import { resolveDocsPolicy } from '../docs/docs.policy.js'
import { computeDocsGaps } from '../docs/docs.gaps.js'
import { resolveForProject } from '../preferences/index.js'
import * as changeEntries from './change-entries.repository.js'
import * as deployments from './deployments.repository.js'
import type { ServiceResult } from '../../http/result.js'
import { activeFreeze } from './release-freeze.js'
import * as repository from './release-intelligence.repository.js'
import { latestStandardsCheck } from './release-standards.js'
import type { ReleaseRow, ReleaseUnitRow } from './releases.serializers.js'

export const READINESS_CHECKS = [
  'changes',
  'issues',
  'verification',
  'findings',
  'docs',
  'standards',
  'notes',
  'migrations',
  'freeze',
] as const
export type ReadinessCheck = (typeof READINESS_CHECKS)[number]

/** Labels from guidance/mcp-tools.md, "release readiness block". */
export const READINESS_LABELS: Record<ReadinessCheck, string> = {
  changes: 'Unreleased changes',
  issues: 'Linked Issues open',
  verification: 'Checks on the candidate commit',
  findings: 'Open review findings',
  docs: 'Documentation gaps on changed paths',
  standards: 'Shared rules check',
  notes: 'Notes awaiting approval',
  migrations: 'Migrations in this release',
  freeze: 'Deploy freeze',
}

export const READINESS_CHECKS_KEY = 'releases.readinessChecks'
export const NOTES_APPROVAL_KEY = 'releases.notes.approval'

export type ReadinessItem = {
  check: ReadinessCheck
  label: string
  /** ok: nothing to do. advisory: worth a look. blocked: the organization made this check block `released`. */
  state: 'ok' | 'advisory' | 'blocked'
  detail: string
}

export type Readiness = {
  state: 'ready' | 'advisories' | 'blocked'
  items: ReadinessItem[]
}

type Finding = { check: ReadinessCheck; problem: boolean; detail: string }

/** Combines per-check findings with the blocking keys into the readiness answer. */
export function summarizeReadiness(
  findings: readonly Finding[],
  blocking: readonly string[]
): Readiness {
  const items = findings.map<ReadinessItem>((finding) => ({
    check: finding.check,
    label: READINESS_LABELS[finding.check],
    state: !finding.problem
      ? 'ok'
      : blocking.includes(finding.check)
        ? 'blocked'
        : 'advisory',
    detail: finding.detail,
  }))
  const state = items.some((item) => item.state === 'blocked')
    ? 'blocked'
    : items.some((item) => item.state === 'advisory')
      ? 'advisories'
      : 'ready'
  return { state, items }
}

export function blockingLabels(readiness: Readiness): string[] {
  return readiness.items
    .filter((item) => item.state === 'blocked')
    .map((item) => item.label)
}

/**
 * Note views that still await approval. `approval` is `public` (public and
 * store views), `all` (every view present) or anything else (none).
 */
function collectPendingView(view: string, value: unknown, pending: string[]) {
  if (!value || typeof value !== 'object') {
    pending.push(view)
    return
  }
  const record = value as Record<string, unknown>
  if (typeof record.state === 'string') {
    if (record.state !== 'approved') pending.push(view)
    return
  }
  let foundLocaleState = false
  for (const [locale, localized] of Object.entries(record)) {
    if (!localized || typeof localized !== 'object') continue
    const state = (localized as { state?: unknown }).state
    if (typeof state === 'string') {
      foundLocaleState = true
      if (state !== 'approved') pending.push(`${view}:${locale}`)
    }
  }
  if (!foundLocaleState) {
    pending.push(view)
  }
}

export function unapprovedNoteViews(
  notes: unknown,
  approval: unknown
): string[] {
  if (approval !== 'public' && approval !== 'all') return []
  const record =
    notes && typeof notes === 'object'
      ? (notes as Record<string, unknown>)
      : null
  if (approval === 'public') {
    const pending: string[] = []
    for (const view of ['public', 'store']) {
      collectPendingView(view, record?.[view], pending)
    }
    return pending
  }
  if (!record) return []
  const pending: string[] = []
  for (const [view, value] of Object.entries(record)) {
    if (!value || typeof value !== 'object') continue
    collectPendingView(view, value, pending)
  }
  return pending
}

function count(n: number, noun: string): string {
  return `${n} ${noun}`
}

export async function readiness(
  organizationId: string,
  release: ReleaseRow,
  unit: ReleaseUnitRow
): Promise<ServiceResult<Readiness>> {
  const tenantId = release.tenantId
  const [entries, unreleased, deploymentRows, settings, docsPolicy] =
    await Promise.all([
      changeEntries.listForRelease(tenantId, release.id),
      changeEntries.listUnreleased(tenantId, unit.id),
      deployments.listForRelease(tenantId, release.id),
      resolveForProject(organizationId, release.projectId, [
        READINESS_CHECKS_KEY,
        NOTES_APPROVAL_KEY,
      ]),
      resolveDocsPolicy(tenantId, release.projectId),
    ])
  // These settings decide what blocks a release, so there is no default for them.
  if (settings.error !== null) return settings
  const prefs = settings.data
  const blocking = (prefs.find((p) => p.key === READINESS_CHECKS_KEY)?.value ??
    []) as string[]
  const approval = prefs.find((p) => p.key === NOTES_APPROVAL_KEY)?.value
  const docsDepth: DocsDepth = docsPolicy.depth

  const issueIds = [
    ...new Set(
      entries.flatMap((entry) => (entry.issueId ? [entry.issueId] : []))
    ),
  ]
  const [openIssues, verifications, findingCount, docs, standards, active] =
    await Promise.all([
      repository.listOpenIssues(tenantId, issueIds),
      repository.listVerificationsForCommit(
        tenantId,
        release.commitSha,
        deploymentRows.flatMap((row) =>
          row.verificationId ? [row.verificationId] : []
        )
      ),
      repository.countOpenFindingsForIssues(tenantId, issueIds),
      computeDocsGaps({
        tenantId,
        projectId: unit.projectId,
        entityId: unit.softwareEntityId,
        depth: docsDepth,
        limit: 100,
      }).catch(() => null),
      latestStandardsCheck(tenantId, unit.repositoryId),
      activeFreeze(organizationId, release.projectId),
    ])

  if (active.error !== null) return active
  const freeze = active.data

  const failed = verifications.filter((row) => row.status === 'failed')
  const gapCount = docs
    ? docs.gaps.filter((gap) => gap.state !== 'ok').length
    : 0
  const pendingNotes = unapprovedNoteViews(release.notes, approval)
  const migrations = (release.artifact as { migrations?: unknown } | null)
    ?.migrations
  const migrationCount = Array.isArray(migrations) ? migrations.length : 0

  const effectiveBlocking =
    approval === 'public' || approval === 'all'
      ? [...new Set([...blocking, 'notes'])]
      : blocking

  const data = summarizeReadiness(
    [
      {
        check: 'changes',
        problem: unreleased.length > 0,
        detail: count(unreleased.length, 'entries'),
      },
      {
        check: 'issues',
        problem: openIssues.length > 0,
        detail: openIssues.map((issue) => issue.identifier).join(', '),
      },
      {
        check: 'verification',
        problem: failed.length > 0,
        detail: `${failed.length} failed of ${verifications.length}`,
      },
      {
        check: 'findings',
        problem: findingCount > 0,
        detail: count(findingCount, 'open'),
      },
      {
        check: 'docs',
        problem: gapCount > 0,
        detail: count(gapCount, 'gaps'),
      },
      {
        check: 'standards',
        problem: !standards || !standards.clean,
        detail: !standards
          ? 'Not checked'
          : standards.clean
            ? 'Clean'
            : 'Drift',
      },
      {
        check: 'notes',
        problem: pendingNotes.length > 0,
        detail: pendingNotes.join(', '),
      },
      {
        check: 'migrations',
        problem: migrationCount > 0,
        detail: count(migrationCount, 'files'),
      },
      {
        check: 'freeze',
        problem: freeze !== null,
        detail: freeze
          ? `${freeze.mode} until ${freeze.until ?? 'further notice'}`
          : '',
      },
    ],
    effectiveBlocking
  )
  return { data, error: null }
}
