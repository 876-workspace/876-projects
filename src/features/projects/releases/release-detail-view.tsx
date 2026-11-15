'use client'

import { useMemo, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import type {
  ChangeEntry,
  Deployment,
  Release,
  ReleaseUnit,
} from '@876/projects/contracts'
import { ProjectsTable } from '@/design-system/data/projects-table'
import { ProjectsTableCard } from '@/design-system/data/projects-table-card'
import { StatusChip, type StatusTone } from '@/design-system/data/status-dot'
import {
  ProjectsDialog,
  ProjectsDialogClose,
  ProjectsDialogContent,
  ProjectsDialogDescription,
  ProjectsDialogFooter,
  ProjectsDialogHeader,
  ProjectsDialogTitle,
} from '@/design-system/overlays/projects-dialog'
import { EntityChip } from '@/design-system/primitives/entity-chip'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsFieldLabel } from '@/design-system/primitives/projects-field-label'
import { ProjectsTextarea } from '@/design-system/primitives/projects-textarea'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import {
  READINESS_CHECK_LABELS,
  RELEASE_STATUS_LABELS,
  deriveHotfixCommitsNotOnMain,
  deriveReleaseMigrations,
  formatReadinessSummary,
  formatReleaseDate,
  formatVerifyCommand,
  readApiJson,
  readinessTone,
  releaseStatusTone,
  unitDisplayName,
  type ReleaseReadiness,
  type SmokeCheckInfo,
} from './release-helpers.js'

export interface ReleaseIssueSummary {
  id: string
  identifier?: string
  key?: string
  title: string
}

export interface ReleaseDevelopmentLinkSummary {
  id: string
  title?: string | null
  url: string
  externalKey?: string
  state?: string | null
  provider?: string
  repositoryName?: string | null
  branchName?: string | null
}

export interface ReleaseActivityItem {
  id: string
  eventType: string
  summary?: string | null
  actorName?: string | null
  createdAt: number
}

export type ReleaseDeploymentWithSmoke = Deployment & {
  smoke?: SmokeCheckInfo | null
  smokeStatus?: 'passed' | 'failed' | null
}

const NOTE_TABS = [
  { key: 'changelog', label: 'Changelog' },
  { key: 'internal', label: 'Internal' },
  { key: 'public', label: 'Public' },
  { key: 'upgrade', label: 'Upgrade' },
  { key: 'store', label: 'Store' },
] as const

type NoteTabKey = (typeof NOTE_TABS)[number]['key']

function extractNoteViewContent(
  notes: Record<string, unknown> | null | undefined,
  key: NoteTabKey
): { text: string; isDraft: boolean } {
  if (!notes) return { text: '', isDraft: false }
  const raw = notes[key]
  if (typeof raw === 'string') {
    return {
      text: raw,
      isDraft: notes[`${key}Approved`] === false || notes.draft === true,
    }
  }
  if (raw && typeof raw === 'object') {
    const record = raw as Record<string, unknown>
    const isDraft =
      record.draft === true ||
      record.approved === false ||
      notes.draft === true
    if (typeof record.text === 'string') {
      return { text: record.text, isDraft }
    }
    if (typeof record.body === 'string') {
      return { text: record.body, isDraft }
    }
    const serialized = JSON.stringify(raw, null, 2)
    return { text: serialized, isDraft }
  }
  return { text: '', isDraft: false }
}

function deploymentStatusTone(status: Deployment['status']): StatusTone {
  if (status === 'succeeded') return 'positive'
  if (status === 'failed') return 'negative'
  if (status === 'rolled-back') return 'warning'
  return 'neutral'
}

export function ReleaseDetailView({
  projectId,
  release,
  unit = null,
  unitName,
  changeEntries = [],
  deploymentRecords = [],
  issues = [],
  pullRequests = [],
  deployments = [],
  activity = [],
  readiness = null,
  rollbackTargetVersion = null,
  canPromoteDeployments = false,
}: {
  projectId: string
  release: Release
  unit?: ReleaseUnit | null
  unitName?: string
  changeEntries?: ChangeEntry[]
  deploymentRecords?: ReleaseDeploymentWithSmoke[]
  issues?: ReleaseIssueSummary[]
  pullRequests?: ReleaseDevelopmentLinkSummary[]
  deployments?: ReleaseDevelopmentLinkSummary[]
  activity?: ReleaseActivityItem[]
  readiness?: ReleaseReadiness | null
  rollbackTargetVersion?: string | null
  canPromoteDeployments?: boolean
}) {
  const router = useRouter()
  const [readinessOpen, setReadinessOpen] = useState(false)
  const [copiedVerify, setCopiedVerify] = useState(false)
  const [activeNoteTab, setActiveNoteTab] = useState<NoteTabKey>('changelog')

  const [rollbackOpen, setRollbackOpen] = useState(false)
  const [rollbackEnv, setRollbackEnv] =
    useState<Deployment['environment']>('production')
  const [rollbackReason, setRollbackReason] = useState('')
  const [rollbackWithdraw, setRollbackWithdraw] = useState(false)
  const [rollingBack, setRollingBack] = useState(false)
  const [rollbackError, setRollbackError] = useState<string | null>(null)
  const [rollbackSuccess, setRollbackSuccess] = useState<string | null>(null)

  const resolvedUnitName =
    unitName ?? (unit ? unitDisplayName(unit) : release.releaseUnitId)

  const migrations = useMemo(
    () => deriveReleaseMigrations(release, changeEntries),
    [release, changeEntries]
  )

  const hotfixCount = deriveHotfixCommitsNotOnMain(release)

  const combinedPullRequests = useMemo(() => {
    const byUrl = new Map<string, { url: string; label: string }>()
    for (const pr of pullRequests) {
      if (pr.url) {
        byUrl.set(pr.url, {
          url: pr.url,
          label: pr.title ?? pr.externalKey ?? pr.url,
        })
      }
    }
    for (const entry of changeEntries) {
      if (entry.pullRequestUrl && !byUrl.has(entry.pullRequestUrl)) {
        byUrl.set(entry.pullRequestUrl, {
          url: entry.pullRequestUrl,
          label: entry.pullRequestUrl,
        })
      }
    }
    return [...byUrl.values()]
  }, [pullRequests, changeEntries])

  const verifyCommand = formatVerifyCommand(resolvedUnitName, release.version)

  async function handleCopyVerify() {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(verifyCommand)
      }
      setCopiedVerify(true)
      window.setTimeout(() => setCopiedVerify(false), 2000)
    } catch {
      setCopiedVerify(false)
    }
  }

  async function handleRollback(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!rollbackReason.trim() || !rollbackTargetVersion) return
    setRollingBack(true)
    setRollbackError(null)
    try {
      const response = await fetch(
        `/api/projects/${encodeURIComponent(projectId)}/release-units/${encodeURIComponent(release.releaseUnitId)}/rollback`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            environment: rollbackEnv,
            toVersion: rollbackTargetVersion,
            reason: rollbackReason.trim(),
            withdraw: rollbackWithdraw,
          }),
        }
      )
      const payload = await readApiJson<{ error?: string }>(response)
      if (!response.ok) {
        setRollbackError(payload?.error ?? 'Could not record rollback.')
        return
      }
      setRollbackOpen(false)
      setRollbackReason('')
      setRollbackSuccess(
        `Rolled back ${resolvedUnitName} in ${rollbackEnv} from ${release.version} to ${rollbackTargetVersion}.`
      )
      router.refresh()
    } catch {
      setRollbackError('Could not reach the server to roll back.')
    } finally {
      setRollingBack(false)
    }
  }

  const notesObj = release.notes ?? null
  const genericStoreText = Boolean(notesObj?.genericStoreText)
  const storeLimit =
    typeof notesObj?.storeLimit === 'number' ? notesObj.storeLimit : 4000
  const bom = release.billOfMaterials ?? []
  const activeNoteView = extractNoteViewContent(notesObj, activeNoteTab)
  const activeTabMeta = NOTE_TABS.find((t) => t.key === activeNoteTab)!

  return (
    <div className="space-y-6">
      <div className="border-line bg-surface flex flex-wrap items-center justify-between gap-4 rounded-xl border p-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/projects/${encodeURIComponent(projectId)}/releases/units/${encodeURIComponent(release.releaseUnitId)}`}
              className="text-fg-muted text-small hover:underline"
            >
              {resolvedUnitName}
            </Link>
            <span className="text-fg font-mono text-base font-semibold">
              {release.version}
            </span>
            <StatusChip tone={releaseStatusTone(release.status)}>
              {RELEASE_STATUS_LABELS[release.status]}
            </StatusChip>
            <EntityChip>{release.channel}</EntityChip>
            {hotfixCount !== null ? (
              <StatusChip tone="warning">
                {`Hotfix: ${hotfixCount} commits not on main`}
              </StatusChip>
            ) : null}
            {release.status === 'candidate' && readiness ? (
              <button
                type="button"
                onClick={() => setReadinessOpen((v) => !v)}
                aria-expanded={readinessOpen}
                className="cursor-pointer rounded-full"
              >
                <StatusChip tone={readinessTone(readiness)}>
                  {formatReadinessSummary(readiness)}
                </StatusChip>
              </button>
            ) : null}
          </div>
          <p className="text-fg-muted text-caption">
            {release.tag ? `Tag ${release.tag}` : 'No tag yet'}
            {release.commitSha
              ? ` · Commit ${release.commitSha.slice(0, 12)}`
              : ''}
            {release.releasedAt !== null
              ? ` · Released ${formatReleaseDate(release.releasedAt)}`
              : ''}
          </p>
        </div>
      </div>

      {readinessOpen && readiness ? (
        <ProjectsTableCard title="Readiness checks">
          <ul className="divide-line divide-y">
            {readiness.items.map((item) => (
              <li
                key={item.key}
                className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm"
              >
                <span>{READINESS_CHECK_LABELS[item.key] ?? item.key}</span>
                <span className="text-fg-muted text-caption">
                  {item.detail ?? item.status}
                </span>
              </li>
            ))}
          </ul>
        </ProjectsTableCard>
      ) : null}

      {migrations.length > 0 ? (
        <ProjectsNotice
          tone="warning"
          title={`This release includes ${migrations.length} migrations. Run them before the service deploy.`}
          description={migrations.join(', ')}
        />
      ) : null}

      {rollbackSuccess ? (
        <ProjectsNotice tone="info" title={rollbackSuccess} />
      ) : null}

      <ProjectsTableCard title="Changes">
        {changeEntries.length === 0 ? (
          <p className="text-fg-muted px-4 py-6 text-sm">
            No change entries attached to this release.
          </p>
        ) : (
          <ul className="divide-line divide-y">
            {changeEntries.map((entry) => (
              <li
                key={entry.id}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm"
              >
                <div className="min-w-0 space-y-0.5">
                  <p className="text-fg">{entry.summary}</p>
                  {entry.migration ? (
                    <p className="text-fg-muted font-mono text-xs">
                      Migration: {entry.migration}
                    </p>
                  ) : null}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {entry.breaking ? (
                    <StatusChip tone="negative">breaking</StatusChip>
                  ) : null}
                  <EntityChip>{entry.category}</EntityChip>
                  {entry.pullRequestUrl ? (
                    <a
                      href={entry.pullRequestUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-fg-body text-caption underline underline-offset-4"
                    >
                      PR
                    </a>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </ProjectsTableCard>

      <ProjectsTableCard title="Notes">
        <div className="p-4">
          <div role="tablist" aria-label="Release note views" className="projects-segmented">
            {NOTE_TABS.map((tab) => {
              const view = extractNoteViewContent(notesObj, tab.key)
              const selected = activeNoteTab === tab.key
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-current={selected ? 'true' : undefined}
                  onClick={() => setActiveNoteTab(tab.key)}
                  className="projects-segment focus-visible:outline-info focus-visible:outline-2 focus-visible:outline-offset-1"
                >
                  <span>{tab.label}</span>
                  {view.isDraft ? (
                    <span className="text-fg-muted ml-1.5 text-[11px]">
                      Draft
                    </span>
                  ) : null}
                </button>
              )
            })}
          </div>

          <div role="tabpanel" className="pt-3">
            {activeNoteView.text ? (
              <pre className="bg-surface-2 text-fg border-line overflow-x-auto rounded-lg border p-3 font-sans text-sm whitespace-pre-wrap">
                {activeNoteView.text}
              </pre>
            ) : (
              <p className="text-fg-muted text-sm">
                No {activeTabMeta.label.toLowerCase()} notes yet.
              </p>
            )}

            {activeNoteTab === 'store' ? (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                <label className="text-fg-body inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={genericStoreText}
                    readOnly
                    disabled
                    className="border-line-strong size-3.5 rounded"
                  />
                  <span>No user-visible changes; use the generic line</span>
                </label>
                <span className="text-fg-muted tabular-nums">
                  {`${activeNoteView.text.length} / ${storeLimit} characters`}
                </span>
              </div>
            ) : null}
          </div>
        </div>
      </ProjectsTableCard>

      <ProjectsTableCard
        title="Contents"
        description="What this build contained. Inside the monorepo a package comes from the same commit; after a split it comes from a published version."
        action={
          <ProjectsButton
            type="button"
            variant="outline"
            size="sm"
            onClick={handleCopyVerify}
          >
            {copiedVerify ? 'Copied verify command' : 'Copy verify command'}
          </ProjectsButton>
        }
      >
        {bom.length === 0 ? (
          <p className="text-fg-muted px-4 py-6 text-sm">
            No bill of materials recorded for this release.
          </p>
        ) : (
          <ProjectsTable
            columns={[
              { key: 'package', header: 'Package' },
              { key: 'version', header: 'Version' },
              { key: 'source', header: 'Source' },
              { key: 'commit', header: 'Commit' },
            ]}
          >
            {bom.map((item) => (
              <tr key={`${item.package}@${item.version}`}>
                <td className="font-mono text-xs">{item.package}</td>
                <td className="font-mono text-xs tabular-nums">
                  {item.version}
                </td>
                <td>
                  <EntityChip>{item.source}</EntityChip>
                </td>
                <td className="text-fg-muted font-mono text-xs">
                  {item.commit ? item.commit.slice(0, 12) : '—'}
                </td>
              </tr>
            ))}
          </ProjectsTable>
        )}
      </ProjectsTableCard>

      <ProjectsTableCard title="Deployments">
        {deploymentRecords.length === 0 && deployments.length === 0 ? (
          <p className="text-fg-muted px-4 py-6 text-sm">
            No deployments recorded for this release yet.
          </p>
        ) : deploymentRecords.length > 0 ? (
          <ProjectsTable
            columns={[
              { key: 'environment', header: 'Environment' },
              { key: 'edition', header: 'Edition' },
              { key: 'status', header: 'Status' },
              { key: 'provider', header: 'Provider' },
              { key: 'time', header: 'Time' },
              { key: 'actions', header: '' },
            ]}
          >
            {deploymentRecords.map((dep) => {
              const smokeResult = dep.smoke?.status ?? dep.smokeStatus ?? null
              const canRollbackRow =
                canPromoteDeployments &&
                dep.environment === 'production' &&
                dep.status === 'succeeded' &&
                Boolean(rollbackTargetVersion)
              return (
                <tr key={dep.id}>
                  <td className="font-medium capitalize">{dep.environment}</td>
                  <td className="text-fg-muted">
                    {dep.edition === 'none' ? '—' : dep.edition}
                  </td>
                  <td>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusChip tone={deploymentStatusTone(dep.status)}>
                        {dep.status}
                      </StatusChip>
                      {smokeResult ? (
                        <StatusChip
                          tone={
                            smokeResult === 'passed' ? 'positive' : 'negative'
                          }
                        >
                          {smokeResult === 'passed'
                            ? 'Smoke passed'
                            : 'Smoke failed'}
                        </StatusChip>
                      ) : null}
                    </div>
                  </td>
                  <td>
                    {dep.url ? (
                      <a
                        href={dep.url}
                        target="_blank"
                        rel="noreferrer"
                        className="underline underline-offset-4"
                      >
                        {dep.provider}
                      </a>
                    ) : (
                      dep.provider
                    )}
                  </td>
                  <td className="text-fg-muted">
                    {formatReleaseDate(dep.finishedAt ?? dep.startedAt)}
                  </td>
                  <td className="text-right">
                    {canRollbackRow && rollbackTargetVersion ? (
                      <ProjectsButton
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setRollbackEnv(dep.environment)
                          setRollbackError(null)
                          setRollbackOpen(true)
                        }}
                      >
                        {`Roll back to ${rollbackTargetVersion}`}
                      </ProjectsButton>
                    ) : null}
                  </td>
                </tr>
              )
            })}
          </ProjectsTable>
        ) : (
          <ul className="divide-line divide-y">
            {deployments.map((dep) => (
              <li key={dep.id} className="px-4 py-3 text-sm">
                <a
                  href={dep.url}
                  target="_blank"
                  rel="noreferrer"
                  className="underline underline-offset-4"
                >
                  {dep.title ?? dep.externalKey ?? dep.url}
                </a>
              </li>
            ))}
          </ul>
        )}
      </ProjectsTableCard>

      {(combinedPullRequests.length > 0 || issues.length > 0) && (
        <div className="grid gap-5 md:grid-cols-2">
          {combinedPullRequests.length > 0 ? (
            <ProjectsTableCard title="Pull requests">
              <ul className="divide-line divide-y">
                {combinedPullRequests.map((pr) => (
                  <li key={pr.url} className="px-4 py-2.5 text-sm">
                    <a
                      href={pr.url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-fg hover:underline"
                    >
                      {pr.label}
                    </a>
                  </li>
                ))}
              </ul>
            </ProjectsTableCard>
          ) : null}

          {issues.length > 0 ? (
            <ProjectsTableCard title="Issues">
              <ul className="divide-line divide-y">
                {issues.map((issue) => (
                  <li key={issue.id} className="px-4 py-2.5 text-sm">
                    <Link
                      href={`/issues/${encodeURIComponent(issue.identifier ?? issue.key ?? issue.id)}`}
                      className="text-fg hover:underline"
                    >
                      {`${issue.identifier ?? issue.key ?? ''} ${issue.title}`.trim()}
                    </Link>
                  </li>
                ))}
              </ul>
            </ProjectsTableCard>
          ) : null}
        </div>
      )}

      <ProjectsTableCard title="Activity">
        {activity.length === 0 ? (
          <p className="text-fg-muted px-4 py-6 text-sm">
            No release activity recorded yet.
          </p>
        ) : (
          <ul className="divide-line divide-y">
            {activity.map((event) => (
              <li
                key={event.id}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm"
              >
                <span className="text-fg">
                  {event.summary ?? event.eventType}
                </span>
                <span className="text-fg-muted text-caption">
                  {event.actorName ? `${event.actorName} · ` : ''}
                  {formatReleaseDate(event.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </ProjectsTableCard>

      <ProjectsDialog open={rollbackOpen} onOpenChange={setRollbackOpen}>
        <ProjectsDialogContent>
          <form onSubmit={handleRollback} className="space-y-4">
            <ProjectsDialogHeader>
              <ProjectsDialogTitle>
                {rollbackTargetVersion
                  ? `Roll back to ${rollbackTargetVersion}`
                  : 'Roll back'}
              </ProjectsDialogTitle>
              <ProjectsDialogDescription>
                {`Redeploy ${rollbackTargetVersion ?? 'previous'}'s build to ${rollbackEnv}. Nothing is rebuilt.`}
              </ProjectsDialogDescription>
            </ProjectsDialogHeader>

            {rollbackError ? (
              <ProjectsNotice tone="error" title={rollbackError} />
            ) : null}

            <div className="space-y-2">
              <ProjectsFieldLabel htmlFor="rollback-reason">
                Reason
              </ProjectsFieldLabel>
              <ProjectsTextarea
                id="rollback-reason"
                value={rollbackReason}
                onChange={(event) => setRollbackReason(event.target.value)}
                required
                rows={3}
                placeholder="Smoke check failed"
              />
            </div>

            <label className="text-fg-body flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={rollbackWithdraw}
                onChange={(event) => setRollbackWithdraw(event.target.checked)}
                className="border-line-strong size-3.5 rounded"
              />
              <span>{`Also withdraw ${release.version}`}</span>
            </label>

            <ProjectsDialogFooter>
              <ProjectsDialogClose
                render={<ProjectsButton type="button" variant="secondary" />}
              >
                Cancel
              </ProjectsDialogClose>
              <ProjectsButton
                type="submit"
                disabled={rollingBack || !rollbackReason.trim()}
              >
                {rollingBack
                  ? 'Rolling back…'
                  : `Roll back to ${rollbackTargetVersion ?? ''}`}
              </ProjectsButton>
            </ProjectsDialogFooter>
          </form>
        </ProjectsDialogContent>
      </ProjectsDialog>
    </div>
  )
}
