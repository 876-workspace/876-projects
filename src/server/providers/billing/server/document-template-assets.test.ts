import { describe, expect, it, vi } from 'vitest'
import { layoutDefaults } from '@876/projects/shared/core/lib/document-templates/index'
import type { StorageServiceClient } from '../../storage/service.js'
import {
  billingDocumentTemplateAssetRequestSchema,
  orchestrateBillingDocumentTemplateAsset,
  withTemplateAsset,
} from './document-template-assets.js'

function readyFile(
  overrides: Partial<{
    purpose: string
    owner_id: string
    status: 'ready' | 'failed'
    content_type: string
    size_bytes: number
  }> = {}
) {
  return {
    object: 'file' as const,
    id: 'file_ABC',
    owner_type: 'organization' as const,
    owner_id: overrides.owner_id ?? 'org_1',
    source_app_id: '876-billing',
    purpose: overrides.purpose ?? 'billing_document_template_image',
    category: 'attachment' as const,
    audience: 'organization' as const,
    status: overrides.status ?? 'ready',
    original_name: 'background.png',
    content_type: overrides.content_type ?? 'image/png',
    size_bytes: overrides.size_bytes ?? 100,
    version_id: 'ver_1',
    url: null,
    created_at: 1780000000,
    updated_at: 1780000000,
  }
}
function port() {
  const uploads = {
    create: vi.fn().mockResolvedValue({ data: { id: 'upl_1' }, error: null }),
    complete: vi.fn().mockResolvedValue({ data: readyFile(), error: null }),
  }
  const resourceLinks = {
    create: vi.fn().mockResolvedValue({ data: { id: 'link_1' }, error: null }),
    list: vi
      .fn()
      .mockResolvedValue({ data: { object: 'list', data: [] }, error: null }),
  }
  return { uploads, resourceLinks } as unknown as {
    uploads: Pick<StorageServiceClient['uploads'], 'create' | 'complete'> &
      typeof uploads
    resourceLinks: Pick<
      StorageServiceClient['resourceLinks'],
      'create' | 'list'
    > &
      typeof resourceLinks
  }
}
const target = { organizationId: 'org_1', userId: 'usr_1' }
const complete = {
  action: 'complete' as const,
  templateId: 'dtpl_1',
  target: 'general' as const,
  sessionId: 'upl_1',
}

describe('template asset upload workflow', () => {
  it('starts image upload with the server-declared route', async () => {
    const storage = port()
    const result = await orchestrateBillingDocumentTemplateAsset(
      {
        action: 'start',
        templateId: 'dtpl_1',
        target: 'general',
        fileName: 'background.png',
        contentType: 'image/png',
        sizeBytes: 100,
      },
      target,
      { storage, attach: vi.fn() }
    )
    expect(result.status).toBe(201)
    expect(storage.uploads.create).toHaveBeenCalledWith(
      expect.objectContaining({
        route_key: 'billing.documentTemplateImage',
        source_app_id: '876-billing',
        owner_id: 'org_1',
      })
    )
  })
  it('starts signature upload with its own purpose route', async () => {
    const storage = port()
    await orchestrateBillingDocumentTemplateAsset(
      {
        action: 'start',
        templateId: 'dtpl_1',
        target: 'signature',
        fileName: 'signature.webp',
        contentType: 'image/webp',
        sizeBytes: 100,
      },
      target,
      { storage, attach: vi.fn() }
    )
    expect(storage.uploads.create).toHaveBeenCalledWith(
      expect.objectContaining({ route_key: 'billing.documentSignature' })
    )
  })
  it('starts annexure upload with PDF-only route', async () => {
    const storage = port()
    await orchestrateBillingDocumentTemplateAsset(
      {
        action: 'start',
        templateId: 'dtpl_1',
        target: 'annexure',
        fileName: 'terms.pdf',
        contentType: 'application/pdf',
        sizeBytes: 100,
      },
      target,
      { storage, attach: vi.fn() }
    )
    expect(storage.uploads.create).toHaveBeenCalledWith(
      expect.objectContaining({ route_key: 'billing.documentAnnexure' })
    )
  })
  it('rejects SVG at the request boundary', () => {
    expect(
      billingDocumentTemplateAssetRequestSchema.safeParse({
        action: 'start',
        templateId: 'dtpl_1',
        target: 'general',
        fileName: 'image.svg',
        contentType: 'image/svg+xml',
        sizeBytes: 100,
      }).success
    ).toBe(false)
  })
  it('rejects a PDF sent to an image target before opening Storage', async () => {
    const storage = port()
    const result = await orchestrateBillingDocumentTemplateAsset(
      {
        action: 'start',
        templateId: 'dtpl_1',
        target: 'general',
        fileName: 'wrong.pdf',
        contentType: 'application/pdf',
        sizeBytes: 100,
      },
      target,
      { storage, attach: vi.fn() }
    )
    expect(result.status).toBe(400)
    expect(storage.uploads.create).not.toHaveBeenCalled()
  })
  it('rejects an image above two megabytes before opening Storage', async () => {
    const storage = port()
    const result = await orchestrateBillingDocumentTemplateAsset(
      {
        action: 'start',
        templateId: 'dtpl_1',
        target: 'general',
        fileName: 'large.png',
        contentType: 'image/png',
        sizeBytes: 2 * 1024 * 1024 + 1,
      },
      target,
      { storage, attach: vi.fn() }
    )
    expect(result.status).toBe(400)
    expect(storage.uploads.create).not.toHaveBeenCalled()
  })
  it('does not switch template reference when verification failed', async () => {
    const storage = port()
    storage.uploads.complete.mockResolvedValue({
      data: readyFile({ status: 'failed' }),
      error: null,
    })
    const attach = vi.fn()
    const result = await orchestrateBillingDocumentTemplateAsset(
      complete,
      target,
      { storage, attach }
    )
    expect(result.status).toBe(409)
    expect(attach).not.toHaveBeenCalled()
    expect(storage.resourceLinks.create).not.toHaveBeenCalled()
  })
  it('does not switch template reference for another organization file', async () => {
    const storage = port()
    storage.uploads.complete.mockResolvedValue({
      data: readyFile({ owner_id: 'org_other' }),
      error: null,
    })
    const attach = vi.fn()
    await orchestrateBillingDocumentTemplateAsset(complete, target, {
      storage,
      attach,
    })
    expect(attach).not.toHaveBeenCalled()
  })
  it('attaches only after Storage marks the file ready and links it', async () => {
    const storage = port()
    const attach = vi.fn().mockResolvedValue(true)
    const result = await orchestrateBillingDocumentTemplateAsset(
      complete,
      target,
      { storage, attach }
    )
    expect(result.status).toBe(200)
    expect(storage.resourceLinks.create).toHaveBeenCalledTimes(1)
    expect(attach).toHaveBeenCalledWith('file_ABC')
  })
  it('leaves the old template reference if Billing update fails', async () => {
    const storage = port()
    const result = await orchestrateBillingDocumentTemplateAsset(
      complete,
      target,
      { storage, attach: vi.fn().mockResolvedValue(false) }
    )
    expect(result.status).toBe(502)
    expect(storage.resourceLinks.create).toHaveBeenCalledTimes(1)
  })
  it('publishes an image reference in the correct settings section', () => {
    const template = {
      settings: {},
      resolvedSettings: layoutDefaults('standard', 'invoice'),
    }
    expect(
      withTemplateAsset(template, 'header', 'file_ABC').header
        ?.backgroundImageFileId
    ).toBe('file_ABC')
  })
  it('appends an annexure without replacing existing ordered files', () => {
    const resolvedSettings = layoutDefaults('standard', 'invoice')
    resolvedSettings.otherDetails.annexures = [
      { fileId: 'file_OLD', title: 'Prior terms' },
    ]
    const result = withTemplateAsset(
      { settings: {}, resolvedSettings },
      'annexure',
      'file_NEW',
      'Updated terms'
    )
    expect(result.otherDetails?.annexures).toEqual([
      { fileId: 'file_OLD', title: 'Prior terms' },
      { fileId: 'file_NEW', title: 'Updated terms' },
    ])
  })
  it('rejects a fourth annexure without changing original settings', () => {
    const resolvedSettings = layoutDefaults('standard', 'invoice')
    resolvedSettings.otherDetails.annexures = [1, 2, 3].map((number) => ({
      fileId: `file_${number}`,
      title: 'Terms',
    }))
    const template = { settings: {}, resolvedSettings }
    expect(() => withTemplateAsset(template, 'annexure', 'file_NEW')).toThrow()
    expect(template.settings).toEqual({})
  })
})
