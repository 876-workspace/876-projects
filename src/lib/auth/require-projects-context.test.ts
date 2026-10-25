import type { AccessContext } from '@876/projects/shared/core/access/index'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ resolve: vi.fn() }))
vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`)
  },
}))
vi.mock('./context.js', () => ({
  getProjectsContextResult: async () => ({
    status: 'ok',
    context: { userId: 'usr_1', orgId: 'org_1' },
  }),
}))
vi.mock('./access-context.js', async () => ({
  ...(await vi.importActual<typeof import('./access-context.js')>(
    './access-context.js'
  )),
  resolveAccessContext: mocks.resolve,
}))
import { requireAppAccess } from './require-projects-context.js'

let context: AccessContext
beforeEach(() => {
  context = {
    subject: { userId: 'usr_1' },
    modules: ['reports', 'time-tracking'],
    permissions: ['projects.view'],
    features: [],
    experiments: {},
  }
  mocks.resolve.mockImplementation(async () => ({ status: 'ok', context }))
})

async function redirectOf(promise: Promise<unknown>): Promise<string | null> {
  try {
    await promise
    return null
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    return message.startsWith('NEXT_REDIRECT:')
      ? message.slice('NEXT_REDIRECT:'.length)
      : null
  }
}

describe('requireAppAccess', () => {
  it('requires every listed module for a composed report surface', async () => {
    await expect(
      requireAppAccess({
        module: ['reports', 'time-tracking'],
        permission: 'projects.view',
      })
    ).resolves.toBe(context)
    context.modules = ['reports']
    await expect(
      redirectOf(
        requireAppAccess({
          module: ['reports', 'time-tracking'],
          permission: 'projects.view',
        })
      )
    ).resolves.toBe('/no-access')
  })
  it('denies a missing rollout feature alongside its permission', async () => {
    await expect(
      redirectOf(
        requireAppAccess({
          module: 'delivery',
          permission: 'delivery.view',
          feature: 'projects-agents',
        })
      )
    ).resolves.toBe('/no-access')
    context.modules = ['delivery']
    context.permissions = ['delivery.view']
    context.features = ['projects-agents']
    await expect(
      requireAppAccess({
        module: 'delivery',
        permission: 'delivery.view',
        feature: 'projects-agents',
      })
    ).resolves.toBe(context)
  })
  it('serves composed surfaces to any one of the listed permissions', async () => {
    context.modules = []
    context.permissions = ['delivery.view']
    await expect(
      requireAppAccess({
        anyPermission: ['projects.view', 'issues.view', 'delivery.view'],
      })
    ).resolves.toBe(context)
    context.permissions = ['labels.view']
    await expect(
      redirectOf(
        requireAppAccess({
          anyPermission: ['projects.view', 'issues.view', 'delivery.view'],
        })
      )
    ).resolves.toBe('/no-access')
  })
})
