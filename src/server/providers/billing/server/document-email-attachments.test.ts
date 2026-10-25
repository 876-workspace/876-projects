import { describe, expect, it, vi } from 'vitest'

import {
  MAX_EMAIL_ATTACHMENT_BYTES,
  orchestrateBillingDocumentEmailAttachment,
} from './document-email-attachments.js'

function readyFile(overrides: Record<string, unknown> = {}) {
  return {
    object: 'file' as const,
    id: 'file_ABC',
    owner_type: 'organization' as const,
    owner_id: 'org_1',
    source_app_id: '876-billing',
    purpose: 'billing_email_attachment',
    category: 'attachment' as const,
    audience: 'organization' as const,
    status: 'ready' as const,
    original_name: 'terms.pdf',
    content_type: 'application/pdf',
    size_bytes: 100,
    version_id: 'ver_1',
    url: null,
    created_at: 1780000000,
    updated_at: 1780000000,
    ...overrides,
  }
}

function port(completeFile: ReturnType<typeof readyFile> | null = readyFile()) {
  const uploads = {
    create: vi.fn().mockResolvedValue({ data: { id: 'upl_1' }, error: null }),
    complete: vi
      .fn()
      .mockResolvedValue(
        completeFile
          ? { data: completeFile, error: null }
          : { data: null, error: { message: 'missing' } }
      ),
  }
  return { uploads } as unknown as Parameters<
    typeof orchestrateBillingDocumentEmailAttachment
  >[2]['storage'] & { uploads: typeof uploads }
}

const target = { organizationId: 'org_1', userId: 'usr_1' }

describe('email attachment upload workflow', () => {
  it('starts an upload on the server-declared email route', async () => {
    const storage = port()
    const result = await orchestrateBillingDocumentEmailAttachment(
      {
        action: 'start',
        fileName: 'terms.pdf',
        contentType: 'application/pdf',
        sizeBytes: 100,
      },
      target,
      { storage }
    )

    expect(result.status).toBe(201)
    expect(storage.uploads.create).toHaveBeenCalledWith(
      expect.objectContaining({
        route_key: 'billing.emailAttachment',
        owner_id: 'org_1',
      })
    )
  })

  it('rejects an oversized start without calling Storage', async () => {
    const storage = port()
    const result = await orchestrateBillingDocumentEmailAttachment(
      {
        action: 'start',
        fileName: 'big.pdf',
        contentType: 'application/pdf',
        sizeBytes: MAX_EMAIL_ATTACHMENT_BYTES + 1,
      },
      target,
      { storage }
    )

    expect(result.error).not.toBeNull()
    expect(storage.uploads.create).not.toHaveBeenCalled()
  })

  it('completes a verified file', async () => {
    const storage = port()
    const result = await orchestrateBillingDocumentEmailAttachment(
      { action: 'complete', sessionId: 'upl_1' },
      target,
      { storage }
    )

    expect(result.error).toBeNull()
    expect(result.status).toBe(200)
  })

  it('rejects a completion owned by another organization', async () => {
    const storage = port(readyFile({ owner_id: 'org_other' }))
    const result = await orchestrateBillingDocumentEmailAttachment(
      { action: 'complete', sessionId: 'upl_1' },
      target,
      { storage }
    )

    expect(result.error).not.toBeNull()
    expect(result.status).toBe(409)
  })

  it('rejects a completion with the wrong purpose', async () => {
    const storage = port(readyFile({ purpose: 'billing_document_annexure' }))
    const result = await orchestrateBillingDocumentEmailAttachment(
      { action: 'complete', sessionId: 'upl_1' },
      target,
      { storage }
    )

    expect(result.status).toBe(409)
  })

  it('rejects a completion with a disallowed type', async () => {
    const storage = port(readyFile({ content_type: 'image/svg+xml' }))
    const result = await orchestrateBillingDocumentEmailAttachment(
      { action: 'complete', sessionId: 'upl_1' },
      target,
      { storage }
    )

    expect(result.status).toBe(409)
  })
})
