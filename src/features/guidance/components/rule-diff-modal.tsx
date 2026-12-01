'use client'

import { useState } from 'react'
import { cn } from '@/lib/utils'

import { computeLineDiff } from '../line-diff'
import { KEEP_VERSION_COMMAND } from '../shared-rules-utils'
import type { RepositoryRuleStatus, SharedRuleItem } from '../types'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/design-system/overlays/dialog'
import { Button } from '@/design-system/primitives/button'
import { Callout } from '@/design-system/data/callout'

type RuleDiffModalProps = {
  rule: SharedRuleItem | null
  statuses: readonly RepositoryRuleStatus[]
  canEdit: boolean
  onOpenChange: (open: boolean) => void
}

export function RuleDiffModal({
  rule,
  statuses,
  canEdit,
  onOpenChange,
}: RuleDiffModalProps) {
  const [selectedRepoId, setSelectedRepoId] = useState<string | null>(
    () => statuses[0]?.repositoryId ?? null
  )
  const [showSyncCommand, setShowSyncCommand] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [proposedMessage, setProposedMessage] = useState<string | null>(null)

  if (!rule || statuses.length === 0) return null

  const activeStatus =
    statuses.find((status) => status.repositoryId === selectedRepoId) ??
    statuses[0]!
  const diffLines = computeLineDiff(
    activeStatus.expectedMarkdown,
    activeStatus.observedMarkdown
  )

  async function handleProposeUpstream() {
    if (!rule || submitting) return
    setSubmitting(true)
    setError(null)
    setProposedMessage(null)

    try {
      const response = await fetch(
        `/api/guidance/${rule.id}/propose-upstream`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            repositoryId: activeStatus.repositoryId,
            repository: activeStatus.repositoryName,
            bodyMarkdown: activeStatus.observedMarkdown,
          }),
        }
      )
      const payload = (await response.json().catch(() => null)) as {
        error?: string
        data?: {
          revisionNumber?: number
          revision?: { revisionNumber?: number }
        }
      } | null

      if (!response.ok) {
        setError(payload?.error ?? 'Could not propose this edit.')
        return
      }

      const revisionNumber =
        payload?.data?.revisionNumber ?? payload?.data?.revision?.revisionNumber
      setProposedMessage(
        revisionNumber != null
          ? `Sent your edit of ${rule.slug} as draft revision ${revisionNumber}. A maintainer publishes it in 876 Projects.`
          : `Sent your edit of ${rule.slug} as a draft revision. A maintainer publishes it in 876 Projects.`
      )
    } catch {
      setError('Could not propose this edit.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {rule.slug} in {activeStatus.repositoryName}
          </DialogTitle>
        </DialogHeader>

        {statuses.length > 1 ? (
          <div className="flex flex-wrap gap-1.5" role="tablist">
            {statuses.map((status) => (
              <Button
                key={status.repositoryId}
                size="sm"
                variant={
                  status.repositoryId === activeStatus.repositoryId
                    ? 'default'
                    : 'outline'
                }
                onClick={() => {
                  setSelectedRepoId(status.repositoryId)
                  setError(null)
                  setProposedMessage(null)
                }}
              >
                {status.repositoryName}
              </Button>
            ))}
          </div>
        ) : null}

        {error ? (
          <Callout tone="negative" role="alert" label="Could not propose edit">
            {error}
          </Callout>
        ) : null}

        {proposedMessage ? (
          <Callout tone="info" role="status" label="Draft revision proposed">
            {proposedMessage}
          </Callout>
        ) : null}

        {showSyncCommand ? (
          <div className="border-line bg-surface-subtle rounded-control border p-3">
            <p className="text-caption text-fg-body mb-1.5">
              Run this in {activeStatus.repositoryName} to sync back to the 876
              version:
            </p>
            <pre className="text-caption text-fg overflow-x-auto font-mono">
              <code>{KEEP_VERSION_COMMAND}</code>
            </pre>
          </div>
        ) : null}

        <div
          aria-label="Rule diff"
          className="border-line bg-surface-subtle rounded-control max-h-80 overflow-auto border font-mono text-xs"
        >
          {diffLines.length === 0 ? (
            <p className="text-fg-muted p-4">No line differences found.</p>
          ) : (
            <div className="divide-line/60 divide-y">
              {diffLines.map((line, index) => (
                <div
                  key={`${line.type}-${index}`}
                  className={cn(
                    'flex items-start gap-2 px-3 py-0.5 whitespace-pre-wrap',
                    line.type === 'removed' && 'bg-bad-soft text-bad',
                    line.type === 'added' && 'bg-good-soft text-good'
                  )}
                >
                  <span className="text-fg-muted w-7 shrink-0 text-right select-none">
                    {line.oldLineNumber ?? ''}
                  </span>
                  <span className="text-fg-muted w-7 shrink-0 text-right select-none">
                    {line.newLineNumber ?? ''}
                  </span>
                  <span className="w-3 shrink-0 select-none">
                    {line.type === 'removed'
                      ? '-'
                      : line.type === 'added'
                        ? '+'
                        : ' '}
                  </span>
                  <span className="min-w-0 flex-1 break-words">
                    {line.text || ' '}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <DialogFooter className="flex-wrap">
          <Button variant="secondary" onClick={() => setShowSyncCommand(true)}>
            Keep 876 version (sync)
          </Button>
          {canEdit ? (
            <Button onClick={handleProposeUpstream} disabled={submitting}>
              {submitting ? 'Proposing…' : 'Propose this edit'}
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
