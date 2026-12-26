import { issueViews, type ResourceViewsDefinition } from '@876/projects/views'

/**
 * Where a list of Issues stands. All of them run the same views.
 *
 * - `issues`: a page of its own, for the workspace or a project.
 * - `board`: the same page at `/board`, which opens as a board.
 * - `section`: part of another record's page. It opens on every Issue of that
 *   record and has no saved views of its own.
 */
export type IssueListKind = 'issues' | 'board' | 'section'

const RESOURCES: Record<IssueListKind, ResourceViewsDefinition> = {
  issues: issueViews,
  board: { ...issueViews, layouts: ['board', 'table', 'list'] },
  section: { ...issueViews, defaultView: 'all' },
}

export const issueListResource = (kind: IssueListKind) => RESOURCES[kind]
