import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { RecordAttachment } from '@876/projects/contracts'

import {
  handleRecordAttachmentGet,
  handleRecordAttachmentsList,
} from './record-attachments-tools.js'
import { config, createClient, textOf } from './handlers.test-fixtures.js'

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
    inspectability: 'inspectable',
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
        truncationReason: null,
        nextCursor: null,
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
    expect(textOf(result)).toContain(
      'projects_read resource record_attachment action get'
    )
    expect(textOf(result)).not.toContain('Continue:')
    expect(list).toHaveBeenCalledWith('org_test_123', {
      resourceType: 'issue',
      resourceId: 'iss_123',
      includeComments: true,
    })
  })

  it('continues a truncated list with the exact cursor call', async () => {
    const list = vi.spyOn(client.recordAttachments, 'list').mockResolvedValue({
      data: {
        attachments: [attachment()],
        commentAttachments: [],
        truncated: true,
        truncationReason: 'entry-limit',
        nextCursor: 'cursor_abc',
        unavailableCount: 2,
      },
      error: null,
    })

    const result = await handleRecordAttachmentsList(client, config, {
      resourceType: 'issue',
      resourceId: 'iss_123',
      includeComments: true,
    })

    const text = textOf(result)
    expect(text).toContain('2 attachments unavailable.')
    expect(text).toContain(
      'Showing 1 attachment. Intake stopped at the item limit. More attachments remain.'
    )
    expect(text).toContain('record_attachment.list {')
    expect(text).toContain('resourceType: "issue",')
    expect(text).toContain('resourceId: "iss_123",')
    expect(text).toContain('includeComments: true,')
    expect(text).toContain('cursor: "cursor_abc"')
    expect(result.structuredContent).toMatchObject({
      truncated: true,
      truncationReason: 'entry-limit',
      nextCursor: 'cursor_abc',
    })
    expect(list).toHaveBeenCalledWith('org_test_123', {
      resourceType: 'issue',
      resourceId: 'iss_123',
      includeComments: true,
    })
  })

  it('names the scan budget when the scan stops early', async () => {
    vi.spyOn(client.recordAttachments, 'list').mockResolvedValue({
      data: {
        attachments: [],
        commentAttachments: [],
        truncated: true,
        truncationReason: 'scan-budget',
        nextCursor: 'cursor_budget',
        unavailableCount: 0,
      },
      error: null,
    })

    const result = await handleRecordAttachmentsList(client, config, {
      resourceType: 'goal',
      resourceId: 'ms_1',
    })

    expect(textOf(result)).toContain('The scan reached its request budget.')
    expect(textOf(result)).toContain('cursor: "cursor_budget"')
    expect(textOf(result)).not.toContain('includeComments')
  })

  it('forwards entry limits and resume cursors', async () => {
    const list = vi.spyOn(client.recordAttachments, 'list').mockResolvedValue({
      data: {
        attachments: [],
        commentAttachments: [],
        truncated: false,
        truncationReason: null,
        nextCursor: null,
        unavailableCount: 0,
      },
      error: null,
    })

    await handleRecordAttachmentsList(client, config, {
      resourceType: 'comment',
      resourceId: 'cmt_3',
      limit: 5,
      cursor: 'cursor_1',
    })

    expect(list).toHaveBeenCalledWith('org_test_123', {
      resourceType: 'comment',
      resourceId: 'cmt_3',
      limit: 5,
      cursor: 'cursor_1',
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
      data: {
        bytes,
        contentType: 'image/png',
        startOffset: 0,
        totalBytes: bytes.byteLength,
        nextOffset: null,
      },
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
      status: 'inspected',
      kind: 'image',
      contentType: 'image/png',
      byteSize: bytes.byteLength,
      totalBytes: bytes.byteLength,
    })
  })

  it('returns text bytes inline', async () => {
    const bytes = new TextEncoder().encode('hello log')
    vi.spyOn(client.recordAttachments, 'readContent').mockResolvedValue({
      data: {
        bytes,
        contentType: 'text/plain',
        startOffset: 0,
        totalBytes: bytes.byteLength,
        nextOffset: null,
      },
      error: null,
    })

    const result = await handleRecordAttachmentGet(client, config, {
      resourceType: 'comment',
      resourceId: 'cmt_3',
      fileId: 'file_2',
    })

    expect(textOf(result)).toContain('hello log')
    expect(result.structuredContent).toMatchObject({
      status: 'inspected',
      kind: 'text',
    })
  })

  it.each([
    ['projects/record-attachment-unsupported-type', 'unsupported-type'],
    ['projects/record-attachment-too-large', 'too-large'],
    ['projects/record-attachment-not-ready', 'not-ready'],
    ['projects/record-attachment-unavailable', 'unavailable'],
  ])('reports a %s rejection as a typed outcome', async (code, status) => {
    vi.spyOn(client.recordAttachments, 'readContent').mockResolvedValue({
      data: null,
      error: { code, message: `${code} happened` },
    })

    const result = await handleRecordAttachmentGet(client, config, {
      resourceType: 'issue',
      resourceId: 'iss_123',
      fileId: 'file_3',
    })

    expect(result.isError).toBeFalsy()
    expect(textOf(result)).toContain(`file_3 was not inspected (${status})`)
    expect(result.structuredContent).toEqual({
      fileId: 'file_3',
      status,
      reason: `${code} happened`,
    })
  })

  it('reports bytes for an unrenderable type instead of dumping them', async () => {
    const bytes = new TextEncoder().encode('%PDF-fake')
    vi.spyOn(client.recordAttachments, 'readContent').mockResolvedValue({
      data: {
        bytes,
        contentType: 'application/pdf',
        startOffset: 0,
        totalBytes: bytes.byteLength,
        nextOffset: null,
      },
      error: null,
    })

    const result = await handleRecordAttachmentGet(client, config, {
      resourceType: 'issue',
      resourceId: 'iss_123',
      fileId: 'file_3',
    })

    expect(textOf(result)).toContain('does not support application/pdf')
    expect(textOf(result)).not.toContain('%PDF-fake')
    expect(result.content).toHaveLength(1)
    expect(result.structuredContent).toMatchObject({
      status: 'unsupported-type',
      contentType: 'application/pdf',
    })
  })

  it('continues a partial text window with the exact offset call', async () => {
    const bytes = new TextEncoder().encode('first-window-bytes')
    const readContent = vi
      .spyOn(client.recordAttachments, 'readContent')
      .mockResolvedValue({
        data: {
          bytes,
          contentType: 'text/plain',
          startOffset: 0,
          totalBytes: 200,
          nextOffset: 18,
        },
        error: null,
      })

    const result = await handleRecordAttachmentGet(client, config, {
      resourceType: 'issue',
      resourceId: 'iss_123',
      fileId: 'file_2',
    })

    const text = textOf(result)
    expect(text).toContain('bytes 0-17 of 200')
    expect(text).toContain('first-window-bytes')
    expect(text).toContain('More text remains.')
    expect(text).toContain(
      'projects_read resource record_attachment action get {'
    )
    expect(text).toContain('fileId: "file_2",')
    expect(text).toContain('offset: 18')
    expect(result.structuredContent).toEqual({
      fileId: 'file_2',
      status: 'inspected-partial',
      kind: 'text',
      contentType: 'text/plain',
      byteSize: 18,
      totalBytes: 200,
      nextOffset: 18,
    })
    expect(readContent).toHaveBeenCalledWith('org_test_123', 'file_2', {
      resourceType: 'issue',
      resourceId: 'iss_123',
    })
  })

  it('completes a resumed text window without further instruction', async () => {
    const bytes = new TextEncoder().encode('tail')
    const readContent = vi
      .spyOn(client.recordAttachments, 'readContent')
      .mockResolvedValue({
        data: {
          bytes,
          contentType: 'text/csv',
          startOffset: 196,
          totalBytes: 200,
          nextOffset: null,
        },
        error: null,
      })

    const result = await handleRecordAttachmentGet(client, config, {
      resourceType: 'issue',
      resourceId: 'iss_123',
      fileId: 'file_2',
      offset: 196,
    })

    const text = textOf(result)
    expect(text).toContain('bytes 196-199 of 200')
    expect(text).toContain('tail')
    expect(text).not.toContain('More text remains.')
    expect(text).not.toContain('Continue:')
    expect(result.structuredContent).toMatchObject({
      status: 'inspected',
      kind: 'text',
    })
    expect(result.structuredContent).not.toHaveProperty('nextOffset')
    expect(readContent).toHaveBeenCalledWith('org_test_123', 'file_2', {
      resourceType: 'issue',
      resourceId: 'iss_123',
      offset: 196,
    })
  })

  it('names an empty final window instead of printing a range', async () => {
    vi.spyOn(client.recordAttachments, 'readContent').mockResolvedValue({
      data: {
        bytes: new TextEncoder().encode(''),
        contentType: 'text/plain',
        startOffset: 200,
        totalBytes: 200,
        nextOffset: null,
      },
      error: null,
    })

    const result = await handleRecordAttachmentGet(client, config, {
      resourceType: 'issue',
      resourceId: 'iss_123',
      fileId: 'file_2',
      offset: 200,
    })

    expect(textOf(result)).toContain('window at offset 200 is empty')
    expect(result.structuredContent).toMatchObject({ status: 'inspected' })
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

    expect(result.isError).toBe(true)
    expect(textOf(result, 0)).toContain('projects/record-attachment-not-found')
  })
})
