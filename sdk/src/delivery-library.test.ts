import { describe, expect, it, vi } from 'vitest'
import { createProjectsClient } from './client.js'
import { testCredential } from './test-credential.js'

describe('Delivery Library SDK routes', () => {
  it('preserves denied access and billing capability errors without throwing', async () => {
    const forbidden = {
      code: 'projects/forbidden',
      message: 'Insufficient scope for delivery-library operation.',
    }
    const disabled = {
      code: 'projects/module-disabled',
      message: 'Delivery Library is not enabled for this organization.',
    }
    const billingUnavailable = {
      code: 'projects/billing-unavailable',
      message: 'The billing service is currently unavailable.',
    }

    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValueOnce(
        Response.json({ data: null, error: forbidden }, { status: 403 })
      )
      .mockResolvedValueOnce(
        Response.json({ data: null, error: disabled }, { status: 403 })
      )
      .mockImplementation(async () =>
        Response.json(
          { data: null, error: billingUnavailable },
          { status: 502 }
        )
      )

    const client = createProjectsClient({
      baseUrl: 'https://projects.test',
      credential: testCredential().credential,
      fetch,
    })

    expect(
      await client.deliveryLibrary.createOffering('org_1', {
        name: 'Website',
        kind: 'website',
        description: 'Site build.',
      })
    ).toEqual({ data: null, error: forbidden })

    expect(await client.deliveryLibrary.getCatalog('org_1')).toEqual({
      data: null,
      error: disabled,
    })

    expect(
      await client.deliveryLibrary.previewSelection('org_1', 'esl_1')
    ).toEqual({ data: null, error: billingUnavailable })
  })
})
