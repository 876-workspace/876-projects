'use client'

import type { DevelopmentLink } from '@876/projects/contracts'
import {
  ExternalLink,
  GitCommitVertical,
  RefreshCw,
  Copy,
  Plus,
  Trash,
  CheckCircle,
} from '@/components/ui/icons'
import { useState } from 'react'
import { useRouter } from 'next/navigation'

import type { PullRequestSummary } from '@876/projects/code'
import type { ShippedState } from '@/features/projects/releases/release-helpers'
import { ReleaseShippedPill } from '@/features/projects/releases/release-shipped-pill'
import { PullRequestCard } from './issue-pull-request-card'
import { RailSection } from '@/components/patterns/rail-section'
import { client } from '@/lib/client'
import { Button } from '@/design-system/primitives/button'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

const GROUPS = [
  { kind: 'branch', title: 'Branches' },
  { kind: 'pull-request', title: 'Pull requests' },
  { kind: 'commit', title: 'Commits' },
  { kind: 'deploy', title: 'Deployments' },
] as const

export function groupDevelopmentLinks(links: readonly DevelopmentLink[]) {
  return GROUPS.map((group) => ({
    ...group,
    links: links
      .filter((link) =>
        group.kind === 'deploy'
          ? link.kind === 'deploy' || link.kind === 'deployment'
          : link.kind === group.kind
      )
      .sort(
        (left, right) =>
          right.updatedAt - left.updatedAt || right.createdAt - left.createdAt
      ),
  })).filter((group) => group.links.length > 0)
}

export function tierLabel(tier: string | null | undefined): string | null {
  if (!tier) return null
  switch (tier) {
    case 'closing':
      return 'Closes issue'
    case 'non-closing':
      return 'Relates to issue'
    case 'relation':
      return 'Mentioned in comment'
    case 'skip':
      return 'Ignored'
    default:
      return tier
  }
}

function linkState(link: DevelopmentLink): string | null {
  const metadata = link.metadata
  const state =
    link.kind === 'pull-request' &&
    metadata?.draft === true &&
    link.state === 'open'
      ? 'Draft'
      : link.state === 'succeeded'
        ? 'Succeeded'
        : link.state === 'failed'
          ? 'Failed'
          : link.state
            ? link.state.charAt(0).toUpperCase() + link.state.slice(1)
            : null
  const checks =
    typeof metadata?.checkSummary === 'string' ? metadata.checkSummary : null
  return [state, checks].filter(Boolean).join(' · ') || null
}

const touchBtn =
  'focus-visible:outline-info border-line bg-raised text-fg hover:border-line-strong inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-md border px-3 text-xs font-medium focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50'

export function IssueDevelopmentLinksPanel({
  links,
  pullRequests = [],
  issueRef,
  branchName,
  canEdit = true,
  shippedState = null,
  showDiffs = false,
}: {
  links: readonly DevelopmentLink[]
  pullRequests?: readonly PullRequestSummary[]
  issueRef?: string
  branchName?: string
  canEdit?: boolean
  shippedState?: ShippedState | null
  showDiffs?: boolean
}) {
  const unsaved = useUnsavedChanges()
  const router = useRouter()
  const [showAll, setShowAll] = useState(false)
  const [copied, setCopied] = useState(false)
  const [creatingBranch, setCreatingBranch] = useState(false)
  const [reconciling, setReconciling] = useState(false)
  const [showLinkForm, setShowLinkForm] = useState(false)
  const [newLinkUrl, setNewLinkUrl] = useState('')
  const [newLinkKind, setNewLinkKind] = useState<
    'branch' | 'pull-request' | 'commit'
  >('pull-request')
  const [unlinkingId, setUnlinkingId] = useState<string | null>(null)
  const [actionMessage, setActionMessage] = useState<string | null>(null)

  const grouped = groupDevelopmentLinks(links)
  const pullRequest = grouped.find((group) => group.kind === 'pull-request')
    ?.links[0]
  const summary = pullRequest
    ? `${pullRequest.label ?? `PR #${pullRequest.externalId ?? ''}`} ${pullRequest.state ?? ''}`.trim()
    : links.length
      ? `${links.length} linked`
      : 'None'
  const visible = showAll
    ? grouped
    : grouped.map((group) => ({ ...group, links: group.links.slice(0, 3) }))

  const nameToCopy =
    branchName ?? (issueRef ? `${issueRef.toLowerCase()}-branch` : '')

  async function handleCopyBranch() {
    if (!nameToCopy) return
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(nameToCopy)
      }
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
      if (issueRef) {
        await client.code.branchCopied(issueRef).catch(() => {})
      }
    } catch {
      setActionMessage('Failed to copy branch name.')
    }
  }

  async function handleCreateBranch() {
    if (!issueRef) return
    setCreatingBranch(true)
    setActionMessage(null)
    try {
      const res = await client.code.createBranch(issueRef)
      if (res.error) {
        setActionMessage(res.error.message)
      } else {
        setActionMessage(`Branch ${res.data.name} created.`)
        router.refresh()
      }
    } catch {
      setActionMessage('Could not create branch. Please retry.')
    } finally {
      setCreatingBranch(false)
    }
  }

  async function handleReconcile() {
    if (!pullRequests.length) return
    setReconciling(true)
    setActionMessage(null)
    try {
      await Promise.all(
        pullRequests.map((pr) =>
          client.code.refresh(pr.repositoryId, pr.number)
        )
      )
      setActionMessage('Reconciled latest pull request state.')
      router.refresh()
    } catch {
      setActionMessage('Reconciliation failed.')
    } finally {
      setReconciling(false)
    }
  }

  async function handleAddLink(e: React.FormEvent) {
    e.preventDefault()
    if (!issueRef || !newLinkUrl.trim()) return
    setActionMessage(null)
    try {
      const res = await fetch(
        `/api/issues/${encodeURIComponent(issueRef)}/development-links`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            kind: newLinkKind,
            url: newLinkUrl.trim(),
          }),
        }
      )
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        setActionMessage(err.error?.message ?? 'Failed to link item.')
      } else {
        setNewLinkUrl('')
        setShowLinkForm(false)
        setActionMessage('Item linked.')
        unsaved.markClean()
        router.refresh()
      }
    } catch {
      setActionMessage('Failed to link item.')
    }
  }

  async function handleUnlink(linkId: string) {
    setUnlinkingId(linkId)
    setActionMessage(null)
    try {
      const res = await fetch(
        `/api/development-links/${encodeURIComponent(linkId)}`,
        { method: 'DELETE' }
      )
      if (!res.ok) {
        setActionMessage('Could not unlink item.')
      } else {
        setActionMessage(
          'Unlinked. Unlink sticks: this item will not be automatically re-linked on sync.'
        )
        router.refresh()
      }
    } catch {
      setActionMessage('Could not unlink item.')
    } finally {
      setUnlinkingId(null)
    }
  }

  return (
    <RailSection title="Development" summary={summary} defaultOpen>
      <div className="flex flex-col gap-3 text-xs">
        {/* Branch actions bar */}
        {issueRef ? (
          <div className="border-line bg-surface-muted/40 flex flex-wrap items-center gap-2 rounded-md border p-2">
            {nameToCopy ? (
              <button
                type="button"
                onClick={handleCopyBranch}
                className={touchBtn}
                title={`Copy branch: ${nameToCopy}`}
                aria-label="Copy branch"
              >
                {copied ? (
                  <>
                    <CheckCircle
                      aria-hidden="true"
                      className="text-success mr-1.5 size-4 shrink-0"
                    />
                    <span>Copied!</span>
                  </>
                ) : (
                  <>
                    <Copy
                      aria-hidden="true"
                      className="mr-1.5 size-4 shrink-0"
                    />
                    <span>Copy branch</span>
                  </>
                )}
              </button>
            ) : null}

            {canEdit ? (
              <Button
                variant={null}
                size={null}
                loading={creatingBranch}
                type="button"
                onClick={handleCreateBranch}

                className={touchBtn}
                aria-label="Create branch"
              >
                <GitCommitVertical
                  aria-hidden="true"
                  className="mr-1.5 size-4 shrink-0"
                />
                <span>Create branch</span>
              </Button>
            ) : null}

            {pullRequests.length > 0 ? (
              <Button
                variant={null}
                size={null}
                loading={reconciling}
                type="button"
                onClick={handleReconcile}

                className={touchBtn}
                aria-label="Reconcile pull requests"
              >
                <RefreshCw
                  aria-hidden="true"
                  className="mr-1.5 size-4 shrink-0"
                />
                <span>Reconcile</span>
              </Button>
            ) : null}

            {canEdit ? (
              <button
                type="button"
                onClick={() => setShowLinkForm((v) => !v)}
                className={touchBtn}
                aria-label="Link branch or pull request"
              >
                <Plus aria-hidden="true" className="mr-1.5 size-4 shrink-0" />
                <span>Link…</span>
              </button>
            ) : null}
          </div>
        ) : null}

        {/* Action feedback message */}
        {actionMessage ? (
          <div
            role="status"
            className="text-fg-muted border-line bg-raised text-caption rounded-md border p-2"
          >
            {actionMessage}
          </div>
        ) : null}

        {/* Manual link form */}
        {showLinkForm ? (
          <form
            {...unsaved.formProps}
            onSubmit={handleAddLink}
            className="border-line bg-raised flex flex-col gap-2 rounded-md border p-2.5"
          >
            {unsaved.prompt}
            <p className="text-fg text-caption font-medium">
              Link development item
            </p>
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="dev-link-kind"
                className="text-fg-muted text-caption"
              >
                Kind
              </label>
              <select
                id="dev-link-kind"
                value={newLinkKind}
                onChange={(e) =>
                  setNewLinkKind(
                    e.target.value as 'branch' | 'pull-request' | 'commit'
                  )
                }
                className="border-line bg-raised text-fg min-h-[44px] rounded border px-2 text-xs"
              >
                <option value="pull-request">Pull request</option>
                <option value="branch">Branch</option>
                <option value="commit">Commit</option>
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="dev-link-url"
                className="text-fg-muted text-caption"
              >
                URL
              </label>
              <input
                id="dev-link-url"
                type="url"
                placeholder="https://github.com/org/repo/pull/12"
                value={newLinkUrl}
                onChange={(e) => setNewLinkUrl(e.target.value)}
                required
                className="border-line bg-raised text-fg min-h-[44px] rounded border px-2 text-xs"
              />
            </div>
            <div className="flex items-center gap-2 pt-1">
              <button type="submit" className={touchBtn}>
                Add link
              </button>
              <button
                type="button"
                onClick={() => setShowLinkForm(false)}
                className={touchBtn}
              >
                Cancel
              </button>
            </div>
          </form>
        ) : null}

        {/* Note that unlink sticks */}
        <p className="text-fg-muted text-[11px] leading-tight">
          Unlink sticks: manually unlinked items will not be re-linked on sync.
        </p>

        {/* PR cards (stay as is) */}
        {pullRequests.map((pr) => (
          <div key={pr.id} className="space-y-1.5">
            {shippedState ? (
              <ReleaseShippedPill state={shippedState} surface="issue" />
            ) : null}
            <PullRequestCard pullRequest={pr} showDiffs={showDiffs} />
          </div>
        ))}

        {/* Grouped links (Branches, PRs, Commits, Deployments) */}
        {visible.map((group) => (
          <div key={group.kind} className="space-y-1">
            <p className="text-fg-muted text-caption py-1 font-medium">
              {group.title}
            </p>
            {group.links.map((link) => {
              const tier = tierLabel(link.tier)
              const targetBranch =
                typeof link.metadata?.targetBranch === 'string'
                  ? link.metadata.targetBranch
                  : null
              return (
                <div
                  key={link.id}
                  className="border-line bg-raised/50 flex min-h-[44px] min-w-0 flex-wrap items-center justify-between gap-2 rounded border px-2 py-1 text-xs"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <GitCommitVertical
                      aria-hidden="true"
                      className="text-fg-muted size-4 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <a
                        href={link.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="focus-visible:outline-info text-fg inline-flex min-h-[44px] items-center truncate rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
                      >
                        <span className="truncate">
                          {link.label ??
                            (link.kind === 'pull-request' && link.externalId
                              ? `#${link.externalId}`
                              : link.url)}
                        </span>
                        <ExternalLink
                          aria-hidden="true"
                          className="text-fg-muted ml-1 size-3.5 shrink-0"
                        />
                      </a>

                      {/* Plain words tier and target branch */}
                      <div className="text-fg-muted text-caption flex flex-wrap items-center gap-1.5">
                        {tier ? (
                          <span className="bg-surface-muted rounded px-1 py-0.5 font-medium">
                            {tier}
                          </span>
                        ) : null}
                        {targetBranch ? (
                          <span>Target: {targetBranch}</span>
                        ) : null}
                        {linkState(link) ? (
                          <span className="capitalize">{linkState(link)}</span>
                        ) : null}
                        {link.kind === 'pull-request' && shippedState ? (
                          <ReleaseShippedPill
                            state={shippedState}
                            surface="issue"
                          />
                        ) : null}
                      </div>
                    </div>
                  </div>

                  {canEdit ? (
                    <Button
                      variant={null}
                      size={null}
                      loading={unlinkingId === link.id}
                      type="button"
                      onClick={() => handleUnlink(link.id)}

                      className="focus-visible:outline-info text-fg-muted hover:text-danger inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded p-2 focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50"
                      title="Unlink (sticks: will not re-link automatically)"
                      aria-label={`Unlink ${link.label ?? link.externalId ?? 'item'}`}
                    >
                      <Trash aria-hidden="true" className="size-4 shrink-0" />
                    </Button>
                  ) : null}
                </div>
              )
            })}
          </div>
        ))}

        {grouped.some((group) => group.links.length > 3) ? (
          <button
            type="button"
            className="focus-visible:outline-info text-fg-muted hover:text-fg inline-flex min-h-[44px] cursor-pointer items-center rounded-md px-2 text-xs focus-visible:outline-2 focus-visible:outline-offset-2"
            onClick={() => setShowAll((value) => !value)}
          >
            {showAll ? 'Show fewer' : 'Show all'}
          </button>
        ) : null}
      </div>
    </RailSection>
  )
}
