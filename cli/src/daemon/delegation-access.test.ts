import { describe, expect, it, vi } from 'vitest'
import type { ProjectsClient } from '@876/projects'
import {
  DELEGATION_ACCESS_ORG_KEY,
  DELEGATION_ACCESS_PERSONAL_KEY,
} from '@876/projects/preferences'
import { buildDelegatedHarnessCommand } from '../harnesses/command.js'
import {
  clampDelegatedRoute,
  profileAccess,
  readDelegationAccess,
  unverifiedAccessMessage,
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
    data: {
      preferences: [
        { key: DELEGATION_ACCESS_ORG_KEY, value: org },
        ...(person === undefined
          ? []
          : [{ key: DELEGATION_ACCESS_PERSONAL_KEY, value: person }]),
      ],
      unknownKeys: [],
    },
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
      verified: false,
      reason: 'the worker preferences are missing or malformed',
    })
    list.mockRejectedValueOnce(new Error('network'))
    expect(await readDelegationAccess(api, 'org', 'initiator')).toEqual({
      verified: false,
      reason: 'the Projects API could not be reached (network)',
    })
  })

  it('names the API answer and a malformed setting as the unverified cause', async () => {
    const { api, list } = client('trusted')
    list.mockResolvedValueOnce({
      data: null,
      error: { message: 'unauthorized' },
    } as never)
    expect(await readDelegationAccess(api, 'org', null)).toEqual({
      verified: false,
      reason: 'the Projects API answered: unauthorized',
    })
    expect(await readDelegationAccess(client('bogus').api, 'org', null)).toEqual(
      {
        verified: false,
        reason: 'the worker preferences are missing or malformed',
      }
    )
  })

  it('uses only the route’s own or the chosen access when unverified', () => {
    expect(profileAccess({})).toBeNull()
    expect(profileAccess({ access: 'trusted' })).toBe('trusted')
    expect(profileAccess({ access: 'trusted' }, 'standard')).toBe('standard')
    expect(profileAccess({}, 'standard')).toBe('standard')
    expect(unverifiedAccessMessage('offline', 'claude3', true)).toContain(
      '--access standard'
    )
    expect(unverifiedAccessMessage('offline', 'claude3', false)).not.toContain(
      '--access'
    )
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
