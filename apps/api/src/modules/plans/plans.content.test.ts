import { describe, expect, it } from 'vitest'
import {
  applyContentPatch,
  dryRunResult,
  resolvePlanWriteContent,
  resolveRevisionContent,
} from './plans.content.js'
import { resolveCommentContent } from '../collaboration/comment-content.js'

const exhibit = (id: string, data: unknown) => ({
  id,
  type: 'exhibit',
  data: {
    exhibit: 'chart.pie',
    version: 1,
    data,
    projection: { title: 'forged', text: 'forged' },
  },
})
const doc = (blocks: unknown[]) => ({
  schema: '876.richdoc',
  version: 1,
  blocks,
})

describe('plan exhibit content', () => {
  it.each([
    { body: 'body' },
    { content: doc([]) },
    { contentFormat: 'markdown' },
  ])('rejects source combined with incompatible inputs', (other) => {
    expect(
      resolveRevisionContent({ source: '# Plan', ...other }).error?.param
    ).toBe('source')
  })
  it('retains all structural RichDoc validation issues', () => {
    const result = resolveRevisionContent({
      contentFormat: 'richdoc',
      content: doc([
        { id: 'a', type: 'unknown', data: {} },
        { id: 'b', type: 'unknown', data: {} },
      ]),
    })
    expect(
      (result.error?.details?.issues as unknown[]).length
    ).toBeGreaterThanOrEqual(2)
  })
  it.each([
    { body: 'Markdown' },
    { content: doc([]) },
    { source: '# Source' },
    { contentFormat: 'richdoc' },
  ])('rejects patch combined with another content input', (other) => {
    const result = resolvePlanWriteContent(
      {
        ...other,
        contentPatch: [{ op: 'remove', blockId: 'a' }],
        expectedRevisionId: 'revision',
      },
      {
        contentFormat: 'richdoc',
        content: doc([{ id: 'a', type: 'divider', data: {} }]),
      }
    )
    expect(result.error?.param).toBe('contentPatch')
  })
  it('requires a current richdoc and expected revision for a patch', () => {
    const contentPatch = [{ op: 'remove' as const, blockId: 'a' }]
    expect(
      resolvePlanWriteContent(
        { contentPatch },
        { contentFormat: 'richdoc', content: doc([]) }
      ).error?.param
    ).toBe('contentPatch')
    expect(
      resolvePlanWriteContent(
        { contentPatch, expectedRevisionId: 'revision' },
        { contentFormat: 'markdown', content: null }
      ).error?.param
    ).toBe('contentPatch')
  })
  it('generates IDs for inserted blocks and validates the complete result', () => {
    const initial = doc([{ id: 'a', type: 'divider', data: {} }])
    const result = applyContentPatch(initial, [
      { op: 'insert', after: 'a', block: { type: 'divider', data: {} } },
    ])
    expect(result.data?.format).toBe('richdoc')
    if (result.data?.format !== 'richdoc') throw new Error('Expected richdoc')
    expect(result.data.doc.blocks[1].id).toBeTruthy()
    expect(initial.blocks).toHaveLength(1)
    const invalid = applyContentPatch(initial, [
      {
        op: 'insert',
        block: {
          type: 'exhibit',
          data: { exhibit: 'chart.pie', version: 1, data: { segments: [] } },
        },
      },
    ])
    expect(invalid.error?.details).toMatchObject({ issues: expect.any(Array) })
  })
  it('reports all unknown patch targets without changing the input', () => {
    const initial = doc([{ id: 'a', type: 'divider', data: {} }])
    const result = applyContentPatch(initial, [
      { op: 'remove', blockId: 'missing-1' },
      { op: 'remove', blockId: 'missing-2' },
    ])
    expect(result.error?.details).toMatchObject({
      issues: [{ blockId: 'missing-1' }, { blockId: 'missing-2' }],
    })
    expect(initial.blocks).toHaveLength(1)
  })
  it('returns all validation issues in dry runs', () => {
    const result = resolveRevisionContent({
      contentFormat: 'richdoc',
      content: doc([
        exhibit('a', { segments: [] }),
        exhibit('b', { segments: [] }),
      ]),
    })
    expect(dryRunResult(result)).toMatchObject({
      valid: false,
      issues: expect.arrayContaining([
        expect.objectContaining({ blockId: 'a' }),
        expect.objectContaining({ blockId: 'b' }),
      ]),
    })
  })
  it('applies patches in order and reports missing targets', () => {
    const initial = doc([
      {
        id: 'a',
        type: 'paragraph',
        data: { content: [{ type: 'text', text: 'First' }] },
      },
    ])
    const result = applyContentPatch(initial, [
      {
        op: 'insert',
        after: 'a',
        block: { id: 'b', type: 'divider', data: {} },
      },
      { op: 'remove', blockId: 'a' },
    ])
    expect(result.data).toMatchObject({ doc: { blocks: [{ id: 'b' }] } })
    expect(
      applyContentPatch(initial, [{ op: 'remove', blockId: 'missing' }]).error
        ?.details
    ).toMatchObject({ issues: [{ blockId: 'missing' }] })
  })
  it('compiles source and reports every invalid fence', () => {
    const result = resolveRevisionContent({
      source:
        '## Plan\n\n```exhibit chart.pie\n{"segments":[{"label":"A","value":1}]}\n```',
    })
    expect(result.data).toMatchObject({
      format: 'richdoc',
      doc: {
        blocks: [
          { type: 'heading' },
          { type: 'exhibit', data: { exhibit: 'chart.pie' } },
        ],
      },
    })
    const invalid = resolveRevisionContent({
      source:
        '```exhibit missing\n{}\n```\n\n```exhibit chart.pie\nnot json\n```',
    })
    expect(invalid.error?.details).toMatchObject({
      issues: [
        { line: 1, fenceId: 'missing' },
        { line: 5, fenceId: 'chart.pie' },
      ],
    })
  })
  it('validates all exhibits and returns their issues', () => {
    const result = resolveRevisionContent({
      contentFormat: 'richdoc',
      content: doc([
        exhibit('a', { segments: [] }),
        exhibit('b', { segments: [] }),
      ]),
    })
    expect(result.error).toMatchObject({
      details: {
        issues: expect.arrayContaining([
          expect.objectContaining({ blockId: 'a' }),
          expect.objectContaining({ blockId: 'b' }),
        ]),
      },
    })
  })
  it('replaces untrusted projections and rejects exhibits in comments', () => {
    const content = doc([
      exhibit('a', { segments: [{ label: 'A', value: 1 }] }),
    ])
    const result = resolveRevisionContent({ contentFormat: 'richdoc', content })
    expect(result.data).toMatchObject({
      format: 'richdoc',
      doc: { blocks: [{ data: { projection: { text: 'A: 1' } } }] },
    })
    expect(
      resolveCommentContent({ contentFormat: 'richdoc', content }).error
        ?.description
    ).toContain('Exhibits are only allowed in plans')
  })
})
