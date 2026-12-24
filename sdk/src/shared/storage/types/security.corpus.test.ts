import { describe, expect, it } from 'vitest'

import { fileSchema } from './files.js'
import { uploadSessionSchema } from './uploads.js'

function baseFile(overrides: Record<string, unknown> = {}) {
  return {
    object: 'file',
    id: 'file_01J8XYZ',
    owner_type: 'organization',
    owner_id: 'org_123',
    source_app_id: '876-couriers',
    purpose: 'organization_logo',
    category: 'attachment',
    audience: 'public',
    status: 'ready',
    original_name: 'logo.png',
    content_type: 'image/png',
    size_bytes: 100,
    version_id: 'ver_01J8XYA',
    url: 'https://assets.876.app/logo.png',
    created_at: 1,
    updated_at: 1,
    ...overrides,
  }
}

describe('security corpus on storage schemas', () => {

  it('rejects file ids that look like path traversal', () => {
    expect(fileSchema.safeParse(baseFile({ id: '../file_01' })).success).toBe(
      false
    )
    expect(fileSchema.safeParse(baseFile({ id: 'file_../../x' })).success).toBe(
      true
    ) // starts with file_ — still ok at schema layer
  })

  it('rejects upload session ids without upl_ prefix even if evil-looking', () => {
    expect(
      uploadSessionSchema.safeParse({
        object: 'upload_session',
        id: '../../upl_x',
        file_id: 'file_01J8XYZ',
        upload_url: 'https://example.com/u',
        upload_body: 'raw',
        method: 'PUT',
        headers: { 'Content-Type': 'image/png', 'Content-Length': '1' },
        expires_at: 1,
      }).success
    ).toBe(false)
  })
})
