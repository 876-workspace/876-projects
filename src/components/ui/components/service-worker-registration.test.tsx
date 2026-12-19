import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  ServiceWorkerRegistration,
  subscribeToWorkerUpdate,
  type WorkerUpdate,
} from './service-worker-registration'

function installServiceWorkerMock(
  registration: unknown = {},
  controller: unknown = null
) {
  const register = vi.fn().mockResolvedValue(registration)
  const getRegistrations = vi.fn().mockResolvedValue([])
  const addEventListener = vi.fn()
  const removeEventListener = vi.fn()

  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: {
      register,
      getRegistrations,
      addEventListener,
      removeEventListener,
      controller,
    },
  })

  return {
    register,
    getRegistrations,
    addEventListener,
    removeEventListener,
  }
}

function installCacheMock() {
  const keys = vi.fn().mockResolvedValue([])
  const deleteCache = vi.fn().mockResolvedValue(true)

  Object.defineProperty(globalThis, 'caches', {
    configurable: true,
    value: { keys, delete: deleteCache },
  })

  return { keys, deleteCache }
}

afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('ServiceWorkerRegistration', () => {
  it('registers the shared worker at root scope in PWA test mode', () => {
    // ARRANGE
    vi.stubEnv('NEXT_PUBLIC_PWA_TEST', '1')
    const serviceWorker = installServiceWorkerMock()
    installCacheMock()

    // ACT
    const view = render(<ServiceWorkerRegistration />)

    // ASSERT
    expect(serviceWorker.register).toHaveBeenCalledTimes(1)
    expect(serviceWorker.register).toHaveBeenCalledWith('/sw.js', {
      scope: '/',
    })
    expect(serviceWorker.getRegistrations).not.toHaveBeenCalled()
    expect(serviceWorker.addEventListener).toHaveBeenCalledTimes(1)
    expect(serviceWorker.addEventListener).toHaveBeenCalledWith(
      'controllerchange',
      expect.any(Function)
    )

    // AFTER
    view.unmount()
    expect(serviceWorker.removeEventListener).toHaveBeenCalledTimes(1)
    expect(serviceWorker.removeEventListener).toHaveBeenCalledWith(
      'controllerchange',
      expect.any(Function)
    )
  })

  it('checks for stale registrations and caches when registration is disabled', () => {
    // ARRANGE
    vi.stubEnv('NEXT_PUBLIC_PWA_TEST', '0')
    vi.stubEnv('NODE_ENV', 'test')
    const serviceWorker = installServiceWorkerMock()
    const cache = installCacheMock()

    // ACT
    render(<ServiceWorkerRegistration />)

    // ASSERT
    expect(serviceWorker.register).not.toHaveBeenCalled()
    expect(serviceWorker.getRegistrations).toHaveBeenCalledTimes(1)
    expect(cache.keys).toHaveBeenCalledTimes(1)
    expect(cache.deleteCache).not.toHaveBeenCalled()

    // AFTER
  })

  it('removes its online listener when the component unmounts', () => {
    // ARRANGE
    vi.stubEnv('NEXT_PUBLIC_PWA_TEST', '1')
    installServiceWorkerMock()
    installCacheMock()
    const addEventListener = vi.spyOn(window, 'addEventListener')
    const removeEventListener = vi.spyOn(window, 'removeEventListener')

    // ACT
    const view = render(<ServiceWorkerRegistration />)
    const onlineHandler = addEventListener.mock.calls.find(
      ([eventName]) => eventName === 'online'
    )?.[1]
    view.unmount()

    // ASSERT
    expect(onlineHandler).toEqual(expect.any(Function))
    expect(removeEventListener).toHaveBeenCalledWith('online', onlineHandler)

    // AFTER
  })

  it('keeps the online reload and silent update by default', () => {
    // ARRANGE
    vi.stubEnv('NEXT_PUBLIC_PWA_TEST', '1')
    installServiceWorkerMock()
    installCacheMock()
    const addEventListener = vi.spyOn(window, 'addEventListener')

    // ACT
    render(<ServiceWorkerRegistration />)

    // ASSERT
    expect(addEventListener).toHaveBeenCalledWith(
      'online',
      expect.any(Function)
    )

    // AFTER
  })

  it('does not reload on online in notify mode', () => {
    // ARRANGE
    vi.stubEnv('NEXT_PUBLIC_PWA_TEST', '1')
    installServiceWorkerMock()
    installCacheMock()
    const addEventListener = vi.spyOn(window, 'addEventListener')

    // ACT
    render(<ServiceWorkerRegistration onlineMode="notify" />)

    // ASSERT
    expect(
      addEventListener.mock.calls.some(([eventName]) => eventName === 'online')
    ).toBe(false)

    // AFTER
  })

  it('announces a waiting worker in prompt mode and applies it on request', async () => {
    // ARRANGE
    vi.stubEnv('NEXT_PUBLIC_PWA_TEST', '1')
    const waiting = { postMessage: vi.fn() }
    installServiceWorkerMock(
      { waiting, addEventListener: vi.fn() },
      { state: 'activated' }
    )
    installCacheMock()
    const updates: (WorkerUpdate | null)[] = []
    const unsubscribe = subscribeToWorkerUpdate((update) =>
      updates.push(update)
    )

    // ACT
    render(<ServiceWorkerRegistration updateMode="prompt" />)
    await vi.waitFor(() => expect(updates).toHaveLength(1))
    updates[0]?.apply()

    // ASSERT
    expect(waiting.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' })

    // AFTER
    unsubscribe()
  })

  it('announces nothing on the first install in prompt mode', async () => {
    // ARRANGE
    vi.stubEnv('NEXT_PUBLIC_PWA_TEST', '1')
    const waiting = { postMessage: vi.fn() }
    const serviceWorker = installServiceWorkerMock(
      { waiting, addEventListener: vi.fn() },
      null
    )
    installCacheMock()
    const listener = vi.fn()
    const unsubscribe = subscribeToWorkerUpdate(listener)

    // ACT
    render(<ServiceWorkerRegistration updateMode="prompt" />)
    await vi.waitFor(() => expect(serviceWorker.register).toHaveBeenCalled())
    await Promise.resolve()

    // ASSERT
    expect(listener).not.toHaveBeenCalled()

    // AFTER
    unsubscribe()
  })
})
