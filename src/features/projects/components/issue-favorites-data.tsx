import 'server-only'

import Link from 'next/link'
import { IssueFavoriteButton } from './issue-favorite-button.js'
import {
  favoriteIssueReader,
  readFavoriteIssueIds,
  visibleFavoriteIssues,
} from '../issue-favorites.server.js'

export async function IssueFavoriteAction({
  orgId,
  userId,
  issueId,
  archived,
}: {
  orgId: string
  userId: string
  issueId: string
  archived: boolean
}) {
  try {
    if (!(await favoriteIssueReader())) return null
    const saved = await readFavoriteIssueIds(orgId, userId)
    if (!saved.data) return null
    const favorite = saved.data.ids.includes(issueId)
    if (!favorite && archived) return null
    return <IssueFavoriteButton issueId={issueId} favorite={favorite} />
  } catch {
    return null
  }
}

export async function IssueFavoritesSidebar({
  orgId,
  userId,
}: {
  orgId: string
  userId: string
}) {
  try {
    const issues = await visibleFavoriteIssues(orgId, userId)
    if (!issues.length) return null
    return (
      <section aria-label="Favorite Issues" className="mt-2 min-w-0">
        <h2 className="ds-nav-group-label">Favorites</h2>
        <ul>
          {issues.map((issue) => (
            <li key={issue.id} className="flex min-w-0 items-center">
              <Link
                href={`/issues/${encodeURIComponent(issue.identifier)}`}
                className="ds-nav-item min-w-0 flex-1"
                title={`${issue.identifier} ${issue.title}`}
              >
                <span className="truncate">{issue.title}</span>
              </Link>
              <IssueFavoriteButton
                issueId={issue.id}
                favorite
                sidebar
                issueTitle={issue.title}
              />
            </li>
          ))}
        </ul>
      </section>
    )
  } catch {
    return null
  }
}
