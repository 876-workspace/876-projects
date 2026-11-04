import { describe, expect, it, vi } from 'vitest'

const guards = vi.hoisted(() => [] as { module: string; permission: string }[])
vi.mock('../../../http/session-auth.js', () => ({
  requireInternalKeyOrSession: (requirement: {
    module: string
    permission: string
  }) => {
    const middleware = Object.assign(() => undefined, { requirement })
    guards.push(requirement)
    return middleware
  },
  getSessionUserId: vi.fn(),
}))

const { createCodeRouter } = await import('../code.routes.js')

type Layer = {
  route?: {
    path: string
    methods: Record<string, boolean>
    stack: { handle: { requirement?: unknown } }[]
  }
}

function requirementFor(method: string, path: string) {
  const layers = (createCodeRouter() as unknown as { stack: Layer[] }).stack
  const layer = layers.find(
    (l) => l.route?.path === path && l.route.methods[method]
  )
  return layer?.route?.stack
    .map((s) => s.handle.requirement)
    .find((r) => r !== undefined)
}

describe('automation settings routes', () => {
  it('guard shadow results with the automation module', () => {
    expect(requirementFor('get', '/code/automation/shadow-results')).toEqual({
      module: 'automation',
      permission: 'projects.view',
    })
  })
  it('guard suggested rules with automation and projects.edit', () => {
    expect(requirementFor('post', '/code/automation/suggested-rules')).toEqual({
      module: 'automation',
      permission: 'projects.edit',
    })
  })
  it('guards project pull request reads with projects.view', () => {
    expect(
      requirementFor(
        'get',
        '/projects/:projectId/code/pull-requests/:pullRequestId'
      )
    ).toEqual({
      module: 'projects',
      permission: 'projects.view',
    })
  })
})
