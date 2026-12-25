import * as repository from './projects.repository.js'

/** Project row by id, for callers that must not import the projects repository. */
export function retrieveProjectRecord(
  ...args: Parameters<typeof repository.retrieve>
) {
  return repository.retrieve(...args)
}
