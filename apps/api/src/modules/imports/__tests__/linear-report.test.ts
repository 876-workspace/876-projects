import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  retrieveJob: vi.fn(),
  resolveTenant: vi.fn(),
}))
vi.mock('../imports.repository.js', () => ({ retrieveJob: h.retrieveJob }))
vi.mock('../../tenants/index.js', () => ({ resolveTenant: h.resolveTenant }))

const { ReportBuilder, parseReport, reportToCsv, retrieveLinearReport } =
  await import('../linear-report.js')

beforeEach(() => {
  vi.clearAllMocks()
  h.resolveTenant.mockResolvedValue({ id: 'ten_1' })
})

describe('ReportBuilder', () => {
  it('counts every outcome per entity and keeps source ids with reasons', () => {
    const builder = new ReportBuilder()
    builder.record('issues', 'ENG-1', 'created')
    builder.record('issues', 'ENG-2', 'updated')
    builder.record('issues', 'ENG-3', 'skipped', 'No changes in Linear.')
    builder.record('issues', 'ENG-4', 'failed', 'No Team.')
    builder.record('issues', 'ENG-5', 'conflict', 'Edited in 876.')
    builder.record('relations', 'ENG-1:foo:ENG-2', 'unsupported', 'No 876 equivalent.')
    const report = builder.build(10)
    expect(report.entities.issues).toMatchObject({
      source: 5, created: 1, updated: 1, skipped: 1, failed: 1, unsupported: 0, conflicts: 1,
    })
    expect(report.entities.issues.items[3]).toEqual({ sourceId: 'ENG-4', outcome: 'failed', reason: 'No Team.' })
    expect(report.entities.relations.unsupported).toBe(1)
    expect(report.entities.comments.source).toBe(0)
    for (const entity of Object.values(report.entities))
      expect(entity.source).toBe(
        entity.created + entity.updated + entity.skipped + entity.failed + entity.unsupported + entity.conflicts
      )
  })

  it('lets a later outcome replace an earlier one for the same source id', () => {
    const first = new ReportBuilder()
    first.record('issues', 'ENG-1', 'failed', 'No Team.')
    first.record('issues', 'ENG-2', 'created')
    const second = new ReportBuilder(first.build(1))
    second.record('issues', 'ENG-1', 'created')
    const report = second.build(2)
    expect(report.entities.issues).toMatchObject({ source: 2, created: 2, failed: 0 })
  })

  it('parses a stored report and rejects anything else', () => {
    const stored = new ReportBuilder()
    stored.record('comments', 'c1', 'created')
    expect(parseReport(JSON.parse(JSON.stringify(stored.build(3))))?.entities.comments.created).toBe(1)
    expect(parseReport(null)).toBeNull()
    expect(parseReport({})).toBeNull()
  })
})

describe('reportToCsv', () => {
  it('writes a totals row and one row per source record, escaping cells and formulas', () => {
    const builder = new ReportBuilder()
    builder.record('issues', 'ENG-1', 'failed', 'bad, "quoted"\nvalue')
    builder.record('comments', '=cmd', 'created')
    const lines = reportToCsv(builder.build(1)).trimEnd().split('\n')
    expect(lines[0]).toBe('entity,row,source_id,outcome,reason')
    expect(lines[1]).toBe('issues,total,,source=1 created=0 updated=0 skipped=0 failed=1 unsupported=0 conflicts=0,')
    expect(reportToCsv(builder.build(1))).toContain('"bad, ""quoted""\nvalue"')
    expect(reportToCsv(builder.build(1))).toContain("comments,item,'=cmd,created,")
  })
})

describe('retrieveLinearReport', () => {
  it('returns the stored report', async () => {
    const builder = new ReportBuilder()
    builder.record('issues', 'ENG-1', 'created')
    h.retrieveJob.mockResolvedValue({ source: 'linear-api', preview: { report: builder.build(1) } })
    const result = await retrieveLinearReport('org_1', 'impj_1')
    expect(result.data?.entities.issues.created).toBe(1)
  })

  it('is not ready before a commit and not found for other sources', async () => {
    h.retrieveJob.mockResolvedValueOnce({ source: 'linear-api', preview: { rows: [] } })
    expect((await retrieveLinearReport('org_1', 'impj_1')).error?.code).toBe('projects/import-job-not-ready')
    h.retrieveJob.mockResolvedValueOnce({ source: 'csv', preview: {} })
    expect((await retrieveLinearReport('org_1', 'impj_1')).error?.code).toBe('projects/import-job-not-found')
    h.retrieveJob.mockResolvedValueOnce(null)
    expect((await retrieveLinearReport('org_1', 'impj_1')).error?.code).toBe('projects/import-job-not-found')
  })
})
