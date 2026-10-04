import { AppError } from '@876/ui/app-error'

import { IssueCommentsData } from '@/features/projects/components/issue-comments-data'
import { projects } from '@/lib/clients/projects'
import { listIssueCommentVisibility } from '@/lib/visibility'

/**
 * The server half of the comment thread. It sits inside the record's Suspense
 * boundary so the issue renders immediately and only the thread waits on I/O,
 * then hands the loaded comments to the client component that owns the editor.
 */
export async function IssueCommentsLoader({
  orgId,
  issueRef,
  variant = 'cards',
  userLabels = {},
  currentUserId,
  canToggleClientVisibility,
}: {
  orgId: string
  issueRef: string
  variant?: 'cards' | 'thread'
  userLabels?: Readonly<Record<string, string>>
  currentUserId?: string | null
  canToggleClientVisibility?: boolean
}) {
  const result = await projects.comments.list(orgId, issueRef)

  if (result.error) {
    return (
      <AppError
        title="Comments could not be loaded"
        error={result.error}
        variant="banner"
      />
    )
  }

  if (canToggleClientVisibility !== true) {
    return (
      <IssueCommentsData
        variant={variant}
        userLabels={userLabels}
        issueRef={issueRef}
        comments={result.data?.data ?? []}
        currentUserId={currentUserId}
      />
    )
  }

  const visibilityById = await listIssueCommentVisibility(orgId, issueRef)
  return (
    <IssueCommentsData
      variant={variant}
      userLabels={userLabels}
      issueRef={issueRef}
      comments={result.data?.data ?? []}
      currentUserId={currentUserId}
      visibilityById={visibilityById}
      visibilityBasePath={`/api/issues/${encodeURIComponent(issueRef)}/comments`}
      canToggleClientVisibility
    />
  )
}
