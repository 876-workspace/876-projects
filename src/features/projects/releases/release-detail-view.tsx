'use client'

import { createElement, useMemo, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import type {
  ChangeEntry,
  Deployment,
  Release,
  ReleaseUnit,
} from '@876/projects/contracts'
import { Pencil, TagIcon } from '@/components/ui/icons'
import type { PageAction } from '@/design-system/adaptive/actions/types'
import { RecordDetail } from '@/design-system/adaptive/record-detail/record-detail'
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/design-system/data/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/design-system/data/table'
import { Badge } from '@/design-system/primitives/badge'
import { IconTile } from '@/design-system/primitives/icon-tile'
import type { StatusTone } from '@/features/projects/status-tones'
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
import { Callout } from '@/design-system/data/callout'
import { Label } from '@/design-system/forms/label'
import { Textarea } from '@/design-system/forms/textarea'
import { ActionButton } from '@/design-system/primitives/action-button'
import { Button } from '@/design-system/primitives/button'
import { Input } from '@/design-system/forms/input'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/design-system/overlays/dialog'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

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

function extractStoreState(notes: Record<string, unknown> | null | undefined): {
  apple: string
  google: string
  generic: boolean
  isDraft: boolean
} {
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
  canManageRelease = false,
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
  canManageRelease?: boolean
}) {
  const unsaved = useUnsavedChanges()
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
      unsaved.markClean()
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
      <RecordDetail.Header
        media={
          <IconTile tone="green" variant="solid" size="xl">
            <TagIcon aria-hidden="true" />
          </IconTile>
        }
        title={<span className="font-mono">{release.version}</span>}
        name={release.version}
        subtitle={resolvedUnitName}
        back={{
          href: `/projects/${encodeURIComponent(projectId)}/releases`,
          label: 'Releases',
        }}
        status={{
          label: RELEASE_STATUS_LABELS[release.status],
          tone: releaseStatusTone(release.status),
        }}
        meta={[
          <Link
            key="unit"
            href={`/projects/${encodeURIComponent(projectId)}/releases/units/${encodeURIComponent(release.releaseUnitId)}`}
            className="hover:text-fg hover:underline"
          >
            {resolvedUnitName}
          </Link>,
          release.channel,
          release.tag ? `Tag ${release.tag}` : 'No tag yet',
          release.commitSha ? `Commit ${release.commitSha.slice(0, 12)}` : null,
          release.releasedAt !== null
            ? `Released ${formatReleaseDate(release.releasedAt)}`
            : null,
        ]}
        actions={releaseRecordActions({
          projectId,
          releaseId: release.id,
          canEdit: canManageRelease && release.status !== 'released',
        })}
      />
      {hotfixCount !== null || (release.status === 'candidate' && readiness) ? (
        <div className="flex flex-wrap items-center gap-3">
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
        </div>
      ) : null}

      {readinessOpen && readiness ? (
        <Card>
          <CardHeader>
            <CardTitle>Readiness checks</CardTitle>
          </CardHeader>
          <CardContent className="px-0">
            <ul className="divide-line divide-y">
              {readiness.items.map((item) => (
                <li
                  key={item.key}
                  className="px-card flex items-center justify-between gap-3 py-2.5 text-sm"
                >
                  <span>{READINESS_CHECK_LABELS[item.key] ?? item.key}</span>
                  <span className="text-fg-muted text-caption">
                    {item.detail ?? item.status}
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}

      {migrations.length > 0 ? (
        <Callout
          tone="warning"
          role="status"
          label={`This release includes ${migrations.length} migrations. Run them before the service deploy.`}
        >
          {migrations.join(', ')}
        </Callout>
      ) : null}

      {rollbackSuccess ? (
        <Callout tone="info" role="status">
          {rollbackSuccess}
        </Callout>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Changes</CardTitle>
        </CardHeader>
        <CardContent className="px-0">
          {changeEntries.length === 0 ? (
            <p className="text-fg-muted px-card py-6 text-sm">
              No change entries attached to this release.
            </p>
          ) : (
            <ul className="divide-line divide-y">
              {changeEntries.map((entry) => (
                <li
                  key={entry.id}
                  className="px-card flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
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
                      <Badge tone="negative">breaking</Badge>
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
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Notes</CardTitle>
        </CardHeader>
        <CardContent>
          <div
            role="tablist"
            aria-label="Release note views"
            className="ds-segmented"
          >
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
                  className="ds-segment focus-visible:outline-info focus-visible:outline-2 focus-visible:outline-offset-1"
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
                    <Label htmlFor="release-notes-store-apple">
                      Apple App Store
                    </Label>
                    <span className="text-fg-muted tabular-nums">
                      {`${storeApple.length} / ${STORE_LIMITS.apple} characters`}
                    </span>
                  </div>
                  <Textarea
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
                    <Label htmlFor="release-notes-store-google">
                      Google Play
                    </Label>
                    <span className="text-fg-muted tabular-nums">
                      {`${storeGoogle.length} / ${STORE_LIMITS.google} characters`}
                    </span>
                  </div>
                  <Textarea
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
                <Label
                  htmlFor={`release-notes-${activeNoteTab}`}
                >{`${activeTabMeta.label} notes`}</Label>
                <Textarea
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
              <ul className="border-line bg-filled space-y-1 rounded-lg border p-2.5 text-xs">
                {notesWarnings.map((w, idx) => (
                  <li key={`${w.code}-${idx}`} className="text-status-warning">
                    {w.message}
                  </li>
                ))}
              </ul>
            ) : null}

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                loading={savingNotes}
                onClick={handleSaveNotes}
              >
                Save notes
              </Button>
              {canPublishReleases ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  loading={approvingView === activeNoteTab}
                  onClick={() => handleApproveNotes(activeNoteTab)}
                >
                  {`Approve ${activeNoteTab} notes`}
                </Button>
              ) : null}
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Contents</CardTitle>
          <CardDescription>
            What this build contained. Inside the monorepo a package comes from
            the same commit; after a split it comes from a published version.
          </CardDescription>
          <CardAction>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleCopyVerify}
            >
              {copiedVerify ? 'Copied verify command' : 'Copy verify command'}
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent className="px-0">
          {bom.length === 0 ? (
            <p className="text-fg-muted px-card py-6 text-sm">
              No bill of materials recorded for this release.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Package</TableHead>
                  <TableHead>Version</TableHead>
                  <TableHead>Source</TableHead>
                  <TableHead>Commit</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {bom.map((item) => (
                  <TableRow key={`${item.package}@${item.version}`}>
                    <TableCell className="font-mono text-xs">
                      {item.package}
                    </TableCell>
                    <TableCell className="font-mono text-xs tabular-nums">
                      {item.version}
                    </TableCell>
                    <TableCell className="text-fg-muted text-small">
                      {item.source}
                    </TableCell>
                    <TableCell className="text-fg-muted font-mono text-xs">
                      {item.commit ? item.commit.slice(0, 12) : '—'}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {(() => {
        const allNoEdition =
          deploymentRecords.length > 0 &&
          deploymentRecords.every((dep) => dep.edition === 'none')
        return (
          <Card>
            <CardHeader>
              <CardTitle>Deployments</CardTitle>
            </CardHeader>
            <CardContent className="px-0">
              {deploymentRecords.length === 0 && deployments.length === 0 ? (
                <p className="text-fg-muted px-card py-6 text-sm">
                  No deployments recorded for this release yet.
                </p>
              ) : deploymentRecords.length > 0 ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Environment</TableHead>
                      {!allNoEdition ? <TableHead>Edition</TableHead> : null}
                      <TableHead>Status</TableHead>
                      <TableHead>Provider</TableHead>
                      <TableHead>Time</TableHead>
                      <TableHead />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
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
                        <TableRow key={dep.id}>
                          <TableCell className="font-medium capitalize">
                            {dep.environment}
                          </TableCell>
                          {!allNoEdition ? (
                            <TableCell className="text-fg-muted">
                              {dep.edition === 'none' ? '—' : dep.edition}
                            </TableCell>
                          ) : null}
                          <TableCell>
                            <div className="flex flex-wrap items-center gap-2">
                              {smokeFailed ? (
                                <>
                                  <Badge tone="negative">Smoke failed</Badge>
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
                                <Badge tone={deploymentStatusTone(dep.status)}>
                                  {dep.status}
                                </Badge>
                              )}
                            </div>
                          </TableCell>
                          <TableCell>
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
                          </TableCell>
                          <TableCell className="text-fg-muted">
                            {formatReleaseDate(dep.finishedAt ?? dep.startedAt)}
                          </TableCell>
                          <TableCell className="text-right">
                            {canRollbackRow && rollbackTargetVersion ? (
                              <Button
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
                              </Button>
                            ) : null}
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              ) : (
                <ul className="divide-line divide-y">
                  {deployments.map((dep) => (
                    <li key={dep.id} className="px-card py-3 text-sm">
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
            </CardContent>
          </Card>
        )
      })()}

      {(combinedPullRequests.length > 0 || issues.length > 0) && (
        <div className="grid gap-5 md:grid-cols-2">
          {combinedPullRequests.length > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle>Pull requests</CardTitle>
              </CardHeader>
              <CardContent className="px-0">
                <ul className="divide-line divide-y">
                  {combinedPullRequests.map((pr) => (
                    <li key={pr.url} className="px-card py-2.5 text-sm">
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
              </CardContent>
            </Card>
          ) : null}

          {issues.length > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle>Issues</CardTitle>
              </CardHeader>
              <CardContent className="px-0">
                <ul className="divide-line divide-y">
                  {issues.map((issue) => (
                    <li key={issue.id} className="px-card py-2.5 text-sm">
                      <Link
                        href={`/issues/${encodeURIComponent(issue.identifier ?? issue.key ?? issue.id)}`}
                        className="text-fg hover:underline"
                      >
                        {`${issue.identifier ?? issue.key ?? ''} ${issue.title}`.trim()}
                      </Link>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          ) : null}
        </div>
      )}

      {regressions.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Known regressions</CardTitle>
          </CardHeader>
          <CardContent className="px-0">
            {regressionError ? (
              <div className="px-card pt-3">
                <Callout tone="negative" role="alert">
                  {regressionError}
                </Callout>
              </div>
            ) : null}
            <ul className="divide-line divide-y">
              {regressions.map((bug) => {
                const ref = bug.identifier ?? bug.key ?? bug.id
                return (
                  <li
                    key={bug.id}
                    className="px-card flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"
                  >
                    <div className="flex items-center gap-2">
                      <Link
                        href={`/issues/${encodeURIComponent(ref)}`}
                        className="text-fg hover:underline"
                      >
                        {`${bug.identifier ?? bug.key ?? ''} ${bug.title}`.trim()}
                      </Link>
                      {bug.status ? (
                        <span className="text-fg-muted text-xs">
                          {bug.status}
                        </span>
                      ) : null}
                    </div>
                    {canEditIssues ? (
                      <ActionButton
                        type="button"
                        variant="ghost"
                        size="sm"
                        busy={regressionBusy}
                        onClick={() => handleUnlinkRegression(ref)}
                      >
                        {/* TODO(guidance): Regression unlink button label has no copy in guidance/ui-copy.md. */}
                        Unlink
                      </ActionButton>
                    ) : null}
                  </li>
                )
              })}
            </ul>
            {canEditIssues ? (
              <form
                onSubmit={handleLinkRegression}
                className="border-line px-card flex flex-wrap items-center gap-2 border-t py-2.5"
              >
                <Input
                  aria-label="Link regression bug"
                  value={regressionInput}
                  onChange={(event) => setRegressionInput(event.target.value)}
                  placeholder="Issue key (e.g. ENG-42)"
                  className="w-48"
                  disabled={regressionBusy}
                />
                <ActionButton
                  type="submit"
                  size="sm"
                  variant="secondary"
                  busy={regressionBusy}
                  disabled={!regressionInput.trim()}
                >
                  {/* TODO(guidance): Regression link button label has no copy in guidance/ui-copy.md. */}
                  Add regression
                </ActionButton>
              </form>
            ) : null}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Activity</CardTitle>
        </CardHeader>
        <CardContent className="px-0">
          {activity.length === 0 ? (
            <p className="text-fg-muted px-card py-6 text-sm">
              No release activity recorded yet.
            </p>
          ) : (
            <ul className="divide-line divide-y">
              {activity.map((event) => (
                <li
                  key={event.id}
                  className="px-card flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"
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
        </CardContent>
      </Card>

      <Dialog
        open={rollbackOpen}
        onOpenChange={(open) => {
          if (open) setRollbackOpen(true)
          else unsaved.requestLeave(() => setRollbackOpen(false))
        }}
      >
        <DialogContent>
          <form
            {...unsaved.formProps}
            onSubmit={handleRollback}
            className="space-y-4"
          >
            {unsaved.prompt}
            <DialogHeader>
              <DialogTitle>
                {rollbackTargetVersion
                  ? `Roll back to ${rollbackTargetVersion}`
                  : 'Roll back'}
              </DialogTitle>
              <DialogDescription>
                {`Redeploy ${rollbackTargetVersion ?? 'previous'}'s build to ${rollbackEnv}. Nothing is rebuilt.`}
              </DialogDescription>
            </DialogHeader>

            {rollbackError ? (
              <Callout tone="negative" role="alert">
                {rollbackError}
              </Callout>
            ) : null}

            <div className="space-y-2">
              <Label htmlFor="rollback-reason">Reason</Label>
              <Textarea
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

            <DialogFooter>
              <DialogClose
                render={<Button type="button" variant="secondary" />}
              >
                Cancel
              </DialogClose>
              <Button
                type="submit"
                loading={rollingBack}
                disabled={!rollbackReason.trim()}
              >
                {`Roll back to ${rollbackTargetVersion ?? ''}`}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}

/** Built once at module scope: action icons travel through the phone registry. */
const EDIT_ICON = createElement(Pencil, { 'aria-hidden': true })

/**
 * The release record's header actions (D05): Edit, for viewers who manage
 * releases, until the release ships.
 */
export function releaseRecordActions(release: {
  projectId: string
  releaseId: string
  canEdit: boolean
}): PageAction[] {
  if (!release.canEdit) return []
  return [
    {
      id: 'release.edit',
      kind: 'link',
      href: `/projects/${encodeURIComponent(release.projectId)}/releases/${encodeURIComponent(release.releaseId)}/edit`,
      label: 'Edit',
      icon: EDIT_ICON,
      placement: 'primary',
    },
  ]
}
