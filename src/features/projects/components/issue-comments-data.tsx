'use client'

import type { Comment, IssueEvent } from '@876/projects/contracts'
import type { ActivityAgentIdentity } from '@/features/projects/activity-agent'
import { IssueComments } from './issue-comments.js'
import type { RichDocEditorMember } from '@/features/richdoc/editor'
import { useMemo } from 'react'

import { ClientVisibleToggle } from '@/features/collaboration/components/client-visible-toggle'
import { commentsClient } from '@/lib/client'
import { createReferenceResolver } from '@/lib/client/references'

export function IssueCommentsData({
  issueRef,
  comments,
  events,
  agentLabels,
  agentActors,
  currentUserId,
  userLabels,
  members,
  visibilityById,
  visibilityBasePath,
  canToggleClientVisibility,
}: {
  issueRef: string
  comments: readonly Comment[]
  events?: readonly IssueEvent[]
  agentLabels?: Readonly<Record<string, string>>
  agentActors?: Readonly<Record<string, ActivityAgentIdentity>>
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
        events={events}
        agentLabels={agentLabels}
        agentActors={agentActors}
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
          <h3 className="text-fg text-small font-medium">Client visibility</h3>
          <ul className="flex flex-col gap-2">
            {toggleable.map((comment) => (
              <li
                key={comment.id}
                className="border-line bg-card flex flex-wrap items-center justify-between gap-2 rounded-[14px] border px-4 py-3"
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
