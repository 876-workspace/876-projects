type IssueReference = { id: string; identifier: string }

/** Only records already returned from the authorized, sorted collection page. */
export function issueNeighboursInPage(
  page: readonly IssueReference[],
  anchor: string
): { previous: IssueReference | null; next: IssueReference | null } | null {
  const index = page.findIndex((issue) => issue.id === anchor || issue.identifier === anchor)
  if (index < 0) return null

  function reference(issue: IssueReference | undefined) {
    return issue ? { id: issue.id, identifier: issue.identifier } : null
  }

  return {
    previous: reference(page[index - 1]),
    next: reference(page[index + 1]),
  }
}
