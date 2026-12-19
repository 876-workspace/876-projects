import { afterEach, describe, expect, it, vi } from 'vitest'
import { configureLogging, getLogger } from './logger.js'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('structured error logging', () => {
  it('preserves error diagnostics and cause while redacting sensitive fields', () => {
    const write = vi
      .spyOn(process.stdout, 'write')
      .mockImplementation(() => true)
    configureLogging({ environment: 'production', logLevel: 'info' })
    const cause = Object.assign(new Error('connection failed'), {
      token: 'private-token',
    })
    const error = new TypeError('catalog fetch failed', { cause })

    getLogger('catalog-test').error({ err: error }, 'catalog_fetch_failed')

    expect(write).toHaveBeenCalledOnce()
    const record = JSON.parse(String(write.mock.calls[0]![0]))
    expect(record.err).toEqual({
      name: 'TypeError',
      message: 'catalog fetch failed',
      stack: error.stack,
      cause: {
        name: 'Error',
        message: 'connection failed',
        stack: cause.stack,
        token: '[redacted]',
      },
    })
  })
})
