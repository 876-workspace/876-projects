import { describe, expect, it } from 'vitest'

import {
  SERVICE_UNAVAILABLE_MESSAGE,
  isServiceOutage,
  webErrorMessage,
} from './service-outage'

const CLI_MESSAGE =
  '876 Projects API at https://876-projects-api.eight76.workers.dev is unavailable (500). Check the hosting/database, or point eight76 at another server with `eight76 login --url <url>`.'

describe('webErrorMessage', () => {
  it('replaces the CLI outage message with web copy', () => {
    expect(
      webErrorMessage({
        code: 'projects/api-unavailable',
        message: CLI_MESSAGE,
      })
    ).toBe(SERVICE_UNAVAILABLE_MESSAGE)
  })

  it('treats an offline network as an outage', () => {
    expect(isServiceOutage({ code: 'network/offline' })).toBe(true)
    expect(
      webErrorMessage({ code: 'network/offline', message: 'fetch failed' })
    ).toBe(SERVICE_UNAVAILABLE_MESSAGE)
  })

  it('never passes infrastructure detail through under another code', () => {
    for (const message of [
      CLI_MESSAGE,
      'Upstream https://example.com failed',
      'Request failed (502 Bad Gateway)',
      'Run `pnpm dev` first',
    ])
      expect(
        webErrorMessage({ code: 'projects/internal-error', message })
      ).toBe(SERVICE_UNAVAILABLE_MESSAGE)
  })

  it('keeps a plain domain message', () => {
    expect(
      webErrorMessage({
        code: 'projects/forbidden',
        message: 'Team membership is unavailable.',
      })
    ).toBe('Team membership is unavailable.')
  })

  it('uses the web copy for a missing error or message', () => {
    expect(webErrorMessage(null)).toBe(SERVICE_UNAVAILABLE_MESSAGE)
    expect(webErrorMessage({ code: 'x', message: '' })).toBe(
      SERVICE_UNAVAILABLE_MESSAGE
    )
  })
})
