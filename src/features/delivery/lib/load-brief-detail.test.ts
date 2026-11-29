import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

const deliveryMocks = vi.hoisted(() => ({
  retrieveBrief: vi.fn(),
  revisions: vi.fn(),
  notesList: vi.fn(),
  executions: vi.fn(),
  reportsListByRun: vi.fn(),
  verificationsList: vi.fn(),
  retrieveRun: vi.fn(),
}))

vi.mock('@/lib/clients/projects', () => ({
  projects: {
    delivery: {
      briefs: {
        retrieve: deliveryMocks.retrieveBrief,
        revisions: deliveryMocks.revisions,
        notes: { list: deliveryMocks.notesList },
        executions: deliveryMocks.executions,
      },
      reports: {
        listByRun: deliveryMocks.reportsListByRun,
      },
      verifications: {
        list: deliveryMocks.verificationsList,
      },
      runs: {
        retrieve: deliveryMocks.retrieveRun,
      },
    },
  },
}))

import { loadBriefDetail } from './load-brief-detail'

const ok = <T,>(data: T) => ({ data, error: null })
const fail = (message: string) => ({
  data: null,
  error: {
    code: 'projects/upstream-error',
    message,
    status: 500,
    requestId: null,
  },
})

const BASE_BRIEF = {
  id: 'impbrf_1',
  runId: 'imprun_2',
  phaseId: 'pphase_1',
  key: '05-one-brief',
  title: 'One Brief',
  kind: 'implementation',
  bodyMarkdown: 'Instructions',
  objective: null,
  status: 'running',
  currentRevision: 2,
  scopePaths: [],
  forbiddenPaths: [],
  createdAt: 1000,
  updatedAt: 2000,
}

beforeEach(() => {
  vi.resetAllMocks()
})

describe('loadBriefDetail', () => {
  it('reports load failures in problems instead of hiding them as empty records, and excludes checks with briefId === null', async () => {
    deliveryMocks.retrieveBrief.mockResolvedValue(ok(BASE_BRIEF))
    deliveryMocks.revisions.mockResolvedValue(fail('revisions down'))
    deliveryMocks.notesList.mockResolvedValue(fail('notes down'))
    deliveryMocks.executions.mockResolvedValue(
      ok({
        data: [
          {
            id: 'agex_1',
            runId: 'imprun_1',
            briefId: 'impbrf_1',
            createdAt: 1000,
          },
          {
            id: 'agex_2',
            runId: 'imprun_2',
            briefId: 'impbrf_1',
            createdAt: 2000,
          },
        ],
      })
    )
    deliveryMocks.reportsListByRun.mockImplementation(
      async (_org: string, runId: string) =>
        runId === 'imprun_1'
          ? fail('run 1 reports down')
          : ok({
              data: [
                { id: 'exrep_2', executionId: 'agex_2', title: 'Run 2 report' },
                { id: 'exrep_other', executionId: 'agex_other', title: 'Other' },
              ],
            })
    )
    deliveryMocks.verificationsList.mockImplementation(
      async (_org: string, runId: string) =>
        runId === 'imprun_1'
          ? ok({
              data: [
                { id: 'ver_null', briefId: null, name: 'Run-wide check' },
                { id: 'ver_other', briefId: 'impbrf_other', name: 'Sibling check' },
                { id: 'ver_mine_r1', briefId: 'impbrf_1', name: 'Brief check in Run 1' },
              ],
            })
          : fail('run 2 checks down')
    )
    deliveryMocks.retrieveRun.mockResolvedValue(fail('run lookup down'))

    const result = await loadBriefDetail('org_1', 'impbrf_1')
    expect(result.error).toBeNull()
    expect(result.data!.problems).toEqual([
      'Revision history could not be loaded.',
      'Notes could not be loaded.',
      'Checks of Run imprun_2 could not be loaded.',
      'Reports of Run imprun_1 could not be loaded.',
      'The Run could not be loaded.',
    ])
    expect(result.data!.sectionErrors).toEqual({
      revisions: 'Revision history could not be loaded.',
      notes: 'Notes could not be loaded.',
      reports: 'Reports of Run imprun_1 could not be loaded.',
      checks: 'Checks of Run imprun_2 could not be loaded.',
    })
    // Checks with briefId === null or another Brief's id are excluded; only this Brief's checks remain.
    expect(result.data!.checks.map((c) => c.id)).toEqual(['ver_mine_r1'])
    // Only reports of this Brief's attempts are kept, across all Runs the Brief ran in.
    expect(result.data!.reports.map((r) => r.id)).toEqual(['exrep_2'])
  })

  it('records attempts load failure in problems when executions fail', async () => {
    deliveryMocks.retrieveBrief.mockResolvedValue(
      ok({ ...BASE_BRIEF, runId: null })
    )
    deliveryMocks.revisions.mockResolvedValue(ok({ data: [] }))
    deliveryMocks.notesList.mockResolvedValue(ok({ data: [] }))
    deliveryMocks.executions.mockResolvedValue(fail('executions down'))

    const result = await loadBriefDetail('org_1', 'impbrf_1')
    expect(result.error).toBeNull()
    expect(result.data!.problems).toEqual(['Attempts could not be loaded.'])
    expect(result.data!.run).toBeNull()
    expect(deliveryMocks.retrieveRun).not.toHaveBeenCalled()
  })
})
