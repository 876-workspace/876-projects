export function createActorAttestedFetch(
  resolveActor: () => Promise<string | null>,
  fetchImpl: typeof fetch = globalThis.fetch.bind(globalThis)
): typeof fetch {
  return async (input, init) => {
    const membershipId = await resolveActor()
    const headers = new Headers(init?.headers)
    if (membershipId) headers.set('x-actor-membership-id', membershipId)
    else headers.delete('x-actor-membership-id')
    return fetchImpl(input, { ...init, headers })
  }
}
