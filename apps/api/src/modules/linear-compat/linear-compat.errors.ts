import { GraphQLError, type GraphQLResolveInfo } from 'graphql'

import type { ProjectsError } from '../../http/errors.js'

export function pathOf(info: GraphQLResolveInfo): Array<string | number> {
  const out: Array<string | number> = []
  for (let cursor: GraphQLResolveInfo['path'] | undefined = info.path; cursor; cursor = cursor.prev)
    out.unshift(cursor.key)
  return out
}

export function unsupported(
  message: string,
  path: ReadonlyArray<string | number>
): GraphQLError {
  return new GraphQLError(`Unsupported: ${message}`, {
    extensions: { code: 'UNSUPPORTED', path: [...path] },
  })
}

export function badInput(message: string): GraphQLError {
  return new GraphQLError(message, { extensions: { code: 'BAD_USER_INPUT' } })
}

export function forbidden(message: string): GraphQLError {
  return new GraphQLError(message, { extensions: { code: 'FORBIDDEN' } })
}

/** Maps a native service error to a GraphQL error; never a silent null. */
export function fromProjectsError(error: ProjectsError): GraphQLError {
  const code = error.code.endsWith('-not-found')
    ? 'NOT_FOUND'
    : error.code === 'projects/forbidden'
      ? 'FORBIDDEN'
      : 'BAD_USER_INPUT'
  return new GraphQLError(error.message, {
    extensions: { code, projectsCode: error.code },
  })
}
