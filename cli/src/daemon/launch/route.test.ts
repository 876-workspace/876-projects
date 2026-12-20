import { describe, expect, it, vi } from 'vitest'

import { LaunchTargetError } from '../launch-target.js'

const resolve = vi.fn()
vi.mock('../launch-target.js', async (orig) => ({
  ...(await orig<typeof import('../launch-target.js')>()),
  resolveLaunchWithSdk: (...args: unknown[]) => resolve(...args),
}))
const preflight = vi.fn()
const install = vi.fn()
vi.mock('../preflight.js', async (orig) => ({
  ...(await orig<typeof import('../preflight.js')>()),
  runPreflight: (...args: unknown[]) => preflight(...args),
  runWorkspaceInstall: (...args: unknown[]) => install(...args),
}))

import {
  recheckWorkspaceInstall,
  resolveLaunchRoute,
  runLaunchPreflight,
} from './route.js'

describe('resolveLaunchRoute', () => {
  it('returns the resolved route', async () => {
    resolve.mockResolvedValueOnce({ routeName: 'a', warnings: [] })
    expect(await resolveLaunchRoute({} as never, {} as never, 'org', {})).toEqual(
      { ok: true, resolved: { routeName: 'a', warnings: [] } }
    )
  })

  it('turns a refused target into a typed failure and rethrows others', async () => {
    resolve.mockRejectedValueOnce(
      new LaunchTargetError('invalid-model' as never, 'no such model')
    )
    expect(
      await resolveLaunchRoute({} as never, {} as never, 'org', {})
    ).toMatchObject({ ok: false, code: 'invalid-model', error: 'no such model' })
    resolve.mockRejectedValueOnce(new Error('boom'))
    await expect(
      resolveLaunchRoute({} as never, {} as never, 'org', {})
    ).rejects.toThrow('boom')
  })
})

describe('runLaunchPreflight', () => {
  const notInstalled = { ok: false, code: 'workspace-not-installed' }

  it('installs once and checks again when allowed', async () => {
    preflight.mockReset()
    preflight.mockResolvedValueOnce(notInstalled).mockResolvedValueOnce({ ok: true })
    install.mockResolvedValueOnce({ ok: true })
    expect(
      await runLaunchPreflight({} as never, { cwd: '/w', allowed: true })
    ).toEqual({ ok: true })
    expect(preflight).toHaveBeenCalledTimes(2)
  })

  it('does not install unless allowed', async () => {
    preflight.mockReset()
    preflight.mockResolvedValueOnce(notInstalled)
    expect(
      await runLaunchPreflight({} as never, { cwd: '/w', allowed: false })
    ).toEqual(notInstalled)
    expect(preflight).toHaveBeenCalledOnce()
  })
})

describe('recheckWorkspaceInstall', () => {
  const base = {
    route: {} as never,
    routeName: 'a',
    cwd: '/w',
    env: {} as never,
    probes: undefined,
  }

  it('is null when the workspace is ready or installs', async () => {
    preflight.mockReset()
    preflight.mockResolvedValueOnce({ ok: true })
    expect(await recheckWorkspaceInstall({ ...base, install: false })).toBeNull()
    preflight.mockResolvedValueOnce({ ok: false, code: 'workspace-not-installed' })
    install.mockResolvedValueOnce({ ok: true })
    expect(await recheckWorkspaceInstall({ ...base, install: true })).toBeNull()
  })

  it('returns the failure otherwise', async () => {
    preflight.mockReset()
    preflight.mockResolvedValueOnce({ ok: false, code: 'workspace-not-installed' })
    expect(
      await recheckWorkspaceInstall({ ...base, install: false })
    ).toMatchObject({ code: 'workspace-not-installed' })
  })
})
