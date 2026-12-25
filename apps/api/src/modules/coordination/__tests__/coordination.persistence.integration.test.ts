import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

const enabled = process.env.PROJECTS_COORDINATION_DB_TESTS === '1'

vi.mock('../../projects/projects.repository.js', async (original) => {
  const actual =
    await original<typeof import('../../projects/projects.repository.js')>()
  return { ...actual, setHealth: vi.fn(actual.setHealth) }
})
vi.mock('../../delivery/index.js', () => ({
  retrieveExecution: async () => ({
    data: {
      id: 'exe_1',
      runId: 'run_1',
      harnessKey: 'codex-cli',
      modelKey: 'gpt-6',
      modelProviderKey: 'openai',
    },
    error: null,
  }),
  retrieveRun: async () => ({
    data: { id: 'run_1', projectId: 'prj_co_a', createdByUserId: 'usr_owner' },
    error: null,
  }),
}))

const { prisma, disconnectDb } = await import('../../../db/index.js')
const updates = await import('../status-updates.service.js')
const pins = await import('../resource-pins.service.js')
const views = await import('../saved-views.service.js')
const coordination = await import('../coordination.service.js')

const A = { org: 'org_co_a', tenant: 'ten_co_a', project: 'prj_co_a' }
const B = { org: 'org_co_b', tenant: 'ten_co_b', project: 'prj_co_b' }
const editor = { userId: 'usr_editor', permissions: ['projects.edit'] }
const alice = { userId: 'usr_alice', permissions: ['projects.view'] }
const bob = { userId: 'usr_bob', permissions: ['projects.view'] }

/** A person who can also run the Issue details report. */
const runner = (viewer: typeof alice) => ({
  ...viewer,
  permissions: [...viewer.permissions, 'issues.view'],
  modules: async () => ['reports', 'issues'],
})

/** A dashboard or report view, written straight to the table. */
async function storedView(
  view: {
    scopeType: string
    scopeId?: string
    name: string
    visibility?: string
    subjectType?: 'dashboard' | 'report'
    filters?: { key?: string }
  },
  ownerUserId: string
) {
  return prisma.savedView.create({
    data: {
      id: `view_${view.name.replaceAll(' ', '_')}`,
      tenantId: A.tenant,
      subjectType: 'dashboard',
      visibility: 'personal',
      filters: {},
      ...view,
      display: {},
      ownerUserId,
      createdAt: 1n,
      updatedAt: 1n,
    },
  })
}

async function health(project: string) {
  return (await prisma.project.findUniqueOrThrow({ where: { id: project } }))
    .health
}

describe.skipIf(!enabled)('coordination against isolated PostgreSQL', () => {
  beforeAll(async () => {
    // P1 introduces 'no-signal'; until its migration lands on this branch the
    // health check constraint must admit it for the restore path to be tested.
    await prisma.$executeRawUnsafe(
      'ALTER TABLE "projects_projects" DROP CONSTRAINT IF EXISTS "projects_projects_health_check"'
    )
    await prisma.$executeRawUnsafe(
      `ALTER TABLE "projects_projects" ADD CONSTRAINT "projects_projects_health_check" CHECK ("health" IN ('on-track','at-risk','off-track','no-signal'))`
    )
    for (const ctx of [A, B]) {
      await prisma.tenant.create({
        data: {
          id: ctx.tenant,
          organizationId: ctx.org,
          createdAt: 1n,
          updatedAt: 1n,
        },
      })
      await prisma.project.create({
        data: {
          id: ctx.project,
          tenantId: ctx.tenant,
          name: `Project ${ctx.org}`,
          key: ctx.org.slice(-1).toUpperCase().repeat(3),
          slug: ctx.project,
          health: 'no-signal',
          createdAt: 1n,
          updatedAt: 1n,
        },
      })
    }
  })
  afterAll(async () => {
    await prisma.statusUpdate.deleteMany({
      where: { tenantId: { in: [A.tenant, B.tenant] } },
    })
    await prisma.resourcePin.deleteMany({
      where: { tenantId: { in: [A.tenant, B.tenant] } },
    })
    await prisma.savedView.deleteMany({
      where: { tenantId: { in: [A.tenant, B.tenant] } },
    })
    await prisma.tenant.deleteMany({
      where: { id: { in: [A.tenant, B.tenant] } },
    })
    await disconnectDb()
  })

  it('sets Project health with the posted Update and restores it on delete', async () => {
    const first = await updates.createUpdate(A.org, A.project, {
      health: 'on-track',
      body: 'First',
    })
    expect(first.error).toBeNull()
    expect(await health(A.project)).toBe('on-track')
    const second = await updates.createUpdate(A.org, A.project, {
      health: 'off-track',
      body: 'Second',
    })
    expect(await health(A.project)).toBe('off-track')

    // Deleting a non-latest Update leaves health alone.
    const removedFirst = await updates.removeUpdate(
      A.org,
      A.project,
      first.data!.id
    )
    expect(removedFirst.error).toBeNull()
    expect(await health(A.project)).toBe('off-track')

    // Deleting the latest with no earlier live Update falls back to no-signal.
    await updates.removeUpdate(A.org, A.project, second.data!.id)
    expect(await health(A.project)).toBe('no-signal')
  })

  it('keeps the fact window on publication, not draft creation, retry, or narrative edit', async () => {
    await prisma.statusUpdate.deleteMany({ where: { tenantId: A.tenant } })
    const draft = await updates.createUpdate(A.org, A.project, {
      health: 'on-track',
      body: 'Draft',
      source: 'agent-draft',
    })
    const baseline = await updates.createUpdate(A.org, A.project, {
      health: 'on-track',
      body: 'Baseline',
    })
    expect(draft.data?.changeFacts).toBeUndefined()
    expect(baseline.data?.changeFacts).toMatchObject({
      baseline: true,
      facts: [],
    })
    await prisma.activityEvent.create({
      data: {
        tenantId: A.tenant,
        id: 'evt_proj_update_same_second',
        actorType: 'system',
        entityType: 'project',
        entityId: A.project,
        eventType: 'project.dates_changed',
        createdAt: BigInt(baseline.data!.publishedAt!),
        metadata: { field: 'targetDate', from: '1700000000', to: '1700000100' },
      },
    })
    const preview = await updates.previewUpdateChanges(A.org, A.project)
    expect(preview.data?.previousUpdateId).toBe(baseline.data!.id)
    expect(preview.data?.facts).toHaveLength(1)

    const published = await updates.publishUpdate(
      A.org,
      A.project,
      draft.data!.id,
      'usr_editor'
    )
    expect(published.data?.changeFacts).toMatchObject({
      previousUpdateId: baseline.data!.id,
      facts: [
        { kind: 'target-date', before: '1700000000', after: '1700000100' },
      ],
    })
    const retried = await updates.publishUpdate(
      A.org,
      A.project,
      draft.data!.id,
      'usr_editor'
    )
    const edited = await updates.editUpdate(A.org, A.project, draft.data!.id, {
      body: 'Clarified narrative',
    })
    expect(retried.data?.changeFacts).toEqual(published.data?.changeFacts)
    expect(edited.data?.changeFacts).toEqual(published.data?.changeFacts)

    const overview = await updates.previewUpdateChanges(A.org, A.project)
    expect(overview.data?.previousUpdateId).toBe(draft.data!.id)
    expect(overview.data?.facts).toEqual([])
  })

  it('restores the previous Update health when the latest is deleted', async () => {
    await prisma.statusUpdate.deleteMany({ where: { tenantId: A.tenant } })
    const earlier = await updates.createUpdate(A.org, A.project, {
      health: 'at-risk',
    })
    const latest = await updates.createUpdate(A.org, A.project, {
      health: 'on-track',
    })
    expect(earlier.data!.id).not.toBe(latest.data!.id)
    await updates.removeUpdate(A.org, A.project, latest.data!.id)
    expect(await health(A.project)).toBe('at-risk')
  })

  it('rolls back the Update when the health write cannot complete', async () => {
    const before = await prisma.statusUpdate.count({
      where: { tenantId: A.tenant },
    })
    const projectsRepository =
      await import('../../projects/projects.repository.js')
    vi.mocked(projectsRepository.setHealth).mockRejectedValueOnce(
      new Error('boom')
    )
    await expect(
      updates.createUpdate(A.org, A.project, { health: 'off-track' })
    ).rejects.toThrow('boom')
    expect(
      await prisma.statusUpdate.count({ where: { tenantId: A.tenant } })
    ).toBe(before)
    expect(await health(A.project)).toBe('at-risk')
  })

  it('keeps the snapshot immutable across edits and updates health only for the latest', async () => {
    await prisma.statusUpdate.deleteMany({ where: { tenantId: A.tenant } })
    const older = await updates.createUpdate(A.org, A.project, {
      health: 'on-track',
    })
    const latest = await updates.createUpdate(A.org, A.project, {
      health: 'at-risk',
    })
    const snapshot = { schemaVersion: 1, done: 3 }
    await prisma.statusUpdate.updateMany({
      where: { tenantId: A.tenant },
      data: { progress: snapshot },
    })

    const editedOlder = await updates.editUpdate(
      A.org,
      A.project,
      older.data!.id,
      {
        health: 'off-track',
        body: 'Edited',
      }
    )
    expect(editedOlder.data).toMatchObject({
      health: 'off-track',
      body: 'Edited',
      revision: 2,
      progress: snapshot,
    })
    expect(editedOlder.data!.editedAt).not.toBeNull()
    expect(await health(A.project)).toBe('at-risk')

    const editedLatest = await updates.editUpdate(
      A.org,
      A.project,
      latest.data!.id,
      { health: 'on-track' }
    )
    expect(editedLatest.data!.progress).toEqual(snapshot)
    expect(await health(A.project)).toBe('on-track')
  })

  it('keeps agent drafts out of health, latest and the default list until published', async () => {
    await prisma.statusUpdate.deleteMany({ where: { tenantId: A.tenant } })
    const published = await updates.createUpdate(A.org, A.project, {
      health: 'on-track',
      body: 'Published',
    })
    const draft = await updates.createUpdate(A.org, A.project, {
      health: 'off-track',
      body: 'Draft',
      source: 'agent-draft',
    })
    expect(draft.data).toMatchObject({ publishedAt: null, progress: null })
    expect(await health(A.project)).toBe('on-track')

    // Not in the default list; drafts need projects.edit.
    const listed = await updates.listUpdates(A.org, A.project, {}, editor)
    expect(listed.data!.items.map((u) => u.id)).toEqual([published.data!.id])
    const drafts = await updates.listUpdates(
      A.org,
      A.project,
      { drafts: 'true' },
      editor
    )
    expect(drafts.data!.items.map((u) => u.id)).toEqual([draft.data!.id])
    expect(
      (await updates.listUpdates(A.org, A.project, { drafts: 'true' }, alice))
        .error?.code
    ).toBe('projects/forbidden')

    // Editing a draft never touches health.
    await updates.editUpdate(A.org, A.project, draft.data!.id, {
      health: 'at-risk',
    })
    expect(await health(A.project)).toBe('on-track')

    // A draft is never the latest: deleting the published one ignores it.
    await updates.removeUpdate(A.org, A.project, published.data!.id)
    expect(await health(A.project)).toBe('no-signal')
  })

  it('publishes a draft once: sets health, captures the snapshot at publish time', async () => {
    await prisma.statusUpdate.deleteMany({ where: { tenantId: A.tenant } })
    const earlier = await updates.createUpdate(A.org, A.project, {
      health: 'on-track',
    })
    const draft = await updates.createUpdate(A.org, A.project, {
      health: 'at-risk',
      source: 'agent-draft',
    })
    const snapshot = { schemaVersion: 1, done: 7 }
    const progress = await import('../coordination.progress.js')
    const capture = vi
      .spyOn(progress, 'captureProgressSnapshot')
      .mockResolvedValue(snapshot)
    const first = await updates.publishUpdate(
      A.org,
      A.project,
      draft.data!.id,
      'usr_alice'
    )
    expect(first.data).toMatchObject({
      progress: snapshot,
      publishedByUserId: 'usr_alice',
    })
    expect(first.data!.publishedAt).not.toBeNull()
    expect(await health(A.project)).toBe('at-risk')

    // Double publish is a no-op: same row, no new capture, no health change.
    capture.mockClear()
    await prisma.project.update({
      where: { id: A.project },
      data: { health: 'off-track' },
    })
    const second = await updates.publishUpdate(
      A.org,
      A.project,
      draft.data!.id,
      'usr_bob'
    )
    expect(second.data).toEqual(first.data)
    expect(capture).not.toHaveBeenCalled()
    expect(await health(A.project)).toBe('off-track')
    capture.mockRestore()

    // The published draft is now latest; deleting it restores the earlier health.
    await updates.removeUpdate(A.org, A.project, draft.data!.id)
    expect(await health(A.project)).toBe('on-track')
    expect(earlier.error).toBeNull()
  })

  it('replays a retried Update by requestId, including concurrent retries', async () => {
    const input = {
      health: 'on-track' as const,
      body: 'Retry me',
      authorUserId: 'usr_alice',
      requestId: crypto.randomUUID(),
    }
    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        updates.createUpdate(A.org, A.project, input)
      )
    )
    expect(results.every((result) => result.error === null)).toBe(true)
    expect(new Set(results.map((result) => result.data!.id)).size).toBe(1)
    expect(
      await prisma.statusUpdate.count({
        where: { tenantId: A.tenant, body: 'Retry me' },
      })
    ).toBe(1)
  })

  it('records an agent actor snapshot with its owner', async () => {
    const result = await updates.createUpdate(A.org, A.project, {
      health: 'on-track',
      authorExecutionId: 'exe_1',
      source: 'agent-draft',
    })
    expect(result.error).toBeNull()
    expect(result.data!.actor).toMatchObject({
      kind: 'agent',
      ownerUserId: 'usr_owner',
      executionId: 'exe_1',
    })
    expect(result.data!.source).toBe('agent-draft')
  })

  it('isolates tenants for Updates, resources and views', async () => {
    const update = await updates.createUpdate(A.org, A.project, {
      health: 'on-track',
      body: 'Tenant A',
    })
    // Tenant B cannot address Tenant A's project, update or comments.
    expect(
      (await updates.listUpdates(B.org, A.project, {}, editor)).error?.code
    ).toBe('projects/project-not-found')
    expect(
      (await updates.removeUpdate(B.org, B.project, update.data!.id)).error
        ?.code
    ).toBe('projects/status-update-not-found')
    expect(
      (await updates.createUpdate(B.org, A.project, { health: 'off-track' }))
        .error?.code
    ).toBe('projects/project-not-found')
    expect(await health(A.project)).not.toBe('off-track')

    const pin = await pins.createResource(
      A.org,
      A.project,
      { kind: 'external-link', url: 'https://example.com/a' },
      'usr_alice'
    )
    expect(
      (await pins.removeResource(B.org, B.project, pin.data!.id)).error?.code
    ).toBe('projects/resource-pin-not-found')
    expect(
      (
        await pins.createResource(
          A.org,
          A.project,
          { kind: 'internal', targetType: 'project', targetId: B.project },
          null
        )
      ).error?.code
    ).toBe('projects/project-not-found')

    const shared = await storedView(
      {
        scopeType: 'tenant',
        name: 'A shared',

        visibility: 'shared',
      },
      editor.userId
    )
    const other = { userId: 'usr_alice', permissions: ['projects.edit'] }
    expect((await views.listViews(B.org, {}, other)).data).toEqual([])
    expect(
      (await views.retrieveView(B.org, shared.id, other)).error?.code
    ).toBe('projects/saved-view-not-found')
  })

  it('merges project-level attachment links read-only without copying them', async () => {
    await prisma.attachmentLink.createMany({
      data: [
        {
          id: 'att_co_project',
          tenantId: A.tenant,
          projectId: A.project,
          url: 'https://example.com/file',
          name: 'Spec',
          createdAt: 1n,
          updatedAt: 1n,
        },
        {
          id: 'att_co_issue',
          tenantId: A.tenant,
          projectId: A.project,
          goalId: null,
          issueId: 'iss_other',
          url: 'https://example.com/issue-level',
          createdAt: 1n,
          updatedAt: 1n,
        },
      ],
    })
    const before = await prisma.resourcePin.count({
      where: { tenantId: A.tenant },
    })
    const listed = await pins.listResources(A.org, A.project)
    const attachments = listed.data!.filter((pin) => pin.kind === 'attachment')
    expect(attachments.map((pin) => pin.id)).toContain('att_co_project')
    expect(attachments.every((pin) => pin.readOnly)).toBe(true)
    expect(attachments.map((pin) => pin.id)).not.toContain('att_co_issue')
    expect(
      await prisma.resourcePin.count({ where: { tenantId: A.tenant } })
    ).toBe(before)
    expect(
      (await pins.removeResource(A.org, A.project, 'att_co_project')).error
        ?.code
    ).toBe('projects/resource-pin-not-found')
  })

  it('keeps personal views private and lets only the owner change a shared report', async () => {
    const report = {
      scopeType: 'tenant',
      subjectType: 'report' as const,
      filters: { key: 'issue-details' },
    }
    const personal = await storedView(
      { ...report, name: 'Alice private' },
      alice.userId
    )
    expect(
      (await views.listViews(A.org, {}, runner(bob))).data!.map(
        (view) => view.id
      )
    ).not.toContain(personal.id)
    expect(
      (await views.listViews(A.org, {}, runner(alice))).data!.map(
        (view) => view.id
      )
    ).toContain(personal.id)
    expect(
      (await views.retrieveView(A.org, personal.id, runner(bob))).error?.code
    ).toBe('projects/saved-view-not-found')
    // Even a projects.edit holder cannot see or change another user's personal view.
    expect(
      (
        await views.updateView(
          A.org,
          personal.id,
          { name: 'x' },
          runner(editor)
        )
      ).error?.code
    ).toBe('projects/saved-view-not-found')
    expect(
      (await views.removeView(A.org, personal.id, runner(editor))).error?.code
    ).toBe('projects/saved-view-not-found')

    // Sharing needs projects.edit.
    expect(
      (
        await views.updateView(
          A.org,
          personal.id,
          { visibility: 'shared' },
          runner(alice)
        )
      ).error?.code
    ).toBe('projects/forbidden')

    const shared = await storedView(
      { ...report, name: 'Team shared', visibility: 'shared' },
      alice.userId
    )
    expect(
      (await views.listViews(A.org, {}, runner(bob))).data!.map(
        (view) => view.id
      )
    ).toContain(shared.id)
    // Neither a reader nor a projects.edit holder changes someone else's.
    for (const other of [bob, editor]) {
      expect(
        (
          await views.updateView(
            A.org,
            shared.id,
            { name: 'hijack' },
            runner(other)
          )
        ).error?.code
      ).toBe('projects/forbidden')
      expect(
        (await views.removeView(A.org, shared.id, runner(other))).error?.code
      ).toBe('projects/forbidden')
    }
    expect(
      (await views.removeView(A.org, shared.id, runner(alice))).error
    ).toBeNull()
  })

  it('removes a subject’s rows on cleanup without touching other subjects', async () => {
    const mine = await updates.createUpdate(A.org, A.project, {
      health: 'on-track',
      body: 'Doomed',
    })
    await updates.createComment(A.org, A.project, mine.data!.id, {
      body: 'A comment',
    })
    await storedView(
      {
        scopeType: 'project',
        scopeId: A.project,
        name: 'Scoped to A',
      },
      alice.userId
    )
    await updates.createUpdate(B.org, B.project, { health: 'on-track' })

    await coordination.removeSubjectRows(A.tenant, 'project', A.project)

    expect(
      await prisma.statusUpdate.count({ where: { tenantId: A.tenant } })
    ).toBe(0)
    expect(
      await prisma.statusUpdateComment.count({ where: { tenantId: A.tenant } })
    ).toBe(0)
    expect(
      await prisma.resourcePin.count({ where: { tenantId: A.tenant } })
    ).toBe(0)
    expect(
      await prisma.savedView.count({
        where: { tenantId: A.tenant, scopeId: A.project },
      })
    ).toBe(0)
    expect(
      await prisma.statusUpdate.count({ where: { tenantId: B.tenant } })
    ).toBe(1)
  })
})
