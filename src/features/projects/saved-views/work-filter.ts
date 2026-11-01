import {
  ISSUE_FILTER_MAX_CONDITIONS,
  createIssueFilter,
  issueFilterSchema,
  type IssueFilter,
  type IssueFilterGroup,
} from '@876/projects/contracts'

/**
 * Builds the filter a Work-tab "Save view" stores. Always a valid
 * `IssueFilter` (`v: 1` with `kind` nodes). Scalar page state that the list
 * query carries outside the filter (My work's `assignee`, the Team chip's
 * `team`) is serialized as conditions so the saved view reproduces the page.
 */
export function buildSaveableIssueFilter(input: {
  filter?: unknown
  assignee?: string
  team?: string
}): IssueFilter {
  const children: IssueFilterGroup['children'] = []
  const parsed = issueFilterSchema.safeParse(input.filter)
  if (parsed.success) {
    const { root } = parsed.data
    if (root.op === 'and') children.push(...root.children)
    else if (root.children.length > 0) children.push(root)
  }
  if (input.assignee)
    children.push({
      kind: 'condition',
      field: 'assignee',
      operator: 'is',
      value: input.assignee,
    })
  if (input.team)
    children.push({
      kind: 'condition',
      field: 'team',
      operator: 'is',
      value: input.team,
    })
  const filter = createIssueFilter(
    children.slice(0, ISSUE_FILTER_MAX_CONDITIONS)
  )
  return issueFilterSchema.safeParse(filter).success
    ? filter
    : createIssueFilter()
}
