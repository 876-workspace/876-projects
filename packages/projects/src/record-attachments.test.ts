import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import {
  ATTACHMENT_CONTENT_TYPE_CAPABILITIES,
  RECORD_ATTACHMENT_MAX_CONTENT_BYTES,
  classifyInspectability,
  isInspectableImageContentType,
  isInspectableTextContentType,
  recordAttachmentListEnvelopeSchema,
} from './record-attachments'

const base = {
  attachments: [],
  commentAttachments: [],
  unavailableCount: 0,
}

describe('recordAttachmentListEnvelopeSchema', () => {
  it('accepts a complete list without cursor or reason', () => {
    const parsed = recordAttachmentListEnvelopeSchema.safeParse({
      ...base,
      truncated: false,
      truncationReason: null,
      nextCursor: null,
    })

    expect(parsed.success).toBe(true)
  })

  it('accepts a truncated list with reason and cursor', () => {
    for (const truncationReason of ['entry-limit', 'scan-budget', 'deadline']) {
      const parsed = recordAttachmentListEnvelopeSchema.safeParse({
        ...base,
        truncated: true,
        truncationReason,
        nextCursor: 'cursor_1',
      })

      expect(parsed.success).toBe(true)
    }
  })

  it('rejects a truncated list without a cursor', () => {
    const parsed = recordAttachmentListEnvelopeSchema.safeParse({
      ...base,
      truncated: true,
      truncationReason: 'entry-limit',
      nextCursor: null,
    })

    expect(parsed.success).toBe(false)
  })

  it('rejects a truncated list without a reason', () => {
    const parsed = recordAttachmentListEnvelopeSchema.safeParse({
      ...base,
      truncated: true,
      truncationReason: null,
      nextCursor: 'cursor_1',
    })

    expect(parsed.success).toBe(false)
  })

  it('rejects a complete list carrying cursor state', () => {
    for (const extra of [
      { nextCursor: 'cursor_1' },
      { truncationReason: 'entry-limit' },
    ]) {
      const parsed = recordAttachmentListEnvelopeSchema.safeParse({
        ...base,
        truncated: false,
        truncationReason: null,
        nextCursor: null,
        ...extra,
      })

      expect(parsed.success).toBe(false)
    }
  })
})

describe('classifyInspectability', () => {
  it.each([
    'image/png',
    'image/jpeg',
    'image/webp',
    'image/gif',
    'text/plain',
    'text/csv',
    'text/markdown',
  ])('marks a ready %s file inspectable', (contentType) => {
    expect(classifyInspectability(contentType, 128, 'ready')).toBe(
      'inspectable'
    )
  })

  it('normalizes parameters and casing before the table lookup', () => {
    expect(
      classifyInspectability('text/plain; charset=utf-8', 128, 'ready')
    ).toBe('inspectable')
    expect(classifyInspectability('IMAGE/PNG', 128, 'ready')).toBe(
      'inspectable'
    )
  })

  it.each([
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/zip',
  ])('marks a ready %s file unsupported-type', (contentType) => {
    expect(classifyInspectability(contentType, 128, 'ready')).toBe(
      'unsupported-type'
    )
  })

  it('marks unknown MIME types unsupported-type instead of rendering them', () => {
    for (const contentType of [
      'image/svg+xml',
      'text/html',
      'application/json',
      'application/octet-stream',
    ]) {
      expect(classifyInspectability(contentType, 128, 'ready')).toBe(
        'unsupported-type'
      )
    }
  })

  it('marks oversized files too-large at exactly the byte cap boundary', () => {
    expect(
      classifyInspectability(
        'image/png',
        RECORD_ATTACHMENT_MAX_CONTENT_BYTES,
        'ready'
      )
    ).toBe('inspectable')
    expect(
      classifyInspectability(
        'image/png',
        RECORD_ATTACHMENT_MAX_CONTENT_BYTES + 1,
        'ready'
      )
    ).toBe('too-large')
  })

  it.each(['pending', 'uploaded', 'quarantined'])(
    'marks %s files not-ready',
    (status) => {
      expect(classifyInspectability('image/png', 128, status)).toBe('not-ready')
    }
  )

  it.each(['failed', 'deleted'])('marks %s files unavailable', (status) => {
    expect(classifyInspectability('image/png', 128, status)).toBe('unavailable')
  })

  it('orders status before size before type', () => {
    expect(
      classifyInspectability(
        'application/pdf',
        RECORD_ATTACHMENT_MAX_CONTENT_BYTES + 1,
        'failed'
      )
    ).toBe('unavailable')
    expect(
      classifyInspectability(
        'application/pdf',
        RECORD_ATTACHMENT_MAX_CONTENT_BYTES + 1,
        'pending'
      )
    ).toBe('not-ready')
    expect(
      classifyInspectability(
        'application/pdf',
        RECORD_ATTACHMENT_MAX_CONTENT_BYTES + 1,
        'ready'
      )
    ).toBe('too-large')
  })

  it('selects image and text kinds from the table, never prefixes', () => {
    expect(isInspectableImageContentType('image/png')).toBe(true)
    expect(isInspectableImageContentType('image/svg+xml')).toBe(false)
    expect(isInspectableTextContentType('text/markdown')).toBe(true)
    expect(isInspectableTextContentType('text/html')).toBe(false)
  })
})

describe('attachment capability exhaustiveness', () => {
  it('covers the storage upload allowlist exactly', async () => {
    const routesPath = fileURLToPath(
      new URL(
        '../../../apps/storage-api/domains/uploads/routes.py',
        import.meta.url
      )
    )
    const source = await readFile(routesPath, 'utf8')
    const start = source.indexOf('"projects.attachment"')
    expect(start).toBeGreaterThan(-1)
    const tuple = source
      .slice(start)
      .match(/allowed_content_types=\(([\s\S]*?)\)/)?.[1]
    expect(tuple).toBeDefined()
    const allowed = [...(tuple ?? '').matchAll(/"([^"]+)"/g)].map(
      (match) => match[1]
    )
    expect(allowed.length).toBeGreaterThan(0)
    // A new upload MIME type fails here until the capability table
    // above grants (or explicitly withholds) inline rendering.
    expect(new Set(Object.keys(ATTACHMENT_CONTENT_TYPE_CAPABILITIES))).toEqual(
      new Set(allowed)
    )
  })
})
