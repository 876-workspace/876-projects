import { describe, expect, it } from 'vitest'

import {
  PLAN_EXPORT_CONVERTER_VERSIONS,
  resolveRevisionContent,
  revisionConflictError,
} from '../wiki.content.js'

const RICH_DOC = {
  schema: '876.richdoc',
  version: 1,
  blocks: [
    {
      id: 'blk_1',
      type: 'paragraph',
      data: { content: [{ type: 'text', text: 'Hello rich' }] },
    },
  ],
}

describe('resolveRevisionContent', () => {
  it('passes Markdown bodies through untouched', () => {
    const result = resolveRevisionContent({ body: 'Hello **markdown**' })
    expect(result.error).toBeNull()
    expect(result.data).toEqual({
      format: 'markdown',
      body: 'Hello **markdown**',
    })
  })

  it('rejects rich content on the Markdown format', () => {
    const result = resolveRevisionContent({
      body: 'Hi',
      content: RICH_DOC,
      contentFormat: 'markdown',
    })
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/invalid-request')
  })

  it('rejects an unknown content format', () => {
    const result = resolveRevisionContent({
      body: 'Hi',
      contentFormat: 'html',
    })
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/invalid-request')
  })

  it('validates rich content and generates the Markdown projection', () => {
    const result = resolveRevisionContent({
      content: RICH_DOC,
      contentFormat: 'richdoc',
    })
    expect(result.error).toBeNull()
    expect(result.data?.format).toBe('richdoc')
    expect(result.data?.body).toContain('Hello rich')
    if (result.data?.format === 'richdoc') {
      expect(result.data.doc.blocks).toHaveLength(1)
      expect(result.data.doc.version).toBe(1)
    }
  })

  it('rejects a caller-supplied body alongside rich content', () => {
    const result = resolveRevisionContent({
      body: 'Sneaky override',
      content: RICH_DOC,
      contentFormat: 'richdoc',
    })
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/invalid-request')
  })

  it('requires rich content for the richdoc format', () => {
    const result = resolveRevisionContent({ contentFormat: 'richdoc' })
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/invalid-request')
  })

  it('rejects invalid rich documents visibly', () => {
    const result = resolveRevisionContent({
      content: { schema: '876.richdoc', version: 1, blocks: [{ id: 'x' }] },
      contentFormat: 'richdoc',
    })
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/invalid-request')
    expect(result.error?.description).toContain('Invalid rich document')
  })

  it('rejects unsupported rich versions visibly', () => {
    const result = resolveRevisionContent({
      content: { ...RICH_DOC, version: 99 },
      contentFormat: 'richdoc',
    })
    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/invalid-request')
  })
})

describe('indexing contract', () => {
  it('projects hostile rich content to indexable text without scripts or JSON', () => {
    const result = resolveRevisionContent({
      contentFormat: 'richdoc',
      content: {
        schema: '876.richdoc',
        version: 1,
        blocks: [
          {
            id: 'blk_1',
            type: 'paragraph',
            data: {
              content: [
                {
                  type: 'text',
                  text: 'Hello <script>alert("xss")</script> world',
                },
              ],
            },
          },
          {
            id: 'blk_2',
            type: 'interactive-html',
            data: {
              artifactId: 'art_1',
              artifactVersion: 3,
              title: 'Burndown widget',
              description: 'Sprint burndown visualization',
            },
          },
        ],
      },
    })
    expect(result.error).toBeNull()
    const body = result.data?.body ?? ''
    // Readable text survives; executable markup and the JSON envelope do not.
    expect(body).toContain('Hello')
    expect(body).toContain('Burndown widget')
    expect(body).not.toMatch(/(?<!\\)<script/)
    expect(body).not.toContain('876.richdoc')
    expect(body).not.toContain('"blocks"')
  })
})

describe('PLAN_EXPORT_CONVERTER_VERSIONS', () => {
  it('versions both export pipelines', () => {
    expect(PLAN_EXPORT_CONVERTER_VERSIONS.markdown).toBe('markdown/1')
    expect(PLAN_EXPORT_CONVERTER_VERSIONS.richdoc).toMatch(
      /^richdoc-markdown\/\d+$/
    )
  })
})

describe('revisionConflictError', () => {
  it('names the missing token and the current revision', () => {
    const error = revisionConflictError(undefined, 'wrv_9')
    expect(error.code).toBe('projects/wiki-revision-conflict')
    expect(error.httpStatus).toBe(409)
    expect(error.details).toEqual({
      expectedRevisionId: null,
      currentRevisionId: 'wrv_9',
    })
  })

  it('names the stale token and the current revision', () => {
    const error = revisionConflictError('wrv_1', 'wrv_2')
    expect(error.details).toEqual({
      expectedRevisionId: 'wrv_1',
      currentRevisionId: 'wrv_2',
    })
  })
})
