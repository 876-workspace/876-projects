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

const packages = (step: 'none' | 'install' | 'ask' | 'skip') => ({
  cwd: '/w',
  step,
  typeName: 'Implementer',
})

describe('runLaunchPreflight', () => {
  const notInstalled = { ok: false, code: 'workspace-not-installed' }

  it('installs once and checks again for the install step', async () => {
    preflight.mockReset()
    install.mockReset()
    preflight.mockResolvedValueOnce(notInstalled).mockResolvedValueOnce({ ok: true })
    install.mockResolvedValueOnce({ ok: true })
    expect(
      await runLaunchPreflight({} as never, packages('install'))
    ).toEqual({ ok: true })
    expect(preflight).toHaveBeenCalledTimes(2)
    expect(install).toHaveBeenCalledOnce()
  })

  it('refuses with the install output when the install fails', async () => {
    preflight.mockReset()
    install.mockReset()
    preflight.mockResolvedValueOnce(notInstalled)
    install.mockResolvedValueOnce({ ok: false, error: 'pnpm install --frozen-lockfile failed with code 1:\nERR_PNPM' })
    const result = await runLaunchPreflight({} as never, packages('install'))
    expect(result).toMatchObject({ ok: false, code: 'workspace-not-installed' })
    expect(result.message).toContain('Implementer was not started')
    expect(result.message).toContain('ERR_PNPM')
  })

  it('refuses with the command for the ask step', async () => {
    preflight.mockReset()
    install.mockReset()
    preflight.mockResolvedValueOnce(notInstalled)
    const result = await runLaunchPreflight({} as never, packages('ask'))
    expect(result).toMatchObject({ ok: false, code: 'workspace-not-installed' })
    expect(result.message).toContain('Launch again with --install')
    expect(install).not.toHaveBeenCalled()
  })

  it('starts with a warning for the skip step', async () => {
    preflight.mockReset()
    install.mockReset()
    preflight.mockResolvedValueOnce(notInstalled).mockResolvedValueOnce({ ok: true })
    const result = await runLaunchPreflight({} as never, packages('skip'))
    expect(result).toMatchObject({ ok: true })
    expect(result.warning).toBe('Started without packages: /w has none installed.')
    expect(install).not.toHaveBeenCalled()
  })

  it('does not check packages for a type that needs none', async () => {
    preflight.mockReset()
    preflight.mockResolvedValueOnce({ ok: true })
    expect(await runLaunchPreflight({} as never, packages('none'))).toEqual({
      ok: true,
    })
    expect(preflight).toHaveBeenCalledWith({ skipWorkspaceInstallCheck: true })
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

  it('is null when the workspace is ready, needs no packages or installs', async () => {
    preflight.mockReset()
    install.mockReset()
    preflight.mockResolvedValueOnce({ ok: true })
    expect(
      await recheckWorkspaceInstall({ ...base, packages: packages('ask') })
    ).toBeNull()
    expect(
      await recheckWorkspaceInstall({ ...base, packages: packages('none') })
    ).toBeNull()
    preflight.mockResolvedValueOnce({ ok: false, code: 'workspace-not-installed' })
    install.mockResolvedValueOnce({ ok: true })
    expect(
      await recheckWorkspaceInstall({ ...base, packages: packages('install') })
    ).toBeNull()
  })

  it('refuses for the ask step and warns for the skip step', async () => {
    preflight.mockReset()
    preflight.mockResolvedValueOnce({ ok: false, code: 'workspace-not-installed' })
    expect(
      await recheckWorkspaceInstall({ ...base, packages: packages('ask') })
    ).toMatchObject({ ok: false, code: 'workspace-not-installed' })
    preflight.mockResolvedValueOnce({ ok: false, code: 'workspace-not-installed' })
    expect(
      await recheckWorkspaceInstall({ ...base, packages: packages('skip') })
    ).toMatchObject({ ok: true, warning: 'Started without packages: /w has none installed.' })
  })
})
