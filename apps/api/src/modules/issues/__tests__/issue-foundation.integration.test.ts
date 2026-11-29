import { beforeAll, afterAll, describe, expect, it } from 'vitest'
import { prisma } from '../../../db/index.js'
import * as tenants from '../../tenants/index.js'
import * as service from '../issues.service.js'
import * as links from '../issue-links.service.js'
import * as repository from '../issues.repository.js'

const org = 'org_issue_foundation_test'
let tenantId: string
const actor = { type: 'agent' as const, id: 'codex' }

async function create(
  title: string,
  extra: Parameters<typeof service.create>[1] = { title }
) {
  const result = await service.create(org, { ...extra, title }, { actor })
  expect(result.error).toBeNull()
  return result.data!
}

describe.runIf(process.env.PROJECTS_ISSUES_DB_TESTS === '1')(
  'Issue foundation in PostgreSQL',
  () => {
    beforeAll(async () => {
      // This suite owns exactly one tenant in a dedicated test database.
      await prisma.tenant.deleteMany({ where: { organizationId: org } })
      const result = await tenants.ensure(org, { onboarding: true })
      expect(result.error).toBeNull()
      tenantId = result.data!.id
    })
    afterAll(async () => {
      if (tenantId) await prisma.tenant.delete({ where: { id: tenantId } })
    })

    it('creates 50 Issues concurrently with unique persisted identifiers and atomic history', async () => {
      const issues = await Promise.all(
        Array.from({ length: 50 }, (_, i) => create(`Concurrent ${i}`))
      )
      expect(issues).toHaveLength(50)
      expect(new Set(issues.map((i) => i.number)).size).toBe(50)
      expect(new Set(issues.map((i) => i.identifier)).size).toBe(50)
      expect(
        issues.every(
          (i) => i.projectId === null && i.identifier.startsWith('ISS-')
        )
      ).toBe(true)
      expect(
        await prisma.activityEvent.count({
          where: { tenantId, eventType: 'issue.created' },
        })
      ).toBe(50)
    }, 90_000)

    it('shares a prefix counter between project and workspace scopes; moves and renames preserve identity', async () => {
      const now = BigInt(Math.floor(Date.now() / 1000))
      const project = await prisma.project.create({
        data: {
          id: 'prj_issue_foundation',
          tenantId,
          name: 'Project',
          key: 'ISS',
          slug: 'issue-test',
          createdAt: now,
          updatedAt: now,
        },
      })
      const [global, scoped] = await Promise.all([
        create('Global'),
        create('Project', { title: 'Project', projectId: project.id }),
      ])
      expect(global.identifier).not.toBe(scoped.identifier)
      const moved = await service.moveIssueToProject(
        org,
        global.identifier,
        project.id,
        { actor }
      )
      expect(moved.data?.identifier).toBe(global.identifier)
      await prisma.project.update({
        where: { id: project.id },
        data: { key: 'RENAMED' },
      })
      expect(
        (await service.retrieve(org, global.identifier)).data?.identifier
      ).toBe(global.identifier)
      expect(
        (
          await service.moveIssueToProject(org, global.identifier, null, {
            actor,
          })
        ).data?.projectId
      ).toBeNull()
      await expect(
        prisma.issue.update({
          where: { id: global.id },
          data: { identifier: 'CHANGED-1' },
        })
      ).rejects.toThrow()
    })

    it('tracks every semantic lifecycle category, including reopen and cancellation', async () => {
      const issue = await create('Lifecycle')
      for (const status of [
        'backlog',
        'in-progress',
        'todo',
        'done',
        'in-progress',
        'done',
        'canceled',
        'todo',
      ]) {
        const result = await service.changeIssueStatus(
          org,
          issue.identifier,
          status,
          { actor }
        )
        expect(result.error).toBeNull()
        expect(result.data?.completedAt === null).toBe(status !== 'done')
        expect(result.data?.canceledAt === null).toBe(status !== 'canceled')
      }
      const events = await service.listIssueActivity(org, issue.identifier, {
        limit: 100,
      })
      expect(
        events.data?.items.filter((e) => e.type === 'status-changed')
      ).toHaveLength(8)
      expect(
        events.data?.items.every(
          (e) =>
            e.actorType === 'agent' &&
            e.actorId === 'codex' &&
            e.actorUserId === null
        )
      ).toBe(true)
    })

    it('rolls back both the mutation and compatibility history when generic activity fails', async () => {
      const issue = await create('Rollback')
      const before = await prisma.issueEvent.count({
        where: { issueId: issue.id },
      })
      await prisma.$executeRawUnsafe(
        `CREATE FUNCTION issue_test_fail_activity() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.event_type = 'issue.priority_changed' THEN RAISE EXCEPTION 'Test activity failure'; END IF; RETURN NEW; END $$`
      )
      await prisma.$executeRawUnsafe(
        `CREATE TRIGGER issue_test_fail_activity BEFORE INSERT ON projects_activity_events FOR EACH ROW EXECUTE FUNCTION issue_test_fail_activity()`
      )
      try {
        await expect(
          service.changeIssuePriority(org, issue.identifier, 'urgent', {
            actor,
          })
        ).rejects.toThrow()
        expect(
          (await service.retrieve(org, issue.identifier)).data?.priority
        ).toBe('none')
        expect(
          await prisma.issueEvent.count({ where: { issueId: issue.id } })
        ).toBe(before)
      } finally {
        await prisma.$executeRawUnsafe(
          'DROP TRIGGER issue_test_fail_activity ON projects_activity_events'
        )
        await prisma.$executeRawUnsafe(
          'DROP FUNCTION issue_test_fail_activity()'
        )
      }
      await expect(
        repository.transaction(async (tx) => {
          await tx.createEvent({
            id: 'ise_issue_failure_test',
            tenantId,
            issueId: issue.id,
            type: 'priority-changed',
            createdAt: 1n,
          })
          await tx.updateIssue('iss_missing', { title: 'Fail', updatedAt: 1n })
        })
      ).rejects.toThrow()
      expect(
        await prisma.issueEvent.count({
          where: { id: 'ise_issue_failure_test' },
        })
      ).toBe(0)
    })

    it('archives independently of status and restores into both canonical lists', async () => {
      const issue = await create('Archive')
      await service.changeIssueStatus(org, issue.identifier, 'done', { actor })
      const archived = await service.archiveIssue(org, issue.identifier, {
        actor,
      })
      expect(archived.data?.archivedAt).toBeTypeOf('number')
      expect(archived.data?.status).toBe('done')
      expect((await service.retrieve(org, issue.identifier)).error).toBeNull()
      expect(
        (await service.list(org, { q: 'Archive' })).data?.items
      ).toHaveLength(0)
      expect(
        (await service.list(org, { q: 'Archive', include_archived: 'true' }))
          .data?.items
      ).toHaveLength(1)
      expect(
        (await service.restoreIssue(org, issue.identifier, { actor })).data
          ?.archivedAt
      ).toBeNull()
      expect(
        (await service.list(org, { q: 'Archive' })).data?.items
      ).toHaveLength(1)
    })

    it('rejects cross-workspace projects and statuses, denied actors, and missing issues', async () => {
      const issue = await create('Permissions')
      expect(
        (await service.retrieve('org_other', issue.identifier)).error
      ).toBeTruthy()
      expect(
        (
          await service.moveIssueToProject(org, issue.identifier, 'prj_other', {
            actor,
          })
        ).error?.code
      ).toBe('projects/project-not-found')
      expect(
        (
          await service.changeIssueStatus(org, issue.identifier, 'missing', {
            actor,
          })
        ).error?.code
      ).toBe('projects/workflow-state-not-found')
      expect(
        (
          await service.changeIssuePriority(org, issue.identifier, 'high', {
            actor,
            permissions: [],
          })
        ).error?.code
      ).toBe('projects/forbidden')
      expect(
        (
          await service.archiveIssue(org, issue.identifier, {
            actor,
            organizationId: 'org_other',
          })
        ).error?.code
      ).toBe('projects/forbidden')
      const state = await prisma.workflowState.findFirstOrThrow({
        where: { tenantId },
      })
      await expect(
        prisma.issue.create({
          data: {
            id: 'iss_bad_scope',
            tenantId: 'missing',
            projectId: null,
            number: 1,
            identifier: 'BAD-1',
            title: 'Invalid',
            workflowStateId: state.id,
            createdAt: 1n,
            updatedAt: 1n,
          },
        })
      ).rejects.toThrow()
    })

    it('paginates activity with deterministic chronological cursors', async () => {
      const issue = await create('Pagination')
      for (const priority of ['low', 'medium', 'high', 'urgent'] as const)
        await service.changeIssuePriority(org, issue.identifier, priority, {
          actor,
        })
      const first = await service.listIssueActivity(org, issue.identifier, {
        limit: 2,
      })
      const second = await service.listIssueActivity(org, issue.identifier, {
        limit: 2,
        starting_after: first.data!.items.at(-1)!.id,
      })
      const third = await service.listIssueActivity(org, issue.identifier, {
        limit: 2,
        starting_after: second.data!.items.at(-1)!.id,
      })
      expect(first.data?.hasMore).toBe(true)
      expect(third.data?.hasMore).toBe(false)
      expect(
        new Set(
          [
            ...first.data!.items,
            ...second.data!.items,
            ...third.data!.items,
          ].map((e) => e.id)
        ).size
      ).toBe(5)
    })
    it('records core property edits with human attribution and small metadata', async () => {
      const human = { type: 'user' as const, id: 'user_creator' }
      const created = await service.create(
        org,
        {
          title: 'Core properties',
          priority: 'high',
          assigneeUserId: 'user_assignee',
          dueDate: 1800000000,
        },
        { actor: human }
      )
      expect(created.error).toBeNull()
      const issue = created.data!
      expect(issue.creatorUserId).toBe('user_creator')
      const filtered = await service.list(org, {
        creator: 'user_creator',
        assignee: 'user_assignee',
        priority: 'high',
        status_ids: issue.state!.id,
      })
      expect(filtered.data?.items.map((i) => i.id)).toContain(issue.id)
      await service.updateIssue(
        org,
        issue.identifier,
        {
          title: 'Edited core properties',
          description: 'A Markdown **description**',
        },
        { actor: human }
      )
      await service.setIssueDueDate(org, issue.identifier, null, {
        actor: human,
      })
      await service.assignIssue(org, issue.identifier, null, { actor: human })
      await service.changeIssuePriority(org, issue.identifier, 'low', {
        actor: human,
      })
      const row = (await service.retrieve(org, issue.identifier)).data!
      expect(row.title).toBe('Edited core properties')
      expect(row.description).toBe('A Markdown **description**')
      expect(row.dueDate).toBeNull()
      expect(row.assigneeUserId).toBeNull()
      const events = await prisma.activityEvent.findMany({
        where: { entityId: issue.id },
        orderBy: { ordinal: 'asc' },
      })
      expect(events.map((e) => e.eventType)).toEqual([
        'issue.created',
        'issue.title_changed',
        'issue.description_changed',
        'issue.due_date_changed',
        'issue.assignee_changed',
        'issue.priority_changed',
      ])
      expect(
        events.every(
          (e) => e.actorType === 'user' && e.actorId === 'user_creator'
        )
      ).toBe(true)
      expect(
        JSON.stringify(
          events.find((e) => e.eventType === 'issue.description_changed')!
            .metadata
        )
      ).not.toContain('description')
    })

    it('locks concurrent mutations so each activity from-value matches its predecessor', async () => {
      const issue = await create('Before concurrent updates')
      await Promise.all(
        Array.from({ length: 12 }, (_, i) =>
          service.updateIssue(
            org,
            issue.identifier,
            { title: `Concurrent title ${i}` },
            { actor }
          )
        )
      )
      const events = await prisma.issueEvent.findMany({
        where: { issueId: issue.id, type: 'title-changed' },
        orderBy: { ordinal: 'asc' },
      })
      expect(events).toHaveLength(12)
      let title = issue.title
      for (const event of events) {
        expect(event.fromValue).toBe(title)
        title = event.toValue!
      }
      expect((await service.retrieve(org, issue.identifier)).data?.title).toBe(
        title
      )
    })

    it('increments revision per update and rejects a stale expectedRevision without writing', async () => {
      const issue = await create('Revision guard')
      expect(issue.revision).toBe(0)

      const first = await service.update(
        org,
        issue.identifier,
        { title: 'Revision guard one' },
        { actor }
      )
      expect(first.error).toBeNull()
      expect(first.data?.revision).toBe(1)

      const stale = await service.update(
        org,
        issue.identifier,
        { title: 'Revision guard stale', expectedRevision: 0 },
        { actor }
      )
      expect(stale.data).toBeNull()
      expect(stale.error).toMatchObject({
        code: 'projects/issue-revision-conflict',
        httpStatus: 409,
        details: { expectedRevision: 0, currentRevision: 1 },
      })

      const unchanged = (await service.retrieve(org, issue.identifier)).data!
      expect(unchanged.title).toBe('Revision guard one')
      expect(unchanged.revision).toBe(1)

      const second = await service.update(
        org,
        issue.identifier,
        { title: 'Revision guard two', expectedRevision: 1 },
        { actor }
      )
      expect(second.error).toBeNull()
      expect(second.data?.revision).toBe(2)
    })

    it('updates three issues atomically with one priority event and revision each', async () => {
      const issues = await Promise.all([
        create('Bulk first'),
        create('Bulk second'),
        create('Bulk third'),
      ])
      const issueIds = issues.map((issue) => issue.id)
      const expectedRevisions = Object.fromEntries(
        issues.map((issue) => [issue.id, issue.revision])
      )
      const result = await service.bulkUpdate(
        org,
        {
          issueIds,
          operations: [{ type: 'set-priority', value: 'high' }],
          expectedRevisions,
        },
        { actor }
      )
      expect(result.error).toBeNull()
      expect(result.data?.data.map((issue) => issue.id)).toEqual(issueIds)
      for (const issue of issues) {
        const row = await prisma.issue.findUniqueOrThrow({
          where: { id: issue.id },
        })
        expect(row.priority).toBe('high')
        expect(row.revision).toBe(issue.revision + 1)
        expect(
          await prisma.issueEvent.count({
            where: { issueId: issue.id, type: 'priority-changed' },
          })
        ).toBe(1)
      }

      const stale = await service.bulkUpdate(
        org,
        {
          issueIds,
          operations: [{ type: 'set-priority', value: 'urgent' }],
          expectedRevisions: { ...expectedRevisions, [issueIds[1]]: 0 },
        },
        { actor }
      )
      expect(stale.error).toMatchObject({
        code: 'projects/issue-revision-conflict',
        httpStatus: 409,
      })
      for (const issue of issues) {
        const row = await prisma.issue.findUniqueOrThrow({
          where: { id: issue.id },
        })
        expect(row.priority).toBe('high')
        expect(row.revision).toBe(issue.revision + 1)
      }

      const inverse = await service.bulkUpdate(
        org,
        {
          issueIds,
          operations: [{ type: 'set-priority', value: 'low' }],
          operationsByIssue: Object.fromEntries(
            issueIds.map((id, index) => [
              id,
              [{ type: 'set-priority', value: index === 0 ? 'low' : 'medium' }],
            ])
          ),
          expectedRevisions: Object.fromEntries(
            issues.map((issue) => [issue.id, issue.revision + 1])
          ),
        },
        { actor }
      )
      expect(inverse.error).toBeNull()
      expect(inverse.data?.data.map((issue) => issue.priority)).toEqual([
        'low',
        'medium',
        'medium',
      ])
    })

    it('rolls back a valid first update when a later issue fails validation', async () => {
      const now = BigInt(Math.floor(Date.now() / 1000))
      await prisma.workItemType.create({
        data: {
          id: `wit_bulk_child_${now}`,
          tenantId,
          key: 'bulk-child',
          name: 'Bulk child',
          iconKey: 'check-square',
          color: '#2563eb',
          hierarchyLevel: 0,
          createdAt: now,
          updatedAt: now,
        },
      })
      const first = await create('Bulk valid first', {
        title: 'Bulk valid first',
        typeKey: 'bulk-child',
      })
      const second = await create('Bulk invalid parent')
      const result = await service.bulkUpdate(
        org,
        {
          issueIds: [first.id, second.id],
          operations: [
            { type: 'set-priority', value: 'urgent' },
            { type: 'set-parent', parentIssueId: second.id },
          ],
        },
        { actor }
      )
      expect(result.error?.code).toBe('projects/bulk-issue-update-invalid')
      for (const issue of [first, second]) {
        const row = await prisma.issue.findUniqueOrThrow({
          where: { id: issue.id },
        })
        expect(row.priority).toBe('none')
        expect(row.revision).toBe(0)
      }
    })

    it('adds and removes labels from each locked issue row', async () => {
      const first = await create('Bulk labels first')
      const second = await create('Bulk labels second')
      const now = BigInt(Math.floor(Date.now() / 1000))
      const label = await prisma.label.create({
        data: {
          id: `lbl_bulk_${now}`,
          tenantId,
          name: `Bulk ${now}`,
          createdAt: now,
          updatedAt: now,
        },
      })
      const issueIds = [first.id, second.id]
      const added = await service.bulkUpdate(
        org,
        {
          issueIds,
          operations: [{ type: 'add-label', labelId: label.id }],
        },
        { actor }
      )
      expect(added.error).toBeNull()
      expect(
        added.data?.data.map((issue) => issue.labels.map((item) => item.id))
      ).toEqual([[label.id], [label.id]])
      const removed = await service.bulkUpdate(
        org,
        {
          issueIds,
          operations: [{ type: 'remove-label', labelId: label.id }],
        },
        { actor }
      )
      expect(removed.error).toBeNull()
      expect(removed.data?.data.map((issue) => issue.labels)).toEqual([[], []])
    })

    it('enforces project and status workspace ownership at the database boundary', async () => {
      const other = await tenants.ensure(`${org}_other`, { onboarding: true })
      expect(other.error).toBeNull()
      const otherId = other.data!.id
      try {
        const issue = await create('Database scope guards')
        const state = await prisma.workflowState.findFirstOrThrow({
          where: { tenantId: otherId },
        })
        await expect(
          prisma.issue.update({
            where: { id: issue.id },
            data: { workflowStateId: state.id },
          })
        ).rejects.toThrow()
        await expect(
          prisma.issue.update({
            where: { id: issue.id },
            data: { projectId: other.data!.triageProjectId },
          })
        ).rejects.toThrow()
      } finally {
        await prisma.tenant.delete({ where: { id: otherId } })
      }
    })
    it('marks a duplicate without deleting it and keeps legacy rows undirected', async () => {
      const canonical = await create('Duplicate canonical')
      const duplicate = await create('Duplicate source')

      const result = await links.markDuplicate(
        org,
        duplicate.identifier,
        { canonicalIssueRef: canonical.identifier },
        actor
      )

      expect(result.error).toBeNull()
      expect(result.data?.statusChanged).toBe(true)
      expect(result.data?.relation).toMatchObject({
        sourceIssueId: duplicate.id,
        targetIssueId: canonical.id,
        type: 'duplicates',
        directed: true,
      })
      const relation = await prisma.issueRelation.findFirstOrThrow({
        where: {
          tenantId,
          sourceIssueId: duplicate.id,
          targetIssueId: canonical.id,
          type: 'duplicates',
        },
      })
      expect(relation.directed).toBe(true)
      const duplicateRow = await prisma.issue.findUniqueOrThrow({
        where: { id: duplicate.id },
      })
      expect(duplicateRow.deletedAt).toBeNull()
      expect(duplicateRow.status).toBe('canceled')
      expect(duplicateRow.canceledAt).not.toBeNull()
      expect(
        await prisma.issueEvent.count({
          where: {
            type: 'duplicate-marked',
            issueId: { in: [duplicate.id, canonical.id] },
          },
        })
      ).toBe(2)

      const legacyCanonical = await create('Legacy canonical')
      const legacyDuplicate = await create('Legacy duplicate')
      const legacy = await prisma.issueRelation.create({
        data: {
          id: `isr_legacy_${Date.now()}`,
          tenantId,
          sourceIssueId: legacyCanonical.id,
          targetIssueId: legacyDuplicate.id,
          type: 'duplicates',
          directed: false,
          createdBy: null,
          createdAt: BigInt(Math.floor(Date.now() / 1000)),
        },
      })
      const legacyResult = await links.markDuplicate(
        org,
        legacyDuplicate.identifier,
        { canonicalIssueRef: legacyCanonical.identifier },
        actor
      )
      expect(legacyResult.error?.code).toBe('projects/issue-relation-exists')
      const legacyRow = await prisma.issueRelation.findUniqueOrThrow({
        where: { id: legacy.id },
      })
      expect(legacyRow.directed).toBe(false)
      const legacyIssue = await prisma.issue.findUniqueOrThrow({
        where: { id: legacyDuplicate.id },
      })
      expect(legacyIssue.status).not.toBe('canceled')
    })

    it('reorders sub-issues inside one scope and renumbers when gaps run out', async () => {
      const parent = await create('Reorder parent')
      const created = await service.createSubIssues(
        org,
        parent.identifier,
        { titles: ['Reorder first', 'Reorder second', 'Reorder third'] },
        { actor }
      )
      expect(created.error).toBeNull()
      const children = created.data!
      expect(children.map((child) => child.position)).toEqual([
        1024, 2048, 3072,
      ])

      const moved = await service.reorder(
        org,
        children[2]!.identifier,
        { afterIssueRef: children[0]!.identifier },
        { actor }
      )
      expect(moved.error).toBeNull()
      expect(moved.data?.renumbered).toBe(false)
      const movedRow = await prisma.issue.findUniqueOrThrow({
        where: { id: children[2]!.id },
      })
      expect(movedRow.position).toBeGreaterThan(children[0]!.position)
      expect(movedRow.position).toBeLessThan(children[1]!.position)

      await prisma.issue.update({
        where: { id: children[0]!.id },
        data: { position: 1024 },
      })
      await prisma.issue.update({
        where: { id: children[2]!.id },
        data: { position: 1025 },
      })
      await prisma.issue.update({
        where: { id: children[1]!.id },
        data: { position: 1026 },
      })
      const renumbered = await service.reorder(
        org,
        children[1]!.identifier,
        {
          afterIssueRef: children[0]!.identifier,
          beforeIssueRef: children[2]!.identifier,
        },
        { actor }
      )
      expect(renumbered.error).toBeNull()
      expect(renumbered.data?.renumbered).toBe(true)
      const scoped = await prisma.issue.findMany({
        where: { tenantId, parentIssueId: parent.id, deletedAt: null },
        orderBy: [{ position: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
        select: { identifier: true, position: true },
      })
      expect(scoped.map((row) => row.position)).toEqual([1024, 2048, 3072])
    })

    it('rejects a reorder neighbour from another parent', async () => {
      const parentA = await create('Reorder parent A')
      const parentB = await create('Reorder parent B')
      const childA = await service.createSubIssues(
        org,
        parentA.identifier,
        { titles: ['Scoped child A'] },
        { actor }
      )
      const childB = await service.createSubIssues(
        org,
        parentB.identifier,
        { titles: ['Scoped child B'] },
        { actor }
      )
      expect(childA.error).toBeNull()
      expect(childB.error).toBeNull()

      const result = await service.reorder(
        org,
        childA.data![0]!.identifier,
        { afterIssueRef: childB.data![0]!.identifier },
        { actor }
      )
      expect(result.data).toBeNull()
      expect(result.error?.code).toBe('projects/issue-reorder-invalid')
    })

    it('keeps numbering monotonic across bulk imports and re-keys moved issues while keeping old keys as aliases (PROJ-103)', async () => {
      const now = BigInt(Math.floor(Date.now() / 1000))
      const defaultState = await prisma.workflowState.findFirstOrThrow({
        where: { tenantId, isDefault: true, archivedAt: null },
        select: { id: true, key: true },
      })

      const invProject = await prisma.project.create({
        data: {
          id: 'prj_bulk_import_inv',
          tenantId,
          name: 'Inventory',
          key: 'INV',
          slug: 'inventory-numbering-test',
          nextIssueNumber: 1,
          createdAt: now,
          updatedAt: now,
        },
      })
      const destProject = await prisma.project.create({
        data: {
          id: 'prj_move_dest',
          tenantId,
          name: 'Destination',
          key: 'DST',
          slug: 'destination-numbering-test',
          nextIssueNumber: 1,
          createdAt: now,
          updatedAt: now,
        },
      })

      // Simulate a bulk import of INV-1..INV-209 inserted directly without
      // advancing projects_projects.next_issue_number or projects_issue_sequences.
      await prisma.issue.createMany({
        data: Array.from({ length: 209 }, (_, idx) => {
          const n = idx + 1
          return {
            id: `iss_bulk_inv_${n}`,
            tenantId,
            projectId: invProject.id,
            number: n,
            identifier: `INV-${n}`,
            title: `Imported ${n}`,
            status: defaultState.key,
            workflowStateId: defaultState.id,
            typeKey: 'task',
            priority: 'none',
            position: n * 1024,
            createdAt: now,
            updatedAt: now,
          }
        }),
      })

      // Concurrent creates right after bulk import must never reuse 1..209.
      const createdAfterImport = await Promise.all(
        Array.from({ length: 5 }, (_, idx) =>
          create(`After import ${idx}`, {
            title: `After import ${idx}`,
            projectId: invProject.id,
          })
        )
      )
      expect(
        createdAfterImport.map((issue) => issue.number).sort((a, b) => a - b)
      ).toEqual([210, 211, 212, 213, 214])
      expect(
        createdAfterImport.map((issue) => issue.identifier).sort()
      ).toEqual(['INV-210', 'INV-211', 'INV-212', 'INV-213', 'INV-214'])

      const inv214 = createdAfterImport.find((i) => i.identifier === 'INV-214')!
      // Move INV-214 to DST -> must take DST-1 and keep INV-214 as an alias.
      const moved = await service.moveIssueToProject(
        org,
        inv214.identifier,
        destProject.id,
        { actor }
      )
      expect(moved.error).toBeNull()
      expect(moved.data?.identifier).toBe('DST-1')
      expect(moved.data?.number).toBe(1)
      expect(moved.data?.projectId).toBe(destProject.id)

      // Old key INV-214 continues resolving to the moved issue (now DST-1).
      const byOldKey = await service.retrieve(org, 'INV-214')
      expect(byOldKey.error).toBeNull()
      expect(byOldKey.data?.id).toBe(inv214.id)
      expect(byOldKey.data?.identifier).toBe('DST-1')

      // New key DST-1 also resolves to the moved issue.
      const byNewKey = await service.retrieve(org, 'DST-1')
      expect(byNewKey.error).toBeNull()
      expect(byNewKey.data?.id).toBe(inv214.id)

      // Numbering never reuses INV-214 or DST-1.
      const nextInv = await create('Next INV', {
        title: 'Next INV',
        projectId: invProject.id,
      })
      expect(nextInv.identifier).toBe('INV-215')
      const nextDst = await create('Next DST', {
        title: 'Next DST',
        projectId: destProject.id,
      })
      expect(nextDst.identifier).toBe('DST-2')

      // Moving DST-1 back to INV takes INV-216 (never reusing 214!) and keeps BOTH INV-214 and DST-1 as aliases.
      const movedBack = await service.moveIssueToProject(
        org,
        'DST-1',
        invProject.id,
        { actor }
      )
      expect(movedBack.error).toBeNull()
      expect(movedBack.data?.identifier).toBe('INV-216')
      expect((await service.retrieve(org, 'INV-214')).data?.id).toBe(inv214.id)
      expect((await service.retrieve(org, 'DST-1')).data?.id).toBe(inv214.id)
      expect((await service.retrieve(org, 'INV-216')).data?.id).toBe(inv214.id)
    })
  }
)
