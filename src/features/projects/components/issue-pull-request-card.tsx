'use client'

import type { PullRequestFiles, PullRequestSummary } from '@876/projects/code'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

import { Badge } from '@/components/ui/components/badge'
import { ExternalLink } from '@/components/ui/icons'
import { client } from '@/lib/client'
import { ActionButton } from '@/design-system/primitives/action-button'

type Variant =
  | 'default'
  | 'secondary'
  | 'destructive'
  | 'info'
  | 'success'
  | 'warning'
  | 'outline'

const control =
  'focus-visible:outline-info border-line bg-raised text-fg hover:border-line-strong inline-flex min-h-11 cursor-pointer items-center justify-center rounded-md border px-3 text-xs font-medium focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50'

export function formatUtc(seconds: number | null) {
  return seconds === null
    ? null
    : `${new Date(seconds * 1000).toISOString().replace('T', ' ').slice(0, 16)} UTC`
}

export function stateBadge(pr: PullRequestSummary): [string, Variant] {
  if (pr.state === 'merged') return ['Merged', 'info']
  if (pr.state === 'closed') return ['Closed', 'secondary']
  return pr.draft ? ['Draft', 'secondary'] : ['Open', 'outline']
}

export function checksBadge(pr: PullRequestSummary): [string, Variant] {
  if (pr.checksState === 'FAILING')
    return [`Checks failing (${pr.checks.failed})`, 'destructive']
  if (pr.checksState === 'PENDING')
    return [`Checks running (${pr.checks.pending})`, 'warning']
  if (pr.checksState === 'PASSING') return ['Checks passing', 'success']
  return [
    pr.checksState === 'CANCELLED' ? 'Checks cancelled' : 'Checks unknown',
    'secondary',
  ]
}

/** GitHub review state, always labelled as GitHub's, never as 876 verification. */
export function reviewBadge(pr: PullRequestSummary): [string, Variant] {
  switch (pr.reviewState) {
    case 'APPROVED':
      return ['Approved in GitHub', 'success']
    case 'CHANGES_REQUESTED':
      return ['Changes requested in GitHub', 'destructive']
    case 'MIXED':
      return ['Mixed reviews in GitHub', 'warning']
    case 'PENDING':
      return ['Review pending in GitHub', 'warning']
    default:
      return ['No reviews in GitHub', 'secondary']
  }
}

export function verificationBadge(pr: PullRequestSummary): [string, Variant] {
  switch (pr.verification.state) {
    case 'passed':
      return ['Verified in 876', 'success']
    case 'failed':
      return ['Verification failed in 876', 'destructive']
    case 'pending':
      return ['Verification pending in 876', 'warning']
    default:
      return ['876 verification not required', 'secondary']
  }
}

export function readinessBadge(pr: PullRequestSummary): [string, Variant] {
  if (pr.readiness.state === 'merged') return ['Merged', 'info']
  if (pr.readiness.state === 'ready') return ['Ready to merge', 'success']
  return [`Blocked (${pr.readiness.blockers.length})`, 'destructive']
}

function Pill({ value }: { value: [string, Variant] }) {
  return <Badge variant={value[1]}>{value[0]}</Badge>
}

export function PullRequestCard({
  pullRequest: pr,
  showDiffs = false,
}: {
  pullRequest: PullRequestSummary
  /** The git diffs module is on: offer the changed file list. */
  showDiffs?: boolean
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [files, setFiles] = useState<PullRequestFiles | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const panelId = `pr-${pr.id}-details`

  async function run(
    action: () => Promise<{
      error?: { message: string; description?: string } | null
    }>,
    ok: string
  ) {
    setBusy(true)
    setMessage('')
    try {
      const result = await action()
      if (result.error) {
        setMessage(
          [result.error.message, result.error.description]
            .filter(Boolean)
            .join(' ')
        )
      } else {
        setMessage(ok)
        setConfirming(false)
        router.refresh()
      }
    } catch {
      setMessage('The request failed. Please retry.')
    } finally {
      setBusy(false)
    }
  }

  async function loadFiles() {
    setBusy(true)
    try {
      const result = await client.code.files(pr.repositoryId, pr.number)
      if (result.error || !result.data)
        setMessage(
          result.error?.message ?? 'Changed files could not be loaded.'
        )
      else setFiles(result.data)
    } catch {
      setMessage('Changed files could not be loaded.')
    } finally {
      setBusy(false)
    }
  }

  const activity = formatUtc(pr.latestActivityAt)
  const synced = formatUtc(pr.syncedAt)
  const stats = pr.stats
  return (
    <section
      aria-label={`Pull request #${pr.number}`}
      className="border-line space-y-2 rounded-md border p-2.5"
    >
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        <a
          href={pr.url}
          target="_blank"
          rel="noopener noreferrer"
          className="focus-visible:outline-info text-fg inline-flex min-h-11 min-w-0 flex-1 items-center gap-1 rounded-sm text-xs font-medium hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          <span className="truncate">
            #{pr.number} {pr.title ?? ''}
          </span>
          <ExternalLink aria-hidden="true" className="size-3.5 shrink-0" />
          <span className="sr-only">Open in GitHub</span>
        </a>
      </div>
      <div className="flex flex-wrap gap-1">
        <Pill value={stateBadge(pr)} />
        <Pill value={checksBadge(pr)} />
        <Pill value={reviewBadge(pr)} />
        <Pill value={verificationBadge(pr)} />
        <Pill value={readinessBadge(pr)} />
      </div>
      {pr.stale ? (
        <p role="status" className="text-fg-muted text-caption">
          This data may be out of date
          {pr.readiness.blockers.some((b) => b.code === 'mergeability-unknown')
            ? '; GitHub is still computing mergeability'
            : ''}
          .
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={control}
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((value) => !value)}
        >
          {open ? 'Hide details' : 'Show details'}
        </button>
        <a
          href={pr.url}
          target="_blank"
          rel="noopener noreferrer"
          className={control}
        >
          Open in GitHub
        </a>
      </div>
      {open ? (
        <div id={panelId} className="space-y-3 text-xs">
          {pr.readiness.blockers.length ? (
            <div>
              <h4 className="font-medium">Blockers</h4>
              <ul className="list-disc space-y-0.5 pl-4">
                {pr.readiness.blockers.map((item) => (
                  <li key={item.code}>{item.message}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {pr.readiness.warnings.length ? (
            <div>
              <h4 className="font-medium">Warnings</h4>
              <ul className="list-disc space-y-0.5 pl-4">
                {pr.readiness.warnings.map((item) => (
                  <li key={item.code}>{item.message}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {pr.checks.unresolved.length ? (
            <div>
              <h4 className="font-medium">Checks needing attention</h4>
              <ul className="space-y-0.5">
                {pr.checks.unresolved.map((check) => (
                  <li key={`${check.name}-${check.status}`}>
                    {check.url ? (
                      <a
                        href={check.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-info underline"
                      >
                        {check.name}
                      </a>
                    ) : (
                      check.name
                    )}{' '}
                    <span className="text-fg-muted">({check.status})</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <div>
            <h4 className="font-medium">Reviews in GitHub</h4>
            {pr.reviewers.length ? (
              <ul className="space-y-0.5">
                {pr.reviewers.map((reviewer) => (
                  <li key={reviewer.login}>
                    @{reviewer.login}:{' '}
                    {reviewer.state.replaceAll('_', ' ').toLowerCase()}
                    {reviewer.bot ? ' (bot)' : ''}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-fg-muted">No reviewers.</p>
            )}
          </div>
          <p>
            Verified in 876: {verificationBadge(pr)[0]}. GitHub approval and
            checks do not count as 876 verification.
          </p>
          <p>
            {pr.commentCount} comment{pr.commentCount === 1 ? '' : 's'}
            {activity ? `, latest activity ${activity}` : ''}.
            {stats.changedFiles !== null
              ? ` ${stats.changedFiles} file${stats.changedFiles === 1 ? '' : 's'} changed, +${stats.additions ?? 0} -${stats.deletions ?? 0}.`
              : ''}
          </p>
          {pr.previews.length ? (
            <ul className="space-y-0.5">
              {pr.previews.map((preview) => (
                <li key={`${preview.provider}-${preview.environment}`}>
                  <a
                    href={preview.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-info underline"
                  >
                    Preview: {preview.environment} ({preview.provider})
                  </a>
                </li>
              ))}
            </ul>
          ) : null}
          <div>
            {files ? (
              <>
                <h4 className="font-medium">Changed files</h4>
                <ul className="space-y-0.5 break-all">
                  {files.files.map((file) => (
                    <li key={file.filename}>
                      {file.filename} ({file.status}, +{file.additions} -
                      {file.deletions})
                    </li>
                  ))}
                </ul>
                {files.truncated ? (
                  <p className="text-fg-muted">
                    Showing the first {files.limit} files. Open GitHub for the
                    rest.
                  </p>
                ) : null}
              </>
            ) : showDiffs ? (
              <ActionButton
                variant={null}
                size={null}
                busy={busy}
                type="button"
                className={control}

                onClick={loadFiles}
              >
                Show changed files
              </ActionButton>
            ) : null}
          </div>
          <p className="text-fg-muted">
            {synced ? `Last synced ${synced}.` : 'Not synced yet.'}
          </p>
          <div className="flex flex-wrap gap-2">
            <ActionButton
              variant={null}
              size={null}
              busy={busy}
              type="button"
              className={control}

              onClick={() =>
                run(
                  () => client.code.refresh(pr.repositoryId, pr.number),
                  'Refreshed from GitHub.'
                )
              }
            >
              Refresh from GitHub
            </ActionButton>
            {pr.merge.available && !confirming ? (
              <button
                type="button"
                className={control}
                disabled={busy}
                onClick={() => setConfirming(true)}
              >
                Merge pull request
              </button>
            ) : null}
          </div>
          {confirming && pr.headSha ? (
            <div
              role="group"
              aria-label="Confirm merge"
              className="border-line space-y-2 rounded-md border p-2"
            >
              <p>
                Merge #{pr.number} at commit {pr.headSha.slice(0, 7)} into{' '}
                {pr.baseBranch ?? 'the base branch'}? This cannot be undone from
                Projects.
              </p>
              <div className="flex flex-wrap gap-2">
                <ActionButton
                  variant={null}
                  size={null}
                  busy={busy}
                  type="button"
                  className={control}

                  onClick={() =>
                    run(
                      () =>
                        client.code.merge(pr.repositoryId, pr.number, {
                          expectedHeadSha: pr.headSha as string,
                        }),
                      'Merged.'
                    )
                  }
                >
                  Confirm merge
                </ActionButton>
                <button
                  type="button"
                  className={control}
                  disabled={busy}
                  onClick={() => setConfirming(false)}
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
      <p
        role="status"
        aria-live="polite"
        className="text-fg-muted text-caption empty:hidden"
      >
        {message}
      </p>
    </section>
  )
}
