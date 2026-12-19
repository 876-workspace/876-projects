/** @vitest-environment jsdom */

import { act, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { OverlayIntent } from './types'
import {
  OVERLAY_ENTRY_KEY,
  OVERLAY_ID_KEY,
  openOverlayIds,
  useOverlayHistory,
} from './use-overlay-history'

type HookProps = { open: boolean; intent?: OverlayIntent }

function mount(
  id: string,
  open: boolean,
  intent: OverlayIntent = 'quick-edit'
) {
  const close = vi.fn()
  const hook = renderHook(
    (props: HookProps) =>
      useOverlayHistory(id, props.open, close, {
        intent: props.intent ?? intent,
        modal: true,
      }),
    { initialProps: { open } }
  )
  return { close, ...hook }
}

const overlayId = () =>
  (window.history.state as Record<string, unknown> | null)?.[OVERLAY_ID_KEY]

beforeEach(() => {
  window.history.replaceState({ __NA: true, tree: 'next' }, '')
})

afterEach(async () => {
  // Let deferred backs run before the next test.
  await act(() => new Promise((resolve) => setTimeout(resolve, 10)))
})

describe('useOverlayHistory', () => {
  it("pushes one entry on open and keeps Next's state keys", () => {
    const before = window.history.length
    const { unmount } = mount('users.filters', true)
    expect(window.history.length).toBe(before + 1)
    expect(window.history.state).toMatchObject({
      __NA: true,
      tree: 'next',
      [OVERLAY_ID_KEY]: 'users.filters',
    })
    unmount()
  })

  it('closes the overlay when back leaves its entry', async () => {
    const { close, unmount } = mount('sheet', true)
    act(() => window.history.back())
    await waitFor(() => expect(close).toHaveBeenCalledTimes(1))
    expect(overlayId()).toBeUndefined()
    unmount()
  })

  it('pops its own entry when closed in the UI', async () => {
    const { rerender, close } = mount('sheet', true)
    expect(overlayId()).toBe('sheet')
    rerender({ open: false })
    await waitFor(() => expect(overlayId()).toBeUndefined())
    expect(close).not.toHaveBeenCalled()
  })

  it('keeps the entry when it reopens before the deferred back runs', () => {
    const { rerender, unmount } = mount('sheet', true)
    const length = window.history.length
    const key = (window.history.state as Record<string, string>)[
      OVERLAY_ENTRY_KEY
    ]
    rerender({ open: false })
    rerender({ open: true })
    expect(window.history.length).toBe(length)
    expect(
      (window.history.state as Record<string, string>)[OVERLAY_ENTRY_KEY]
    ).toBe(key)
    unmount()
  })

  it('keeps one modal open: a second one closes the first and takes its entry', () => {
    const first = mount('first', true)
    const length = window.history.length
    const second = mount('second', true)
    expect(first.close).toHaveBeenCalledTimes(1)
    expect(window.history.length).toBe(length)
    expect(overlayId()).toBe('second')
    expect(openOverlayIds()).toEqual(['second'])
    first.unmount()
    second.unmount()
  })

  it('lets a confirmation open over a form', () => {
    const form = mount('form', true, 'form')
    const confirm = mount('confirm', true, 'confirm')
    expect(form.close).not.toHaveBeenCalled()
    expect(openOverlayIds()).toEqual(['form', 'confirm'])
    confirm.unmount()
    form.unmount()
  })
})
