import type { Runtime } from './runtime.js'

const PROJECTS_AUDIENCE = 'projects' as const

/**
 * Auth headers for one request: the signed-in user's bearer when the runtime
 * carries an access token (native session client), otherwise the first-party
 * service credential. `undefined` means the client was built with neither.
 */
export async function credentialHeaders(runtime: Runtime) {
  if (runtime.accessToken)
    return {
      data: { authorization: `Bearer ${runtime.accessToken}` },
      error: null,
    }
  return runtime.credential?.headersFor(PROJECTS_AUDIENCE)
}
