import type { Request } from 'express'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createFakeServiceAuthenticator,
  fakePrincipal,
} from '../../test/fake-service-auth.js'

const activityCompleted = vi.hoisted(() => ({ value: false }))

vi.mock('../../modules/agent-sessions/agent-session.activity.js', () => ({
  agentSessionActivity: vi.fn(async () => {
    await new Promise((resolve) => setTimeout(resolve, 15))
    activityCompleted.value = true
  }),
}))

import {
  authorizeAnyProjectsScope,
  authorizeProjectsScope,
  setServiceAuthenticatorForTests,
} from '../scoped-auth.js'

describe('scoped-auth agentSessionActivity awaiting', () => {
  afterEach(() => {
    setServiceAuthenticatorForTests(null)
    activityCompleted.value = false
  })

  it('awaits agentSessionActivity in authorizeProjectsScope before returning', async () => {
    setServiceAuthenticatorForTests(
      createFakeServiceAuthenticator({
        tok_1: fakePrincipal({
          scopes: ['projects.platform.manage'],
        }),
      })
    )

    const req = {
      header: () => 'tok_1',
    } as unknown as Request

    const decision = await authorizeProjectsScope(
      req,
      'projects.platform.manage'
    )
    expect(decision.ok).toBe(true)
    expect(activityCompleted.value).toBe(true)
  })

  it('awaits agentSessionActivity in authorizeAnyProjectsScope before returning', async () => {
    setServiceAuthenticatorForTests(
      createFakeServiceAuthenticator({
        tok_1: fakePrincipal({
          scopes: ['projects.platform.read'],
        }),
      })
    )

    const req = {
      header: () => 'tok_1',
    } as unknown as Request

    const decision = await authorizeAnyProjectsScope(req, [
      'projects.platform.read',
    ])
    expect(decision.ok).toBe(true)
    expect(activityCompleted.value).toBe(true)
  })
})
