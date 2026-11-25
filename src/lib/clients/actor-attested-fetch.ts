/**
 * Adds the server-resolved actor to every Projects API call: the Membership
 * (applies project and team access) and, when the signed-in user's session token
 * is known, that token, which the API verifies before it treats the caller as a
 * person. Caller-supplied values for either header are always replaced or removed.
 */
export function createActorAttestedFetch(
  resolveActor: () => Promise<string | null>,
  fetchImpl: typeof fetch = globalThis.fetch.bind(globalThis),
  resolveSessionToken: () => Promise<string | null> = async () => null
): typeof fetch {
  return async (input, init) => {
    const membershipId = await resolveActor()
    const sessionToken = await resolveSessionToken()
    const headers = new Headers(init?.headers)
    if (membershipId) headers.set('x-actor-membership-id', membershipId)
    else headers.delete('x-actor-membership-id')
    if (sessionToken) headers.set('x-actor-session-token', sessionToken)
    else headers.delete('x-actor-session-token')
    return fetchImpl(input, { ...init, headers })
  }
}
