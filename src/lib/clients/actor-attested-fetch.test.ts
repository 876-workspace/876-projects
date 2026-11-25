import { describe, expect, it, vi } from 'vitest'
import { createActorAttestedFetch } from './actor-attested-fetch.js'

describe('createActorAttestedFetch', () => {
  it('sets the server-resolved Membership over a supplied actor header', async () => {
    const received: (RequestInit | undefined)[] = []
    const fetchImpl: typeof fetch = async (_input, init) => {
      received.push(init)
      return new Response(null, { status: 204 })
    }
    const fetchWithActor = createActorAttestedFetch(
      async () => 'mem_verified',
      fetchImpl
    )

    await fetchWithActor('https://projects.test/v1/issues', {
      headers: { 'x-actor-membership-id': 'mem_untrusted' },
    })

    expect(new Headers(received[0]?.headers).get('x-actor-membership-id')).toBe(
      'mem_verified'
    )
  })

  it('removes any caller supplied actor when Core cannot resolve a Membership', async () => {
    const received: (RequestInit | undefined)[] = []
    const fetchImpl: typeof fetch = async (_input, init) => {
      received.push(init)
      return new Response(null, { status: 204 })
    }
    const fetchWithActor = createActorAttestedFetch(async () => null, fetchImpl)
    const init = { headers: { 'x-actor-membership-id': 'explicit' } }

    await fetchWithActor('https://projects.test/v1/issues', init)

    const sentHeaders = new Headers(received[0]?.headers)
    expect(sentHeaders.has('x-actor-membership-id')).toBe(false)
  })
})

describe('createActorAttestedFetch session token', () => {
  it('sends the resolved session token and drops a supplied one', async () => {
    const received: (RequestInit | undefined)[] = []
    const fetchImpl: typeof fetch = async (_input, init) => {
      received.push(init)
      return new Response(null, { status: 204 })
    }
    const withToken = createActorAttestedFetch(
      async () => null,
      fetchImpl,
      async () => 'tok_server'
    )
    await withToken('https://projects.test/v1/x', {
      headers: { 'x-actor-session-token': 'tok_forged' },
    })
    expect(new Headers(received[0]?.headers).get('x-actor-session-token')).toBe(
      'tok_server'
    )
    const without = createActorAttestedFetch(async () => null, fetchImpl)
    await without('https://projects.test/v1/x', {
      headers: { 'x-actor-session-token': 'tok_forged' },
    })
    expect(new Headers(received[1]?.headers).has('x-actor-session-token')).toBe(
      false
    )
  })
})
