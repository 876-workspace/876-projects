import { describe, expect, it, vi } from 'vitest'

import { sessionStatusFixture } from './session-fixture.js'
import { createKnownStatuses, readSessionState } from './session-state.js'

const answer = (revision: string) => ({
  data: sessionStatusFixture({ revision }),
  error: null,
})

describe('readSessionState', () => {
  it('sends what this client read last, per session and organization', async () => {
    const retrieveStatus = vi.fn(async (_org: string, id: string) => answer(id))
    const client = { retrieveStatus }
    await readSessionState(client, 'org_1', 'agex_1')
    await readSessionState(client, 'org_1', 'agex_1', {
      signal: AbortSignal.timeout(1_000),
    })
    await readSessionState(client, 'org_2', 'agex_1')
    await readSessionState({ retrieveStatus }, 'org_1', 'agex_1')
    const known = retrieveStatus.mock.calls.map(
      (call) =>
        (
          call as unknown as [string, string, { known?: { revision: string } }]
        )[2].known?.revision
    )
    expect(known).toEqual([undefined, 'agex_1', undefined, undefined])
  })

  it('uses the answer the caller kept', async () => {
    const retrieveStatus = vi.fn(async () => answer('rev_2'))
    const known = sessionStatusFixture({ revision: 'rev_1' })
    await readSessionState({ retrieveStatus }, 'org_1', 'agex_1', { known })
    expect(retrieveStatus).toHaveBeenCalledWith('org_1', 'agex_1', { known })
  })

  it('forgets the session read longest ago when it holds too many', () => {
    const statuses = createKnownStatuses(2)
    const keep = (id: string) => statuses.keep(id, sessionStatusFixture({ id }))
    keep('a')
    keep('b')
    keep('a')
    keep('c')
    expect(['a', 'b', 'c'].map((id) => statuses.get(id)?.id)).toEqual([
      'a',
      undefined,
      'c',
    ])
  })
})
