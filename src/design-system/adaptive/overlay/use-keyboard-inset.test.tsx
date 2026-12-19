/** @vitest-environment jsdom */

import { renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import {
  KEYBOARD_INSET_VAR,
  keyboardInset,
  useKeyboardInset,
} from './use-keyboard-inset'

function mockViewport(height: number, offsetTop = 0) {
  const target = new EventTarget()
  const viewport = Object.assign(target, { height, offsetTop })
  Object.defineProperty(window, 'visualViewport', {
    configurable: true,
    value: viewport,
  })
  return viewport
}

afterEach(() => {
  Reflect.deleteProperty(window, 'visualViewport')
  document.documentElement.style.removeProperty(KEYBOARD_INSET_VAR)
})

describe('keyboardInset', () => {
  it('is the part of the layout viewport the keyboard covers', () => {
    expect(keyboardInset({ height: 844, offsetTop: 0 }, 844)).toBe(0)
    expect(keyboardInset({ height: 508, offsetTop: 0 }, 844)).toBe(336)
    expect(keyboardInset({ height: 508, offsetTop: 40 }, 844)).toBe(296)
    expect(keyboardInset({ height: 900, offsetTop: 0 }, 844)).toBe(0)
  })
})

describe('useKeyboardInset', () => {
  it('writes the inset while active and clears it after', () => {
    window.innerHeight = 844
    const viewport = mockViewport(844)
    const { rerender, unmount } = renderHook(
      ({ active }) => useKeyboardInset(active),
      { initialProps: { active: true } }
    )
    const read = () =>
      document.documentElement.style.getPropertyValue(KEYBOARD_INSET_VAR)
    expect(read()).toBe('0px')

    viewport.height = 508
    viewport.dispatchEvent(new Event('resize'))
    expect(read()).toBe('336px')

    rerender({ active: false })
    expect(read()).toBe('')
    unmount()
  })

  it('does nothing without visualViewport', () => {
    renderHook(() => useKeyboardInset(true))
    expect(
      document.documentElement.style.getPropertyValue(KEYBOARD_INSET_VAR)
    ).toBe('')
  })
})
