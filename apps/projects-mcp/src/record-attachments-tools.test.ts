import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { RecordAttachment } from '@876/projects/contracts'

import {
  handleRecordAttachmentGet,
  handleRecordAttachmentsList,
} from './record-attachments-tools'
import { config, createClient, textOf } from './handlers.test-fixtures'

function attachment(
  overrides: Partial<RecordAttachment> = {}
): RecordAttachment {
  return {
    object: 'projects.record-attachment',
    linkId: 'rlink_1',
    fileId: 'file_1',
    resourceType: 'issue',
    resourceId: 'iss_123',
    name: 'shot.png',
    contentType: 'image/png',
    sizeBytes: 12,
    status: 'ready',
    addedByUserId: 'usr_1',
    createdAt: 1788400000,
    ...overrides,
  }
}

describe('record attachment tools', () => {
  const { client } = createClient()

  beforeEach(() => {
    vi.clearAllMocks()
    vi.restoreAllMocks()
  })

  it('lists record attachments with metadata and retrieval hint', async () => {
    const list = vi.spyOn(client.recordAttachments, 'list').mockResolvedValue({
      data: {
        attachments: [attachment()],
        commentAttachments: [
          {
            commentId: 'cmt_3',
            attachments: [
              attachment({
                linkId: 'rlink_9',
                fileId: 'file_9',
                resourceType: 'comment',
                resourceId: 'cmt_3',
                name: 'note.pdf',
                contentType: 'application/pdf',
                sizeBytes: 90112,
              }),
            ],
          },
        ],
        truncated: false,
        unavailableCount: 0,
      },
      error: null,
    })

    const result = await handleRecordAttachmentsList(client, config, {
      resourceType: 'issue',
      resourceId: 'iss_123',
      includeComments: true,
    })

    expect(textOf(result)).toContain(
      '- shot.png — image/png, 12 B — file `file_1`'
    )
    expect(textOf(result)).toContain(
      '- [cmt_3] note.pdf — application/pdf, 88 KB — file `file_9`'
    )
    expect(textOf(result)).toContain('record_attachment_get')
    expect(list).toHaveBeenCalledWith('org_test_123', {
      resourceType: 'issue',
      resourceId: 'iss_123',
      includeComments: true,
    })
  })

  it('reports truncation and unavailable files without failing', async () => {
    vi.spyOn(client.recordAttachments, 'list').mockResolvedValue({
      data: {
        attachments: [],
        commentAttachments: [],
        truncated: true,
        unavailableCount: 2,
      },
      error: null,
    })

    const result = await handleRecordAttachmentsList(client, config, {
      resourceType: 'issue',
      resourceId: 'iss_123',
    })

    expect(textOf(result)).toContain('List truncated at 100 entries.')
    expect(textOf(result)).toContain('2 attachments unavailable.')
    expect(result.structuredContent).toMatchObject({
      truncated: true,
      unavailableCount: 2,
    })
  })

  it('rejects unknown resource types without calling', async () => {
    const list = vi.spyOn(client.recordAttachments, 'list')

    const result = await handleRecordAttachmentsList(client, config, {
      resourceType: 'run',
      resourceId: 'run_1',
    })

    expect(textOf(result, 0)).toContain('validation/invalid-arguments')
    expect(list).not.toHaveBeenCalled()
  })

  it('returns image bytes as inline image content', async () => {
    const bytes = new TextEncoder().encode('fake-png-bytes')
    vi.spyOn(client.recordAttachments, 'readContent').mockResolvedValue({
      data: { bytes, contentType: 'image/png' },
      error: null,
    })

    const result = await handleRecordAttachmentGet(client, config, {
      resourceType: 'issue',
      resourceId: 'iss_123',
      fileId: 'file_1',
    })

    expect(result.content).toHaveLength(2)
    expect(result.content[1]).toEqual({
      type: 'image',
      data: Buffer.from(bytes).toString('base64'),
      mimeType: 'image/png',
    })
    expect(result.structuredContent).toEqual({
      fileId: 'file_1',
      contentType: 'image/png',
      byteSize: bytes.byteLength,
      inline: 'image',
    })
  })

  it('returns text bytes inline', async () => {
    const bytes = new TextEncoder().encode('hello log')
    vi.spyOn(client.recordAttachments, 'readContent').mockResolvedValue({
      data: { bytes, contentType: 'text/plain' },
      error: null,
    })

    const result = await handleRecordAttachmentGet(client, config, {
      resourceType: 'comment',
      resourceId: 'cmt_3',
      fileId: 'file_2',
    })

    expect(textOf(result)).toContain('hello log')
    expect(result.structuredContent).toMatchObject({ inline: 'text' })
  })

  it('names the capability gap for binary types instead of omitting', async () => {
    const bytes = new TextEncoder().encode('%PDF-fake')
    vi.spyOn(client.recordAttachments, 'readContent').mockResolvedValue({
      data: { bytes, contentType: 'application/pdf' },
      error: null,
    })

    const result = await handleRecordAttachmentGet(client, config, {
      resourceType: 'issue',
      resourceId: 'iss_123',
      fileId: 'file_3',
    })

    expect(textOf(result)).toContain('Only images and text render inline')
    expect(result.content).toHaveLength(1)
    expect(result.structuredContent).toMatchObject({
      inline: 'metadata-only',
    })
  })

  it('passes read errors through', async () => {
    vi.spyOn(client.recordAttachments, 'readContent').mockResolvedValue({
      data: null,
      error: {
        code: 'projects/record-attachment-not-found',
        message: 'missing',
      },
    })

    const result = await handleRecordAttachmentGet(client, config, {
      resourceType: 'issue',
      resourceId: 'iss_123',
      fileId: 'file_missing',
    })

    expect(textOf(result, 0)).toContain('projects/record-attachment-not-found')
  })
})
