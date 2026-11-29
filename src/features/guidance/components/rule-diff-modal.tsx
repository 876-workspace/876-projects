'use client'

import { useState } from 'react'

import {
  ProjectsDialog,
  ProjectsDialogContent,
  ProjectsDialogFooter,
  ProjectsDialogHeader,
  ProjectsDialogTitle,
} from '@/design-system/overlays/projects-dialog'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import { ProjectsNotice } from '@/design-system/surfaces/projects-notice'
import { cn } from '@/lib/utils'

import { computeLineDiff } from '../line-diff'
import { KEEP_VERSION_COMMAND } from '../shared-rules-utils'
import type { RepositoryRuleStatus, SharedRuleItem } from '../types'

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
        payload?.data?.revisionNumber ??
        payload?.data?.revision?.revisionNumber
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
    <ProjectsDialog open onOpenChange={onOpenChange}>
      <ProjectsDialogContent className="sm:max-w-2xl">
        <ProjectsDialogHeader>
          <ProjectsDialogTitle>
            {rule.slug} in {activeStatus.repositoryName}
          </ProjectsDialogTitle>
        </ProjectsDialogHeader>

        {statuses.length > 1 ? (
          <div className="flex flex-wrap gap-1.5" role="tablist">
            {statuses.map((status) => (
              <ProjectsButton
                key={status.repositoryId}
                size="sm"
                variant={
                  status.repositoryId === activeStatus.repositoryId
                    ? 'primary'
                    : 'outline'
                }
                onClick={() => {
                  setSelectedRepoId(status.repositoryId)
                  setError(null)
                  setProposedMessage(null)
                }}
              >
                {status.repositoryName}
              </ProjectsButton>
            ))}
          </div>
        ) : null}

        {error ? (
          <ProjectsNotice title="Could not propose edit" description={error} />
        ) : null}

        {proposedMessage ? (
          <ProjectsNotice
            tone="info"
            title="Draft revision proposed"
            description={proposedMessage}
          />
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
                  <span className="text-fg-subtle w-7 shrink-0 text-right select-none">
                    {line.oldLineNumber ?? ''}
                  </span>
                  <span className="text-fg-subtle w-7 shrink-0 text-right select-none">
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

        <ProjectsDialogFooter className="flex-wrap">
          <ProjectsButton
            variant="secondary"
            onClick={() => setShowSyncCommand(true)}
          >
            Keep 876 version (sync)
          </ProjectsButton>
          {canEdit ? (
            <ProjectsButton
              variant="primary"
              onClick={handleProposeUpstream}
              disabled={submitting}
            >
              {submitting ? 'Proposing…' : 'Propose this edit'}
            </ProjectsButton>
          ) : null}
        </ProjectsDialogFooter>
      </ProjectsDialogContent>
    </ProjectsDialog>
  )
}
