import { createRichDocBlockId } from './ids.js'
import type { RichDoc, RichDocRichText } from './schema.js'

/**
 * Shared spike fixture for A2 round-trip guarantees and the B1 editor
 * spikes. The Markdown imports with zero losses; the builder produces the
 * identical document modulo IDs.
 */

export const RICHDOC_SPIKE_MARKDOWN = [
  '# Spike plan',
  '',
  'Kickoff notes with **bold**, *italic*, ~~strike~~, `code`, [a link](https://example.com/docs) and @[Ada](user:user_1).',
  '',
  '## Tasks',
  '',
  '- Alpha item',
  '  - Nested alpha',
  '- Beta item',
  '',
  '3. First numbered',
  '4. Second numbered',
  '',
  '- [x] Done task',
  '- [ ] Open task',
  '',
  '> A wise quote.',
  '',
  '---',
  '',
  '> [!WARNING]',
  '> Handle with care.',
  '',
  '```ts:app.ts',
  'const spike = true',
  '```',
  '',
  '| Name | Count |',
  '| :--- | ----: |',
  '| Ada  | 2     |',
  '',
  '![Spike diagram](https://example.com/spike.png)',
  '',
  '[Login bug](876:issue/iss_1 "OAuth loop on retry.")',
  '',
  'Blocked by: [Auth goal](876:goal/ms_1)',
  '',
  '```mermaid',
  'graph TD; A-->B',
  '```',
  '',
].join('\n')

export function createSequentialId(prefix = 'blk_seq'): () => string {
  let next = 0
  return () => {
    next += 1
    return `${prefix}_${next}`
  }
}

function text(value: string): RichDocRichText {
  return [{ type: 'text', text: value }]
}

export function createRichDocSpikeDoc(
  createId: () => string = createRichDocBlockId
): RichDoc {
  const bullet = (
    value: string,
    children: Record<string, unknown>[] = []
  ): Record<string, unknown> => ({
    id: createId(),
    content: text(value),
    children,
  })
  const blocks: Record<string, unknown>[] = [
    {
      id: createId(),
      type: 'heading',
      data: { level: 1, content: text('Spike plan') },
    },
    {
      id: createId(),
      type: 'paragraph',
      data: {
        content: [
          { type: 'text', text: 'Kickoff notes with ' },
          { type: 'text', text: 'bold', marks: [{ type: 'bold' }] },
          { type: 'text', text: ', ' },
          { type: 'text', text: 'italic', marks: [{ type: 'italic' }] },
          { type: 'text', text: ', ' },
          { type: 'text', text: 'strike', marks: [{ type: 'strike' }] },
          { type: 'text', text: ', ' },
          { type: 'text', text: 'code', marks: [{ type: 'code' }] },
          { type: 'text', text: ', ' },
          {
            type: 'text',
            text: 'a link',
            marks: [{ type: 'link', href: 'https://example.com/docs' }],
          },
          { type: 'text', text: ' and ' },
          { type: 'mention', userId: 'user_1', label: 'Ada' },
          { type: 'text', text: '.' },
        ],
      },
    },
    {
      id: createId(),
      type: 'heading',
      data: { level: 2, content: text('Tasks') },
    },
    {
      id: createId(),
      type: 'bulleted-list',
      data: {
        items: [
          {
            id: createId(),
            content: text('Alpha item'),
            children: [bullet('Nested alpha')],
          },
          bullet('Beta item'),
        ],
      },
    },
    {
      id: createId(),
      type: 'numbered-list',
      data: {
        items: [bullet('First numbered'), bullet('Second numbered')],
        start: 3,
      },
    },
    {
      id: createId(),
      type: 'checklist',
      data: {
        items: [
          {
            id: createId(),
            content: text('Done task'),
            checked: true,
            children: [],
          },
          {
            id: createId(),
            content: text('Open task'),
            checked: false,
            children: [],
          },
        ],
      },
    },
    {
      id: createId(),
      type: 'quote',
      data: { content: text('A wise quote.') },
    },
    { id: createId(), type: 'divider', data: {} },
    {
      id: createId(),
      type: 'callout',
      data: { tone: 'warning', content: text('Handle with care.') },
    },
    {
      id: createId(),
      type: 'code',
      data: {
        language: 'ts',
        source: 'const spike = true',
        filename: 'app.ts',
      },
    },
    {
      id: createId(),
      type: 'table',
      data: {
        columns: [
          { header: text('Name'), align: 'left' },
          { header: text('Count'), align: 'right' },
        ],
        rows: [{ cells: [text('Ada'), text('2')] }],
      },
    },
    {
      id: createId(),
      type: 'image',
      data: {
        url: 'https://example.com/spike.png',
        alt: 'Spike diagram',
      },
    },
    {
      id: createId(),
      type: 'reference',
      data: {
        targetType: 'issue',
        targetId: 'iss_1',
        fallback: {
          title: 'Login bug',
          summary: 'OAuth loop on retry.',
        },
      },
    },
    {
      id: createId(),
      type: 'dependency',
      data: {
        targetType: 'goal',
        targetId: 'ms_1',
        kind: 'blocked-by',
        fallbackTitle: 'Auth goal',
      },
    },
    {
      id: createId(),
      type: 'mermaid',
      data: { source: 'graph TD; A-->B' },
    },
  ]
  return {
    schema: '876.richdoc',
    version: 1,
    blocks: blocks as RichDoc['blocks'],
  }
}

/**
 * Full-inventory fixture: one block of every RichDoc type with valid data.
 * Used by production editor/reader tests. IDs come from the caller so
 * sequential IDs stay deterministic in snapshots.
 */
export function createRichDocFullDoc(
  createId: () => string = createRichDocBlockId
): RichDoc {
  const blocks: Record<string, unknown>[] = [
    {
      id: createId(),
      type: 'paragraph',
      data: {
        content: [
          { type: 'text', text: 'Full inventory with ' },
          { type: 'text', text: 'bold', marks: [{ type: 'bold' }] },
          { type: 'text', text: ' and ' },
          { type: 'mention', userId: 'user_1', label: 'Ada' },
          { type: 'text', text: '.' },
        ],
      },
    },
    {
      id: createId(),
      type: 'heading',
      data: { level: 2, content: text('Writing blocks') },
    },
    {
      id: createId(),
      type: 'bulleted-list',
      data: {
        items: [
          {
            id: createId(),
            content: text('Alpha'),
            children: [
              { id: createId(), content: text('Nested alpha'), children: [] },
            ],
          },
          { id: createId(), content: text('Beta'), children: [] },
        ],
      },
    },
    {
      id: createId(),
      type: 'numbered-list',
      data: {
        start: 4,
        items: [
          { id: createId(), content: text('First'), children: [] },
          { id: createId(), content: text('Second'), children: [] },
        ],
      },
    },
    {
      id: createId(),
      type: 'checklist',
      data: {
        items: [
          {
            id: createId(),
            content: text('Done task'),
            checked: true,
            children: [],
          },
          {
            id: createId(),
            content: text('Open task'),
            checked: false,
            children: [],
          },
        ],
      },
    },
    {
      id: createId(),
      type: 'quote',
      data: { content: text('A wise quote.'), attribution: 'Ada' },
    },
    { id: createId(), type: 'divider', data: {} },
    {
      id: createId(),
      type: 'callout',
      data: {
        tone: 'warning',
        title: [
          { type: 'text', text: 'Careful: ' },
          { type: 'text', text: 'hot', marks: [{ type: 'bold' }] },
        ],
        content: text('Handle with care.'),
      },
    },
    {
      id: createId(),
      type: 'code',
      data: {
        language: 'ts',
        source: 'const full = true',
        filename: 'app.ts',
      },
    },
    {
      id: createId(),
      type: 'table',
      data: {
        columns: [
          { header: text('Name'), align: 'left' },
          { header: text('Count'), align: 'right' },
        ],
        rows: [{ cells: [text('Ada'), text('2')] }],
        caption: [
          { type: 'text', text: 'Roster as of ' },
          { type: 'text', text: 'today', marks: [{ type: 'italic' }] },
        ],
      },
    },
    {
      id: createId(),
      type: 'image',
      data: {
        url: 'https://example.com/full.png',
        alt: 'Full diagram',
        width: 800,
        height: 600,
        caption: text('Architecture overview'),
      },
    },
    {
      id: createId(),
      type: 'attachment',
      data: {
        url: 'https://example.com/spec.pdf',
        filename: 'spec.pdf',
        byteSize: 1024,
        mimeType: 'application/pdf',
      },
    },
    {
      id: createId(),
      type: 'bookmark',
      data: {
        url: 'https://example.com/docs',
        title: 'Docs',
        description: 'Product documentation.',
        siteName: 'Example',
      },
    },
    {
      id: createId(),
      type: 'reference',
      data: {
        targetType: 'issue',
        targetId: 'iss_1',
        fallback: {
          title: 'Login bug',
          summary: 'OAuth loop on retry.',
        },
      },
    },
    {
      id: createId(),
      type: 'reference',
      data: {
        targetType: 'software-entity',
        targetId: 'swe_7',
        fallback: { title: 'Auth service' },
      },
    },
    {
      id: createId(),
      type: 'decision',
      data: {
        title: text('Use Tiptap'),
        status: 'accepted',
        content: text('Measured 10x mount advantage.'),
        decidedBy: 'Ada',
        decidedAt: 1788400000,
      },
    },
    {
      id: createId(),
      type: 'risk',
      data: {
        title: text('Bundle size'),
        severity: 'medium',
        content: text('Editor chunk may exceed budget.'),
        mitigation: text('Lazy-load the editor.'),
      },
    },
    {
      id: createId(),
      type: 'assumption',
      data: {
        kind: 'unknown',
        status: 'open',
        content: text('Do users paste tables?'),
      },
    },
    {
      id: createId(),
      type: 'acceptance-criteria',
      data: {
        items: [
          {
            id: createId(),
            content: text('Typing works'),
            status: 'passed',
          },
          {
            id: createId(),
            content: text('Paste works'),
            status: 'pending',
          },
        ],
      },
    },
    {
      id: createId(),
      type: 'verification',
      data: {
        items: [
          {
            id: createId(),
            content: text('Unit suite green'),
            status: 'passed',
          },
        ],
      },
    },
    {
      id: createId(),
      type: 'dependency',
      data: {
        targetType: 'goal',
        targetId: 'ms_1',
        kind: 'blocked-by',
        fallbackTitle: 'Auth goal',
        note: text('Needs the session work first.'),
      },
    },
    {
      id: createId(),
      type: 'code-reference',
      data: {
        repository: 'projects',
        ref: 'main',
        path: 'src/editor.ts',
        startLine: 10,
        endLine: 20,
        symbol: 'mount',
        fallback: { title: 'mount()', snippet: 'export function mount()' },
      },
    },
    {
      id: createId(),
      type: 'file-reference',
      data: {
        path: 'docs/plan.md',
        symbol: 'D1',
        fallback: { title: 'D1 section' },
      },
    },
    {
      id: createId(),
      type: 'timeline',
      data: {
        title: text('Rollout'),
        entries: [
          { label: text('Alpha'), at: 1788400000, status: 'done' },
          { label: text('Beta'), status: 'upcoming' },
        ],
      },
    },
    {
      id: createId(),
      type: 'architecture',
      data: {
        title: text('Reads'),
        summary: text('Reader flow.'),
        nodes: [
          { key: 'app', label: 'App', kind: 'actor' },
          { key: 'api', label: 'API', kind: 'service' },
        ],
        flows: [{ from: 'app', to: 'api', label: 'GET' }],
      },
    },
    {
      id: createId(),
      type: 'mermaid',
      data: {
        source: 'graph TD; A-->B',
        title: text('Flow'),
        description: text('Happy path.'),
      },
    },
    {
      id: createId(),
      type: 'comparison',
      data: {
        title: text('Engines'),
        columns: [
          { heading: text('A'), items: [text('Fast')] },
          { heading: text('B'), items: [text('Small')] },
        ],
      },
    },
    {
      id: createId(),
      type: 'before-after',
      data: {
        title: text('Migration'),
        before: { label: 'Before', content: text('Textarea') },
        after: { label: 'After', content: text('Rich editor') },
      },
    },
    {
      id: createId(),
      type: 'implementation-sequence',
      data: {
        title: text('Steps'),
        steps: [
          {
            label: text('Convert'),
            detail: text('Promote the spike.'),
            status: 'done',
          },
          { label: text('Ship'), status: 'pending' },
        ],
      },
    },
    {
      id: createId(),
      type: 'api-sample',
      data: {
        title: text('Get plan'),
        method: 'GET',
        endpoint: '/plans/wpg_1',
        language: 'json',
        request: '{"limit": 1}',
        response: '{"ok": true}',
      },
    },
    {
      id: createId(),
      type: 'ui-mockup',
      data: {
        title: text('Toolbar'),
        viewport: 'desktop',
        description: text('Formatting row.'),
        annotations: [{ label: 'Bold', note: 'First button' }],
      },
    },
    {
      id: createId(),
      type: 'change-summary',
      data: {
        title: text('v2'),
        changes: [
          { kind: 'added', summary: text('Slash menu') },
          { kind: 'fixed', summary: text('Caret jumps') },
        ],
      },
    },
    {
      id: createId(),
      type: 'interactive-html',
      data: {
        artifactId: 'art_1',
        artifactVersion: 3,
        title: 'Burndown widget',
        description: 'Sprint burndown visualization.',
      },
    },
    {
      id: createId(),
      type: 'exhibit',
      data: {
        exhibit: 'chart.bar',
        version: 1,
        data: {
          categories: ['A', 'B'],
          series: [{ id: 'count', name: 'Count', values: [1, 2] }],
        },
      },
    },
  ]
  return {
    schema: '876.richdoc',
    version: 1,
    blocks: blocks as RichDoc['blocks'],
  }
}
