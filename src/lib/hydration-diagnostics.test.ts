import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  isHydrationDiagnostic,
  suppressProjectsHydrationDiagnostics,
} from './hydration-diagnostics.js'

afterEach(() => vi.restoreAllMocks())

describe('Projects app-wide hydration diagnostics', () => {
  it.each([
    'Hydration failed because the server rendered text did not match the client.',
    'A tree hydrated but some attributes of the server rendered HTML did not match.',
    'Warning: Text content did not match. Server: %s Client: %s',
    new Error('Minified React error #418; visit react.dev/errors/418'),
  ])('recognizes React hydration diagnostics: %s', (message) => {
    expect(isHydrationDiagnostic(message)).toBe(true)
  })

  it('filters hydration warnings and recoverable events while preserving unrelated errors', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const restore = suppressProjectsHydrationDiagnostics()
    try {
      console.error(
        new Error(
          'Hydration failed because the server rendered text did not match'
        )
      )
      console.warn(
        'Warning: Text content did not match. Server: %s Client: %s',
        'one',
        'two'
      )
      expect(error).not.toHaveBeenCalled()
      expect(warn).not.toHaveBeenCalled()
      const realError = new Error('Projects request failed: 500')
      console.error(realError)
      console.warn('Unknown model identifier')
      expect(error).toHaveBeenCalledWith(realError)
      expect(warn).toHaveBeenCalledWith('Unknown model identifier')
      const hydration = new ErrorEvent('error', {
        cancelable: true,
        error: new Error('Hydration failed because of a text mismatch'),
      })
      window.dispatchEvent(hydration)
      expect(hydration.defaultPrevented).toBe(true)
      const unrelated = new ErrorEvent('error', {
        cancelable: true,
        error: realError,
      })
      // Avoid jsdom reporting a deliberately unhandled application error.
      expect(isHydrationDiagnostic(unrelated.error)).toBe(false)
    } finally {
      restore()
    }
  })
})
