import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import {
  normalizeExhibits,
  resolveExhibit,
  validateExhibits,
  exhibitCatalog,
} from './catalog.js'
import type { ExhibitDefinition } from './contracts.js'
import { validateRichDoc } from '../richdoc/validate.js'
import { validateRichDocComment } from '../richdoc/comment.js'
import { richDocToStaticHtml } from '../richdoc/html.js'
import { richDocToPlainText } from '../richdoc/text.js'
import { exportMarkdown } from '../richdoc/markdown-export.js'
import type { RichDoc, RichDocExhibitBlock } from '../richdoc/schema.js'

function doc(block: RichDocExhibitBlock): RichDoc {
  return { schema: '876.richdoc', version: 1, blocks: [block] }
}
function block(): RichDocExhibitBlock {
  return {
    id: 'block1',
    type: 'exhibit',
    data: {
      exhibit: 'chart.pie',
      version: 1,
      data: {
        segments: [
          { value: 1, label: '<A>' },
          { label: 'B', value: 2 },
        ],
      },
      caption: 'Caption',
      evidence: { kind: 'illustrative' },
    },
  }
}

describe('exhibit catalog', () => {
  it('provides a valid example for every catalog entry', () => {
    for (const entry of Object.values(exhibitCatalog)) {
      expect(entry.examples.length, entry.id).toBeGreaterThan(0)
      for (const example of entry.examples)
        expect(entry.schema.safeParse(example).success, entry.id).toBe(true)
    }
  })
  it.each([
    [
      'chart.bar',
      {
        categories: ['<A>'],
        series: [{ id: 's', name: 'Count', values: [3] }],
      },
    ],
    ['diagram.flow', { nodes: [{ id: 'a', label: '<A>' }], edges: [] }],
    ['code.file-tree', { entries: [{ path: '<A>', kind: 'file' }] }],
    [
      'chart.line',
      {
        xAxis: { type: 'category' },
        yAxis: {},
        series: [{ id: 's', name: '<A>', points: [{ x: 'one', y: 1 }] }],
      },
    ],
    ['metric.row', { metrics: [{ label: '<A>', value: 1 }] }],
    [
      'diagram.states',
      { states: [{ id: 'a', label: '<A>' }], transitions: [] },
    ],
    ['code.diff', { file: '<A>', before: 'old', after: 'new' }],
    ['work.issues', { issues: [{ id: 'iss_1', label: '<A>' }] }],
    [
      'work.dependencies',
      { issues: [{ id: 'iss_1', label: '<A>' }], edges: [] },
    ],
    ['pr.status', { id: 'pr_1', label: '<A>' }],
    ['run.progress', { id: 'run_1', label: '<A>' }],
  ])('renders %s as escaped static content', (id, data) => {
    const b = block()
    b.data.exhibit = id
    b.data.data = data
    expect(validateExhibits(doc(b))).toEqual([])
    const html = richDocToStaticHtml(doc(b))
    expect(html).toContain('&lt;A&gt;')
    expect(html).not.toContain('<script')
    expect(richDocToPlainText(doc(b))).toContain('<A>')
  })
  it('validates, canonicalizes and projects without mutating input', () => {
    const original = doc(block())
    expect(validateExhibits(original)).toEqual([])
    const normalized = normalizeExhibits(original)
    expect(JSON.stringify(normalized.blocks[0].data)).toContain(
      '{"label":"<A>","value":1}'
    )
    expect(normalized.blocks[0].data).toHaveProperty(
      'projection.text',
      '<A>: 1\nB: 2'
    )
    expect(original.blocks[0].data).not.toHaveProperty('projection')
    expect(richDocToStaticHtml(normalized)).toContain('&lt;A&gt;')
    expect(richDocToPlainText(normalized)).toContain('illustrative')
    expect(exportMarkdown(normalized).losses).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'markdown/export-loss' }),
      ])
    )
  })
  it('keeps invalid and unknown exhibits readable and rejects comments', () => {
    const b = block()
    b.data.data = { segments: [] }
    b.data.projection = { title: 'Saved', text: 'Fallback' }
    expect(validateRichDoc(doc(b)).success).toBe(true)
    expect(validateExhibits(doc(b))).toHaveLength(2)
    expect(richDocToStaticHtml(doc(b))).toContain('Fallback')
    expect(validateRichDocComment(doc(b)).success).toBe(false)
    b.data.exhibit = 'future.unknown'
    expect(validateExhibits(doc(b))[0].code).toBe('exhibit/unknown')
    expect(richDocToPlainText(doc(b))).toContain('Fallback')
  })
  it('upcasts older data without rewriting it', () => {
    const b = block()
    b.data.exhibit = 'test'
    b.data.data = { old: 'value' }
    const definition: ExhibitDefinition = {
      id: 'test',
      carrier: 'exhibit',
      version: 2,
      category: 'test',
      summary: 'Test',
      whenToUse: 'Test',
      whenNotToUse: 'Never',
      examples: [],
      schema: z.strictObject({ current: z.string() }),
      upcast: (data) => ({ current: (data as { old: string }).old }),
      toText: () => '',
      toMarkdown: () => '',
      toStaticHtml: () => '',
    }
    expect(resolveExhibit(b, { test: definition })?.data).toEqual({
      current: 'value',
    })
    expect(validateExhibits(doc(b), { test: definition })).toEqual([])
    b.data.version = 3
    expect(validateExhibits(doc(b), { test: definition })[0].code).toBe(
      'exhibit/unsupported-version'
    )
    expect(b.data.data).toEqual({ old: 'value' })
  })
  it('escapes Markdown and HTML in exhibit projections', () => {
    const b = block()
    b.data.exhibit = 'chart.bar'
    b.data.data = {
      categories: ['<script>|*x*'],
      series: [{ id: 's', name: 'Count', values: [1] }],
    }
    const markdown = exportMarkdown(doc(b)).markdown
    expect(markdown).toContain('\\<script>\\|\\*x\\*')
  })
  it('bounds exhibit data before recursive parsing', () => {
    const b = block()
    b.data.data = 'x'.repeat(20001)
    expect(validateRichDoc(doc(b))).toMatchObject({
      success: false,
      issues: [{ code: 'richdoc/exhibit-limit-exceeded' }],
    })
    b.data.data = Array.from({ length: 10001 }, () => 0)
    expect(validateRichDoc(doc(b))).toMatchObject({
      success: false,
      issues: [{ code: 'richdoc/exhibit-limit-exceeded' }],
    })
    b.data.data = Array.from({ length: 6 }, () => 'é'.repeat(10000))
    expect(validateRichDoc(doc(b))).toMatchObject({
      success: false,
      issues: [{ code: 'richdoc/exhibit-limit-exceeded' }],
    })
    let nested: RichDocExhibitBlock['data']['data'] = null
    for (let i = 0; i < 22; i++) nested = [nested]
    b.data.data = nested
    expect(validateRichDoc(doc(b))).toMatchObject({
      success: false,
      issues: [{ code: 'richdoc/exhibit-limit-exceeded' }],
    })
  })

  it('escapes hostile labels in all projections and contains no resolved data', () => {
    const hostileLabel =
      '<script>alert("xss")</script> & [link](https://evil.com)'
    const exhibits = [
      {
        id: 'work.issues',
        data: { issues: [{ id: 'iss_sec', label: hostileLabel }] },
      },
      {
        id: 'work.dependencies',
        data: {
          issues: [{ id: 'iss_sec', label: hostileLabel }],
          edges: [],
        },
      },
      {
        id: 'pr.status',
        data: { id: 'pr_sec', label: hostileLabel },
      },
      {
        id: 'run.progress',
        data: { id: 'run_sec', label: hostileLabel },
      },
    ]

    for (const { id, data } of exhibits) {
      const def = exhibitCatalog[id] as ExhibitDefinition
      expect(def).toBeDefined()

      const text = def.toText(data)
      const markdown = def.toMarkdown(data)
      const html = def.toStaticHtml(data)

      // Hostile content is escaped in markdown and HTML
      expect(html).not.toContain('<script>')
      expect(html).toContain('&lt;script&gt;')
      expect(markdown).toContain('\\[link\\]')

      // Projections contain only author-supplied id and label, never resolved records/status/titles
      expect(text).not.toContain('Resolved')
      expect(text).not.toContain('Completed')
      expect(markdown).not.toContain('Resolved')
      expect(html).not.toContain('Resolved')
    }
  })
})
