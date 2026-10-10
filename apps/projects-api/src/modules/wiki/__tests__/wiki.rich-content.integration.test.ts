import { randomUUID } from 'node:crypto'
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest'
import { prisma, disconnectDb } from '../../../db/index.js'
import { generateId } from '../../../platform/ids.js'
import type { ServiceResult } from '../../../http/result.js'
import * as plans from '../wiki.plans.service.js'
import * as wiki from '../wiki.service.js'
import * as runs from '../../delivery/delivery.service.js'
import * as executions from '../../delivery/delivery.execution-service.js'
import * as sessions from '../../harness-sessions/index.js'

function data<T>(result: ServiceResult<T>): T {
  if (result.error) throw new Error(JSON.stringify(result.error))
  return result.data
}

const RICH_DOC = {
  schema: '876.richdoc',
  version: 1,
  blocks: [
    {
      id: 'blk_rich1',
      type: 'heading',
      data: {
        level: 1,
        content: [{ type: 'text', text: 'Rich plan' }],
      },
    },
    {
      id: 'blk_rich2',
      type: 'paragraph',
      data: {
        content: [
          { type: 'text', text: 'Hello ' },
          { type: 'text', text: 'rich', marks: [{ type: 'bold' }] },
        ],
      },
    },
  ],
}

describe.runIf(process.env.PROJECTS_WIKI_DB_TESTS === '1')(
  'wiki rich revision persistence',
  () => {
    let tenantId: string
    let organizationId: string
    let projectId: string
    let issueId: string
    const stamp = 1787767200n

    beforeEach(async () => {
      const suffix = randomUUID()
      tenantId = generateId('tenant')
      organizationId = `rich-org-${suffix}`
      projectId = generateId('project')
      issueId = generateId('issue')
      await prisma.tenant.create({
        data: {
          id: tenantId,
          organizationId,
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      await prisma.project.create({
        data: {
          id: projectId,
          tenantId,
          key: 'RICH',
          slug: suffix,
          name: 'Rich',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      await prisma.issue.create({
        data: {
          id: issueId,
          tenantId,
          projectId,
          number: 1,
          identifier: 'RICH-1',
          title: 'Rich issue',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
    })

    afterEach(async () => {
      await prisma.harnessSession.deleteMany({ where: { tenantId } })
      await prisma.tenant.delete({ where: { id: tenantId } })
    })
    afterAll(disconnectDb)

    it('stores rich plans with a generated Markdown projection and a pointer', async () => {
      const created = data(
        await plans.create(organizationId, projectId, {
          title: 'Rich plan',
          kind: 'exploration',
          contentFormat: 'richdoc',
          content: RICH_DOC,
          authorUserId: 'usr_human',
        })
      )
      expect(created.page.contentFormat).toBe('richdoc')
      expect(created.page.content).toMatchObject({
        schema: '876.richdoc',
        version: 1,
      })
      expect(created.page.contentSchemaVersion).toBe(1)
      expect(created.page.body).toContain('Rich plan')
      expect(created.page.body).toContain('Hello')
      expect(created.page.currentRevisionId).toBeTruthy()
      expect(created.page.revisionCount).toBe(1)

      const raw = await prisma.wikiRevision.findMany({
        where: { pageId: created.id },
      })
      expect(raw).toHaveLength(1)
      expect(raw[0]?.contentFormat).toBe('richdoc')
      expect(raw[0]?.contentSchemaVersion).toBe(1)
      expect(raw[0]?.authorUserId).toBe('usr_human')
      expect(raw[0]?.authorExecutionId).toBeNull()
      const page = await prisma.wikiPage.findUniqueOrThrow({
        where: { id: created.id },
      })
      expect(page.currentRevisionId).toBe(raw[0]?.id)
    })

    it('exports exact revisions as markdown and static html', async () => {
      const created = data(
        await plans.create(organizationId, projectId, {
          title: 'Export plan',
          kind: 'exploration',
          contentFormat: 'richdoc',
          content: RICH_DOC,
          authorUserId: 'usr_human',
        })
      )
      const firstRevisionId = created.page.currentRevisionId ?? ''
      const updated = data(
        await plans.update(organizationId, projectId, created.id, {
          title: 'Export plan v2',
          body: 'Second body',
          expectedRevisionId: firstRevisionId,
          authorUserId: 'usr_human',
        })
      )
      const current = data(
        await plans.exportPlan(organizationId, projectId, created.id, {
          format: 'markdown',
        })
      )
      expect(current.revisionId).toBe(updated.page.currentRevisionId)
      expect(current.body).toBe('Second body')

      const historical = data(
        await plans.exportPlan(organizationId, projectId, created.id, {
          format: 'markdown',
          revisionId: firstRevisionId,
        })
      )
      expect(historical.revisionId).toBe(firstRevisionId)
      expect(historical.title).toBe('Export plan')
      expect(historical.sourceFormat).toBe('richdoc')
      expect(historical.body).toContain('Hello')

      const html = data(
        await plans.exportPlan(organizationId, projectId, created.id, {
          format: 'static-html',
          revisionId: firstRevisionId,
        })
      )
      expect(html.revisionId).toBe(firstRevisionId)
      expect(html.contentType).toBe('text/html; charset=utf-8')
      expect(html.body).toContain('<!doctype html>')
      expect(html.body).toContain('href="#rd-')
      expect(html.body).not.toContain('<script')
      expect(html.selfContained).toBe(true)
    })

    it('leaves legacy Markdown snapshots byte-identical with null JSON', async () => {
      const created = data(
        await plans.create(organizationId, projectId, {
          title: 'Legacy plan',
          body: 'Legacy **bytes**',
          authorUserId: 'usr_human',
        })
      )
      const raw = await prisma.wikiRevision.findMany({
        where: { pageId: created.id },
      })
      expect(raw).toHaveLength(1)
      expect(raw[0]?.body).toBe('Legacy **bytes**')
      expect(raw[0]?.contentFormat).toBe('markdown')
      expect(raw[0]?.contentJson).toBeNull()
      expect(raw[0]?.contentSchemaVersion).toBeNull()

      const updated = data(
        await plans.update(organizationId, projectId, created.id, {
          body: 'Legacy **bytes** v2',
          expectedRevisionId: created.page.currentRevisionId ?? '',
        })
      )
      expect(updated.page.body).toBe('Legacy **bytes** v2')
      const history = data(
        await plans.history(organizationId, projectId, created.id, {
          limit: 10,
        })
      )
      expect(history.items).toHaveLength(2)
      const original = data(
        await wiki.retrievePlanSnapshot(
          organizationId,
          projectId,
          created.id,
          history.items[1]?.id ?? ''
        )
      )
      expect(original.revision).toMatchObject({
        body: 'Legacy **bytes**',
        contentFormat: 'markdown',
        content: null,
        contentSchemaVersion: null,
      })
    })

    it('inherits rich snapshots on title-only and metadata-only writes', async () => {
      const created = data(
        await plans.create(organizationId, projectId, {
          title: 'Rich plan',
          contentFormat: 'richdoc',
          content: RICH_DOC,
        })
      )
      const renamed = data(
        await plans.update(organizationId, projectId, created.id, {
          title: 'Renamed rich plan',
          expectedRevisionId: created.page.currentRevisionId ?? '',
        })
      )
      expect(renamed.page.contentFormat).toBe('richdoc')
      expect(renamed.page.content).toMatchObject({ version: 1 })
      const activated = data(
        await plans.update(organizationId, projectId, created.id, {
          status: 'active',
          expectedRevisionId: renamed.page.currentRevisionId ?? '',
        })
      )
      expect(activated.page.contentFormat).toBe('richdoc')
      expect(activated.page.content).toMatchObject({ version: 1 })
      expect(activated.currentRevision).toBe(3)
    })

    it('lets exactly one of two concurrent writers win and rolls back the loser', async () => {
      const created = data(
        await plans.create(organizationId, projectId, {
          title: 'Race plan',
          body: 'v1',
        })
      )
      const token = created.page.currentRevisionId ?? ''
      const [first, second] = await Promise.all([
        plans.update(organizationId, projectId, created.id, {
          body: 'writer one',
          expectedRevisionId: token,
        }),
        plans.update(organizationId, projectId, created.id, {
          body: 'writer two',
          expectedRevisionId: token,
        }),
      ])
      const winners = [first, second].filter((result) => !result.error)
      const losers = [first, second].filter((result) => result.error)
      expect(winners).toHaveLength(1)
      expect(losers).toHaveLength(1)
      expect(losers[0]?.error?.code).toBe('projects/wiki-revision-conflict')
      expect(losers[0]?.error?.details?.currentRevisionId).toBeTruthy()

      const count = await prisma.wikiRevision.count({
        where: { pageId: created.id },
      })
      expect(count).toBe(2)
      const latest = data(
        await plans.retrieve(organizationId, projectId, created.id)
      )
      expect(['writer one', 'writer two']).toContain(latest.page.body)
    })

    it('accepts a deliberate retry with the fresh token after a conflict', async () => {
      const created = data(
        await plans.create(organizationId, projectId, {
          title: 'Merge plan',
          body: 'v1',
        })
      )
      const staleToken = created.page.currentRevisionId ?? ''
      const winner = data(
        await plans.update(organizationId, projectId, created.id, {
          body: 'tab one wins',
          expectedRevisionId: staleToken,
        })
      )
      const stale = await plans.update(organizationId, projectId, created.id, {
        body: 'tab two retries',
        expectedRevisionId: staleToken,
      })
      expect(stale.data).toBeNull()
      expect(stale.error?.code).toBe('projects/wiki-revision-conflict')
      expect(stale.error?.details).toEqual({
        expectedRevisionId: staleToken,
        currentRevisionId: winner.page.currentRevisionId,
      })
      // Deliberate merge: the loser re-reads and retries their own
      // content against the current token; no silent overwrite happened.
      const fresh = data(
        await plans.retrieve(organizationId, projectId, created.id)
      )
      expect(fresh.page.body).toBe('tab one wins')
      const merged = data(
        await plans.update(organizationId, projectId, created.id, {
          body: 'tab two retries',
          expectedRevisionId: fresh.page.currentRevisionId ?? '',
        })
      )
      expect(merged.page.body).toBe('tab two retries')
      expect(
        await prisma.wikiRevision.count({ where: { pageId: created.id } })
      ).toBe(3)
    })

    it('rejects updates with a missing token before touching the database', async () => {
      const created = data(
        await plans.create(organizationId, projectId, {
          title: 'Guarded plan',
          body: 'v1',
        })
      )
      const result = await plans.update(organizationId, projectId, created.id, {
        body: 'unguarded',
      })
      expect(result.data).toBeNull()
      expect(result.error?.code).toBe('projects/wiki-revision-conflict')
      expect(result.error?.details).toEqual({
        expectedRevisionId: null,
        currentRevisionId: created.page.currentRevisionId,
      })
      expect(
        await prisma.wikiRevision.count({ where: { pageId: created.id } })
      ).toBe(1)
    })

    it('restores historical content verbatim and keeps every snapshot immutable', async () => {
      const created = data(
        await plans.create(organizationId, projectId, {
          title: 'Restore plan',
          contentFormat: 'richdoc',
          content: RICH_DOC,
        })
      )
      const firstId = created.page.currentRevisionId ?? ''
      const edited = data(
        await plans.update(organizationId, projectId, created.id, {
          body: 'plain overwrite',
          expectedRevisionId: firstId,
        })
      )
      expect(edited.page.contentFormat).toBe('markdown')

      const restored = data(
        await wiki.restoreRevision(
          organizationId,
          projectId,
          created.id,
          firstId,
          'usr_human',
          undefined,
          edited.page.currentRevisionId ?? ''
        )
      )
      expect(restored.contentFormat).toBe('richdoc')
      expect(restored.content).toMatchObject({ version: 1 })
      expect(restored.body).toContain('Hello')

      const rows = await prisma.wikiRevision.findMany({
        where: { pageId: created.id },
        orderBy: { planRevisionNumber: 'asc' },
      })
      expect(rows.map((row) => row.body)).toEqual([
        expect.stringContaining('Hello'),
        'plain overwrite',
        expect.stringContaining('Hello'),
      ])
      expect(rows[0]?.contentFormat).toBe('richdoc')
      expect(rows[1]?.contentFormat).toBe('markdown')
      expect(rows[2]?.contentFormat).toBe('richdoc')
      expect(new Set(rows.map((row) => row.id)).size).toBe(3)
    })

    it('resolves exact historical revisions and pins after later edits', async () => {
      const created = data(
        await plans.create(organizationId, projectId, {
          title: 'Pin plan',
          body: 'revision one',
        })
      )
      const second = data(
        await plans.update(organizationId, projectId, created.id, {
          body: 'revision two',
          expectedRevisionId: created.page.currentRevisionId ?? '',
        })
      )
      data(
        await plans.update(organizationId, projectId, created.id, {
          body: 'revision three',
          expectedRevisionId: second.page.currentRevisionId ?? '',
        })
      )
      const history = data(
        await plans.history(organizationId, projectId, created.id, {
          limit: 10,
        })
      )
      expect(history.items).toHaveLength(3)
      const bodies = ['revision three', 'revision two', 'revision one']
      for (const [index, body] of bodies.entries()) {
        const snapshot = data(
          await wiki.retrievePlanSnapshot(
            organizationId,
            projectId,
            created.id,
            history.items[index]?.id ?? ''
          )
        )
        expect(snapshot.revision.body).toBe(body)
      }
    })

    it('keeps the pointer authoritative across same-second revisions', async () => {
      const created = data(
        await wiki.createPage(organizationId, projectId, {
          title: 'Rapid page',
          body: 'one',
        })
      )
      let token = created.currentRevisionId ?? ''
      for (const body of ['two', 'three', 'four']) {
        const next = data(
          await wiki.updatePage(organizationId, projectId, created.id, {
            body,
            expectedRevisionId: token,
          })
        )
        // Read-your-write holds even when Unix-second timestamps collide.
        expect(next.body).toBe(body)
        token = next.currentRevisionId ?? ''
      }
      const history = data(
        await wiki.listRevisions(organizationId, projectId, created.id, {
          limit: 10,
        })
      )
      expect(history.items.map((entry) => entry.body).sort()).toEqual([
        'four',
        'one',
        'three',
        'two',
      ])
      const page = await prisma.wikiPage.findUniqueOrThrow({
        where: { id: created.id },
      })
      const pointed = history.items.find(
        (entry) => entry.id === page.currentRevisionId
      )
      expect(pointed?.body).toBe('four')
      const reread = data(
        await wiki.retrievePage(organizationId, projectId, created.id)
      )
      expect(reread.body).toBe('four')
      expect(reread.currentRevisionId).toBe(page.currentRevisionId)
    })

    it('writes canonical rich plans with human and agent authors', async () => {
      const run = data(
        await runs.createRun(organizationId, issueId, { title: 'Plan run' })
      )
      const session = data(
        await sessions.createOrResumeSession(organizationId, {
          harnessKey: 'codex-cli',
          projectId,
        })
      ).session
      const execution = data(
        await executions.createExecution(organizationId, run.run.id, {
          role: 'implementer',
          harnessSessionId: session.id,
        })
      )
      const first = data(
        await wiki.writeImplementationPlan(
          organizationId,
          projectId,
          issueId,
          `plan-${issueId}`,
          {
            title: 'Canonical rich plan',
            bodyMarkdown: 'human draft',
            createdByUserId: 'usr_human',
          }
        )
      )
      expect(first.bodyMarkdown).toBe('human draft')
      expect(first.createdByUserId).toBe('usr_human')

      const page = await prisma.wikiPage.findUniqueOrThrow({
        where: { id: first.id },
      })
      const agent = data(
        await wiki.writeImplementationPlan(
          organizationId,
          projectId,
          issueId,
          `plan-${issueId}`,
          {
            contentFormat: 'richdoc',
            content: RICH_DOC,
            createdByExecutionId: execution.id,
            expectedRevisionId: page.currentRevisionId ?? '',
          }
        )
      )
      expect(agent.bodyMarkdown).toContain('Hello')
      expect(agent.createdByExecutionId).toBe(execution.id)
      expect(agent.createdByUserId).toBeNull()

      const stale = await wiki.writeImplementationPlan(
        organizationId,
        projectId,
        issueId,
        `plan-${issueId}`,
        {
          bodyMarkdown: 'stale agent write',
          createdByExecutionId: execution.id,
          expectedRevisionId: page.currentRevisionId ?? '',
        }
      )
      expect(stale.data).toBeNull()
      expect(stale.error?.code).toBe('projects/wiki-revision-conflict')
    })

    it('keeps tenant and project writes isolated', async () => {
      const created = data(
        await plans.create(organizationId, projectId, {
          title: 'Private plan',
          body: 'secret',
        })
      )
      const foreign = await plans.retrieve(
        `rich-org-${randomUUID()}`,
        projectId,
        created.id
      )
      expect(foreign.data).toBeNull()
      expect(foreign.error?.code).toBe('projects/tenant-not-found')

      const suffix = randomUUID()
      const foreignTenant = generateId('tenant')
      const foreignOrg = `rich-org-${suffix}`
      await prisma.tenant.create({
        data: {
          id: foreignTenant,
          organizationId: foreignOrg,
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      const foreignProject = generateId('project')
      await prisma.project.create({
        data: {
          id: foreignProject,
          tenantId: foreignTenant,
          key: 'RICH',
          slug: suffix,
          name: 'Foreign',
          createdAt: stamp,
          updatedAt: stamp,
        },
      })
      const crossRead = await plans.retrieve(
        foreignOrg,
        foreignProject,
        created.id
      )
      expect(crossRead.data).toBeNull()
      const crossWrite = await plans.update(
        foreignOrg,
        foreignProject,
        created.id,
        {
          body: 'cross-tenant overwrite',
          expectedRevisionId: created.page.currentRevisionId ?? '',
        }
      )
      expect(crossWrite.data).toBeNull()
      expect(
        await prisma.wikiRevision.count({ where: { pageId: created.id } })
      ).toBe(1)
      await prisma.project.deleteMany({ where: { tenantId: foreignTenant } })
      await prisma.tenant.delete({ where: { id: foreignTenant } })
    })

    it('reports the stored format on retrieve and bounded list results', async () => {
      const rich = data(
        await plans.create(organizationId, projectId, {
          title: 'Rich plan',
          contentFormat: 'richdoc',
          content: RICH_DOC,
        })
      )
      const legacy = data(
        await plans.create(organizationId, projectId, {
          title: 'Legacy plan',
          body: 'Legacy bytes',
        })
      )
      expect(rich.format).toBe('richdoc')
      expect(legacy.format).toBe('markdown')

      const listed = data(
        await plans.list(organizationId, projectId, { limit: 10 })
      )
      const formats = new Map(
        listed.items.map((item) => [item.id, item.format])
      )
      expect(formats.get(rich.id)).toBe('richdoc')
      expect(formats.get(legacy.id)).toBe('markdown')
      for (const item of listed.items) {
        expect(item).not.toHaveProperty('body')
        expect(item).not.toHaveProperty('content')
      }
    })

    it('keeps history entries metadata-only with revision pointers', async () => {
      const created = data(
        await plans.create(organizationId, projectId, {
          title: 'Rich plan',
          contentFormat: 'richdoc',
          content: RICH_DOC,
        })
      )
      const updated = data(
        await plans.update(organizationId, projectId, created.id, {
          body: 'Markdown successor',
          expectedRevisionId: created.page.currentRevisionId ?? '',
        })
      )
      expect(updated.format).toBe('markdown')

      const history = data(
        await plans.history(organizationId, projectId, created.id, {
          limit: 10,
        })
      )
      expect(history.items).toHaveLength(2)
      for (const entry of history.items) {
        expect(entry.id).toMatch(/^wrv_/)
        expect(entry).not.toHaveProperty('body')
        expect(entry).not.toHaveProperty('content')
      }
      const snapshot = data(
        await wiki.retrievePlanSnapshot(
          organizationId,
          projectId,
          created.id,
          history.items[1]?.id ?? ''
        )
      )
      expect(snapshot.revision.contentFormat).toBe('richdoc')
    })
  }
)
