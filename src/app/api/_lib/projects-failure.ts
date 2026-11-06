import 'server-only'

import { apiJson } from '@876/projects/shared/core/api'

import { projectsErrorStatus } from './error-status'

/**
 * Maps a failed Projects SDK result onto the browser envelope, keeping the
 * Projects code so the client can tell a revision conflict from other errors.
 */
export function projectsFailure(error: { code: string; message: string }) {
  return apiJson(
    { error: error.message },
    { status: projectsErrorStatus(error.code), code: error.code }
  )
}
