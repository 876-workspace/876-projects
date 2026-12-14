const TITLE_LIMIT = 300
const ID = /^[a-z0-9_-]{1,128}$/i

type Params = Record<string, string | string[] | undefined>

export type IssueCreationDefaults = {
  workspace: string
  title?: string
  project?: string
  template?: string
  invalid?: boolean
}

export function readIssueCreationLink(
  query: Params
): IssueCreationDefaults | null {
  if (query.compose !== '1') return null
  function id(value: Params[string]) {
    return typeof value === 'string' && ID.test(value) ? value : undefined
  }
  return {
    workspace: id(query.workspace) ?? '',
    title:
      typeof query.title === 'string'
        ? query.title.trim().slice(0, TITLE_LIMIT)
        : undefined,
    project: id(query.project),
    template: id(query.template),
    invalid:
      (query.project !== undefined && !id(query.project)) ||
      (query.template !== undefined && !id(query.template)) ||
      Array.isArray(query.title),
  }
}

export function issueCreationLink(
  origin: string,
  defaults: IssueCreationDefaults
) {
  const url = new URL('/issues/new', origin)
  url.searchParams.set('compose', '1')
  url.searchParams.set('workspace', defaults.workspace)
  if (defaults.project && ID.test(defaults.project))
    url.searchParams.set('project', defaults.project)
  if (defaults.template && ID.test(defaults.template))
    url.searchParams.set('template', defaults.template)
  const title = defaults.title?.trim().slice(0, TITLE_LIMIT)
  if (title) url.searchParams.set('title', title)
  return url.toString()
}
