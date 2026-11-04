import { vi } from 'vitest'

import type { ServiceCredential } from '@876/projects/shared/core/service-auth/client'

export const TEST_SERVICE_TOKEN_HEADERS = {
  'x-876-service-token': 'tok_test_billing',
}

export function testCredential(
  headers: Record<string, string> = TEST_SERVICE_TOKEN_HEADERS
) {
  const headersFor = vi.fn(
    async (): Promise<{ data: Record<string, string>; error: null }> => ({
      data: headers,
      error: null,
    })
  )
  return {
    credential: { headersFor } as unknown as ServiceCredential,
    headersFor,
  }
}

export function failingCredential() {
  const headersFor = vi.fn(async () => ({
    data: null,
    error: {
      code: 'service-auth/not-configured',
      message: 'Service authentication is not configured.',
    },
  }))
  return {
    credential: { headersFor } as unknown as ServiceCredential,
    headersFor,
  }
}
