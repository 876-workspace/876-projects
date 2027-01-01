import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

const prefs = vi.hoisted(() => ({ values: {} as Record<string, unknown> }))

vi.mock('../../preferences/index.js', () => ({
  agentPreferences: vi.fn(),
  resolveForProject: async (
    _org: string,
    _project: string,
    keys: string[]
  ) => ({
    data: keys.map((key) => ({
      key,
      value: prefs.values[key] ?? null,
      source: 'organization',
      sourceScopeId: null,
      lockedBy: null,
      revision: null,
      enforced: true,
    })),
    error: null,
  }),
}))

import { disconnectDb, prisma } from '../../../db/index.js'
import { generateId } from '../../../platform/ids.js'
import * as tenants from '../../tenants/index.js'
import * as changes from '../change-entries.service.js'
import * as deployments from '../deployments.service.js'
import { compare } from '../release-compare.js'
import { createCoordinatedGoal, impact } from '../release-impact.js'
import { shippedReport, shippedStateForIssues } from '../release-shipped.js'
import * as units from '../release-units.service.js'
import * as releases from '../releases.service.js'

const ACTOR = { type: 'user' as const, id: 'usr_intel' }
const ORG = 'org_release_intel'
const now = BigInt(Math.floor(Date.now() / 1000))

let tenantId = ''
let coreProject = ''
let appProject = ''

async function ok<T>(
  result: Promise<{ data: T | null; error: { code: string } | null }>
): Promise<T> {
  const { data, error } = await result
  expect(error).toBeNull()
  return data as T
}

async function addProject(name: string, key: string) {
  const id = generateId('project')
  await prisma.project.create({
    data: {
      id,
      tenantId,
      name,
      key,
      slug: name.toLowerCase().replace(/\s+/g, '-'),
      createdAt: now,
      updatedAt: now,
    },
  })
  return id
}

async function addUnit(
  projectId: string,
  tagPrefix: string,
  packageName?: string
) {
  return ok(
    units.create(
      ORG,
      projectId,
      { tagPrefix, name: tagPrefix, ...(packageName ? { packageName } : {}) },
      ACTOR
    )
  )
}

async function relate(consumer: { id: string }, producer: { id: string }) {
  const [from, to] = await Promise.all([
    prisma.releaseUnit.findUniqueOrThrow({ where: { id: consumer.id } }),
    prisma.releaseUnit.findUniqueOrThrow({ where: { id: producer.id } }),
  ])
  await prisma.softwareEntityRelation.create({
    data: {
      id: generateId('softwareEntityRelation'),
      tenantId,
      fromEntityId: from.softwareEntityId,
      toEntityId: to.softwareEntityId,
      type: 'uses',
      createdAt: now,
    },
  })
}

async function entry(
  unit: string,
  summary: string,
  extra: Partial<{ breaking: boolean; issueId: string; migration: string }> = {},
  projectId: string = coreProject
) {
  return ok(
    changes.create(
      ORG,
      projectId,
      {
        unit,
        summary,
        category: 'added',
        bump: 'patch',
        userVisible: true,
        breaking: false,
        source: 'manual',
        ...extra,
      },
      ACTOR
    )
  )
}

async function cut(
  projectId: string,
  unit: string,
  extra: Record<string, unknown> = {}
) {
  const draft = await ok(releases.prepare(ORG, projectId, { unit }, ACTOR))
  const candidate = await ok(
    releases.update(
      ORG,
      projectId,
      draft.id,
      { expectedRevision: draft.revision, status: 'candidate' },
      ACTOR
    )
  )
  return {
    candidate,
    publish: (more: Record<string, unknown> = {}) =>
      releases.update(
        ORG,
        projectId,
        candidate.id,
        {
          expectedRevision: candidate.revision,
          status: 'released',
          commitSha: 'abcdef12345',
          tag: candidate.name,
          ...extra,
          ...more,
        } as never,
        ACTOR
      ),
  }
}

let clock = Number(now) - 100_000

function deploy(
  projectId: string,
  releaseId: string,
  environment: 'staging' | 'production',
  more: Record<string, unknown> = {}
) {
  return deployments.record(
    ORG,
    projectId,
    {
      releaseId,
      environment,
      edition: 'none',
      provider: 'netlify',
      status: 'succeeded',
      startedAt: (clock += 10),
      ...more,
    } as never,
    ACTOR,
    true
  )
}

describe.skipIf(!process.env.PROJECTS_RELEASES_DB_TESTS)(
  'release intelligence against a database',
  () => {
    beforeAll(async () => {
      const tenant = await tenants.ensure(ORG, { onboarding: true })
      tenantId = (tenant.data as { id: string }).id
      coreProject = await addProject('Core Intel', 'CINT')
      appProject = await addProject('App Intel', 'AINT')
    })

    afterAll(async () => {
      await prisma.tenant.deleteMany({ where: { organizationId: ORG } })
      await disconnectDb()
    })

    it('readiness lists the checks and blocks released only for the keys the organization chose', async () => {
      const unit = await addUnit(coreProject, 'ready-unit')
      await entry(unit.id, 'First change')
      const first = await cut(coreProject, unit.id)
      // One unreleased entry stays behind after the release was prepared.
      await entry(unit.id, 'Second change')

      const detail = await ok(
        releases.retrieve(ORG, coreProject, first.candidate.id)
      )
      expect(detail.readiness.items.map((item) => item.check)).toEqual([
        'changes',
        'issues',
        'verification',
        'findings',
        'docs',
        'standards',
        'notes',
        'migrations',
        'freeze',
      ])
      const changesItem = detail.readiness.items.find(
        (item) => item.check === 'changes'
      )
      expect(changesItem).toMatchObject({
        label: 'Unreleased changes',
        state: 'advisory',
      })
      expect(detail.readiness.state).toBe('advisories')

      prefs.values['releases.readinessChecks'] = ['changes']
      const refused = await first.publish()
      expect(refused.error?.code).toBe('projects/release-not-ready')
      expect(refused.error?.message).toContain(
        '1 readiness checks block this release: Unreleased changes.'
      )

      prefs.values['releases.readinessChecks'] = []
      const released = await first.publish()
      expect(released.error).toBeNull()
      const status = await ok(units.status(ORG, coreProject, unit.id))
      expect(status.readiness).toBeNull()
    })

    it('walks consumers across Projects, survives a cycle and opens the coordinated Goal', async () => {
      const core = await addUnit(coreProject, 'impact-core', '@intel/core')
      const mid = await addUnit(appProject, 'impact-mid', '@intel/mid')
      const app = await addUnit(coreProject, 'impact-app', '@intel/app')
      await relate(mid, core)
      await relate(app, mid)
      await relate(core, app) // cycle back to the producer

      const result = await ok(impact(ORG, coreProject, core.id))
      expect(result.consumers.map((c) => [c.unit, c.depth])).toEqual([
        ['impact-mid', 1],
        ['impact-app', 2],
      ])
      expect(result.consumers[0]).toMatchObject({
        projectName: 'App Intel',
        productionVersion: null,
        source: null,
      })

      const goal = await ok(
        createCoordinatedGoal(ORG, coreProject, core.id, ACTOR)
      )
      expect(goal.issues.map((issue) => [issue.unit, issue.step, issue.of])).toEqual([
        ['impact-core', 1, 3],
        ['impact-mid', 2, 3],
        ['impact-app', 3, 3],
      ])
      const created = await prisma.issue.findMany({
        where: { id: { in: goal.issues.map((issue) => issue.issueId) } },
      })
      expect(created.map((issue) => issue.description).sort()).toEqual([
        'Step 1 of 3',
        'Step 2 of 3',
        'Step 3 of 3',
      ])
      expect(
        created.find((issue) => issue.description === 'Step 2 of 3')?.projectId
      ).toBe(appProject)
    })

    it('compares versions and environments with migrations and bill-of-materials differences', async () => {
      const unit = await addUnit(coreProject, 'compare-unit')
      await entry(unit.id, 'Original')
      const one = await cut(coreProject, unit.id)
      await ok(
        one.publish({
          billOfMaterials: [
            { package: '@x/a', version: '0.1.0', source: 'registry' },
            { package: '@x/gone', version: '0.1.0', source: 'registry' },
          ],
        })
      )
      await entry(unit.id, 'Breaking rewrite', { breaking: true })
      const two = await cut(coreProject, unit.id)
      const twoReleased = await ok(
        two.publish({
          billOfMaterials: [
            { package: '@x/a', version: '0.2.0', source: 'workspace' },
            { package: '@x/new', version: '0.1.0', source: 'registry' },
          ],
          artifact: {
            kind: 'commit',
            location: 'git',
            sha256: 'a'.repeat(64),
            builtAt: 1,
            builder: { machine: 'm', actor: 'a' },
            migrations: ['0002_add_table.sql'],
          },
        })
      )
      await ok(deploy(coreProject, one.candidate.id, 'production'))

      const diff = await ok(
        compare(ORG, coreProject, unit.id, 'production', twoReleased.version)
      )
      expect(diff.entries.map((e) => e.summary)).toEqual(['Breaking rewrite'])
      expect(diff.breaking).toHaveLength(1)
      expect(diff.migrations).toEqual(['0002_add_table.sql'])
      expect(diff.billOfMaterials).toEqual([
        { package: '@x/a', change: 'version-changed', from: '0.1.0', to: '0.2.0' },
        { package: '@x/gone', change: 'removed', from: '0.1.0', to: null },
        { package: '@x/new', change: 'added', from: null, to: '0.1.0' },
      ])
    })

    it('opens one adoption Issue, updates it on a second release and completes it on adoption', async () => {
      prefs.values['releases.adoptionIssues'] = 'open'
      const producer = await addUnit(coreProject, 'adopt-lib', '@intel/adopt-lib')
      const consumer = await addUnit(appProject, 'adopt-app', '@intel/adopt-app')
      await relate(consumer, producer)

      await entry(producer.id, 'Lib one')
      const v1 = await cut(coreProject, producer.id)
      const first = await ok(v1.publish())
      const key = `adopt:${consumer.id}:${producer.id}`
      const links = () =>
        prisma.workItemDevelopmentLink.findMany({
          where: { tenantId, kind: 'adoption', externalId: key },
          include: { workItem: true },
        })
      let found = await links()
      expect(found).toHaveLength(1)
      expect(found[0]?.workItem.title).toBe(`Adopt @intel/adopt-lib ${first.version}`)
      expect(found[0]?.workItem.projectId).toBe(appProject)

      await entry(producer.id, 'Lib two')
      const v2 = await cut(coreProject, producer.id)
      const second = await ok(v2.publish())
      found = await links()
      expect(found).toHaveLength(1)
      expect(found[0]?.workItem.title).toBe(`Adopt @intel/adopt-lib ${second.version}`)
      expect(found[0]?.workItem.description).toContain(`${second.version}: Lib two`)
      expect(found[0]?.metadata).toEqual({ targetVersion: second.version })

      await entry(consumer.id, 'App adopts the lib', {}, appProject)
      const app = await cut(appProject, consumer.id)
      await ok(
        app.publish({
          billOfMaterials: [
            {
              package: '@intel/adopt-lib',
              version: second.version,
              source: 'registry',
            },
          ],
        })
      )
      const done = await prisma.issue.findUniqueOrThrow({
        where: { id: found[0]!.workItemId },
      })
      expect(done.completedAt).not.toBeNull()
      const comment = await prisma.comment.findFirst({
        where: { issueId: done.id },
      })
      expect(comment?.body).toBe('Adopted in adopt-app 0.1.0.')
      prefs.values['releases.adoptionIssues'] = 'off'
    })

    it('reports waiting, staging and shipped for an Issue and moves done Issues on production', async () => {
      const unit = await addUnit(coreProject, 'shipped-unit')
      const waiting = generateId('issue')
      const issueId = generateId('issue')
      await entry(unit.id, 'Waiting change', { issueId: waiting })
      expect(
        (await shippedStateForIssues(tenantId, [waiting, 'iss_unknown'])).get(waiting)
      ).toEqual({ state: 'waiting' })

      await entry(unit.id, 'Shipped change', { issueId })
      const cutRelease = await cut(coreProject, unit.id)
      expect(
        (await shippedStateForIssues(tenantId, [issueId])).get(issueId)
      ).toEqual({ state: 'waiting' })

      await ok(deploy(coreProject, cutRelease.candidate.id, 'staging'))
      expect(
        (await shippedStateForIssues(tenantId, [issueId])).get(issueId)
      ).toEqual({ state: 'staging' })

      const released = await ok(cutRelease.publish())
      await ok(deploy(coreProject, released.id, 'production'))
      expect(
        (await shippedStateForIssues(tenantId, [issueId])).get(issueId)
      ).toMatchObject({
        state: 'shipped',
        unit: 'shipped-unit',
        version: released.version,
      })
    })

    it('warns on a warn freeze, refuses a block freeze and accepts an override with a reason', async () => {
      const unit = await addUnit(coreProject, 'freeze-unit')
      await entry(unit.id, 'Freeze change')
      const cutRelease = await cut(coreProject, unit.id)
      const released = await ok(cutRelease.publish())

      prefs.values['releases.deployFreeze'] = {
        mode: 'warn',
        until: Number(now) + 3600,
        reason: 'Quarter end',
      }
      const warned = await ok(deploy(coreProject, released.id, 'production'))
      expect(warned.warning).toContain('Quarter end')

      prefs.values['releases.deployFreeze'] = {
        mode: 'block',
        until: Number(now) + 3600,
        reason: 'Quarter end',
      }
      const refused = await deploy(coreProject, released.id, 'production')
      expect(refused.error?.code).toBe('projects/deploy-freeze')
      expect(refused.error?.message).toContain('Quarter end')
      const noPromote = await deployments.record(
        ORG,
        coreProject,
        {
          releaseId: released.id,
          environment: 'production',
          edition: 'none',
          provider: 'netlify',
          status: 'succeeded',
          overrideReason: 'Hotfix',
        } as never,
        ACTOR,
        false
      )
      expect(noPromote.error?.code).toBe('projects/deploy-freeze')

      const overridden = await ok(
        deploy(coreProject, released.id, 'production', {
          overrideReason: 'Hotfix for payments',
        })
      )
      expect(overridden.status).toBe('succeeded')
      const audit = await prisma.activityEvent.findFirst({
        where: { tenantId, eventType: 'release.deploy_freeze_overridden' },
      })
      expect(audit?.metadata).toMatchObject({ to: 'Hotfix for payments' })

      prefs.values['releases.deployFreeze'] = {
        mode: 'block',
        until: Number(now) - 10,
      }
      await ok(deploy(coreProject, released.id, 'production'))
      delete prefs.values['releases.deployFreeze']
    })

    it('records the approving Decision and lists the Release in the Decision impact', async () => {
      const unit = await addUnit(coreProject, 'decision-unit')
      await entry(unit.id, 'Risky change')
      const cutRelease = await cut(coreProject, unit.id)
      const decisionId = generateId('decision')
      await prisma.decision.create({
        data: {
          id: decisionId,
          tenantId,
          title: 'Ship despite the open item',
          bodyMarkdown: 'Ship it.',
          status: 'accepted',
          createdAt: now,
          updatedAt: now,
        },
      })
      const released = await ok(
        cutRelease.publish({ decisionId, waiverNote: 'Docs follow next week' })
      )
      const references = await prisma.decisionReference.findMany({
        where: { decisionId, targetType: 'release' },
      })
      expect(references.map((ref) => ref.targetId)).toEqual([released.id])
      const event = await prisma.activityEvent.findFirst({
        where: { tenantId, eventType: 'release.status_changed' },
        orderBy: { createdAt: 'desc' },
      })
      const listed = await import('../release-intelligence.repository.js').then(
        (module) => module.listDecisionReleaseReferences(tenantId, decisionId)
      )
      expect(listed).toEqual([
        expect.objectContaining({ id: released.id, status: 'released' }),
      ])
      expect(event).not.toBeNull()
      const waiver = await prisma.activityEvent.findMany({
        where: { tenantId, eventType: 'release.status_changed' },
      })
      expect(
        waiver.some(
          (row) =>
            (row.metadata as { waiverNote?: string })?.waiverNote ===
            'Docs follow next week'
        )
      ).toBe(true)

      const missing = await cutAndPublishWithUnknownDecision()
      expect(missing).toBe('projects/decision-not-found')
    })

    it('lists a Release in the shipped window by its first production deployment', async () => {
      const unit = await addUnit(coreProject, 'window-unit')
      await entry(unit.id, 'Visible change')
      const cutRelease = await cut(coreProject, unit.id)
      const released = await ok(cutRelease.publish())
      const at = (clock += 1000)
      await ok(deploy(coreProject, released.id, 'production', { startedAt: at }))
      // A later production deployment of the same Release does not move it.
      await ok(
        deploy(coreProject, released.id, 'production', { startedAt: at + 500 })
      )

      const names = async (from: number, to: number) =>
        (await ok(shippedReport(ORG, { from, to })))
          .projects.flatMap((project) => project.releases)
          .filter((release) => release.unit === 'window-unit')
      expect(await names(at, at + 1)).toHaveLength(1)
      expect(await names(at - 10, at)).toHaveLength(0)
      expect(await names(at + 1, at + 400)).toHaveLength(0)
      expect(await names(at + 400, at + 900)).toHaveLength(0)
      const [row] = await names(at, at + 1)
      expect(row?.entries).toEqual([
        { category: 'added', summary: 'Visible change', breaking: false },
      ])
      expect(row?.highlight).toBeNull()
    })
  }
)

async function cutAndPublishWithUnknownDecision(): Promise<string | undefined> {
  const unit = await addUnit(coreProject, 'decision-missing')
  await entry(unit.id, 'Another risky change')
  const cutRelease = await cut(coreProject, unit.id)
  const result = await cutRelease.publish({ decisionId: 'dec_missing' })
  return result.error?.code
}
