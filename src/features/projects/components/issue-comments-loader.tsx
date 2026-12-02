import type { Comment, IssueEvent } from '@876/projects/contracts'
import type { ActivityAgentIdentity } from '@/features/projects/activity-agent'

import { IssueCommentsData } from '@/features/projects/components/issue-comments-data'
import { projects } from '@/lib/clients/projects'
import { listIssueCommentVisibility } from '@/lib/visibility'
import { loadMemberLabels } from '@/features/projects/member-labels'
import { Callout } from '@/design-system/data/callout'

/**
 * The server half of the comment thread. It sits inside the record's Suspense
 * boundary so the issue renders immediately and only the thread waits on I/O,
 * then hands the loaded comments to the client component that owns the editor.
 */
export async function IssueCommentsLoader({
  orgId,
  issueRef,
  currentUserId,
  canToggleClientVisibility,
  initialComments,
  events,
  agentLabels,
  agentActors,
  userLabels,
}: {
  orgId: string
  issueRef: string
  currentUserId?: string | null
  canToggleClientVisibility?: boolean
  initialComments?: readonly Comment[]
  events?: readonly IssueEvent[]
  agentLabels?: Readonly<Record<string, string>>
  agentActors?: Readonly<Record<string, ActivityAgentIdentity>>
  userLabels?: Readonly<Record<string, string>>
}) {
  const [members, result] = await Promise.all([
    userLabels
      ? Promise.resolve({ labels: userLabels })
      : loadMemberLabels(orgId),
    initialComments
      ? Promise.resolve({ data: { data: initialComments }, error: null })
      : projects.comments.list(orgId, issueRef),
  ])

  if (result.error) {
    return (
      <Callout
        tone="negative"
        role="alert"
        label="Comments could not be loaded"
      >
        {result.error.message}
      </Callout>
    )
  }

  if (canToggleClientVisibility !== true) {
    return (
      <IssueCommentsData
        issueRef={issueRef}
        comments={result.data?.data ?? []}
        events={events}
        agentLabels={agentLabels}
        agentActors={agentActors}
        currentUserId={currentUserId}
        userLabels={members.labels}
      />
    )
  }

  const visibilityById = await listIssueCommentVisibility(orgId, issueRef)
  return (
    <IssueCommentsData
      issueRef={issueRef}
      comments={result.data?.data ?? []}
      events={events}
      agentLabels={agentLabels}
      agentActors={agentActors}
      currentUserId={currentUserId}
      userLabels={members.labels}
      visibilityById={visibilityById}
      visibilityBasePath={`/api/issues/${encodeURIComponent(issueRef)}/comments`}
      canToggleClientVisibility
    />
  )
}
