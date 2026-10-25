import type { PortalDiscussionDetail } from '@876/projects/portal'

export type PortalReplyRow = {
  id: string
  body: string
  authorLabel: string
  ownerLabel: string | null
}

/** Only labels needed by these replies cross the portal boundary. */
export function portalReplyRows(
  posts: PortalDiscussionDetail['posts'],
  labels: Readonly<Record<string, string>>
): PortalReplyRow[] {
  return posts.map((post) => ({
    id: post.id,
    body: post.body,
    authorLabel:
      post.actor?.kind === 'agent'
        ? (post.actor.label ?? 'AI agent')
        : (labels[post.authorUserId ?? ''] ?? 'Team member'),
    ownerLabel:
      post.actor?.kind === 'agent'
        ? (labels[post.actor.ownerUserId ?? ''] ?? 'Project owner')
        : null,
  }))
}

export type PortalReplyPage = { items: PortalReplyRow[]; hasMore: boolean }
