import { richDocToStaticHtml, type RichDoc } from '@876/projects/richdoc'
import { describe, expect, it } from 'vitest'

describe('exhibit static HTML', () => {
  it('escapes hostile content in every renderer and frame', () => {
    const hostile = '<script>alert(1)</script><style>body{display:none}</style>'
    const samples: Array<
      Pick<
        Extract<RichDoc['blocks'][number], { type: 'exhibit' }>['data'],
        'exhibit' | 'data'
      >
    > = [
      {
        exhibit: 'chart.bar',
        data: {
          categories: [hostile],
          series: [{ id: 'x', name: hostile, values: [1] }],
        },
      },
      {
        exhibit: 'chart.pie',
        data: { segments: [{ label: hostile, value: 1 }] },
      },
      {
        exhibit: 'diagram.flow',
        data: { nodes: [{ id: 'a', label: hostile }], edges: [] },
      },
      {
        exhibit: 'code.file-tree',
        data: {
          entries: [{ path: 'src/file.ts', kind: 'file', note: hostile }],
        },
      },
      {
        exhibit: 'work.issues',
        data: {
          issues: [{ id: 'iss_1', label: hostile }],
        },
      },
      {
        exhibit: 'work.dependencies',
        data: {
          issues: [{ id: 'iss_1', label: hostile }],
          edges: [],
        },
      },
      {
        exhibit: 'pr.status',
        data: {
          id: 'pr_1',
          label: hostile,
        },
      },
      {
        exhibit: 'run.progress',
        data: {
          id: 'run_1',
          label: hostile,
        },
      },
    ]
    for (const [index, sample] of samples.entries()) {
      const doc = {
        schema: '876.richdoc',
        version: 1,
        blocks: [
          {
            id: `blk_${index}`,
            type: 'exhibit',
            data: {
              ...sample,
              version: 1,
              caption: hostile,
              evidence: { kind: 'estimated', source: hostile },
            },
          },
        ],
      } as RichDoc
      const html = richDocToStaticHtml(doc)
      expect(html).not.toMatch(/<(script|style)\b/i)
      expect(html).toContain('&lt;script&gt;')
    }
  })
})
