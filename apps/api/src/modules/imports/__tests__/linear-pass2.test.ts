import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => {
  const links = new Map<string, any>()
  const key = (w: any) => `${w.kind}:${w.externalId}`
  return {
    links,
    prisma: {
      externalImportLink: {
        findUnique: vi.fn(async ({ where }: any) => links.get(key(where.tenantId_provider_kind_externalId)) ?? null),
        create: vi.fn(async ({ data }: any) => { links.set(key(data), { ...data }); return data }),
        update: vi.fn(async ({ where, data }: any) => {
          for (const link of links.values()) if (link.id === where.id) Object.assign(link, data)
        }),
      },
      project: { findFirst: vi.fn() },
      team: { findFirst: vi.fn() },
      initiative: { findFirst: vi.fn() },
      goal: { findFirst: vi.fn() },
    },
    initiatives: { create: vi.fn(), update: vi.fn(), attachProject: vi.fn() },
    issues: { retrieveIssueForIntegration: vi.fn(), update: vi.fn() },
    teams: { importProjectTeamMembership: vi.fn() },
    workStructure: { findOrCreateGoalByName: vi.fn(), updateGoal: vi.fn() },
    comments: { createImportedAttributedComment: vi.fn() },
    copy: vi.fn(),
  }
})
vi.mock('../../../db/index.js', () => ({ prisma: h.prisma }))
vi.mock('../../initiatives/index.js', () => h.initiatives)
vi.mock('../../issues/index.js', () => h.issues)
vi.mock('../../teams/index.js', () => h.teams)
vi.mock('../../work-structure/index.js', () => h.workStructure)
vi.mock('../../comments/index.js', () => h.comments)
vi.mock('../linear-attachments.js', () => ({ copyLinearAttachment: h.copy }))

const { runLinearPass2 } = await import('../linear-pass2.js')
const { ReportBuilder } = await import('../linear-report.js')

const refs = (over: Record<string, unknown> = {}) => ({
  teams: [], users: [], initiatives: [], milestones: [],
  projects: [{ id: 'lp1', name: 'Alpha', teamKeys: ['ENG'] }],
  ...over,
}) as never

function run(over: Record<string, unknown> = {}) {
  const report = new ReportBuilder()
  const context = {
    organizationId: 'org_1', tenantId: 'ten_1', refs: refs(), people: [], report, items: [], ...over,
  } as never
  return runLinearPass2(context).then(() => report.build(1))
}

beforeEach(() => {
  vi.clearAllMocks()
  h.links.clear()
  h.prisma.project.findFirst.mockResolvedValue({ id: 'prj_1', name: 'Alpha' })
  h.prisma.team.findFirst.mockResolvedValue({ id: 'team_1' })
  h.teams.importProjectTeamMembership.mockResolvedValue('created')
  h.initiatives.create.mockResolvedValue({ data: { id: 'ini_1' }, error: null })
  h.initiatives.update.mockResolvedValue({ data: { id: 'ini_1' }, error: null })
  h.initiatives.attachProject.mockResolvedValue({ data: { id: 'link' }, error: null })
  h.prisma.initiative.findFirst.mockResolvedValue({ updatedAt: 100n })
  h.prisma.goal.findFirst.mockResolvedValue(null)
  h.workStructure.findOrCreateGoalByName.mockResolvedValue({ data: { id: 'goal_1' }, error: null })
  h.workStructure.updateGoal.mockResolvedValue({ data: { id: 'goal_1' }, error: null })
  h.issues.retrieveIssueForIntegration.mockResolvedValue({ id: 'iss_1', goalId: null })
  h.issues.update.mockResolvedValue({ data: {}, error: null })
  h.comments.createImportedAttributedComment.mockResolvedValue(undefined)
  h.copy.mockResolvedValue({ ok: true, fileId: 'file_1' })
})

describe('project teams', () => {
  it('adds the Team to the Project and reports an existing membership as skipped', async () => {
    let report = await run()
    expect(report.entities.projectTeams.items).toEqual([{ sourceId: 'lp1:ENG', outcome: 'created' }])
    h.teams.importProjectTeamMembership.mockResolvedValue('exists')
    report = await run()
    expect(report.entities.projectTeams.skipped).toBe(1)
  })

  it('reports an unresolved Project or Team instead of writing a dangling row', async () => {
    h.prisma.project.findFirst.mockResolvedValue(null)
    let report = await run()
    expect(report.entities.projectTeams.items[0]).toMatchObject({ outcome: 'failed', reason: "No Project matches 'Alpha'." })
    h.prisma.project.findFirst.mockResolvedValue({ id: 'prj_1', name: 'Alpha' })
    h.prisma.team.findFirst.mockResolvedValue(null)
    report = await run()
    expect(report.entities.projectTeams.items[0]).toMatchObject({ outcome: 'failed', reason: "No active Team matches 'ENG'." })
    expect(h.teams.importProjectTeamMembership).not.toHaveBeenCalled()
  })
})

const initiative = { id: 'li1', name: 'Growth', description: 'd', status: 'Active', targetDate: 1700000000, projectIds: ['lp1', 'missing'] }

describe('initiatives', () => {
  it('creates the Initiative once, attaches its Projects and reports unresolved Projects', async () => {
    const report = await run({ refs: refs({ initiatives: [initiative] }) })
    expect(h.initiatives.create).toHaveBeenCalledWith('org_1', expect.objectContaining({ name: 'Growth', status: 'active', targetDate: 1700000000 }))
    expect(report.entities.initiatives.items).toEqual([{ sourceId: 'li1', outcome: 'created' }])
    expect(report.entities.initiativeProjects.items).toEqual([
      { sourceId: 'li1:lp1', outcome: 'created' },
      { sourceId: 'li1:missing', outcome: 'failed', reason: "No Project matches Linear project 'missing'." },
    ])
    expect(h.initiatives.attachProject).toHaveBeenCalledTimes(1)
  })

  it('is idempotent by Linear id: a re-run updates an untouched Initiative and skips attached Projects', async () => {
    await run({ refs: refs({ initiatives: [initiative] }) })
    h.initiatives.create.mockClear()
    const report = await run({ refs: refs({ initiatives: [initiative] }) })
    expect(h.initiatives.create).not.toHaveBeenCalled()
    expect(h.initiatives.update).toHaveBeenCalledWith('org_1', 'ini_1', expect.objectContaining({ name: 'Growth' }))
    expect(report.entities.initiatives.updated).toBe(1)
    expect(report.entities.initiativeProjects.items[0]).toMatchObject({ outcome: 'skipped' })
  })

  it('reports a conflict and does not update an Initiative edited in 876 after the import', async () => {
    await run({ refs: refs({ initiatives: [initiative] }) })
    h.prisma.initiative.findFirst.mockResolvedValue({ updatedAt: 99999999999n })
    const report = await run({ refs: refs({ initiatives: [initiative] }) })
    expect(h.initiatives.update).not.toHaveBeenCalled()
    expect(report.entities.initiatives.items[0]).toMatchObject({ outcome: 'conflict' })
  })
})

const milestone = { id: 'lm1', name: 'Beta', projectId: 'lp1', description: 'goal', targetDate: 1700000000 }
const item = { ref: 'ENG-1', issueId: 'iss_1', linear: { milestoneId: 'lm1', comments: [], attachments: [] } }

describe('milestones', () => {
  it('creates a Goal and links the milestone Issues that have no Goal yet', async () => {
    const report = await run({ refs: refs({ milestones: [milestone] }), items: [item] })
    expect(h.workStructure.findOrCreateGoalByName).toHaveBeenCalledWith('org_1', 'prj_1', 'Beta')
    expect(h.issues.update).toHaveBeenCalledWith('org_1', 'iss_1', { goalId: 'goal_1' })
    expect(report.entities.milestones.items[0]).toMatchObject({ outcome: 'created', reason: 'Linked 1 Issue(s).' })
  })

  it('never moves an Issue that already has a Goal and adopts a Goal with the same name', async () => {
    h.prisma.goal.findFirst.mockResolvedValueOnce({ id: 'goal_9' }).mockResolvedValue({ updatedAt: 1n })
    h.issues.retrieveIssueForIntegration.mockResolvedValue({ id: 'iss_1', goalId: 'goal_other' })
    const report = await run({ refs: refs({ milestones: [milestone] }), items: [item] })
    expect(h.issues.update).not.toHaveBeenCalled()
    expect(h.workStructure.findOrCreateGoalByName).not.toHaveBeenCalled()
    expect(report.entities.milestones.items[0]).toMatchObject({ outcome: 'skipped' })
  })

  it('reports unsupported and unresolved milestones, and a conflict on a locally edited Goal', async () => {
    let report = await run({ refs: refs({ milestones: [{ ...milestone, projectId: null }] }) })
    expect(report.entities.milestones.unsupported).toBe(1)
    h.prisma.project.findFirst.mockResolvedValue(null)
    report = await run({ refs: refs({ milestones: [milestone] }) })
    expect(report.entities.milestones.failed).toBe(1)
    h.prisma.project.findFirst.mockResolvedValue({ id: 'prj_1', name: 'Alpha' })
    await run({ refs: refs({ milestones: [milestone] }) })
    h.prisma.goal.findFirst.mockResolvedValue({ updatedAt: 99999999999n })
    report = await run({ refs: refs({ milestones: [milestone] }) })
    expect(report.entities.milestones.items[0]).toMatchObject({ outcome: 'conflict' })
  })
})

const withComments = (comments: unknown[], attachments: unknown[] = []) => ({
  ref: 'ENG-1', issueId: 'iss_1', linear: { comments, attachments },
})

describe('comments', () => {
  const comment = { id: 'lc1', body: 'hi', createdAt: 1700000000, authorId: 'lu1', authorName: 'Ann', authorEmail: 'ann@x.io' }

  it('keeps the original author and time as attribution and never sets a 876 author', async () => {
    const people = [{ linearId: 'lu1', name: 'Ann', email: 'ann@x.io', userId: 'user_ann', matchedBy: 'email' }]
    const report = await run({ people, items: [withComments([comment])] })
    const call = h.comments.createImportedAttributedComment.mock.calls[0]![0]
    expect(call).toMatchObject({
      issueId: 'iss_1', body: 'hi',
      attribution: { provider: 'linear', authorName: 'Ann', authorEmail: 'ann@x.io', matchedUserId: 'user_ann', originalCreatedAt: 1700000000 },
      link: { provider: 'linear', kind: 'comment', externalId: 'lc1' },
    })
    expect(call).not.toHaveProperty('authorUserId')
    expect(call.createdAt).toBe(BigInt(1700000000))
    expect(report.entities.comments.created).toBe(1)
  })

  it('imports an unmatched author as historical attribution only, and never twice', async () => {
    await run({ items: [withComments([comment])] })
    expect(h.comments.createImportedAttributedComment.mock.calls[0]![0].attribution.matchedUserId).toBeNull()
    h.comments.createImportedAttributedComment.mockClear()
    h.links.set('comment:lc1', { id: 'x', entityId: 'c', importedAt: 1n })
    const report = await run({ items: [withComments([comment])] })
    expect(h.comments.createImportedAttributedComment).not.toHaveBeenCalled()
    expect(report.entities.comments.items[0]).toMatchObject({ outcome: 'skipped' })
  })

  it('treats a unique-key race as already imported and reports other failures', async () => {
    h.comments.createImportedAttributedComment.mockRejectedValueOnce({ code: 'P2002' })
    let report = await run({ items: [withComments([comment])] })
    expect(report.entities.comments.skipped).toBe(1)
    h.comments.createImportedAttributedComment.mockRejectedValueOnce(new Error('db'))
    report = await run({ items: [withComments([comment])] })
    expect(report.entities.comments.failed).toBe(1)
  })
})

describe('attachments', () => {
  const attachment = { id: 'la1', title: 'Spec', url: 'https://example.com/spec.pdf' }

  it('copies the bytes and records the file by Linear id', async () => {
    const report = await run({ items: [withComments([], [attachment])] })
    expect(h.copy).toHaveBeenCalledWith(expect.objectContaining({ organizationId: 'org_1', issueId: 'iss_1', attachment }))
    expect(report.entities.attachments.created).toBe(1)
    expect(h.links.get('attachment:la1')).toMatchObject({ entityId: 'file_1' })
    h.copy.mockClear()
    const again = await run({ items: [withComments([], [attachment])] })
    expect(h.copy).not.toHaveBeenCalled()
    expect(again.entities.attachments.items[0]).toMatchObject({ outcome: 'skipped' })
  })

  it('keeps the original URL in a comment and records a problem when the copy fails', async () => {
    h.copy.mockResolvedValue({ ok: false, reason: 'The attachment exceeds the size limit.' })
    const report = await run({ items: [withComments([], [attachment])] })
    const call = h.comments.createImportedAttributedComment.mock.calls[0]![0]
    expect(call.body).toContain('https://example.com/spec.pdf')
    expect(call.link).toMatchObject({ kind: 'attachment', externalId: 'la1' })
    expect(report.entities.attachments.items[0]).toMatchObject({
      outcome: 'failed',
      reason: 'The attachment exceeds the size limit. The original URL was kept in a comment.',
    })
  })
})
