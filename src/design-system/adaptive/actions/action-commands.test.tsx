/** @vitest-environment jsdom */
import { createElement as createActionIcon } from 'react'
import {
  Funnel as ConsoleActionFunnel,
  RefreshCw as ConsoleActionRefreshCw,
} from '@/components/ui/icons'


import '@testing-library/jest-dom/vitest'
import * as React from 'react'
import { act, cleanup, render, renderHook } from '@testing-library/react'
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { listenForOverlay } from '../overlay/overlay-registry'
import {
  ActionCommandsProvider,
  useActionAvailability,
  useActionCommands,
  useResolvedActions,
  useRunAction,
} from './action-commands'
import type { PageAction } from './types'

afterEach(cleanup)

const command = (name: string): Extract<PageAction, { kind: 'command' }> => ({
  id: `test.${name}`,
  kind: 'command',
  command: name,
  label: name,
  icon: createActionIcon(ConsoleActionRefreshCw, { 'aria-hidden': true }),
  placement: 'overflow',
})

function router() {
  return {
    push: vi.fn(),
    refresh: vi.fn(),
  } as unknown as NonNullable<React.ContextType<typeof AppRouterContext>>
}

function wrapperFor(value: ReturnType<typeof router>) {
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return (
      <AppRouterContext.Provider value={value}>
        <ActionCommandsProvider>{children}</ActionCommandsProvider>
      </AppRouterContext.Provider>
    )
  }
}

describe('action commands', () => {
  it('runs a registered handler with its args', () => {
    const handler = vi.fn()
    const value = router()
    const { result } = renderHook(
      () => {
        useActionCommands({ 'apps.sync': handler })
        return useRunAction()
      },
      { wrapper: wrapperFor(value) }
    )
    act(() => result.current({ ...command('apps.sync'), args: { all: true } }))
    expect(handler).toHaveBeenCalledWith({ all: true })
  })

  it('refreshes the router for the built-in refresh', () => {
    const value = router()
    const { result } = renderHook(() => useRunAction(), {
      wrapper: wrapperFor(value),
    })
    act(() => result.current(command('refresh')))
    expect(value.refresh).toHaveBeenCalled()
  })

  it('lets a page replace the built-in refresh', () => {
    const value = router()
    const refresh = vi.fn()
    const { result } = renderHook(
      () => {
        useActionCommands({ refresh })
        return useRunAction()
      },
      { wrapper: wrapperFor(value) }
    )
    act(() => result.current(command('refresh')))
    expect(refresh).toHaveBeenCalled()
    expect(value.refresh).not.toHaveBeenCalled()
  })

  it('follows a link action through the router', () => {
    const value = router()
    const { result } = renderHook(() => useRunAction(), {
      wrapper: wrapperFor(value),
    })
    act(() =>
      result.current({
        id: 'x',
        kind: 'link',
        href: '/users/new',
        label: 'Add',
        placement: 'primary',
      })
    )
    expect(value.push).toHaveBeenCalledWith('/users/new')
  })

  it('opens an overlay action by id', () => {
    const open = vi.fn()
    const release = listenForOverlay('views.filter', open)
    const { result } = renderHook(() => useRunAction(), {
      wrapper: wrapperFor(router()),
    })
    act(() =>
      result.current({
        id: 'x',
        kind: 'overlay',
        overlay: 'views.filter',
        label: 'Filter',
        icon: createActionIcon(ConsoleActionFunnel, { 'aria-hidden': true }),
        placement: 'overflow',
      })
    )
    expect(open).toHaveBeenCalled()
    release()
  })

  it('disables a command without a handler, with a reason and a warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { result } = renderHook(
      () => useResolvedActions([command('orphan'), command('refresh')]),
      { wrapper: wrapperFor(router()) }
    )
    expect(result.current[0]).toMatchObject({
      disabled: true,
      disabledReason: 'Not available',
    })
    expect(result.current[1]).not.toHaveProperty('disabled')
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('test.orphan'))
    warn.mockRestore()
  })

  it('enables a command once its handler registers', () => {
    function Registrar() {
      useActionCommands({ later: () => {} })
      return null
    }
    function Probe({ show }: { show: boolean }) {
      const available = useActionAvailability()
      return (
        <>
          {show ? <Registrar /> : null}
          <output>{String(available(command('later')))}</output>
        </>
      )
    }
    const Wrapper = wrapperFor(router())
    const view = render(
      <Wrapper>
        <Probe show={false} />
      </Wrapper>
    )
    expect(view.container.querySelector('output')).toHaveTextContent('false')
    view.rerender(
      <Wrapper>
        <Probe show />
      </Wrapper>
    )
    expect(view.container.querySelector('output')).toHaveTextContent('true')
  })
})
