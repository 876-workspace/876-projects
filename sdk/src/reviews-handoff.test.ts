import { describe, expect, it } from 'vitest'
import type { ProjectsClient } from './client.js'
import { getCorrectionHandoff } from './reviews-handoff.js'

type Finding = {
  id: string
  executionId: string
  briefId: string | null
  status: string
  evidence: unknown[]
  remediations: Array<{
    correctionTaskId: string | null
    executionId: string | null
  }>
}

type World = {
  tasks: Record<string, { description: string; content?: string | null }>
  attempts: Record<string, string[]>
  findings: Finding[]
  reports: Record<string, string[]>
  work: Record<string, { work: string; model: string }>
  changes: Record<
    string,
    { baseRevision: string | null; headRevision: string | null } | null
  >
}

type Fail = Partial<
  Record<'task' | 'findings' | 'attempts' | 'attribution', boolean>
>
const ok = <T>(data: T) => ({ data, error: null })
const fail = () => ({ data: null, error: { message: 'boom' } })

function clientFor(world: World, failing: Fail = {}): ProjectsClient {
  return {
    delivery: {
      tasks: {
        retrieve: async (_o: string, id: string) =>
          failing.task
            ? fail()
            : ok({
                id,
                assignedExecutionId: null,
                content: null,
                ...world.tasks[id],
              }),
        attempts: async (_o: string, id: string) =>
          failing.attempts
            ? fail()
            : ok({
                object: 'list',
                data: (world.attempts[id] ?? []).map((executionId) => ({
                  executionId,
                })),
              }),
      },
      executions: {
        reports: {
          list: async (_o: string, executionId: string) =>
            ok({
              object: 'list',
              data: (world.reports[executionId] ?? []).map((id) => ({ id })),
            }),
        },
      },
      attribution: {
        get: async (_o: string, q: { executionId: string }) =>
          failing.attribution
            ? fail()
            : ok({ change: world.changes[q.executionId] ?? null }),
      },
    },
    reviews: {
      findings: {
        list: async (_o: string, query?: { correction?: string }) =>
          failing.findings
            ? fail()
            : ok(
                world.findings.filter(
                  (finding) =>
                    !query?.correction ||
                    finding.remediations.some(
                      (r) => r.correctionTaskId === query.correction
                    )
                )
              ),
      },
      reports: {
        work: async (_o: string, id: string) => ok(world.work[id]),
      },
    },
  } as unknown as ProjectsClient
}

const finding = (
  id: string,
  executionId: string,
  correctionTaskId: string,
  evidence: unknown[] = [{ kind: 'note', text: id }],
  status = 'open'
): Finding => ({
  id,
  executionId,
  briefId: 'brf_1',
  status,
  evidence,
  remediations: [{ correctionTaskId, executionId: null }],
})

const base = (): World => ({
  tasks: {
    c1: { description: 'Expected one' },
    c2: { description: 'Expected two' },
  },
  attempts: { c1: ['exec_fix1'], c2: ['exec_fix2'] },
  findings: [
    finding('f1', 'exec_src1', 'c1'),
    finding('f2', 'exec_src2', 'c2'),
  ],
  reports: {
    exec_src1: ['rep_s1'],
    exec_src2: ['rep_s2'],
    exec_impl: ['rep_impl'],
    exec_fix1: ['rep_c1'],
    exec_fix2: ['rep_c2'],
  },
  work: {
    rep_s1: { work: 'implementation', model: 'gemini' },
    rep_s2: { work: 'implementation', model: 'gemini' },
    rep_impl: { work: 'implementation', model: 'gemini' },
    rep_c1: { work: 'corrective', model: 'sonnet' },
    rep_c2: { work: 'corrective', model: 'sonnet' },
  },
  changes: {
    exec_src1: { baseRevision: 'b1', headRevision: 'h1' },
    exec_src2: { baseRevision: 'b2', headRevision: 'h2' },
  },
})

describe('getCorrectionHandoff', () => {
  it('1. scopes two open Corrections on one Brief', async () => {
    const h = await getCorrectionHandoff(clientFor(base()), 'org', 'c1')
    expect(h.findingIds).toEqual(['f1'])
    expect(h.sourceExecutionIds).toEqual(['exec_src1'])
    expect(h.correctiveExecutionIds).toEqual(['exec_fix1'])
    expect(h.sourceReportIds).toEqual(['rep_s1'])
    expect(h.correctiveReportIds).toEqual(['rep_c1'])
    expect(h.expectedBehavior).toBe('Expected one')
  })

  it('2. an ordinary implementation Execution appears in neither list', async () => {
    const h = await getCorrectionHandoff(clientFor(base()), 'org', 'c1')
    expect(h.sourceExecutionIds).not.toContain('exec_impl')
    expect(h.correctiveExecutionIds).not.toContain('exec_impl')
    expect([...h.sourceReportIds, ...h.correctiveReportIds]).not.toContain(
      'rep_impl'
    )
  })

  it('3. three findings return all ids and evidence unchanged', async () => {
    const w = base()
    const ev = [
      [{ kind: 'note', text: 'a' }],
      [{ kind: 'file', path: 'x.ts', startLine: 1, endLine: 2 }],
      [{ kind: 'note', text: 'c' }],
    ]
    w.findings = ev.map((e, i) => finding(`g${i}`, 'exec_src1', 'c1', e))
    const h = await getCorrectionHandoff(clientFor(w), 'org', 'c1')
    expect(h.findingIds).toEqual(['g0', 'g1', 'g2'])
    expect(h.evidenceReferences).toEqual(ev.flat())
  })

  it('4. source and correcting model identities stay separate', async () => {
    const w = base()
    const client = clientFor(w)
    const h = await getCorrectionHandoff(client, 'org', 'c1')
    const src = await client.reviews.reports.work('org', h.sourceReportIds[0])
    const fix = await client.reviews.reports.work(
      'org',
      h.correctiveReportIds[0]
    )
    expect((src.data as unknown as { model: string }).model).toBe('gemini')
    expect((fix.data as unknown as { model: string }).model).toBe('sonnet')
  })

  it('5. source and corrective report ids never overlap', async () => {
    const h = await getCorrectionHandoff(clientFor(base()), 'org', 'c1')
    expect(
      h.sourceReportIds.filter((id) => h.correctiveReportIds.includes(id))
    ).toEqual([])
  })

  it('6. a corrective Report does not verify the finding', async () => {
    const w = base()
    const client = clientFor(w)
    await getCorrectionHandoff(client, 'org', 'c1')
    const list = await client.reviews.findings.list('org')
    expect((list.data ?? []).every((f) => f.status !== 'verified')).toBe(true)
  })

  it('7. three failed attempts keep three Executions and Reports under one Correction', async () => {
    const w = base()
    w.attempts.c1 = ['e_a', 'e_b', 'e_c']
    w.reports = { ...w.reports, e_a: ['r_a'], e_b: ['r_b'], e_c: ['r_c'] }
    for (const r of ['r_a', 'r_b', 'r_c']) {
      w.work[r] = { work: 'corrective', model: 'sonnet' }
    }
    const h = await getCorrectionHandoff(clientFor(w), 'org', 'c1')
    expect(h.correctionTaskId).toBe('c1')
    expect(h.correctiveExecutionIds).toEqual(['e_a', 'e_b', 'e_c'])
    expect(h.correctiveReportIds).toEqual(['r_a', 'r_b', 'r_c'])
  })

  it('8. imported file evidence with a revision is returned', async () => {
    const w = base()
    const evidence = [{ kind: 'file', path: 'a.ts', revision: 'v1' }]
    w.findings = [finding('f1', 'exec_src1', 'c1', evidence)]
    const h = await getCorrectionHandoff(clientFor(w), 'org', 'c1')
    expect(h.evidenceReferences).toEqual(evidence)
  })

  it('9. no change record gives null revisions and is not available', async () => {
    const w = base()
    w.changes = {}
    const h = await getCorrectionHandoff(clientFor(w), 'org', 'c1')
    expect(h.sourceRevision).toBeNull()
    expect(h.baseRevision).toBeNull()
    expect(h.evidenceStatus).toBe('partial')
    w.findings = [finding('f1', 'exec_src1', 'c1', [])]
    expect(
      (await getCorrectionHandoff(clientFor(w), 'org', 'c1')).evidenceStatus
    ).toBe('unavailable')
  })

  it('reports available when every revision and finding has evidence', async () => {
    const h = await getCorrectionHandoff(clientFor(base()), 'org', 'c1')
    expect(h.sourceRevision).toBe('h1')
    expect(h.baseRevision).toBe('b1')
    expect(h.evidenceStatus).toBe('available')
  })

  it('throws with the error message when the task cannot be read', async () => {
    await expect(
      getCorrectionHandoff(clientFor(base(), { task: true }), 'org', 'c1')
    ).rejects.toThrow(/boom/)
  })

  it('a failed findings read is never available', async () => {
    const h = await getCorrectionHandoff(
      clientFor(base(), { findings: true }),
      'org',
      'c1'
    )
    expect(h.evidenceStatus).not.toBe('available')
    expect(h.findingIds).toEqual([])
  })

  it('a failed attribution read gives a null sourceRevision', async () => {
    const h = await getCorrectionHandoff(
      clientFor(base(), { attribution: true }),
      'org',
      'c1'
    )
    expect(h.sourceRevision).toBeNull()
    expect(h.evidenceStatus).not.toBe('available')
  })
})
