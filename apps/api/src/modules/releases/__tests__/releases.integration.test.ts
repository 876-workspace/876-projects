import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { disconnectDb, prisma } from '../../../db/index.js'
import { generateId } from '../../../platform/ids.js'
import * as releases from '../releases.service.js'
import * as units from '../release-units.service.js'
import * as changes from '../change-entries.service.js'
import * as deployments from '../deployments.service.js'

const ACTOR = { type: 'user' as const, id: 'usr_release_it' }
const ORG = 'org_release_it'
const now = BigInt(Math.floor(Date.now() / 1000))

let tenantId = ''
const projectIds: Record<'lib' | 'app', string> = { lib: '', app: '' }

async function createProject(name: string, slug: string) {
  const id = generateId('project')
  await prisma.project.create({
    data: {
      id,
      tenantId,
      name,
      key: slug.toUpperCase().slice(0, 6),
      slug,
      createdAt: now,
      updatedAt: now,
    },
  })
  return id
}

async function ok<T>(
  result: Promise<{ data: T | null; error: { code: string } | null }>
): Promise<T> {
  const { data, error } = await result
  expect(error).toBeNull()
  return data as T
}

async function publish(
  projectId: string,
  release: { id: string; revision: number },
  candidateFields: { billOfMaterials?: Array<{ package: string; version: string; source: 'workspace' | 'registry' }> } = {}
) {
  const candidate = await ok(
    releases.update(
      ORG,
      projectId,
      release.id,
      { expectedRevision: release.revision, status: 'candidate', ...candidateFields },
      ACTOR
    )
  )
  return ok(
    releases.update(
      ORG,
      projectId,
      candidate.id,
      {
        expectedRevision: candidate.revision,
        status: 'released',
        commitSha: 'abcdef12345',
        tag: `${candidate.name}`,
      },
      ACTOR
    )
  )
}

describe.skipIf(!process.env.PROJECTS_RELEASES_DB_TESTS)(
  'releases against a database',
  () => {
    beforeAll(async () => {
      const tenant = await prisma.tenant.create({
        data: {
          id: generateId('tenant'),
          organizationId: ORG,
          createdAt: now,
          updatedAt: now,
        },
      })
      tenantId = tenant.id
      projectIds.lib = await createProject('Shared SDK', 'shared-sdk')
      projectIds.app = await createProject('Invoice App', 'invoice-app')
    })

    afterAll(async () => {
      await prisma.tenant.deleteMany({ where: { organizationId: ORG } })
      await disconnectDb()
    })

    it('runs prepare → candidate → released → deploy and derives the current version', async () => {
      const unit = await ok(
        units.create(
          ORG,
          projectIds.lib,
          { tagPrefix: 'sdk', packageName: '@876/sdk', name: 'SDK' },
          ACTOR
        )
      )
      await ok(
        changes.create(
          ORG,
          projectIds.lib,
          { unit: unit.id, summary: 'Added a thing', category: 'added', bump: 'patch', userVisible: true, breaking: false, source: 'manual' },
          ACTOR
        )
      )
      expect((await ok(changes.pending(ORG, projectIds.lib, unit.id))).length).toBe(1)

      const draft = await ok(
        releases.prepare(ORG, projectIds.lib, { unit: unit.id }, ACTOR)
      )
      expect(draft).toMatchObject({ version: '0.1.0', status: 'draft', revision: 1, name: 'SDK 0.1.0' })
      expect((await ok(changes.pending(ORG, projectIds.lib, unit.id))).length).toBe(0)

      const early = await deployments.record(
        ORG,
        projectIds.lib,
        {
          releaseId: draft.id,
          environment: 'production',
          edition: 'none',
          provider: 'netlify',
          status: 'succeeded',
        },
        ACTOR
      )
      expect(early.error?.code).toBe('projects/deployment-not-released')

      const staging = await ok(
        deployments.record(
          ORG,
          projectIds.lib,
          { releaseId: draft.id, environment: 'staging', edition: 'none', provider: 'netlify', status: 'succeeded' },
          ACTOR
        )
      )
      expect(staging.environment).toBe('staging')

      const released = await publish(projectIds.lib, draft)
      expect(released).toMatchObject({ status: 'released', revision: 3 })
      expect(released.publishedAt).not.toBeNull()

      const locked = await releases.update(
        ORG,
        projectIds.lib,
        released.id,
        { expectedRevision: released.revision, notes: { internal: 'x' } },
        ACTOR
      )
      expect(locked.error?.code).toBe('projects/release-immutable')

      expect((await ok(deployments.currentVersion(ORG, projectIds.lib, unit.id, 'production')))).toBeNull()
      await ok(
        deployments.record(
          ORG,
          projectIds.lib,
          { releaseId: released.id, environment: 'production', edition: 'none', provider: 'netlify', status: 'succeeded' },
          ACTOR
        )
      )
      const current = await ok(
        deployments.currentVersion(ORG, projectIds.lib, unit.id, 'production')
      )
      expect(current).toMatchObject({ version: '0.1.0', releaseId: released.id })

      const events = await prisma.activityEvent.findMany({
        where: { tenantId, eventType: 'release.status_changed' },
      })
      expect(events.map((e) => e.actorId)).toEqual(
        expect.arrayContaining([ACTOR.id])
      )
    })

    it('derives consumers and behind counts across two Projects', async () => {
      const lib = await ok(units.retrieve(ORG, projectIds.lib, 'sdk'))
      // Releases 0.1.0 (released above), then 0.2.0 breaking, then 0.2.1.
      await ok(
        changes.create(ORG, projectIds.lib, { unit: lib.id, summary: 'Removed old call', category: 'removed', bump: 'patch', userVisible: true, breaking: true, migration: 'Use the new call', source: 'manual' }, ACTOR)
      )
      const second = await publish(
        projectIds.lib,
        await ok(releases.prepare(ORG, projectIds.lib, { unit: lib.id }, ACTOR))
      )
      expect(second.version).toBe('0.2.0')
      await ok(
        changes.create(ORG, projectIds.lib, { unit: lib.id, summary: 'Fixed it', category: 'fixed', bump: 'patch', userVisible: true, breaking: false, source: 'manual' }, ACTOR)
      )
      const third = await publish(
        projectIds.lib,
        await ok(releases.prepare(ORG, projectIds.lib, { unit: lib.id }, ACTOR))
      )
      expect(third.version).toBe('0.2.1')

      // The app project has its own unit that consumes the SDK entity.
      const app = await ok(
        units.create(ORG, projectIds.app, { tagPrefix: 'invoice', name: 'Invoice' }, ACTOR)
      )
      await prisma.softwareEntityRelation.create({
        data: {
          id: generateId('softwareEntityRelation'),
          tenantId,
          fromEntityId: app.softwareEntityId,
          toEntityId: lib.softwareEntityId,
          type: 'consumes',
          createdAt: now,
        },
      })

      const noDeploy = await ok(units.consumers(ORG, projectIds.lib, lib.id))
      expect(noDeploy).toHaveLength(1)
      expect(noDeploy[0]).toMatchObject({ installedVersion: null, behind: null })

      const appRelease = await publish(
        projectIds.app,
        await ok(releases.prepare(ORG, projectIds.app, { unit: app.id }, ACTOR)),
        { billOfMaterials: [{ package: '@876/sdk', version: '0.1.0', source: 'registry' }] }
      )
      await ok(
        deployments.record(
          ORG,
          projectIds.app,
          { releaseId: appRelease.id, environment: 'production', edition: 'cloud', provider: 'netlify', status: 'succeeded' },
          ACTOR
        )
      )

      const behind = await ok(units.consumers(ORG, projectIds.lib, lib.id))
      expect(behind).toHaveLength(1)
      expect(behind[0]).toMatchObject({
        installedVersion: '0.1.0',
        behind: 2,
        breakingAvailable: true,
        unit: { id: app.id, projectId: projectIds.app },
      })
      expect(await ok(units.breakingAvailableFor(ORG, projectIds.lib, lib.id, '0.2.0'))).toBe(false)
    })

    it('keeps releases, entries and history when a unit moves repository (scenario I)', async () => {
      const lib = await ok(units.retrieve(ORG, projectIds.lib, 'sdk'))
      const before = await ok(
        releases.list(ORG, projectIds.lib, { unit: lib.id })
      )
      expect(before.items.map((r) => r.version).sort()).toEqual(['0.1.0', '0.2.0', '0.2.1'])

      const repo = await prisma.repository.create({
        data: { id: generateId('repository'), tenantId, name: 'new-home', createdAt: now, updatedAt: now },
      })
      const moved = await ok(
        units.update(
          ORG,
          projectIds.lib,
          lib.id,
          { repositoryId: repo.id, sourcePath: 'packages/sdk' },
          ACTOR
        )
      )
      expect(moved).toMatchObject({ id: lib.id, repositoryId: repo.id, sourcePath: 'packages/sdk', projectId: projectIds.lib })

      const after = await ok(releases.list(ORG, projectIds.lib, { unit: lib.id }))
      expect(after.items.map((r) => [r.id, r.version, r.status, r.revision])).toEqual(
        before.items.map((r) => [r.id, r.version, r.status, r.revision])
      )
      const consumers = await ok(units.consumers(ORG, projectIds.lib, lib.id))
      expect(consumers).toHaveLength(1)
      const current = await ok(deployments.currentVersion(ORG, projectIds.lib, lib.id, 'production'))
      expect(current?.version).toBe('0.1.0')
    })
  }
)
