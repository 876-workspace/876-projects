import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { prisma } from '../../db/index.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import * as docsRepo from '../../modules/docs/docs.repository.js'
import * as issuesRepo from '../../modules/issues/issues.repository.js'
import * as tenants from '../../modules/tenants/index.js'
import { mergeCommCloudIntoProj } from '../merge-comm-cloud-into-proj.js'

const ORG = 'org_merge_comm_cloud_test'
const ORG_OTHER = 'org_merge_comm_cloud_other'

describe.runIf(process.env.PROJECTS_KNOWLEDGE_DB_TESTS === '1')(
  'merge-comm-cloud-into-proj script in PostgreSQL',
  () => {
    let tenantId = ''
    let otherTenantId = ''
    let otherCommId = ''
    let otherCommIssueId = ''
    let projId = ''
    let commId = ''
    let cloudId = ''
    let cloudReleaseId = ''
    let commIssue1Id = ''
    let commIssue2Id = ''
    let cloudIssue1Id = ''
    let cloudPageId = ''
    let commCollidingPageId = ''
    let commCollidingTermId = ''
    let commPinId = ''
    let commFollowerId = ''
    let commDocsConfigId = ''
    let projBaselineId = ''
    let commBaselineId = ''
    let commBaselineEntryId = ''
    const now = toDbUnixSeconds(nowUnixSeconds())

    beforeAll(async () => {
      await prisma.tenant.deleteMany({
        where: { organizationId: { in: [ORG, ORG_OTHER] } },
      })
      tenantId = (await tenants.ensure(ORG, { onboarding: true })).data!.id
      otherTenantId = (await tenants.ensure(ORG_OTHER, { onboarding: true }))
        .data!.id
      const backlog = (await prisma.workflowState.findFirst({
        where: { tenantId, category: 'backlog' },
      }))!
      const otherBacklog = (await prisma.workflowState.findFirst({
        where: { tenantId: otherTenantId, category: 'backlog' },
      }))!

      // Second organization with its own PROJ and COMM — must stay completely untouched.
      const otherProjId = generateId('project')
      otherCommId = generateId('project')
      await prisma.project.createMany({
        data: [
          {
            id: otherProjId,
            tenantId: otherTenantId,
            name: 'Other Projects',
            key: 'PROJ',
            slug: 'proj-other',
            nextIssueNumber: 1,
            status: 'active',
            createdAt: now,
            updatedAt: now,
          },
          {
            id: otherCommId,
            tenantId: otherTenantId,
            name: 'Other Community',
            key: 'COMM',
            slug: 'comm-other',
            nextIssueNumber: 2,
            status: 'active',
            createdAt: now,
            updatedAt: now,
          },
        ],
      })
      otherCommIssueId = generateId('issue')
      await prisma.issue.create({
        data: {
          id: otherCommIssueId,
          tenantId: otherTenantId,
          projectId: otherCommId,
          number: 1,
          identifier: 'COMM-1',
          title: 'Other org community issue',
          status: otherBacklog.key,
          workflowStateId: otherBacklog.id,
          createdAt: now,
          updatedAt: now,
        },
      })

      projId = generateId('project')
      commId = generateId('project')
      cloudId = generateId('project')
      await prisma.project.createMany({
        data: [
          {
            id: projId,
            tenantId,
            name: '876 Projects',
            key: 'PROJ',
            slug: 'proj-merge',
            nextIssueNumber: 2,
            status: 'active',
            createdAt: now,
            updatedAt: now,
          },
          {
            id: commId,
            tenantId,
            name: '876 Projects Community',
            key: 'COMM',
            slug: 'comm-merge',
            nextIssueNumber: 3,
            status: 'active',
            createdAt: now,
            updatedAt: now,
          },
          {
            id: cloudId,
            tenantId,
            name: '876 Projects Cloud',
            key: 'CLOUD',
            slug: 'cloud-merge',
            nextIssueNumber: 2,
            status: 'active',
            createdAt: now,
            updatedAt: now,
          },
        ],
      })

      // Existing PROJ-1 issue
      const projIssue1 = generateId('issue')
      await prisma.issue.create({
        data: {
          id: projIssue1,
          tenantId,
          projectId: projId,
          number: 1,
          identifier: 'PROJ-1',
          title: 'Existing PROJ issue',
          status: backlog.key,
          workflowStateId: backlog.id,
          createdAt: now,
          updatedAt: now,
        },
      })

      // Point tenant triage project to COMM to verify triage_project_id updates to PROJ.
      await prisma.tenant.update({
        where: { id: tenantId },
        data: { triageProjectId: commId },
      })

      // Release + ReleaseUnit + SoftwareEntity on CLOUD linked to CLOUD-1
      // (tests composite FK (release_id, tenant_id, project_id)).
      const cloudEntityId = generateId('softwareEntity')
      await prisma.softwareEntity.create({
        data: {
          id: cloudEntityId,
          tenantId,
          projectId: cloudId,
          kind: 'service',
          key: 'cloud-service',
          slug: 'cloud-service',
          name: 'Cloud Service',
          createdAt: now,
          updatedAt: now,
        },
      })
      const cloudReleaseUnitId = generateId('releaseUnit')
      await prisma.releaseUnit.create({
        data: {
          id: cloudReleaseUnitId,
          tenantId,
          projectId: cloudId,
          softwareEntityId: cloudEntityId,
          tagPrefix: `cloud-merge-test`,
          createdAt: now,
          updatedAt: now,
        },
      })
      cloudReleaseId = generateId('release')
      await prisma.release.create({
        data: {
          id: cloudReleaseId,
          tenantId,
          projectId: cloudId,
          releaseUnitId: cloudReleaseUnitId,
          name: 'Cloud v1',
          version: '1.0.0',
          status: 'draft',
          createdAt: now,
          updatedAt: now,
        },
      })

      // Issues on COMM and CLOUD
      commIssue1Id = generateId('issue')
      commIssue2Id = generateId('issue')
      cloudIssue1Id = generateId('issue')
      await prisma.issue.createMany({
        data: [
          {
            id: commIssue1Id,
            tenantId,
            projectId: commId,
            number: 1,
            identifier: 'COMM-1',
            title: 'Community first issue',
            status: backlog.key,
            workflowStateId: backlog.id,
            createdAt: now,
            updatedAt: now,
          },
          {
            id: commIssue2Id,
            tenantId,
            projectId: commId,
            number: 2,
            identifier: 'COMM-2',
            title: 'Community second issue',
            status: backlog.key,
            workflowStateId: backlog.id,
            createdAt: now,
            updatedAt: now,
          },
          {
            id: cloudIssue1Id,
            tenantId,
            projectId: cloudId,
            releaseId: cloudReleaseId,
            number: 1,
            identifier: 'CLOUD-1',
            title: 'Cloud billing wiring',
            status: backlog.key,
            workflowStateId: backlog.id,
            createdAt: now,
            updatedAt: now,
          },
        ],
      })

      // Docs pages: PROJ has 'overview', COMM has colliding 'overview' + 'community-guide',
      // CLOUD has 'cloud-hosted' initially marked customer/user (must become private/internal).
      await prisma.docsPage.create({
        data: {
          id: generateId('docsPage'),
          tenantId,
          projectId: projId,
          key: 'overview',
          title: 'Projects overview',
          mode: 'overview',
          audience: 'developer',
          visibility: 'internal',
          createdAt: now,
          updatedAt: now,
        },
      })
      commCollidingPageId = generateId('docsPage')
      await prisma.docsPage.createMany({
        data: [
          {
            id: commCollidingPageId,
            tenantId,
            projectId: commId,
            key: 'overview',
            title: 'Community overview',
            mode: 'overview',
            audience: 'developer',
            visibility: 'internal',
            createdAt: now,
            updatedAt: now,
          },
          {
            id: generateId('docsPage'),
            tenantId,
            projectId: commId,
            key: 'community-guide',
            title: 'Community guide',
            mode: 'how-to',
            audience: 'user',
            visibility: 'customer',
            createdAt: now,
            updatedAt: now,
          },
        ],
      })

      // Docs baselines: PROJ and COMM both tag 'v1'; COMM's has an entry.
      projBaselineId = `dbl_proj_${now}`
      commBaselineId = `dbl_comm_${now}`
      await prisma.docsBaseline.createMany({
        data: [
          { id: projBaselineId, tenantId, projectId: projId, tag: 'v1', createdAt: now },
          { id: commBaselineId, tenantId, projectId: commId, tag: 'v1', createdAt: now },
        ],
      })
      commBaselineEntryId = `dble_comm_${now}`
      await prisma.docsBaselineEntry.create({
        data: {
          id: commBaselineEntryId,
          tenantId,
          projectId: commId,
          baselineId: commBaselineId,
          pageId: commCollidingPageId,
          revisionId: 'rev_baseline_fixture',
        },
      })

      cloudPageId = generateId('docsPage')
      const cloudRevisionId = generateId('docsRevision')
      await prisma.docsPage.create({
        data: {
          id: cloudPageId,
          tenantId,
          projectId: cloudId,
          key: 'cloud-hosted',
          title: 'Hosted Cloud architecture',
          mode: 'architecture',
          audience: 'user',
          visibility: 'customer',
          createdAt: now,
          updatedAt: now,
        },
      })
      await prisma.docsSection.create({
        data: {
          id: generateId('docsSection'),
          tenantId,
          projectId: cloudId,
          pageId: cloudPageId,
          key: 'intro',
          title: 'Intro',
          order: 1,
          owner: 'human',
          bodyMarkdown: 'Cloud-only details',
          visibility: 'customer',
          createdAt: now,
          updatedAt: now,
        },
      })
      await prisma.docsRevision.create({
        data: {
          id: cloudRevisionId,
          tenantId,
          projectId: cloudId,
          pageId: cloudPageId,
          state: 'published',
          draftedByKind: 'user',
          createdAt: now,
        },
      })
      await prisma.docsPublication.create({
        data: {
          id: generateId('docsPublication'),
          tenantId,
          projectId: cloudId,
          pageId: cloudPageId,
          revisionId: cloudRevisionId,
          visibility: 'customer',
          publishedAt: now,
          createdAt: now,
        },
      })

      // Roster: shared person (viewer on PROJ, lead on CLOUD -> upgraded to lead),
      // plus a unique member on COMM -> moved to PROJ.
      await prisma.projectMember.createMany({
        data: [
          {
            id: generateId('projectMember'),
            tenantId,
            projectId: projId,
            userId: 'usr_shared',
            membershipId: 'mem_shared',
            role: 'viewer',
            createdAt: now,
          },
          {
            id: generateId('projectMember'),
            tenantId,
            projectId: cloudId,
            userId: 'usr_shared',
            membershipId: 'mem_shared',
            role: 'lead',
            createdAt: now,
          },
          {
            id: generateId('projectMember'),
            tenantId,
            projectId: commId,
            userId: 'usr_comm_only',
            membershipId: 'mem_comm_only',
            role: 'editor',
            createdAt: now,
          },
        ],
      })

      // S7: Colliding GlossaryTerm (must be preserved by disambiguating context, not deleted!),
      // polymorphic ResourcePin + Follower on COMM, and colliding DocsProjectConfig (must not be deleted).
      const projTermId = generateId('glossaryTerm')
      commCollidingTermId = generateId('glossaryTerm')
      await prisma.glossaryTerm.createMany({
        data: [
          {
            id: projTermId,
            tenantId,
            projectId: projId,
            context: '',
            term: 'Edition',
            definition: 'PROJ edition definition',
            status: 'agreed',
            createdAt: now,
            updatedAt: now,
          },
          {
            id: commCollidingTermId,
            tenantId,
            projectId: commId,
            context: '',
            term: 'Edition',
            definition: 'COMM edition definition',
            status: 'agreed',
            createdAt: now,
            updatedAt: now,
          },
        ],
      })
      await prisma.glossaryTermRevision.create({
        data: {
          id: generateId('glossaryTermRevision'),
          tenantId,
          termId: commCollidingTermId,
          revision: 1,
          term: 'Edition',
          definition: 'COMM edition definition',
          status: 'agreed',
          createdAt: now,
        },
      })
      commPinId = generateId('resourcePin')
      await prisma.resourcePin.create({
        data: {
          id: commPinId,
          tenantId,
          subjectType: 'project',
          subjectId: commId,
          kind: 'external-link',
          url: 'https://community.876.test',
          title: 'Community portal',
          position: 0,
          createdAt: now,
          updatedAt: now,
        },
      })
      commFollowerId = generateId('follower')
      await prisma.follower.create({
        data: {
          id: commFollowerId,
          tenantId,
          subjectType: 'project',
          subjectId: commId,
          userId: 'usr_comm_follower',
          createdAt: now,
        },
      })
      await prisma.docsProjectConfig.create({
        data: {
          id: generateId('docsProjectConfig'),
          tenantId,
          projectId: projId,
          archetypes: ['api'],
          updatedAt: now,
        },
      })
      commDocsConfigId = generateId('docsProjectConfig')
      await prisma.docsProjectConfig.create({
        data: {
          id: commDocsConfigId,
          tenantId,
          projectId: commId,
          archetypes: ['guide'],
          updatedAt: now,
        },
      })
    })

    afterAll(async () => {
      if (tenantId) {
        await prisma.tenant.delete({ where: { id: tenantId } })
      }
      if (otherTenantId) {
        await prisma.tenant.delete({ where: { id: otherTenantId } })
      }
    })

    it('dry-run reports exact merge counts without modifying the database', async () => {
      const report = await mergeCommCloudIntoProj(prisma, {
        organizationId: ORG,
        apply: false,
      })

      expect(report.mode).toBe('dry-run')
      expect(report.tenants).toHaveLength(1)
      const tenantReport = report.tenants[0]!
      expect(tenantReport.issuesMoved).toHaveLength(3)
      expect(tenantReport.docsPagesMoved).toHaveLength(3)
      expect(tenantReport.cloudPagesMarkedPrivate).toBe(1)
      expect(tenantReport.tableCountsAfter).toEqual({})
      expect(tenantReport.archivedSourceKeys.sort()).toEqual(['CLOUD', 'COMM'])

      // Verify zero mutations occurred during dry-run.
      const comm = await prisma.project.findUnique({ where: { id: commId } })
      const cloud = await prisma.project.findUnique({ where: { id: cloudId } })
      const commIssue = await prisma.issue.findUnique({
        where: { id: commIssue1Id },
      })
      const cloudPage = await prisma.docsPage.findUnique({
        where: { id: cloudPageId },
      })
      expect(comm?.archivedAt).toBeNull()
      expect(cloud?.archivedAt).toBeNull()
      expect(commIssue?.identifier).toBe('COMM-1')
      expect(cloudPage?.visibility).toBe('customer')
    })

    it('apply moves records, preserves old keys as aliases, marks Cloud pages private, archives sources, and is idempotent', async () => {
      const report = await mergeCommCloudIntoProj(prisma, {
        organizationId: ORG,
        apply: true,
      })

      expect(report.mode).toBe('apply')
      const tenantReport = report.tenants[0]!
      expect(tenantReport.issuesMoved.map((m) => m.fromIdentifier)).toEqual([
        'CLOUD-1',
        'COMM-1',
        'COMM-2',
      ])
      expect(tenantReport.issuesMoved.map((m) => m.toIdentifier)).toEqual([
        'PROJ-2',
        'PROJ-3',
        'PROJ-4',
      ])
      expect(tenantReport.nextIssueNumberAfter).toBe(5)
      expect(tenantReport.cloudPagesMarkedPrivate).toBe(1)
      expect(tenantReport.membersMerged).toBe(1)
      expect(tenantReport.membersDeduplicated).toBe(1)
      expect(tenantReport.tableCountsAfter).toEqual({})

      // Old issue keys still resolve to their moved PROJ-* issues.
      const resolvedCloud = await issuesRepo.retrieveByIdentifier(
        tenantId,
        'CLOUD-1'
      )
      const resolvedComm1 = await issuesRepo.retrieveByIdentifier(
        tenantId,
        'COMM-1'
      )
      const resolvedComm2 = await issuesRepo.retrieveByIdentifier(
        tenantId,
        'COMM-2'
      )
      expect(resolvedCloud).toMatchObject({
        id: cloudIssue1Id,
        projectId: projId,
        identifier: 'PROJ-2',
        releaseId: cloudReleaseId,
      })
      const movedRelease = await prisma.release.findUnique({
        where: { id: cloudReleaseId },
      })
      expect(movedRelease?.projectId).toBe(projId)
      const updatedTenant = await prisma.tenant.findUnique({
        where: { id: tenantId },
      })
      expect(updatedTenant?.triageProjectId).toBe(projId)

      // Old docs alias resolves; colliding COMM page does not shadow PROJ overview.
      const resolvedCloudAlias = await docsRepo.resolvePageRef(
        tenantId,
        projId,
        'cloud/cloud-hosted'
      )
      expect(resolvedCloudAlias?.page.id).toBe(cloudPageId)
      const shadowingOverviewAlias = await prisma.docsAlias.findFirst({
        where: { tenantId, projectId: projId, alias: 'overview' },
      })
      expect(shadowingOverviewAlias).toBeNull()
      expect(resolvedComm1).toMatchObject({
        id: commIssue1Id,
        projectId: projId,
        identifier: 'PROJ-3',
      })
      expect(resolvedComm2).toMatchObject({
        id: commIssue2Id,
        projectId: projId,
        identifier: 'PROJ-4',
      })

      // Cloud-only page & its sections/publications are private (internal) in PROJ.
      const cloudPage = await prisma.docsPage.findUnique({
        where: { id: cloudPageId },
        include: { sections: true, publications: true },
      })
      expect(cloudPage).toMatchObject({
        projectId: projId,
        key: 'cloud-hosted',
        visibility: 'internal',
        audience: 'internal',
      })
      expect(cloudPage?.sections[0]?.visibility).toBe('internal')
      expect(cloudPage?.publications[0]?.visibility).toBe('internal')

      // Colliding COMM page moved to comm/overview cleanly.
      const collidingPage = await prisma.docsPage.findUnique({
        where: { id: commCollidingPageId },
      })
      expect(collidingPage).toMatchObject({
        projectId: projId,
        key: 'comm/overview',
      })

      // Roster merged & upgraded.
      const projMembers = await prisma.projectMember.findMany({
        where: { tenantId, projectId: projId },
        orderBy: { userId: 'asc' },
      })
      expect(projMembers.map((m) => ({ userId: m.userId, role: m.role }))).toEqual([
        { userId: 'usr_comm_only', role: 'editor' },
        { userId: 'usr_shared', role: 'lead' },
      ])

      // Source projects are archived.
      const archivedSources = await prisma.project.findMany({
        where: { id: { in: [commId, cloudId] } },
      })
      expect(archivedSources.every((p) => p.archivedAt !== null)).toBe(true)

      // S7: Colliding GlossaryTerm was preserved (context disambiguated), NOT deleted,
      // with its revision history intact; polymorphic ResourcePin & Follower re-pointed to PROJ;
      // colliding DocsProjectConfig kept on archived COMM rather than deleted.
      const preservedTerm = await prisma.glossaryTerm.findUnique({
        where: { id: commCollidingTermId },
        include: { revisions: true },
      })
      expect(preservedTerm).toMatchObject({
        projectId: projId,
        term: 'Edition',
        context: 'comm',
      })
      expect(preservedTerm?.revisions).toHaveLength(1)

      const movedPin = await prisma.resourcePin.findUnique({
        where: { id: commPinId },
      })
      expect(movedPin?.subjectId).toBe(projId)
      const movedFollower = await prisma.follower.findUnique({
        where: { id: commFollowerId },
      })
      expect(movedFollower?.subjectId).toBe(projId)

      const preservedCommConfig = await prisma.docsProjectConfig.findUnique({
        where: { id: commDocsConfigId },
      })
      expect(preservedCommConfig).not.toBeNull()

      // Second organization was not touched.
      const otherComm = await prisma.project.findUnique({
        where: { id: otherCommId },
      })
      const otherIssue = await prisma.issue.findUnique({
        where: { id: otherCommIssueId },
      })
      expect(otherComm?.archivedAt).toBeNull()
      expect(otherIssue).toMatchObject({
        projectId: otherCommId,
        identifier: 'COMM-1',
      })

      // A colliding baseline tag is renamed, never deleted, and keeps its entries.
      const baselines = await prisma.docsBaseline.findMany({
        where: { id: { in: [projBaselineId, commBaselineId] } },
        orderBy: { tag: 'asc' },
        select: { id: true, projectId: true, tag: true },
      })
      expect(baselines).toEqual([
        { id: commBaselineId, projectId: projId, tag: 'comm:v1' },
        { id: projBaselineId, projectId: projId, tag: 'v1' },
      ])
      expect(
        await prisma.docsBaselineEntry.findUnique({
          where: { id: commBaselineEntryId },
          select: { baselineId: true, projectId: true },
        })
      ).toEqual({ baselineId: commBaselineId, projectId: projId })

      // Re-running apply is idempotent and does not touch target updatedAt when nothing moved.
      const targetBeforeSecondRun = await prisma.project.findUnique({
        where: { id: projId },
      })
      await new Promise((r) => setTimeout(r, 1100))
      const secondRun = await mergeCommCloudIntoProj(prisma, {
        organizationId: ORG,
        apply: true,
      })
      expect(secondRun.tenants[0]?.issuesMoved).toEqual([])
      expect(secondRun.tenants[0]?.docsPagesMoved).toEqual([])
      expect(secondRun.tenants[0]?.archivedSourceKeys).toEqual([])
      expect(secondRun.tenants[0]?.tableCountsAfter).toEqual({})
      expect(
        await prisma.docsBaseline.findMany({
          where: { tenantId, projectId: projId },
          orderBy: { tag: 'asc' },
          select: { id: true, tag: true },
        })
      ).toEqual([
        { id: commBaselineId, tag: 'comm:v1' },
        { id: projBaselineId, tag: 'v1' },
      ])
      const targetAfterSecondRun = await prisma.project.findUnique({
        where: { id: projId },
      })
      expect(targetAfterSecondRun?.updatedAt).toBe(
        targetBeforeSecondRun?.updatedAt
      )
    })
  }
)
