import { describe, expect, it } from 'vitest'

import {
  diffRichDocs,
  parseRichDoc,
  richDocsEqual,
  type RichDoc,
} from './index.js'

function docOf(blocks: { id: string; type: string; data: unknown }[]): RichDoc {
  return parseRichDoc({
    schema: '876.richdoc',
    version: 1,
    blocks,
  })
}

function paragraph(text: string): {
  content: { type: string; text: string }[]
} {
  return { content: [{ type: 'text', text }] }
}

describe('richdoc diff', () => {
  it('reports no ops for identical documents', () => {
    const before = docOf([
      { id: 'blk_1', type: 'paragraph', data: paragraph('a') },
      { id: 'blk_2', type: 'divider', data: {} },
    ])
    const after = docOf([
      { id: 'blk_1', type: 'paragraph', data: paragraph('a') },
      { id: 'blk_2', type: 'divider', data: {} },
    ])
    expect(diffRichDocs(before, after)).toEqual({
      added: [],
      removed: [],
      moved: [],
      changed: [],
    })
    expect(richDocsEqual(before, after)).toBe(true)
  })

  it('reports added and removed blocks with indices', () => {
    const before = docOf([
      { id: 'blk_1', type: 'paragraph', data: paragraph('keep') },
      { id: 'blk_gone', type: 'divider', data: {} },
    ])
    const after = docOf([
      { id: 'blk_new', type: 'paragraph', data: paragraph('new') },
      { id: 'blk_1', type: 'paragraph', data: paragraph('keep') },
    ])
    const diff = diffRichDocs(before, after)
    expect(diff.added).toEqual([
      {
        op: 'added',
        id: 'blk_new',
        index: 0,
        block: after.blocks[0],
      },
    ])
    expect(diff.removed.map((entry) => entry.id)).toEqual(['blk_gone'])
    expect(diff.removed[0]?.index).toBe(1)
    expect(richDocsEqual(before, after)).toBe(false)
  })

  it('reports data edits as changed, not remove plus add', () => {
    const before = docOf([
      { id: 'blk_1', type: 'paragraph', data: paragraph('before') },
    ])
    const after = docOf([
      { id: 'blk_1', type: 'paragraph', data: paragraph('after') },
    ])
    const diff = diffRichDocs(before, after)
    expect(diff.added).toEqual([])
    expect(diff.removed).toEqual([])
    expect(diff.moved).toEqual([])
    expect(diff.changed).toHaveLength(1)
    expect(diff.changed[0]).toMatchObject({
      op: 'changed',
      id: 'blk_1',
      index: 0,
    })
  })

  it('reports reordering as moves without replacement noise', () => {
    const before = docOf([
      { id: 'blk_1', type: 'paragraph', data: paragraph('a') },
      { id: 'blk_2', type: 'paragraph', data: paragraph('b') },
      { id: 'blk_3', type: 'paragraph', data: paragraph('c') },
    ])
    const after = docOf([
      { id: 'blk_3', type: 'paragraph', data: paragraph('c') },
      { id: 'blk_1', type: 'paragraph', data: paragraph('a') },
      { id: 'blk_2', type: 'paragraph', data: paragraph('b') },
    ])
    const diff = diffRichDocs(before, after)
    expect(diff.added).toEqual([])
    expect(diff.removed).toEqual([])
    expect(diff.changed).toEqual([])
    expect(diff.moved).toEqual([{ op: 'moved', id: 'blk_3', from: 2, to: 0 }])
    expect(richDocsEqual(before, after)).toBe(false)
  })

  it('reports moves and edits together when both happen', () => {
    const before = docOf([
      { id: 'blk_1', type: 'paragraph', data: paragraph('a') },
      { id: 'blk_2', type: 'paragraph', data: paragraph('b') },
    ])
    const after = docOf([
      { id: 'blk_2', type: 'paragraph', data: paragraph('b edited') },
      { id: 'blk_1', type: 'paragraph', data: paragraph('a') },
    ])
    const diff = diffRichDocs(before, after)
    // Tie-breaking keeps earlier after-order ids stable, so the untouched
    // block reports the move and the edited block reports the change.
    expect(diff.moved).toEqual([{ op: 'moved', id: 'blk_1', from: 0, to: 1 }])
    expect(diff.changed.map((entry) => entry.id)).toEqual(['blk_2'])
  })

  it('treats nested item edits as block-level changes', () => {
    const items = (label: string) => ({
      items: [
        {
          id: 'blk_item',
          content: [{ type: 'text', text: label }],
          children: [],
        },
      ],
    })
    const before = docOf([
      { id: 'blk_1', type: 'bulleted-list', data: items('a') },
    ])
    const after = docOf([
      { id: 'blk_1', type: 'bulleted-list', data: items('b') },
    ])
    const diff = diffRichDocs(before, after)
    expect(diff.changed.map((entry) => entry.id)).toEqual(['blk_1'])
    expect(diff.added).toEqual([])
    expect(diff.removed).toEqual([])
  })

  it('preserves ids across diff inputs and stays deterministic', () => {
    const before = docOf([
      { id: 'blk_1', type: 'paragraph', data: paragraph('a') },
      { id: 'blk_2', type: 'paragraph', data: paragraph('b') },
    ])
    const snapshot = JSON.stringify({ before })
    const after = docOf([
      { id: 'blk_2', type: 'paragraph', data: paragraph('b') },
      { id: 'blk_1', type: 'paragraph', data: paragraph('a') },
      { id: 'blk_3', type: 'divider', data: {} },
    ])
    const first = diffRichDocs(before, after)
    const second = diffRichDocs(before, after)
    expect(second).toEqual(first)
    expect(JSON.stringify({ before })).toBe(snapshot)
    expect(first.moved.map((entry) => entry.id).sort()).toEqual(['blk_1'])
    expect(first.added.map((entry) => entry.id)).toEqual(['blk_3'])
  })
})
