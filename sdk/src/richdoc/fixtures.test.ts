import { describe, expect, it } from 'vitest'

import {
  createRichDocFullDoc,
  createRichDocSpikeDoc,
  createSequentialId,
  createVisualPlanFixture,
  exportMarkdown,
  importMarkdown,
  parseRichDoc,
  RICHDOC_BLOCK_TYPES,
  RICHDOC_SPIKE_MARKDOWN,
  validateRichDoc,
} from './index.js'

function stripIds(value: unknown): unknown {
  return JSON.parse(
    JSON.stringify(value, (key, entry) => (key === 'id' ? undefined : entry))
  )
}

/**
 * Published round-trip guarantees for the shared spike fixture:
 * 1. The fixture imports with zero losses.
 * 2. Import output matches the builder modulo IDs.
 * 3. Import output validates cleanly.
 * 4. Export is byte-stable across runs.
 * 5. Re-importing the export is lossless and matches modulo IDs.
 */
describe('spike fixture round-trip guarantees', () => {
  it('imports the spike fixture with zero losses', () => {
    const { doc, losses } = importMarkdown(RICHDOC_SPIKE_MARKDOWN, {
      createId: createSequentialId('blk_spike'),
    })
    expect(losses).toEqual([])
    expect(doc.blocks).toHaveLength(15)
    expect(validateRichDoc(JSON.parse(JSON.stringify(doc))).success).toBe(true)
  })

  it('matches the builder modulo ids', () => {
    const imported = importMarkdown(RICHDOC_SPIKE_MARKDOWN, {
      createId: createSequentialId('blk_spike'),
    })
    const built = createRichDocSpikeDoc(createSequentialId('blk_built'))
    expect(validateRichDoc(JSON.parse(JSON.stringify(built))).success).toBe(
      true
    )
    expect(stripIds(imported.doc)).toEqual(stripIds(built))
  })

  it('exports byte-stable markdown', () => {
    const doc = createRichDocSpikeDoc(createSequentialId('blk_spike'))
    const first = exportMarkdown(parseRichDoc(doc))
    const second = exportMarkdown(parseRichDoc(doc))
    expect(first.losses).toEqual([])
    expect(second.markdown).toBe(first.markdown)
    expect(first.markdown).toContain('# Spike plan')
    expect(first.markdown).toContain(
      '[Login bug](876:issue/iss_1 "OAuth loop on retry.")'
    )
    expect(first.markdown).toContain('```ts:app.ts')
    expect(first.markdown).toContain('```mermaid')
  })

  it('re-imports the export losslessly modulo ids', () => {
    const doc = createRichDocSpikeDoc(createSequentialId('blk_spike'))
    const exported = exportMarkdown(parseRichDoc(doc))
    expect(exported.losses).toEqual([])
    const roundTrip = importMarkdown(exported.markdown, {
      createId: createSequentialId('blk_round'),
    })
    expect(roundTrip.losses).toEqual([])
    expect(
      validateRichDoc(JSON.parse(JSON.stringify(roundTrip.doc))).success
    ).toBe(true)
    expect(stripIds(roundTrip.doc)).toEqual(stripIds(doc))
  })

  it('documents the known lossy cases outside the fixture', () => {
    const lossy = [
      '```html\n<div>x</div>\n```\n#### Deep\n\nText with\nhard  \nbreak.\n\n- [ ] task\n- plain\n',
    ]
    for (const markdown of lossy) {
      const { losses } = importMarkdown(markdown)
      expect(losses.length).toBeGreaterThan(0)
    }
    // Code fences tagged html stay inert code; heading demotion, hard
    // breaks and mixed task markers each disclose a degraded entry.
    const { losses } = importMarkdown(lossy[0] as string)
    expect(losses.map((loss) => loss.code)).toContain('markdown/degraded')
  })
})

describe('full inventory fixture', () => {
  it('covers every block type with valid data', () => {
    const doc = createRichDocFullDoc(createSequentialId('blk_full'))
    expect(validateRichDoc(JSON.parse(JSON.stringify(doc))).success).toBe(true)
    const types = new Set(doc.blocks.map((block) => block.type))
    for (const type of RICHDOC_BLOCK_TYPES) {
      expect(types.has(type), `missing block type ${type}`).toBe(true)
    }
  })
})

describe('visual plan fixture', () => {
  it('validates and uses the Phase 1 block types', () => {
    const doc = createVisualPlanFixture()
    const result = validateRichDoc(JSON.parse(JSON.stringify(doc)))
    expect(result.success).toBe(true)
    const types = new Set(doc.blocks.map((block) => block.type))
    for (const type of [
      'architecture',
      'timeline',
      'implementation-sequence',
      'comparison',
      'decision',
      'risk',
      'assumption',
      'acceptance-criteria',
      'verification',
      'change-summary',
      'before-after',
      'api-sample',
      'code',
      'table',
    ]) {
      expect(types.has(type as never)).toBe(true)
    }
  })
})
