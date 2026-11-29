import { describe, expect, it } from 'vitest'

import {
  RICHDOC_BLOCK_TYPES,
  validateRichDoc,
  type RichDocIssue,
} from './index.js'
import {
  bulletItem,
  checklistItem,
  richText,
  testBlock,
  testDoc,
  testId,
} from './test-helpers.js'

function issuesFor(input: unknown): RichDocIssue[] {
  const result = validateRichDoc(input)
  if (result.success) throw new Error('Expected validation to fail.')
  return result.issues
}

function codesFor(input: unknown): string[] {
  return issuesFor(input).map((issue) => issue.code)
}

describe('richdoc block variants', () => {
  const validVariants: [string, () => unknown][] = [
    ['paragraph', () => ({ content: richText('Hello') })],
    ['heading', () => ({ level: 2, content: richText('Title') })],
    ['bulleted-list', () => ({ items: [bulletItem('one')] })],
    ['numbered-list', () => ({ items: [bulletItem('one')], start: 3 })],
    ['checklist', () => ({ items: [checklistItem('task', true)] })],
    ['quote', () => ({ content: richText('Quoted'), attribution: 'Ada' })],
    ['divider', () => ({})],
    [
      'callout',
      () => ({
        tone: 'warning',
        title: richText('Heads up'),
        content: richText('Body'),
      }),
    ],
    [
      'code',
      () => ({
        language: 'ts',
        source: 'const answer = 42',
        filename: 'answer.ts',
      }),
    ],
    [
      'table',
      () => ({
        columns: [{ header: richText('Name') }],
        rows: [{ cells: [richText('Ada')] }],
        caption: richText('People'),
      }),
    ],
    [
      'image',
      () => ({
        url: 'https://example.com/cover.png',
        alt: 'Cover art',
        width: 800,
        height: 600,
        caption: richText('Figure 1'),
      }),
    ],
    [
      'attachment',
      () => ({
        url: 'https://example.com/spec.pdf',
        filename: 'spec.pdf',
        byteSize: 1024,
        mimeType: 'application/pdf',
      }),
    ],
    [
      'bookmark',
      () => ({
        url: 'https://example.com/docs',
        title: 'Docs',
        description: 'Reference documentation.',
        siteName: 'Example',
      }),
    ],
    [
      'reference',
      () => ({
        targetType: 'issue',
        targetId: 'iss_1',
        fallback: { title: 'Login bug', summary: 'OAuth loop on retry.' },
      }),
    ],
    [
      'decision',
      () => ({
        title: richText('Use Postgres'),
        status: 'accepted',
        content: richText('Rationale here.'),
        decidedBy: 'user_1',
        decidedAt: 1700000000,
      }),
    ],
    [
      'risk',
      () => ({
        title: richText('Vendor outage'),
        severity: 'high',
        content: richText('Impact notes.'),
        mitigation: richText('Fail over.'),
      }),
    ],
    [
      'assumption',
      () => ({
        kind: 'unknown',
        status: 'open',
        content: richText('Throughput TBD.'),
      }),
    ],
    [
      'acceptance-criteria',
      () => ({
        items: [
          {
            id: testId('blk_criterion'),
            content: richText('Loads in 2s'),
            status: 'pending',
          },
        ],
      }),
    ],
    [
      'verification',
      () => ({
        items: [
          {
            id: testId('blk_check'),
            content: richText('Smoke test passes'),
            status: 'passed',
          },
        ],
      }),
    ],
    [
      'dependency',
      () => ({
        targetType: 'goal',
        targetId: 'ms_1',
        kind: 'blocked-by',
        fallbackTitle: 'Auth goal',
        note: richText('Needs sign-off.'),
      }),
    ],
    [
      'code-reference',
      () => ({
        repository: 'apps/api',
        ref: 'main',
        path: 'src/app.ts',
        startLine: 10,
        endLine: 20,
        symbol: 'createApp',
        fallback: { title: 'App factory', snippet: 'createApp()' },
      }),
    ],
    [
      'file-reference',
      () => ({
        path: 'docs/plan.md',
        symbol: 'Goal A',
        fallback: { title: 'Plan excerpt' },
      }),
    ],
    [
      'timeline',
      () => ({
        title: richText('Rollout'),
        entries: [
          {
            label: richText('Beta'),
            at: 1700000000,
            status: 'active',
          },
        ],
      }),
    ],
    [
      'architecture',
      () => ({
        title: richText('Flow'),
        summary: richText('Request path.'),
        nodes: [{ key: 'api', label: 'API', kind: 'service' }],
        flows: [{ from: 'api', to: 'api', label: 'retry' }],
      }),
    ],
    [
      'mermaid',
      () => ({
        source: 'graph TD; A-->B',
        title: richText('Diagram'),
        description: richText('Fallback description.'),
      }),
    ],
    [
      'comparison',
      () => ({
        title: richText('Options'),
        columns: [
          { heading: richText('A'), items: [richText('pro')] },
          { heading: richText('B'), items: [richText('con')] },
        ],
      }),
    ],
    [
      'before-after',
      () => ({
        title: richText('Migration'),
        before: { label: 'Before', content: richText('Old') },
        after: { content: richText('New') },
      }),
    ],
    [
      'implementation-sequence',
      () => ({
        title: richText('Steps'),
        steps: [
          {
            label: richText('Ship'),
            detail: richText('Deploy Friday.'),
            status: 'done',
          },
        ],
      }),
    ],
    [
      'api-sample',
      () => ({
        title: richText('Get user'),
        method: 'GET',
        endpoint: '/v1/users/u1',
        language: 'json',
        request: '{}',
        response: '{"id":"u1"}',
      }),
    ],
    [
      'ui-mockup',
      () => ({
        title: richText('Login'),
        viewport: 'mobile',
        description: richText('Sign-in frame.'),
        annotations: [{ label: 'Button', note: 'Brand style.' }],
      }),
    ],
    [
      'change-summary',
      () => ({
        title: richText('Release'),
        changes: [{ kind: 'added', summary: richText('Dark mode') }],
      }),
    ],
    [
      'interactive-html',
      () => ({
        artifactId: 'art_1',
        artifactVersion: 2,
        title: 'Prototype',
        description: 'Clickable mock.',
        previewUrl: 'https://example.com/preview.png',
      }),
    ],
    [
      'exhibit',
      () => ({
        exhibit: 'chart.pie',
        version: 1,
        data: { segments: [{ label: 'A', value: 1 }] },
      }),
    ],
  ]

  it.each(validVariants)('accepts a valid %s block', (type, makeData) => {
    const result = validateRichDoc(testDoc([testBlock(type, makeData())]))
    expect(result.success).toBe(true)
  })

  it('covers every advertised block type exactly once', () => {
    expect(RICHDOC_BLOCK_TYPES).toHaveLength(33)
    expect(validVariants.map(([type]) => type).sort()).toEqual(
      [...RICHDOC_BLOCK_TYPES].sort()
    )
  })

  it('accepts an empty document and block attrs', () => {
    expect(validateRichDoc(testDoc([])).success).toBe(true)
    const block = testBlock('paragraph', { content: richText('Hi') })
    block.attrs = { collapsed: true, alignment: 'center' }
    expect(validateRichDoc(testDoc([block])).success).toBe(true)
  })

  it('accepts every reference target kind', () => {
    for (const targetType of ['goal', 'issue', 'software-entity', 'run']) {
      const result = validateRichDoc(
        testDoc([
          testBlock('reference', {
            targetType,
            targetId: 'tgt_1',
            fallback: { title: 'Fallback' },
          }),
        ])
      )
      expect(result.success).toBe(true)
    }
  })
})

describe('richdoc invalid variants', () => {
  const invalidVariants: [string, () => unknown][] = [
    ['heading level 4', () => ({ level: 4, content: richText('X') })],
    ['empty bulleted list', () => ({ items: [] })],
    [
      'numbered list with checked items',
      () => ({ items: [checklistItem('x')] }),
    ],
    ['checklist item without checked', () => ({ items: [bulletItem('x')] })],
    [
      'quote with blank attribution',
      () => ({ content: richText('X'), attribution: '  ' }),
    ],
    ['divider with payload', () => ({ style: 'dots' })],
    [
      'callout with bad tone',
      () => ({ tone: 'urgent', content: richText('X') }),
    ],
    [
      'code with bad language tag',
      () => ({ language: 'not a language', source: 'x' }),
    ],
    [
      'table with ragged rows',
      () => ({
        columns: [{ header: richText('A') }, { header: richText('B') }],
        rows: [{ cells: [richText('only-one')] }],
      }),
    ],
    ['table without columns', () => ({ columns: [], rows: [] })],
    ['image over http', () => ({ url: 'http://example.com/a.png', alt: 'x' })],
    ['image without alt', () => ({ url: 'https://example.com/a.png' })],
    [
      'attachment with bad MIME',
      () => ({
        url: 'https://example.com/a.bin',
        filename: 'a.bin',
        mimeType: 'not-a-mime',
      }),
    ],
    ['bookmark with script URL', () => ({ url: 'javascript:alert(1)' })],
    [
      'reference with non-embeddable target',
      () => ({
        targetType: 'project',
        targetId: 'prj_1',
        fallback: { title: 'T' },
      }),
    ],
    [
      'reference without target',
      () => ({
        targetType: 'issue',
        targetId: '  ',
        fallback: { title: 'T' },
      }),
    ],
    [
      'reference without fallback title',
      () => ({
        targetType: 'issue',
        targetId: 'iss_1',
        fallback: { title: '  ' },
      }),
    ],
    [
      'decision with bad status',
      () => ({
        title: richText('T'),
        status: 'approved',
        content: richText('X'),
      }),
    ],
    [
      'risk with bad severity',
      () => ({
        title: richText('T'),
        severity: 'extreme',
        content: richText('X'),
      }),
    ],
    [
      'assumption with bad kind',
      () => ({ kind: 'guess', status: 'open', content: richText('X') }),
    ],
    ['criteria without items', () => ({ items: [] })],
    [
      'criteria item with bad status',
      () => ({
        items: [
          {
            id: testId('blk_criterion'),
            content: richText('X'),
            status: 'done',
          },
        ],
      }),
    ],
    [
      'verification item with bad status',
      () => ({
        items: [
          {
            id: testId('blk_check'),
            content: richText('X'),
            status: 'waived',
          },
        ],
      }),
    ],
    [
      'dependency with bad kind',
      () => ({
        targetType: 'run',
        targetId: 'run_1',
        kind: 'duplicates',
        fallbackTitle: 'T',
      }),
    ],
    [
      'code reference with reversed lines',
      () => ({
        path: 'a.ts',
        startLine: 20,
        endLine: 10,
        fallback: { title: 'T' },
      }),
    ],
    ['timeline without entries', () => ({ entries: [] })],
    [
      'architecture with duplicate keys',
      () => ({
        nodes: [
          { key: 'a', label: 'A' },
          { key: 'a', label: 'B' },
        ],
        flows: [],
      }),
    ],
    [
      'architecture with dangling flow',
      () => ({
        nodes: [{ key: 'a', label: 'A' }],
        flows: [{ from: 'a', to: 'missing' }],
      }),
    ],
    ['mermaid without source', () => ({ source: '   ' })],
    [
      'comparison with one column',
      () => ({
        columns: [{ heading: richText('A'), items: [] }],
      }),
    ],
    [
      'before-after without after',
      () => ({ before: { content: richText('X') } }),
    ],
    ['sequence without steps', () => ({ steps: [] })],
    ['api sample with bad method', () => ({ method: 'FETCH', endpoint: '/x' })],
    ['ui mockup with bad viewport', () => ({ viewport: 'watch' })],
    ['change summary without changes', () => ({ changes: [] })],
    [
      'interactive-html with embedded source',
      () => ({
        artifactId: 'art_1',
        artifactVersion: 1,
        title: 'T',
        html: '<script>alert(1)</script>',
      }),
    ],
    [
      'interactive-html without version',
      () => ({ artifactId: 'art_1', artifactVersion: 0, title: 'T' }),
    ],
    ...(['source', 'script', 'content', 'bytes', 'innerHTML'] as const).map(
      (field): [string, () => unknown] => [
        `interactive-html with smuggled ${field}`,
        () => ({
          artifactId: 'art_1',
          artifactVersion: 1,
          title: 'T',
          [field]: '<script>alert(1)</script>',
        }),
      ]
    ),
  ]

  const variantTypes = [
    'heading',
    'bulleted-list',
    'numbered-list',
    'checklist',
    'quote',
    'divider',
    'callout',
    'code',
    'table',
    'table',
    'image',
    'image',
    'attachment',
    'bookmark',
    'reference',
    'reference',
    'reference',
    'decision',
    'risk',
    'assumption',
    'acceptance-criteria',
    'acceptance-criteria',
    'verification',
    'dependency',
    'code-reference',
    'timeline',
    'architecture',
    'architecture',
    'mermaid',
    'comparison',
    'before-after',
    'implementation-sequence',
    'api-sample',
    'ui-mockup',
    'change-summary',
    'interactive-html',
    'interactive-html',
    'interactive-html',
    'interactive-html',
    'interactive-html',
    'interactive-html',
    'interactive-html',
  ]

  it('rejects each malformed payload', () => {
    expect(invalidVariants).toHaveLength(variantTypes.length)
    invalidVariants.forEach(([label, makeData], index) => {
      const type = variantTypes[index] as string
      const result = validateRichDoc(testDoc([testBlock(type, makeData())]))
      expect(result.success, label).toBe(false)
    })
  })

  it('reports unsafe URLs and duplicate arch keys with explicit codes', () => {
    expect(
      codesFor(testDoc([testBlock('bookmark', { url: 'javascript:alert(1)' })]))
    ).toContain('richdoc/unsafe-url')
    expect(
      codesFor(
        testDoc([
          testBlock('architecture', {
            nodes: [
              { key: 'a', label: 'A' },
              { key: 'a', label: 'B' },
            ],
            flows: [],
          }),
        ])
      )
    ).toContain('richdoc/duplicate-id')
  })
})

describe('richdoc inline marks and mentions', () => {
  it('accepts all marks including links and inline code', () => {
    const result = validateRichDoc(
      testDoc([
        testBlock('paragraph', {
          content: [
            { type: 'text', text: 'bold', marks: [{ type: 'bold' }] },
            { type: 'text', text: 'italic', marks: [{ type: 'italic' }] },
            { type: 'text', text: 'strike', marks: [{ type: 'strike' }] },
            { type: 'text', text: 'code', marks: [{ type: 'code' }] },
            {
              type: 'text',
              text: 'link',
              marks: [
                { type: 'link', href: 'https://example.com' },
                { type: 'bold' },
              ],
            },
            { type: 'mention', userId: 'user_1', label: 'Ada' },
          ],
        }),
      ])
    )
    expect(result.success).toBe(true)
  })

  it('rejects duplicate marks, bad links and empty mentions', () => {
    expect(
      codesFor(
        testDoc([
          testBlock('paragraph', {
            content: [
              {
                type: 'text',
                text: 'x',
                marks: [{ type: 'bold' }, { type: 'bold' }],
              },
            ],
          }),
        ])
      )
    ).toContain('richdoc/duplicate-mark')

    expect(
      codesFor(
        testDoc([
          testBlock('paragraph', {
            content: [
              {
                type: 'text',
                text: 'x',
                marks: [{ type: 'link', href: 'javascript:alert(1)' }],
              },
            ],
          }),
        ])
      )
    ).toContain('richdoc/unsafe-url')

    expect(
      validateRichDoc(
        testDoc([
          testBlock('paragraph', {
            content: [{ type: 'mention', userId: 'user_1', label: '  ' }],
          }),
        ])
      ).success
    ).toBe(false)
    expect(
      validateRichDoc(
        testDoc([
          testBlock('paragraph', {
            content: [{ type: 'mention', userId: '', label: 'Ada' }],
          }),
        ])
      ).success
    ).toBe(false)
  })

  it('rejects unknown mark and node types', () => {
    expect(
      validateRichDoc(
        testDoc([
          testBlock('paragraph', {
            content: [
              { type: 'text', text: 'x', marks: [{ type: 'highlight' }] },
            ],
          }),
        ])
      ).success
    ).toBe(false)
    expect(
      validateRichDoc(
        testDoc([
          testBlock('paragraph', {
            content: [{ type: 'emoji', shortcode: ':+1:' }],
          }),
        ])
      ).success
    ).toBe(false)
  })
})
