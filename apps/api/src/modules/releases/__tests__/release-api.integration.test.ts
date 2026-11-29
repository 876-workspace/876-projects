import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { disconnectDb, prisma } from '../../../db/index.js'
import { generateId } from '../../../platform/ids.js'
import * as changes from '../change-entries.service.js'
import * as deployments from '../deployments.service.js'
import * as units from '../release-units.service.js'
import * as releases from '../releases.service.js'

const ACTOR = { type: 'user' as const, id: 'usr_release_api' }
const ORG = 'org_release_api'
const now = BigInt(Math.floor(Date.now() / 1000))

let tenantId = ''
let projectId = ''

async function ok<T>(
  result: Promise<{ data: T | null; error: { code: string } | null }>
): Promise<T> {
  const { data, error } = await result
  expect(error).toBeNull()
  return data as T
}

async function releaseVersion(unit: string, summary: string) {
  await ok(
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
      },
      ACTOR
    )
  )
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
  return ok(
    releases.update(
      ORG,
      projectId,
      candidate.id,
      {
        expectedRevision: candidate.revision,
        status: 'released',
        commitSha: 'abcdef12345',
        tag: candidate.name,
      },
      ACTOR
    )
  )
}

let clock = Number(now)

/** Deployment start times are whole seconds, so each call gets a later one. */
function deploy(releaseId: string, environment: 'staging' | 'production') {
  return ok(
    deployments.record(
      ORG,
      projectId,
      {
        releaseId,
        environment,
        edition: 'none',
        provider: 'netlify',
        status: 'succeeded',
        startedAt: (clock += 10),
      },
      ACTOR
    )
  )
}

describe.skipIf(!process.env.PROJECTS_RELEASES_DB_TESTS)(
  'release API services against a database',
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
      projectId = generateId('project')
      await prisma.project.create({
        data: {
          id: projectId,
          tenantId,
          name: 'Release API',
          key: 'RAPI',
          slug: 'release-api',
          createdAt: now,
          updatedAt: now,
        },
      })
    })

    afterAll(async () => {
      await prisma.tenant.deleteMany({ where: { organizationId: ORG } })
      await disconnectDb()
    })

    it('reports unit status, lists change entries and the release detail', async () => {
      const unit = await ok(
        units.create(ORG, projectId, { tagPrefix: 'web', name: 'Web' }, ACTOR)
      )
      let status = await ok(units.status(ORG, projectId, unit.id))
      expect(status.proposedVersion).toBeNull()
      expect(status.current).toEqual([])

      await ok(
        changes.create(
          ORG,
          projectId,
          {
            unit: unit.id,
            summary: 'First',
            category: 'added',
            bump: 'patch',
            userVisible: true,
            breaking: false,
            source: 'manual',
          },
          ACTOR
        )
      )
      status = await ok(units.status(ORG, projectId, unit.id))
      expect(status.pending).toHaveLength(1)
      expect(status.proposedVersion).toBe('0.1.0')

      const released = await releaseVersion(unit.id, 'Second')
      expect(await ok(changes.list(ORG, projectId, unit.id, {}))).toHaveLength(2)
      expect(
        await ok(changes.list(ORG, projectId, unit.id, { unreleased: true }))
      ).toHaveLength(0)

      const detail = await ok(releases.retrieve(ORG, projectId, released.id))
      expect(detail.changeEntries.length).toBeGreaterThan(0)
      expect(detail.deployments).toEqual([])

      await deploy(released.id, 'production')
      status = await ok(units.status(ORG, projectId, unit.id))
      expect(status.current).toMatchObject([
        { environment: 'production', version: released.version },
      ])
    })

    it('updates a deployment and enforces the production permission', async () => {
      const unit = await ok(
        units.create(ORG, projectId, { tagPrefix: 'docs', name: 'Docs' }, ACTOR)
      )
      const released = await releaseVersion(unit.id, 'Docs change')
      const started = await ok(
        deployments.record(
          ORG,
          projectId,
          {
            releaseId: released.id,
            environment: 'production',
            edition: 'none',
            provider: 'netlify',
            status: 'started',
          },
          ACTOR
        )
      )
      const denied = await deployments.update(
        ORG,
        projectId,
        started.id,
        { status: 'succeeded' },
        ACTOR,
        false
      )
      expect(denied.error?.code).toBe('projects/forbidden')

      const done = await ok(
        deployments.update(
          ORG,
          projectId,
          started.id,
          { status: 'succeeded', finishedAt: Number(now) },
          ACTOR,
          true
        )
      )
      expect(done).toMatchObject({ status: 'succeeded' })

      const missing = await deployments.update(
        ORG,
        projectId,
        'dep_missing',
        { status: 'failed' },
        ACTOR,
        true
      )
      expect(missing.error?.code).toBe('projects/deployment-not-found')
    })

    it('rolls back to the previous release and optionally withdraws', async () => {
      const unit = await ok(
        units.create(ORG, projectId, { tagPrefix: 'api', name: 'API' }, ACTOR)
      )
      const none = await deployments.rollback(
        ORG,
        projectId,
        unit.id,
        { environment: 'production', reason: 'bad', withdraw: false },
        ACTOR
      )
      expect(none.error?.code).toBe('projects/rollback-target-missing')

      const first = await releaseVersion(unit.id, 'one')
      await deploy(first.id, 'production')
      const lonely = await deployments.rollback(
        ORG,
        projectId,
        unit.id,
        { environment: 'production', reason: 'bad', withdraw: false },
        ACTOR
      )
      expect(lonely.error?.code).toBe('projects/rollback-target-missing')

      const second = await releaseVersion(unit.id, 'two')
      const current = await deploy(second.id, 'production')

      const result = await ok(
        deployments.rollback(
          ORG,
          projectId,
          unit.id,
          { environment: 'production', reason: 'regression', withdraw: true },
          ACTOR
        )
      )
      expect(result).toMatchObject({
        fromVersion: second.version,
        toVersion: first.version,
        rolledBackDeploymentId: current.id,
        withdrawn: true,
      })
      expect(result.deployment).toMatchObject({
        status: 'started',
        releaseId: first.id,
        replacesDeploymentId: current.id,
      })
      const row = await prisma.deployment.findFirst({ where: { id: current.id } })
      expect(row?.status).toBe('rolled-back')
      expect(
        (await ok(releases.retrieve(ORG, projectId, second.id))).status
      ).toBe('withdrawn')

      const pinned = await deployments.rollback(
        ORG,
        projectId,
        unit.id,
        { environment: 'staging', toVersion: '0.9.9', reason: 'x', withdraw: false },
        ACTOR
      )
      expect(pinned.error?.code).toBe('projects/rollback-target-missing')
    })

    it('lists what is deployed across the organization', async () => {
      const all = await ok(deployments.currentForOrganization(ORG, {}))
      expect(all.items.length).toBeGreaterThan(0)
      expect(all.items.every((item) => item.projectId === projectId)).toBe(true)
      const staging = await ok(
        deployments.currentForOrganization(ORG, { environment: 'staging' })
      )
      expect(staging.items).toEqual([])
    })
  }
)
