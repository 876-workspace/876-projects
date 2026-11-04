import { resolveDocumentTemplate } from '@876/projects/shared/core/lib/document-templates/index'
import { describe, expect, it, vi } from 'vitest'

import { create876Client } from '../client.js'
import { create876BillingIntegrationClient } from '../integration/client.js'

import { testCredential } from '../test-credential.js'

const baseUrl = 'https://billing.example.test'
const settings = resolveDocumentTemplate('standard', 'invoice', {})
const branding = {
  accentColor: '#2563eb',
  appearance: 'system' as const,
  sidebarTone: 'light' as const,
  showPoweredBy: false,
}
const presentation = {
  object: 'document-presentation' as const,
  documentType: 'invoice' as const,
  resourceId: 'inv_1',
  source: 'snapshot' as const,
  snapshotId: 'dsnap_1',
  revision: 1,
  templateId: 'dtpl_1',
  templateVersionId: 'dtv_1',
  layout: 'standard' as const,
  settings,
  branding,
  presentation: {
    seller: { name: 'Island Fresh', logoUrl: 'https://assets.876.test/l.png' },
    recipient: { name: 'Seaside Hotel' },
    details: { number: 'INV-1' },
    lines: [],
    totals: { total: '$10.00', balanceDue: '$0.00' },
    taxSummary: [],
    paymentOptions: [],
    bankDetails: [],
  },
  liveFields: ['totals.amountPaid', 'totals.amountCredited', 'totals.balanceDue'],
}
const snapshot = {
  object: 'document-snapshot' as const,
  id: 'dsnap_2',
  documentType: 'invoice' as const,
  resourceId: 'inv_1',
  revision: 2,
  templateId: 'dtpl_1',
  templateVersionId: 'dtv_1',
  layout: 'standard' as const,
  presentationSchemaVersion: 1,
  contentHash: 'hash',
  reason: 'reissued' as const,
  createdBy: 'user_1',
  createdAt: 1,
  settings,
  branding,
  presentation: { document: {}, sellerLogoUrl: null },
}

function sessionClient(payload: unknown) {
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockResolvedValue(Response.json(payload))
  return { client: create876Client({ baseUrl, fetch }), fetch }
}

function integrationClient(payload: unknown) {
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockResolvedValue(Response.json(payload))
  return {
    client: create876BillingIntegrationClient({
      baseUrl,
      credential: testCredential().credential,
      fetch,
    }),
    fetch,
  }
}

describe('documents resource', () => {
  it('retrieves a presentation from the document path', async () => {
    const { client, fetch } = sessionClient({ data: presentation, error: null })

    const result = await client.documents.presentation.retrieve(
      'invoice',
      'inv_1'
    )

    expect(result).toEqual({ data: presentation, error: null })
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(fetch).toHaveBeenCalledWith(
      `${baseUrl}/api/v1/documents/invoice/inv_1/presentation`,
      expect.objectContaining({ method: 'GET' })
    )
  })

  it('passes a preview template as a query parameter', async () => {
    const { client, fetch } = sessionClient({ data: presentation, error: null })

    await client.documents.presentation.retrieve('invoice', 'inv_1', {
      templateId: 'dtpl_9',
    })

    expect(fetch).toHaveBeenCalledWith(
      `${baseUrl}/api/v1/documents/invoice/inv_1/presentation?templateId=dtpl_9`,
      expect.objectContaining({ method: 'GET' })
    )
  })

  it('encodes resource ids in the path', async () => {
    const { client, fetch } = sessionClient({ data: presentation, error: null })

    await client.documents.presentation.retrieve('invoice', 'inv/1')

    expect(fetch).toHaveBeenCalledWith(
      `${baseUrl}/api/v1/documents/invoice/inv%2F1/presentation`,
      expect.anything()
    )
  })

  it('reissues with a POST and returns the new snapshot', async () => {
    const { client, fetch } = sessionClient({ data: snapshot, error: null })

    const result = await client.documents.reissue('invoice', 'inv_1')

    expect(result).toEqual({ data: snapshot, error: null })
    expect(fetch).toHaveBeenCalledWith(
      `${baseUrl}/api/v1/documents/invoice/inv_1/reissue`,
      expect.objectContaining({ method: 'POST' })
    )
  })

  it('returns the service error value for a failed read', async () => {
    const error = {
      code: 'billing/document-snapshot-not-found',
      message: 'Document snapshot not found.',
    }
    const { client } = sessionClient({ data: null, error })

    const result = await client.documents.presentation.retrieve(
      'invoice',
      'inv_1'
    )

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('billing/document-snapshot-not-found')
  })

  it('rejects a malformed presentation response', async () => {
    const { client } = sessionClient({
      data: { ...presentation, source: 'cached' },
      error: null,
    })

    const result = await client.documents.presentation.retrieve(
      'invoice',
      'inv_1'
    )

    expect(result.data).toBeNull()
    expect(result.error).not.toBeNull()
  })

  it('routes integration reads through the organization path', async () => {
    const { client, fetch } = integrationClient({
      data: presentation,
      error: null,
    })

    await client.documents.presentation.retrieve('org_1', 'invoice', 'inv_1')

    expect(fetch).toHaveBeenCalledWith(
      `${baseUrl}/api/v1/integrations/organizations/org_1/documents/invoice/inv_1/presentation`,
      expect.objectContaining({ method: 'GET' })
    )
  })

  it('routes integration reissue through the organization path', async () => {
    const { client, fetch } = integrationClient({ data: snapshot, error: null })

    await client.documents.reissue('org_1', 'invoice', 'inv_1')

    expect(fetch).toHaveBeenCalledWith(
      `${baseUrl}/api/v1/integrations/organizations/org_1/documents/invoice/inv_1/reissue`,
      expect.objectContaining({ method: 'POST' })
    )
  })
})

describe('document PDF downloads', () => {
  function fileClient(response: Response) {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(response)
    return { client: create876Client({ baseUrl, fetch }), fetch }
  }

  function pdfResponse(disposition: string) {
    return new Response(new Uint8Array([37, 80, 68, 70]), {
      headers: {
        'content-type': 'application/pdf',
        'content-disposition': disposition,
      },
    })
  }

  it('returns the bytes and the exact UTF-8 filename', async () => {
    const { client, fetch } = fileClient(
      pdfResponse(
        `attachment; filename="Caf_ INV-1.pdf"; filename*=UTF-8''Caf%C3%A9%20INV-1.pdf`

      )
    )

    const result = await client.documents.pdf.retrieve('invoice', 'inv_1', {
      disposition: 'inline',
    })

    expect(result).toEqual({
      data: {
        bytes: new Uint8Array([37, 80, 68, 70]),
        filename: 'Café INV-1.pdf',
        contentType: 'application/pdf',
      },
      error: null,
    })
    expect(fetch).toHaveBeenCalledWith(
      `${baseUrl}/api/v1/documents/invoice/inv_1/pdf?disposition=inline`,
      expect.objectContaining({ method: 'GET' })
    )
  })

  it('falls back to the quoted filename', async () => {
    const { client } = fileClient(pdfResponse('attachment; filename="INV-1.pdf"'))

    const result = await client.documents.pdf.retrieve('invoice', 'inv_1')

    expect(result.data?.filename).toBe('INV-1.pdf')
  })

  it('returns an error envelope as a value, never as bytes', async () => {
    const { client } = fileClient(
      Response.json(
        {
          data: null,
          error: {
            code: 'billing/document-render-failed',
            message: 'The document could not be rendered. Try again shortly.',
          },
        },
        { status: 502 }
      )
    )

    const result = await client.documents.pdf.retrieve('invoice', 'inv_1')

    expect(result).toEqual({
      data: null,
      error: {
        code: 'billing/document-render-failed',
        message: 'The document could not be rendered. Try again shortly.',
      },
    })
  })

  it('reports an unreachable service without throwing', async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockRejectedValue(new TypeError('fetch failed'))
    const client = create876Client({ baseUrl, fetch })

    const result = await client.documents.pdf.retrieve('invoice', 'inv_1')

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('billing/unreachable')
  })

  it('posts a batch with a JSON body', async () => {
    const { client, fetch } = fileClient(
      new Response(new Uint8Array([80, 75]), {
        headers: {
          'content-type': 'application/zip',
          'content-disposition': 'attachment; filename="invoice-20260923.zip"',
        },
      })
    )

    const result = await client.documents.pdf.batch({
      documentType: 'invoice',
      resourceIds: ['inv_1', 'inv_2'],
      mode: 'zip',
    })

    expect(result.data?.contentType).toBe('application/zip')
    expect(result.data?.filename).toBe('invoice-20260923.zip')
    const init = fetch.mock.calls[0]?.[1]
    expect(init?.method).toBe('POST')
    expect(init?.body).toBe(
      JSON.stringify({
        documentType: 'invoice',
        resourceIds: ['inv_1', 'inv_2'],
        mode: 'zip',
      })
    )
  })

  it('routes an integration download through the organization path', async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValue(pdfResponse('attachment; filename="INV-1.pdf"'))
    const client = create876BillingIntegrationClient({
      baseUrl,
      credential: testCredential().credential,
      fetch,
    })

    const result = await client.documents.pdf.retrieve('org_1', 'invoice', 'inv_1')

    expect(result.data?.filename).toBe('INV-1.pdf')
    expect(fetch).toHaveBeenCalledWith(
      `${baseUrl}/api/v1/integrations/organizations/org_1/documents/invoice/inv_1/pdf`,
      expect.objectContaining({
        headers: expect.objectContaining({
          'x-876-service-token': 'tok_test_billing',
        }),
      })
    )
  })
})
