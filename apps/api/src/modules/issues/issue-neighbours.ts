import { z } from 'zod'

import type { ProjectsError } from '../../http/errors.js'

const anchorSchema = z.string().trim().min(1).max(160)

type Result<T> = { data: T; error: null } | { data: null; error: ProjectsError }
type IssueReference = { id: string; identifier: string }
type Neighbours = {
  previous: IssueReference | null
  next: IssueReference | null
}

/**
 * The Issue to step from, and the list it was opened from. The page belongs to
 * the caller, so its own cursor and size are not accepted.
 */
export function parseIssueNeighbourQuery(input: Record<string, unknown>) {
  const { anchor, limit, starting_after, ending_before, ...list } = input
  return { anchor: anchorSchema.parse(anchor), list }
}

/**
 * Reads one Issue on each side of the anchor through the list itself, so both
 * follow its view, sort, scope and access, and a step can cross a page.
 */
export async function readIssueNeighbours(
  anchor: string,
  readPage: (
    cursor: { starting_after: string } | { ending_before: string }
  ) => Promise<Result<{ items: readonly IssueReference[] }>>
): Promise<Result<Neighbours>> {
  const [before, after] = await Promise.all([
    readPage({ ending_before: anchor }),
    readPage({ starting_after: anchor }),
  ])
  if (before.error !== null) return before
  if (after.error !== null) return after
  return {
    data: {
      previous: reference(before.data.items.at(-1)),
      next: reference(after.data.items[0]),
    },
    error: null,
  }
}

function reference(issue: IssueReference | undefined): IssueReference | null {
  return issue ? { id: issue.id, identifier: issue.identifier } : null
}
