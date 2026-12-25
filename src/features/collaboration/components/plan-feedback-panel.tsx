'use client'

import { useEffect, useMemo, useState } from 'react'
import type { RichDoc } from '@876/projects/richdoc'
import { richDocToPlainText } from '@876/projects/richdoc'
import type { PlanFeedback } from '@876/projects/contracts'
import { planFeedbackClient } from '@/lib/client/plan-feedback'
import { Button } from '@/design-system/primitives/button'
import { Spinner } from '@/components/ui/components/spinner'
import { useUnsavedChanges } from '@/design-system/adaptive/form/use-unsaved-changes'

export type PlanFeedbackPanelProps = {
  projectId: string
  planId: string
  revisionId: string
  doc: RichDoc
  canEdit: boolean
  planTitle?: string
  revisionNumber?: number
  currentUserId?: string
}

function getDecisionBlockTitle(doc: RichDoc, blockId: string): string {
  const block = doc.blocks.find((b) => b.id === blockId)
  if (block?.type === 'decision') {
    return richDocToPlainText({
      schema: '876.richdoc',
      version: 1,
      blocks: [
        {
          id: 't',
          type: 'paragraph',
          data: { content: block.data.title },
        },
      ],
    })
  }
  return blockId
}

function getDecisionOptionLabel(
  doc: RichDoc,
  blockId: string,
  optionId: string
): string {
  const block = doc.blocks.find((b) => b.id === blockId)
  if (block?.type === 'decision') {
    const opt = block.data.options?.find((o) => o.id === optionId)
    if (opt?.label) return opt.label
  }
  return optionId
}

export function PlanFeedbackPanel({
  projectId,
  planId,
  revisionId,
  doc,
  canEdit,
  planTitle,
  revisionNumber,
}: PlanFeedbackPanelProps) {
  const unsaved = useUnsavedChanges()
  const [feedback, setFeedback] = useState<PlanFeedback[]>([])
  const [loading, setLoading] = useState(true)
  const [fetchError, setFetchError] = useState<string | null>(null)

  const [selectedBlockId, setSelectedBlockId] = useState<string>('')
  const [commentBody, setCommentBody] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)

  const [copyStatus, setCopyStatus] = useState('')

  // Headings and decision blocks in this revision
  const targetBlocks = useMemo(() => {
    return doc.blocks.flatMap((block) => {
      if (block.type === 'heading') {
        const text = richDocToPlainText({
          schema: '876.richdoc',
          version: 1,
          blocks: [
            {
              id: 't',
              type: 'paragraph',
              data: { content: block.data.content },
            },
          ],
        })
        return [
          {
            id: block.id,
            label: text ? `Heading: ${text}` : `Heading (${block.id})`,
          },
        ]
      }
      if (block.type === 'decision') {
        const text = richDocToPlainText({
          schema: '876.richdoc',
          version: 1,
          blocks: [
            {
              id: 't',
              type: 'paragraph',
              data: { content: block.data.title },
            },
          ],
        })
        return [
          {
            id: block.id,
            label: text ? `Decision: ${text}` : `Decision (${block.id})`,
          },
        ]
      }
      return []
    })
  }, [doc])

  const activeBlockId = selectedBlockId || targetBlocks[0]?.id || ''

  useEffect(() => {
    let cancelled = false
    const controller = new AbortController()

    planFeedbackClient
      .list(projectId, planId, { revisionId }, controller.signal)
      .then((res) => {
        if (cancelled) return
        if (res.error) {
          setFetchError(res.error.message)
        } else if (res.data) {
          setFeedback(res.data.data)
          setFetchError(null)
        }
        setLoading(false)
      })
      .catch((err: unknown) => {
        if (cancelled) return
        setFetchError(
          err instanceof Error ? err.message : 'Failed to load feedback.'
        )
        setLoading(false)
      })

    return () => {
      cancelled = true
      controller.abort()
    }
  }, [projectId, planId, revisionId])

  // Listen to external feedback events (e.g. from DecisionBlock)
  useEffect(() => {
    const handleCreated = (e: Event) => {
      const item = (e as CustomEvent<PlanFeedback>).detail
      if (item && item.revisionId === revisionId) {
        setFeedback((prev) => {
          if (prev.some((p) => p.id === item.id)) return prev
          const filtered = prev.filter(
            (p) =>
              !(
                p.kind === 'decision' &&
                p.blockId === item.blockId &&
                p.authorUserId === item.authorUserId
              )
          )
          return [...filtered, item]
        })
      }
    }
    window.addEventListener('plan-feedback:created', handleCreated)
    return () =>
      window.removeEventListener('plan-feedback:created', handleCreated)
  }, [revisionId])

  // Oldest first
  const sortedFeedback = useMemo(() => {
    return [...feedback].sort((a, b) => a.createdAt - b.createdAt)
  }, [feedback])

  const openCount = useMemo(() => {
    return feedback.filter((item) => !item.resolvedByRevisionId).length
  }, [feedback])

  const handleResolve = async (feedbackId: string) => {
    const res = await planFeedbackClient.resolve(
      projectId,
      planId,
      feedbackId,
      { revisionId }
    )
    if (res.error) {
      setSubmitError(res.error.message)
    } else if (res.data) {
      setFeedback((prev) =>
        prev.map((item) => (item.id === feedbackId ? res.data! : item))
      )
    }
  }

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!commentBody.trim() || !activeBlockId) return

    setSubmitting(true)
    setSubmitError(null)
    const res = await planFeedbackClient.create(projectId, planId, {
      revisionId,
      blockId: activeBlockId,
      kind: 'comment',
      payload: {
        contentFormat: 'markdown',
        body: commentBody.trim(),
      },
    })
    setSubmitting(false)

    if (res.error) {
      setSubmitError(res.error.message)
    } else if (res.data) {
      unsaved.markClean()
      setFeedback((prev) => [...prev, res.data!])
      setCommentBody('')
      window.dispatchEvent(
        new CustomEvent('plan-feedback:created', { detail: res.data })
      )
    }
  }

  const copyPrompt = async () => {
    const lines: string[] = []
    if (planTitle && planId) {
      lines.push(`Plan: ${planTitle} (${planId})`)
    }
    if (revisionNumber !== undefined) {
      lines.push(`Revision: ${revisionNumber}`)
    }

    const decisionBlocks = doc.blocks.filter(
      (b) => b.type === 'decision' && b.data.options?.length
    )
    for (const block of decisionBlocks) {
      if (block.type !== 'decision') continue
      const title = richDocToPlainText({
        schema: '876.richdoc',
        version: 1,
        blocks: [
          {
            id: 't',
            type: 'paragraph',
            data: { content: block.data.title },
          },
        ],
      })
      const userDecision = feedback
        .filter((f) => f.kind === 'decision' && f.blockId === block.id)
        .at(-1)
      let chosenLabel: string | undefined
      if (
        userDecision &&
        typeof userDecision.payload === 'object' &&
        userDecision.payload !== null &&
        'optionId' in userDecision.payload
      ) {
        const optId = String(
          (userDecision.payload as { optionId: string }).optionId
        )
        const opt = block.data.options?.find((o) => o.id === optId)
        chosenLabel = opt?.label ?? optId
      }
      if (!chosenLabel && typeof document !== 'undefined') {
        const mount = [
          ...document.querySelectorAll<HTMLElement>('[data-upgrade-for]'),
        ].find((el) => el.dataset.upgradeFor === `rd-${block.id}`)
        const checked = mount?.querySelector<HTMLInputElement>('input:checked')
        chosenLabel = checked?.dataset.decisionOptionLabel
      }
      lines.push(`${title}: ${chosenLabel ?? 'No option selected'}`)
    }

    const comments = feedback.filter((f) => f.kind === 'comment')
    for (const comment of comments) {
      const payload = comment.payload as { body?: string } | null
      if (payload?.body) {
        lines.push(
          `Comment on ${comment.blockId} (${comment.authorUserId}): ${payload.body}`
        )
      }
    }

    try {
      await navigator.clipboard.writeText(lines.join('\n'))
      setCopyStatus('Copied')
    } catch {
      setCopyStatus('Clipboard unavailable')
    }
  }

  return (
    <section aria-label="Plan feedback" className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-fg font-medium">Feedback ({openCount})</h2>
      </div>

      {fetchError ? (
        <p role="alert" className="text-bad text-small">
          {fetchError}
        </p>
      ) : null}

      {loading && feedback.length === 0 ? (
        <p className="text-fg-muted text-small">
          <Spinner aria-label="Loading feedback" />
        </p>
      ) : sortedFeedback.length === 0 ? (
        <p className="text-fg-muted text-small">
          No feedback yet for this revision.
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {sortedFeedback.map((item) => {
            const isResolved = Boolean(item.resolvedByRevisionId)
            let itemText = ''
            if (item.kind === 'decision') {
              const title = getDecisionBlockTitle(doc, item.blockId)
              const payload = item.payload as { optionId?: string } | null
              const optionLabel = payload?.optionId
                ? getDecisionOptionLabel(doc, item.blockId, payload.optionId)
                : 'Unknown option'
              itemText = `${title}: ${optionLabel}`
            } else if (item.kind === 'comment') {
              const payload = item.payload as { body?: string } | null
              itemText = payload?.body ?? ''
            }

            return (
              <li
                key={item.id}
                className="border-line text-small flex flex-col gap-1 border-b pb-3 last:border-b-0"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <a
                    href={`#rd-${item.blockId}`}
                    className="focus-visible:outline-info text-fg font-medium hover:underline"
                  >
                    {itemText}
                  </a>
                  {isResolved ? (
                    <span className="text-fg-muted text-caption">Resolved</span>
                  ) : null}
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-fg-muted text-caption">
                    {item.authorUserId}
                  </span>
                  {canEdit && !isResolved ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void handleResolve(item.id)}
                    >
                      Mark resolved
                    </Button>
                  ) : null}
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {/* Add comment form */}
      <form
        {...unsaved.formProps}
        onSubmit={(e) => void handleAddComment(e)}
        className="flex flex-col gap-2 pt-2"
      >
        {unsaved.prompt}
        <label
          htmlFor="feedback-block-select"
          className="text-fg-muted text-caption font-medium"
        >
          Target block
        </label>
        <select
          id="feedback-block-select"
          aria-label="Select block"
          value={activeBlockId}
          onChange={(e) => setSelectedBlockId(e.target.value)}
          className="border-line bg-frame text-fg text-small focus-visible:outline-info rounded-md border p-1.5"
        >
          {targetBlocks.map((b) => (
            <option key={b.id} value={b.id}>
              {b.label}
            </option>
          ))}
        </select>

        <label
          htmlFor="feedback-comment-body"
          className="text-fg-muted text-caption font-medium"
        >
          Comment
        </label>
        <textarea
          id="feedback-comment-body"
          aria-label="Comment text"
          rows={3}
          value={commentBody}
          onChange={(e) => setCommentBody(e.target.value)}
          placeholder="Add a comment…"
          className="border-line bg-frame text-fg text-small focus-visible:outline-info rounded-md border p-1.5"
        />

        {submitError ? (
          <p role="alert" className="text-bad text-small">
            {submitError}
          </p>
        ) : null}

        <Button
          type="submit"
          size="sm"
          loading={submitting}
          disabled={!commentBody.trim() || !activeBlockId}
        >
          Submit
        </Button>
      </form>

      {/* Copy as prompt */}
      <div className="flex flex-wrap items-center gap-3 pt-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void copyPrompt()}
        >
          Copy as prompt
        </Button>
        {copyStatus ? (
          <span role="status" className="text-fg-muted text-small">
            {copyStatus}
          </span>
        ) : null}
      </div>
    </section>
  )
}
