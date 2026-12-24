import { describe, expect, it } from 'vitest'

import { isConnectionError } from './connection-error'

describe('isConnectionError', () => {
  it.each([
    'Load failed',
    'Load failed (876-projects.eight76.workers.dev)',
    'Failed to fetch',
    'network error',
    'NetworkError when attempting to fetch resource.',
    'The network connection was lost.',
    'Connection closed.',
    'Minified React error #412; visit https://react.dev/errors/412',
  ])('recognizes a dropped connection: %s', (message) => {
    expect(isConnectionError(new TypeError(message))).toBe(true)
  })

  it('leaves server and page errors alone', () => {
    const server = Object.assign(new Error('Load failed'), { digest: '123' })
    expect(isConnectionError(server)).toBe(false)
    expect(isConnectionError(new Error('x is not a function'))).toBe(false)
    expect(isConnectionError(new Error('Minified React error #441'))).toBe(
      false
    )
    expect(isConnectionError(null)).toBe(false)
  })
})
