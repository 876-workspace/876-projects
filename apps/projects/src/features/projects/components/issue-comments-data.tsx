'use client'

import type { Comment } from '@876/projects/contracts'
import { IssueComments } from './issue-comments'
import type { RichDocEditorMember } from '@876/projects-ui/richdoc/editor'
import { useMemo } from 'react'

import { ClientVisibleToggle } from '@/features/collaboration/components/client-visible-toggle'
import { commentsClient } from '@/lib/client'
import { createReferenceResolver } from '@/lib/client/references'

export function IssueCommentsData({
  issueRef,
  comments,
  currentUserId,
  userLabels,
  members,
  visibilityById,
  visibilityBasePath,
  canToggleClientVisibility,
}: {
  issueRef: string
  comments: readonly Comment[]
  currentUserId?: string | null
  userLabels?: Readonly<Record<string, string>>
  members?: readonly RichDocEditorMember[]
  visibilityById?: Readonly<Record<string, boolean>>
  visibilityBasePath?: string
  canToggleClientVisibility?: boolean
}) {
  const resolveReference = useMemo(() => createReferenceResolver(), [])
  const visibilityBase = (visibilityBasePath ?? '').replace(/\/+$/, '')
  const toggleable =
    canToggleClientVisibility === true &&
    visibilityBasePath !== undefined &&
    visibilityById !== undefined
      ? comments.filter((comment) => visibilityById[comment.id] !== undefined)
      : []
  return (
    <div className="space-y-4">
      <IssueComments
        comments={comments}
        currentUserId={currentUserId}
        userLabels={userLabels}
        members={members}
        onCreateComment={(input) =>
          commentsClient.create({ issueRef, ...input })
        }
        onUpdateComment={(commentId, input) =>
          commentsClient.update(commentId, { issueRef, ...input })
        }
        onDeleteComment={(commentId) =>
          commentsClient.delete(commentId, issueRef)
        }
        resolveReference={resolveReference}
      />
      {toggleable.length > 0 ? (
        <section
          data-slot="comment-visibility-list"
          aria-label="Comment client visibility"
          className="space-y-2"
        >
          <h3 className="text-fg text-[13px] font-medium">Client visibility</h3>
          <ul className="flex flex-col gap-2">
            {toggleable.map((comment) => (
              <li
                key={comment.id}
                className="border-line bg-surface flex flex-wrap items-center justify-between gap-2 rounded-[14px] border px-4 py-3"
              >
                <span className="text-fg-muted max-w-md truncate text-xs">
                  {comment.body.slice(0, 80)}
                </span>
                <ClientVisibleToggle
                  endpoint={`${visibilityBase}/${encodeURIComponent(comment.id)}/visibility`}
                  initialVisible={visibilityById?.[comment.id] ?? false}
                  label={`Comment ${comment.id}`}
                />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  )
}
