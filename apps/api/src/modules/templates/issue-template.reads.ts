import * as repository from './templates.repository.js'

/** Issue template row by id, for callers outside the templates module. */
export function retrieveIssueTemplate(
  ...args: Parameters<typeof repository.retrieveIssueTemplate>
) {
  return repository.retrieveIssueTemplate(...args)
}
