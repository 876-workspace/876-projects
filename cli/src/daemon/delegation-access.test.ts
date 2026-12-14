import { describe, expect, it, vi } from 'vitest'
import type { ProjectsClient } from '@876/projects'
import {
  DELEGATION_ACCESS_ORG_KEY,
  DELEGATION_ACCESS_PERSONAL_KEY,
} from '@876/projects/preferences'
import { buildDelegatedHarnessCommand } from '../harnesses/command.js'
import {
  clampDelegatedRoute,
  readDelegationAccess,
} from './delegation-access.js'
import type { InstallRoute } from './launch-target.js'
import { headlessInstallEnv, rootSandboxFailure } from './root-sandbox.js'

const route: InstallRoute = {
  harness: 'claude',
  model: 'sonnet',
  args: ['--permission-mode', 'bypassPermissions'],
  env: { IS_SANDBOX: '1', CLAUDE_CONFIG_DIR: '/fixture' },
  rootSandbox: true,
}
function client(org: unknown, person?: unknown) {
  const list = vi.fn(async () => ({
    data: [
      { key: DELEGATION_ACCESS_ORG_KEY, value: org },
      ...(person === undefined
        ? []
        : [{ key: DELEGATION_ACCESS_PERSONAL_KEY, value: person }]),
    ],
    error: null,
  }))
  return {
    api: { preferences: { list } } as unknown as Pick<
      ProjectsClient,
      'preferences'
    >,
    list,
  }
}

describe('managed worker access', () => {
  it.each([
    ['standard', 'trusted', 'standard'],
    ['trusted', 'standard', 'standard'],
    ['trusted', 'trusted', 'trusted'],
  ])(
    'combines organization %s and personal %s without privilege widening',
    async (org, person, mode) => {
      const { api, list } = client(org, person)
      expect(await readDelegationAccess(api, 'org', 'initiator')).toEqual({
        mode,
        verified: true,
      })
      expect(list).toHaveBeenCalledWith(
        'org',
        {
          keys: [DELEGATION_ACCESS_ORG_KEY, DELEGATION_ACCESS_PERSONAL_KEY],
          userId: 'initiator',
        },
        { signal: expect.any(AbortSignal) }
      )
    }
  )

  it('does not look up an arbitrary person for an unattributed run or trust a missing setting', async () => {
    const { api, list } = client('trusted')
    expect(await readDelegationAccess(api, 'org', null)).toEqual({
      mode: 'trusted',
      verified: true,
    })
    expect(list).toHaveBeenLastCalledWith(
      'org',
      { keys: [DELEGATION_ACCESS_ORG_KEY] },
      { signal: expect.any(AbortSignal) }
    )
    expect(await readDelegationAccess(api, 'org', 'initiator')).toEqual({
      mode: 'standard',
      verified: false,
    })
    list.mockRejectedValueOnce(new Error('network'))
    expect(await readDelegationAccess(api, 'org', 'initiator')).toEqual({
      mode: 'standard',
      verified: false,
    })
  })

  it('strips route overrides on a standard process without adding trusted flags or setting root overrides', () => {
    expect(clampDelegatedRoute(route, 'trusted')).toBe(route)
    const restricted = clampDelegatedRoute(route, 'standard')!
    expect(restricted).toEqual({
      harness: 'claude',
      model: 'sonnet',
      access: 'standard',
      env: { CLAUDE_CONFIG_DIR: '/fixture' },
    })
    expect(headlessInstallEnv(restricted, true)).not.toHaveProperty(
      'IS_SANDBOX'
    )
    expect(rootSandboxFailure(restricted, 'standard', true)).toBeNull()
    const command = buildDelegatedHarnessCommand(
      {
        taskId: 'task',
        briefId: 'brief',
        harness: 'claude',
        model: restricted.model,
        access: restricted.access!,
      },
      'fixture',
      { args: restricted.args, claudeConfigDir: '/fixture' }
    )
    expect(command).not.toContain('--dangerously-skip-permissions')
    expect(command).not.toContain('--permission-mode')
    expect(command).not.toContain('bypassPermissions')
    expect(route.args).not.toBeUndefined()
  })

  it('does not send a restricted execution to a remote runtime without access controls', () => {
    expect(
      clampDelegatedRoute({ ...route, runtime: 't3' }, 'standard')
    ).toBeNull()
    expect(
      clampDelegatedRoute(
        { ...route, runtime: 't3', access: 'standard' },
        'trusted'
      )
    ).toBeNull()
    expect(
      clampDelegatedRoute({ ...route, access: 'standard' }, 'trusted')
    ).not.toHaveProperty('args')
  })
})
