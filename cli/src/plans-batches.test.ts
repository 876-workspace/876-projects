import { describe, expect, it } from 'vitest'
import type { PlanImportResult } from '@876/projects'
import {
  BATCH_MAX_BYTES,
  BATCH_MAX_FILES,
  mergePlanImportResults,
  planImportBatches,
} from './plans-batches.js'

const file = (path: string, body = '# Title\n\nBody.') => ({
  path,
  content: body,
})
const report = (key: string) =>
  file(
    `reports/${key}-report.md`,
    `---\nbrief: ${key}\nstatus: complete\n---\n# Report\n\nDone.`
  )

function folder(phases: number, reports: number, documents = 0) {
  return [
    file('plan.md', '# Plan\n\nBody.'),
    ...Array.from({ length: phases }, (_, i) => {
      const n = String(i + 1).padStart(2, '0')
      return [
        file(`briefs/${n}-phase.md`),
        file(
          `briefs/${n}a-child.md`,
          '---\nparentKey: ' + n + '-phase\n---\n# Child'
        ),
      ]
    }).flat(),
    ...Array.from({ length: reports }, (_, i) =>
      report(`${String(i + 1).padStart(2, '0')}-phase`)
    ),
    ...Array.from({ length: documents }, (_, i) =>
      file(`research/note-${i}.md`)
    ),
  ]
}

describe('planImportBatches', () => {
  it('splits a large folder so every request stays within the file and size limits', () => {
    const files = folder(12, 30, 60)
    const { batches } = planImportBatches(files)
    expect(batches.length).toBeGreaterThan(1)
    for (const batch of batches) {
      // plan.md rides along in each request so the server finds the plan and its Run.
      expect(batch[0]!.path).toBe('plan.md')
      expect(batch.length).toBeLessThanOrEqual(BATCH_MAX_FILES + 1)
      const bytes = batch.reduce(
        (sum, f) => sum + Buffer.byteLength(f.content, 'utf8'),
        0
      )
      expect(bytes).toBeLessThanOrEqual(BATCH_MAX_BYTES + 1024)
    }
  })

  it('sends every file exactly once besides plan.md', () => {
    const files = folder(12, 30, 60)
    const sent = planImportBatches(files)
      .batches.flat()
      .filter((f) => f.path !== 'plan.md')
      .map((f) => f.path)
      .sort()
    expect(sent).toEqual(
      files
        .filter((f) => f.path !== 'plan.md')
        .map((f) => f.path)
        .sort()
    )
  })

  it('keeps two Decision files with one number in the same request', () => {
    const decisions = ['01', '02', '03', '04', '05'].map((n) =>
      file(`decisions/D${n}-choice.md`)
    )
    const { batches } = planImportBatches([
      ...folder(12, 30),
      ...decisions,
      file('decisions/D01-second.md'),
    ])
    const holding = batches.filter((batch) =>
      batch.some((f) => f.path.startsWith('decisions/D01-'))
    )
    expect(holding).toHaveLength(1)
    expect(
      holding[0]!.filter((f) => f.path.startsWith('decisions/D01-'))
    ).toHaveLength(2)
  })

  it('keeps a phase brief, its children, and companion notes in the same request', () => {
    const files = [
      ...folder(12, 30),
      file(
        'briefs/01-phase.notes.md',
        '# Notes\n\nRead `01-phase.md` first.\n\n## [progress]\nWorking.'
      ),
    ]
    const { batches } = planImportBatches(files)
    for (let n = 1; n <= 12; n++) {
      const key = String(n).padStart(2, '0')
      const holders = batches.filter((batch) =>
        batch.some((f) => f.path.startsWith(`briefs/${key}`))
      )
      expect(holders).toHaveLength(1)
      expect(
        holders[0]!.filter((f) => f.path.startsWith(`briefs/${key}`))
      ).toHaveLength(n === 1 ? 3 : 2)
    }
  })

  it('imports briefs before the reports that refer to them', () => {
    const { batches } = planImportBatches(folder(12, 30))
    const firstReport = batches.findIndex((b) =>
      b.some((f) => f.path.startsWith('reports/'))
    )
    const lastBrief = batches.reduce(
      (last, b, i) => (b.some((f) => f.path.startsWith('briefs/')) ? i : last),
      -1
    )
    expect(lastBrief).toBeLessThan(firstReport)
  })

  it('does not send documents past the 200 document cap', () => {
    const { batches, notUploaded } = planImportBatches(folder(2, 0, 230))
    const documents = batches
      .flat()
      .filter((f) => f.path.startsWith('research/'))
    expect(documents).toHaveLength(200)
    expect(notUploaded).toHaveLength(30)
    expect(notUploaded[0]!.reason).toBe('More than 200 documents.')
  })
})

const result = (over: Partial<PlanImportResult>): PlanImportResult => ({
  planId: null,
  runId: null,
  issueId: null,
  items: [],
  problems: [],
  documents: { created: 0, updated: 0, unchanged: 0, notUploaded: [] },
  skippedTools: 0,
  ...over,
})

describe('mergePlanImportResults', () => {
  it('reports each missing section once when plan.md is in every request', () => {
    const entry = { document: 'plan.md', section: 'goal' } as never
    const merged = mergePlanImportResults(
      [
        result({ missingSections: [entry] }),
        result({ missingSections: [entry] }),
      ],
      []
    )
    expect(merged.missingSections).toHaveLength(1)
  })

  it('adds up documents and keeps the first real action for plan.md', () => {
    const merged = mergePlanImportResults(
      [
        result({
          planId: 'plan_1',
          runId: 'run_1',
          items: [
            { path: 'plan.md', kind: 'plan', action: 'created', id: 'plan_1' },
          ],
          documents: { created: 2, updated: 0, unchanged: 1, notUploaded: [] },
        }),
        result({
          planId: 'plan_1',
          runId: 'run_1',
          items: [
            {
              path: 'plan.md',
              kind: 'plan',
              action: 'unchanged',
              id: 'plan_1',
            },
            {
              path: 'reports/a.md',
              kind: 'report',
              action: 'created',
              id: 'r',
            },
          ],
          documents: { created: 3, updated: 1, unchanged: 0, notUploaded: [] },
        }),
      ],
      [{ path: 'research/x.md', reason: 'More than 200 documents.' }]
    )
    expect(merged.planId).toBe('plan_1')
    expect(merged.runId).toBe('run_1')
    expect(merged.items).toHaveLength(2)
    expect(merged.items[0]!.action).toBe('created')
    expect(merged.documents).toMatchObject({
      created: 5,
      updated: 1,
      unchanged: 1,
    })
    expect(merged.documents.notUploaded).toEqual([
      { path: 'research/x.md', reason: 'More than 200 documents.' },
    ])
  })
})
