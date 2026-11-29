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
import { DetailHero } from '@/components/patterns/detail/detail-hero'
import { TagIcon } from '@/components/ui/icons'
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
import { IconTile } from '@/design-system/primitives/icon-tile'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsFieldLabel } from '@/design-system/primitives/projects-field-label'
import { ProjectsInput } from '@/design-system/primitives/projects-input'
import { ProjectsTextarea } from '@/design-system/primitives/projects-textarea'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { issuesClient } from '@/lib/client'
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
  status?: string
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

const STORE_LIMITS = { apple: 4000, google: 500 } as const

function extractStoreState(
  notes: Record<string, unknown> | null | undefined
): { apple: string; google: string; generic: boolean; isDraft: boolean } {
  if (!notes) return { apple: '', google: '', generic: false, isDraft: false }
  const raw = notes.store
  if (typeof raw === 'string') {
    return {
      apple: raw,
      google: '',
      generic: Boolean(notes.genericStoreText),
      isDraft: notes.storeApproved === false || notes.draft === true,
    }
  }
  if (raw && typeof raw === 'object') {
    const record = raw as Record<string, unknown>
    const isDraft =
      record.state === 'draft' ||
      record.draft === true ||
      record.approved === false ||
      notes.draft === true
    const appleMap = record.apple as Record<string, unknown> | undefined
    const googleMap = record.google as Record<string, unknown> | undefined
    const firstLocaleValue = (map: Record<string, unknown> | undefined) => {
      if (!map || typeof map !== 'object') return ''
      if (typeof map.en === 'string') return map.en
      const first = Object.values(map).find((v) => typeof v === 'string')
      return typeof first === 'string' ? first : ''
    }
    const fallbackText =
      typeof record.text === 'string'
        ? record.text
        : typeof record.body === 'string'
          ? record.body
          : ''
    return {
      apple: firstLocaleValue(appleMap) || fallbackText,
      google: firstLocaleValue(googleMap),
      generic: Boolean(record.generic ?? notes.genericStoreText),
      isDraft,
    }
  }
  return {
    apple: '',
    google: '',
    generic: Boolean(notes.genericStoreText),
    isDraft: false,
  }
}

function extractNoteViewContent(
  notes: Record<string, unknown> | null | undefined,
  key: NoteTabKey
): { text: string; isDraft: boolean } {
  if (!notes) return { text: '', isDraft: false }
  if (key === 'store') {
    const storeState = extractStoreState(notes)
    return {
      text: storeState.apple || storeState.google,
      isDraft: storeState.isDraft,
    }
  }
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
      record.state === 'draft' ||
      record.draft === true ||
      record.approved === false ||
      notes.draft === true
    if (typeof record.text === 'string') {
      return { text: record.text, isDraft }
    }
    if (typeof record.body === 'string') {
      return { text: record.body, isDraft }
    }
    if (typeof record.markdown === 'string') {
      return { text: record.markdown, isDraft }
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
  regressions = [],
  pullRequests = [],
  deployments = [],
  activity = [],
  readiness = null,
  rollbackTargetVersion = null,
  canPromoteDeployments = false,
  canPublishReleases = false,
  canEditIssues = false,
}: {
  projectId: string
  release: Release
  unit?: ReleaseUnit | null
  unitName?: string
  changeEntries?: ChangeEntry[]
  deploymentRecords?: ReleaseDeploymentWithSmoke[]
  issues?: ReleaseIssueSummary[]
  regressions?: ReleaseIssueSummary[]
  pullRequests?: ReleaseDevelopmentLinkSummary[]
  deployments?: ReleaseDevelopmentLinkSummary[]
  activity?: ReleaseActivityItem[]
  readiness?: ReleaseReadiness | null
  rollbackTargetVersion?: string | null
  canPromoteDeployments?: boolean
  canPublishReleases?: boolean
  canEditIssues?: boolean
}) {
  const router = useRouter()
  const [readinessOpen, setReadinessOpen] = useState(false)
  const [copiedVerify, setCopiedVerify] = useState(false)
  const [activeNoteTab, setActiveNoteTab] = useState<NoteTabKey>('changelog')
  const [notesObj, setNotesObj] = useState<Record<string, unknown> | null>(
    () => release.notes ?? null
  )
  const [noteRevision, setNoteRevision] = useState(release.revision)
  const [textDrafts, setTextDrafts] = useState<
    Record<'changelog' | 'internal' | 'public' | 'upgrade', string>
  >(() => ({
    changelog: extractNoteViewContent(release.notes ?? null, 'changelog').text,
    internal: extractNoteViewContent(release.notes ?? null, 'internal').text,
    public: extractNoteViewContent(release.notes ?? null, 'public').text,
    upgrade: extractNoteViewContent(release.notes ?? null, 'upgrade').text,
  }))
  const [storeApple, setStoreApple] = useState(
    () => extractStoreState(release.notes ?? null).apple
  )
  const [storeGoogle, setStoreGoogle] = useState(
    () => extractStoreState(release.notes ?? null).google
  )
  const [genericStoreText, setGenericStoreText] = useState(
    () => extractStoreState(release.notes ?? null).generic
  )
  const [savingNotes, setSavingNotes] = useState(false)
  const [approvingView, setApprovingView] = useState<NoteTabKey | null>(null)
  const [notesError, setNotesError] = useState<string | null>(null)
  const [notesWarnings, setNotesWarnings] = useState<
    Array<{ view: string; locale?: string; code: string; message: string }>
  >([])
  const [notesSavedNotice, setNotesSavedNotice] = useState<string | null>(null)

  const [rollbackOpen, setRollbackOpen] = useState(false)
  const [rollbackEnv, setRollbackEnv] =
    useState<Deployment['environment']>('production')
  const [rollbackReason, setRollbackReason] = useState('')
  const [rollbackWithdraw, setRollbackWithdraw] = useState(false)
  const [rollingBack, setRollingBack] = useState(false)
  const [rollbackError, setRollbackError] = useState<string | null>(null)
  const [rollbackSuccess, setRollbackSuccess] = useState<string | null>(null)
  const [regressionInput, setRegressionInput] = useState('')
  const [regressionBusy, setRegressionBusy] = useState(false)
  const [regressionError, setRegressionError] = useState<string | null>(null)

  async function handleLinkRegression(event: FormEvent) {
    event.preventDefault()
    const issueRef = regressionInput.trim()
    if (!issueRef || regressionBusy) return
    setRegressionBusy(true)
    setRegressionError(null)
    const res = await issuesClient.update(issueRef, {
      introducedInReleaseId: release.id,
    })
    setRegressionBusy(false)
    if (res.error) {
      setRegressionError(res.error.message)
      return
    }
    setRegressionInput('')
    router.refresh()
  }

  async function handleUnlinkRegression(issueRef: string) {
    if (regressionBusy) return
    setRegressionBusy(true)
    setRegressionError(null)
    const res = await issuesClient.update(issueRef, {
      introducedInReleaseId: null,
    })
    setRegressionBusy(false)
    if (res.error) {
      setRegressionError(res.error.message)
      return
    }
    router.refresh()
  }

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

  async function handleSaveNotes() {
    setSavingNotes(true)
    setNotesError(null)
    setNotesSavedNotice(null)
    try {
      const payloadNotes =
        activeNoteTab === 'store'
          ? {
              store: {
                apple: { en: storeApple },
                google: { en: storeGoogle },
                generic: genericStoreText,
              },
            }
          : {
              [activeNoteTab]: {
                body: textDrafts[activeNoteTab],
              },
            }
      const response = await fetch(
        `/api/projects/${encodeURIComponent(projectId)}/releases/${encodeURIComponent(release.id)}/notes`,
        {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            expectedRevision: noteRevision,
            ...(activeNoteTab === 'store' ? { genericStoreText } : {}),
            notes: payloadNotes,
          }),
        }
      )
      const payload = await readApiJson<{
        data?: {
          revision?: number
          notes?: Record<string, unknown> | null
          warnings?: Array<{
            view: string
            locale?: string
            code: string
            message: string
          }>
        }
        error?: string
      }>(response)
      if (!response.ok) {
        setNotesError(payload?.error ?? 'Could not save release notes.')
        return
      }
      if (payload?.data?.revision) setNoteRevision(payload.data.revision)
      if (payload?.data?.notes !== undefined) {
        setNotesObj(payload.data.notes)
      }
      setNotesWarnings(payload?.data?.warnings ?? [])
      setNotesSavedNotice(`Saved ${activeTabMeta.label.toLowerCase()} notes.`)
      router.refresh()
    } catch {
      setNotesError('Could not reach the server to save notes.')
    } finally {
      setSavingNotes(false)
    }
  }

  async function handleApproveNotes(view: NoteTabKey) {
    setApprovingView(view)
    setNotesError(null)
    setNotesSavedNotice(null)
    try {
      const response = await fetch(
        `/api/projects/${encodeURIComponent(projectId)}/releases/${encodeURIComponent(release.id)}/notes/${encodeURIComponent(view)}/approve`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ expectedRevision: noteRevision }),
        }
      )
      const payload = await readApiJson<{
        data?: {
          revision?: number
          notes?: Record<string, unknown> | null
        }
        error?: string
      }>(response)
      if (!response.ok) {
        setNotesError(payload?.error ?? 'Could not approve notes.')
        return
      }
      if (payload?.data?.revision) setNoteRevision(payload.data.revision)
      if (payload?.data?.notes !== undefined) {
        setNotesObj(payload.data.notes)
      }
      setNotesSavedNotice(`Approved ${view} notes.`)
      router.refresh()
    } catch {
      setNotesError('Could not reach the server to approve notes.')
    } finally {
      setApprovingView(null)
    }
  }

  const bom = release.billOfMaterials ?? []
  const activeTabMeta = NOTE_TABS.find((t) => t.key === activeNoteTab)!

  return (
    <div className="space-y-6">
      <DetailHero
        responsive
        iconDesktop="hide"
        icon={
          <IconTile tone="green" variant="solid" size="xl">
            <TagIcon aria-hidden="true" />
          </IconTile>
        }
        eyebrow={
          <Link
            href={`/projects/${encodeURIComponent(projectId)}/releases/units/${encodeURIComponent(release.releaseUnitId)}`}
            className="hover:text-fg hover:underline"
          >
            {resolvedUnitName}
          </Link>
        }
        title={<span className="font-mono">{release.version}</span>}
        status={
          <>
            <StatusChip tone={releaseStatusTone(release.status)}>
              {RELEASE_STATUS_LABELS[release.status]}
            </StatusChip>
            {hotfixCount !== null ? (
              <span className="text-amber-fg text-caption font-medium">
                {`Hotfix: ${hotfixCount} commits not on main`}
              </span>
            ) : null}
            {release.status === 'candidate' && readiness ? (
              <button
                type="button"
                onClick={() => setReadinessOpen((v) => !v)}
                aria-expanded={readinessOpen}
                className={`text-caption cursor-pointer font-medium underline underline-offset-4 ${
                  readinessTone(readiness) === 'negative'
                    ? 'text-bad-fg'
                    : readinessTone(readiness) === 'warning'
                      ? 'text-amber-fg'
                      : 'text-fg-body hover:text-fg'
                }`}
              >
                {formatReadinessSummary(readiness)}
              </button>
            ) : null}
          </>
        }
        facts={[
          release.channel,
          release.tag ? `Tag ${release.tag}` : 'No tag yet',
          release.commitSha
            ? `Commit ${release.commitSha.slice(0, 12)}`
            : null,
          release.releasedAt !== null
            ? `Released ${formatReleaseDate(release.releasedAt)}`
            : null,
        ]}
      />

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
                  <span className="text-fg-muted text-caption">
                    {entry.category}
                  </span>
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

          <div role="tabpanel" className="space-y-3 pt-3">
            {activeNoteTab === 'store' ? (
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <ProjectsFieldLabel htmlFor="release-notes-store-apple">
                      Apple App Store
                    </ProjectsFieldLabel>
                    <span className="text-fg-muted tabular-nums">
                      {`${storeApple.length} / ${STORE_LIMITS.apple} characters`}
                    </span>
                  </div>
                  <ProjectsTextarea
                    id="release-notes-store-apple"
                    aria-label="Apple App Store notes"
                    rows={4}
                    value={storeApple}
                    onChange={(event) => setStoreApple(event.target.value)}
                    placeholder="Two to four bullets for Apple App Store..."
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <ProjectsFieldLabel htmlFor="release-notes-store-google">
                      Google Play
                    </ProjectsFieldLabel>
                    <span className="text-fg-muted tabular-nums">
                      {`${storeGoogle.length} / ${STORE_LIMITS.google} characters`}
                    </span>
                  </div>
                  <ProjectsTextarea
                    id="release-notes-store-google"
                    aria-label="Google Play notes"
                    rows={3}
                    value={storeGoogle}
                    onChange={(event) => setStoreGoogle(event.target.value)}
                    placeholder="Short highlights for Google Play..."
                  />
                </div>

                <label className="text-fg-body inline-flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={genericStoreText}
                    onChange={(event) =>
                      setGenericStoreText(event.target.checked)
                    }
                    className="border-line-strong size-3.5 rounded"
                  />
                  <span>No user-visible changes; use the generic line</span>
                </label>
              </div>
            ) : (
              <div className="space-y-1.5">
                <ProjectsFieldLabel
                  htmlFor={`release-notes-${activeNoteTab}`}
                >{`${activeTabMeta.label} notes`}</ProjectsFieldLabel>
                <ProjectsTextarea
                  id={`release-notes-${activeNoteTab}`}
                  aria-label={`${activeTabMeta.label} notes`}
                  rows={8}
                  value={textDrafts[activeNoteTab]}
                  onChange={(event) => {
                    const value = event.target.value
                    setTextDrafts((prev) => ({
                      ...prev,
                      [activeNoteTab]: value,
                    }))
                  }}
                  placeholder={`No ${activeTabMeta.label.toLowerCase()} notes yet.`}
                />
              </div>
            )}

            {notesError ? (
              <p className="text-status-negative text-xs">{notesError}</p>
            ) : null}
            {notesSavedNotice ? (
              <p className="text-fg-muted text-xs">{notesSavedNotice}</p>
            ) : null}
            {notesWarnings.length > 0 ? (
              <ul className="border-line bg-surface-2 space-y-1 rounded-lg border p-2.5 text-xs">
                {notesWarnings.map((w, idx) => (
                  <li key={`${w.code}-${idx}`} className="text-status-warning">
                    {w.message}
                  </li>
                ))}
              </ul>
            ) : null}

            <div className="flex flex-wrap items-center gap-2">
              <ProjectsButton
                type="button"
                size="sm"
                disabled={savingNotes}
                onClick={handleSaveNotes}
              >
                {savingNotes ? 'Saving...' : 'Save notes'}
              </ProjectsButton>
              {canPublishReleases ? (
                <ProjectsButton
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={approvingView === activeNoteTab}
                  onClick={() => handleApproveNotes(activeNoteTab)}
                >
                  {approvingView === activeNoteTab
                    ? 'Approving...'
                    : `Approve ${activeNoteTab} notes`}
                </ProjectsButton>
              ) : null}
            </div>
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
                  <td className="text-fg-muted text-small">{item.source}</td>
                  <td className="text-fg-muted font-mono text-xs">
                    {item.commit ? item.commit.slice(0, 12) : '—'}
                  </td>
                </tr>
              ))}
            </ProjectsTable>
          )}
        </ProjectsTableCard>

        {(() => {
          const allNoEdition =
            deploymentRecords.length > 0 &&
            deploymentRecords.every((dep) => dep.edition === 'none')
          return (
            <ProjectsTableCard title="Deployments">
              {deploymentRecords.length === 0 && deployments.length === 0 ? (
                <p className="text-fg-muted px-4 py-6 text-sm">
                  No deployments recorded for this release yet.
                </p>
              ) : deploymentRecords.length > 0 ? (
                <ProjectsTable
                  columns={[
                    { key: 'environment', header: 'Environment' },
                    ...(!allNoEdition
                      ? [{ key: 'edition', header: 'Edition' }]
                      : []),
                    { key: 'status', header: 'Status' },
                    { key: 'provider', header: 'Provider' },
                    { key: 'time', header: 'Time' },
                    { key: 'actions', header: '' },
                  ]}
                >
                  {deploymentRecords.map((dep) => {
                    const smokeResult =
                      dep.smoke?.status ?? dep.smokeStatus ?? null
                    const canRollbackRow =
                      canPromoteDeployments &&
                      dep.environment === 'production' &&
                      dep.status === 'succeeded' &&
                      Boolean(rollbackTargetVersion)
                    const smokeFailed = smokeResult === 'failed'
                    return (
                      <tr key={dep.id}>
                        <td className="font-medium capitalize">
                          {dep.environment}
                        </td>
                        {!allNoEdition ? (
                          <td className="text-fg-muted">
                            {dep.edition === 'none' ? '—' : dep.edition}
                          </td>
                        ) : null}
                        <td>
                          <div className="flex flex-wrap items-center gap-2">
                            {smokeFailed ? (
                              <>
                                <StatusChip tone="negative">
                                  Smoke failed
                                </StatusChip>
                                <span className="text-fg-muted text-caption">
                                  {dep.status}
                                </span>
                              </>
                            ) : dep.status === 'succeeded' ? (
                              <>
                                <span className="text-fg-muted text-small">
                                  {dep.status}
                                </span>
                                {smokeResult === 'passed' ? (
                                  <span className="text-good-fg text-caption">
                                    Smoke passed
                                  </span>
                                ) : null}
                              </>
                            ) : (
                              <StatusChip tone={deploymentStatusTone(dep.status)}>
                                {dep.status}
                              </StatusChip>
                            )}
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
          )
        })()}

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

      {regressions.length > 0 && (
        <ProjectsTableCard title="Known regressions">
          {regressionError ? (
            <div className="px-4 pt-3">
              <ProjectsNotice tone="error" title={regressionError} />
            </div>
          ) : null}
          <ul className="divide-line divide-y">
            {regressions.map((bug) => {
              const ref = bug.identifier ?? bug.key ?? bug.id
              return (
                <li
                  key={bug.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm"
                >
                  <div className="flex items-center gap-2">
                    <Link
                      href={`/issues/${encodeURIComponent(ref)}`}
                      className="text-fg hover:underline"
                    >
                      {`${bug.identifier ?? bug.key ?? ''} ${bug.title}`.trim()}
                    </Link>
                    {bug.status ? (
                      <span className="text-fg-muted text-xs">{bug.status}</span>
                    ) : null}
                  </div>
                  {canEditIssues ? (
                    <ProjectsButton
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={regressionBusy}
                      onClick={() => handleUnlinkRegression(ref)}
                    >
                      {/* TODO(guidance): Regression unlink button label has no copy in guidance/ui-copy.md. */}
                      Unlink
                    </ProjectsButton>
                  ) : null}
                </li>
              )
            })}
          </ul>
          {canEditIssues ? (
            <form
              onSubmit={handleLinkRegression}
              className="border-line flex flex-wrap items-center gap-2 border-t px-4 py-2.5"
            >
              <ProjectsInput
                aria-label="Link regression bug"
                value={regressionInput}
                onChange={(event) => setRegressionInput(event.target.value)}
                placeholder="Issue key (e.g. ENG-42)"
                className="w-48"
                disabled={regressionBusy}
              />
              <ProjectsButton
                type="submit"
                size="sm"
                variant="secondary"
                disabled={regressionBusy || !regressionInput.trim()}
              >
                {/* TODO(guidance): Regression link button label has no copy in guidance/ui-copy.md. */}
                Add regression
              </ProjectsButton>
            </form>
          ) : null}
        </ProjectsTableCard>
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
