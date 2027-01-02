import { createHash, randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import request from 'supertest'
import { Client } from 'pg'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { createApp } from '../../../application.js'
import { prisma, disconnectDb } from '../../../db/index.js'
import { createIssueFixture } from '../../../test/issue-fixture.js'
import { endClosedRunExecutions } from '../agent-session.repository.js'
import { listAgents, listOrchestrators } from '../live-record.service.js'
import {
  issueDelegationToken,
  verifyDelegationToken,
} from '../../delivery/delivery.delegation-service.js'
import {
  listAgentsSchema,
  listOrchestratorsSchema,
} from '../live-record.schemas.js'

const people = vi.hoisted(() => ({
  list: [] as Record<string, unknown>[],
  /** Who may change the sessions of others. */
  admin: '',
}))

vi.mock(
  '../../../platform/workspace-membership.js',
  async (importOriginal) => ({
    ...(await importOriginal<
      typeof import('../../../platform/workspace-membership.js')
    >()),
    isWorkspaceAdmin: async (_organizationId: string, userId: string) =>
      userId === people.admin,
  })
)

vi.mock('../../../platform/team-identity.js', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('../../../platform/team-identity.js')
  >()),
  loadCoreTeamPeople: async () => people.list,
  resolveTeamFlags: async () => new Set(),
}))

const sha = (value: string) => createHash('sha256').update(value).digest('hex')
const now = () => BigInt(Math.floor(Date.now() / 1000))

describe.runIf(process.env.PROJECTS_DELIVERY_DB_TESTS === '1')(
  'the person, Issue and state of a session',
  () => {
    const suffix = randomUUID().replaceAll('-', '')
    const tenantId = `prjten_${suffix}`
    const organizationId = `org_${suffix}`
    const alice = `user_alice_${suffix}`
    const bob = `user_bob_${suffix}`
    const machineId = `mach_${suffix}`
    const machineToken = `machine-token-${suffix}`
    const openId = `prj_open_${suffix}`
    const secretId = `prj_secret_${suffix}`
    const app = createApp()
    const base = `/v1/organizations/${organizationId}`
    /** The key of a machine: a service credential that names no person. */
    const key = { 'x-876-service-token': 'scoped-test-token' }
    const asSession = (id: string) => ({
      ...key,
      'x-876-agent-session': id,
      'x-issue-actor-type': 'agent',
    })
    const admin = { userId: alice, admin: true }

    /** A start as the hooks send it, on the machine of Alice when asked. */
    const startSession = async (
      body: Record<string, unknown>,
      headers: Record<string, string> = {
        'x-876-machine-token': machineToken,
      }
    ) => {
      const started = await request(app)
        .post(`${base}/delivery/agent-sessions`)
        .set({ ...key, ...headers })
        .send({ title: 'Session', projectKey: 'OPEN', ...body })
      expect(started.body.error).toBeNull()
      return started.body.data.session as { id: string; runId: string }
    }
    const row = (id: string) =>
      prisma.execution.findUniqueOrThrow({
        where: { id },
        include: { run: true, assignedTasks: true },
      })
    const updateTodos = (id: string, headers = asSession(id)) =>
      request(app)
        .post(`${base}/delivery/agent-sessions/${id}/update`)
        .set(headers)
        .send({ tasks: [{ title: 'Review', status: 'in_progress' }] })

    beforeAll(async () => {
      const at = now()
      const stamp = { createdAt: at, updatedAt: at }
      people.admin = bob
      people.list = [alice, bob].map((userId) => ({
        membershipId: `mem_${userId}`,
        userId,
        organizationRole: 'member',
        status: 'active',
        memberType: 'member',
        projectsAccess: true,
        permissions: [],
      }))
      await prisma.tenant.create({
        data: { id: tenantId, organizationId, ...stamp },
      })
      for (const [id, projectKey, visibility] of [
        [openId, 'OPEN', 'organization'],
        [secretId, 'SEC', 'private'],
      ] as const)
        await prisma.project.create({
          data: {
            id,
            tenantId,
            key: projectKey,
            slug: `${projectKey}-${suffix}`,
            name: projectKey,
            visibility,
            ...stamp,
          },
        })
      await prisma.projectMember.create({
        data: {
          id: `pm_${suffix}`,
          tenantId,
          projectId: secretId,
          userId: alice,
          role: 'editor',
          createdAt: at,
        },
      })
      for (const [projectKey, project, count] of [
        ['OPEN', openId, 8],
        ['SEC', secretId, 1],
      ] as const)
        for (let number = 1; number <= count; number++)
          await createIssueFixture({
            data: {
              id: `iss_${projectKey}_${number}_${suffix}`,
              tenantId,
              projectId: project,
              number,
              identifier: `${projectKey}-${number}`,
              title: `${projectKey} ${number}`,
              ...stamp,
            },
          })
      await prisma.machine.create({
        data: {
          id: machineId,
          tenantId,
          label: 'box',
          osFingerprint: 'fp',
          ownerUserId: alice,
          visibility: 'private',
          lastHeartbeatAt: at,
          ...stamp,
        },
      })
      await prisma.machineEnrollment.create({
        data: {
          id: `mcr_${suffix}`,
          tenantId,
          machineId,
          tokenHash: sha(machineToken),
          createdAt: at,
        },
      })
    })

    afterAll(async () => {
      await prisma.preferenceValue.deleteMany({ where: { organizationId } })
      await prisma.tenant.delete({ where: { id: tenantId } })
      await disconnectDb()
    })

    // PROJ-1710: the launch moved the orchestrator to a Run without a person.
    it('keeps an orchestrator without an Issue writing after it launches a worker', async () => {
      const lead = await startSession(
        { identity: { role: 'orchestrator' } },
        {
          'x-876-machine-token': machineToken,
          // The Run of the standing Issue gets a creator, as on the live data.
          'x-actor-user-id': alice,
        }
      )
      expect((await updateTodos(lead.id)).body.error).toBeNull()
      const before = await row(lead.id)

      const launched = await request(app)
        .post(`${base}/delivery/delegations`)
        .set(asSession(lead.id))
        .send({
          parentExecutionId: lead.id,
          issue: 'OPEN-1',
          task: 'Fix the label.',
        })
      expect(launched.body.error).toBeNull()
      const saved = await updateTodos(lead.id)

      expect(saved.body.error).toBeNull()
      const after = await row(lead.id)
      expect([after.runId, after.assignedIssueId]).toEqual([
        before.runId,
        before.assignedIssueId,
      ])
      const worker = await prisma.execution.findFirstOrThrow({
        where: { tenantId, parentExecutionId: lead.id },
        include: { run: true },
      })
      expect(worker.runId).not.toBe(lead.runId)
      expect([worker.personUserId, worker.run.createdByUserId]).toEqual([
        alice,
        alice,
      ])
    })

    it('gives a chat that starts by itself the member its service states', async () => {
      const chat = await startSession({}, { 'x-actor-user-id': alice })

      expect((await row(chat.id)).personUserId).toBe(alice)
      expect((await updateTodos(chat.id)).body.error).toBeNull()
    })

    it('stores nobody who is not a member', async () => {
      const chat = await startSession(
        {},
        { 'x-actor-user-id': `user_stranger_${suffix}` }
      )

      expect((await row(chat.id)).personUserId).toBeNull()
      const refused = await updateTodos(chat.id)
      expect([refused.status, refused.body.error.code]).toEqual([
        403,
        'agent-sessions/no-person',
      ])
    })

    it('gives a worker the person of its parent, whoever is stated', async () => {
      const lead = await startSession({ identity: { role: 'orchestrator' } })
      const worker = await startSession(
        { parent: { sessionId: lead.id } },
        { 'x-actor-user-id': bob, 'x-876-agent-session': lead.id }
      )

      expect((await row(worker.id)).personUserId).toBe(alice)
    })

    it('names the person with a later update, and never changes it', async () => {
      const chat = await startSession({}, {})
      expect((await row(chat.id)).personUserId).toBeNull()
      const stating = (userId: string) => ({
        ...asSession(chat.id),
        'x-actor-user-id': userId,
      })

      expect((await updateTodos(chat.id, stating(alice))).body.error).toBeNull()
      expect((await row(chat.id)).personUserId).toBe(alice)
      // Accepted, because Bob is an administrator here.
      expect((await updateTodos(chat.id, stating(bob))).body.error).toBeNull()

      expect((await row(chat.id)).personUserId).toBe(alice)
    })

    it('gives a session the rights of its person, not of the creator of its Run', async () => {
      const ofAlice = await startSession({ projectKey: 'SEC' })
      // Bob's session on the Run that Alice's session made.
      const ofBob = await prisma.execution.create({
        data: {
          id: `agex_bob_${suffix}`,
          tenantId,
          runId: ofAlice.runId,
          personUserId: bob,
          role: 'orchestrator',
          status: 'running',
          sessionTitle: 'Bob',
          startedAt: now(),
          createdAt: now(),
          updatedAt: now(),
        },
      })
      await prisma.run.update({
        where: { id: ofAlice.runId },
        data: { createdByUserId: alice },
      })

      expect((await updateTodos(ofAlice.id)).body.error).toBeNull()
      const denied = await updateTodos(ofBob.id)

      expect([denied.status, denied.body.error.code]).toEqual([
        404,
        'agent-sessions/not-found',
      ])
    })

    it('gives a delegated credential the person of its session, not of its Run', async () => {
      const ofAlice = await startSession({
        issueKey: 'OPEN-8',
        identity: { role: 'orchestrator' },
        join: true,
      })
      const workerId = `agex_of_bob_${suffix}`
      await prisma.execution.create({
        data: {
          id: workerId,
          tenantId,
          runId: ofAlice.runId,
          parentExecutionId: ofAlice.id,
          personUserId: bob,
          role: 'implementer',
          status: 'running',
          startedAt: now(),
          createdAt: now(),
          updatedAt: now(),
        },
      })
      const issued = await issueDelegationToken(organizationId, workerId, {})
      expect(issued.error).toBeNull()

      const verified = await verifyDelegationToken(
        organizationId,
        issued.data!.token!
      )

      expect((await row(ofAlice.id)).run.createdByUserId).toBe(alice)
      expect(verified.data?.launchedByUserId).toBe(bob)
    })

    it('names the claims, then the Issue of a worker, when its own Issue is closed', async () => {
      const lead = await startSession({
        issueKey: 'OPEN-2',
        identity: { role: 'orchestrator' },
      })
      for (const number of [3, 4])
        await prisma.issueClaim.create({
          data: {
            id: `iclm_${number}_${suffix}`,
            tenantId,
            projectId: openId,
            issueId: `iss_OPEN_${number}_${suffix}`,
            runId: lead.runId,
            executionId: lead.id,
            startedAt: now() + BigInt(number),
            lastHeartbeatAt: now(),
            createdAt: now(),
            updatedAt: now(),
          },
        })
      await startSession(
        { issueKey: 'OPEN-5', parent: { sessionId: lead.id } },
        {
          'x-876-machine-token': machineToken,
          'x-876-agent-session': lead.id,
        }
      )
      await prisma.issueClaim.updateMany({
        where: { tenantId, issueId: `iss_OPEN_2_${suffix}` },
        data: { releasedAt: now() },
      })
      await prisma.issue.update({
        where: { id: `iss_OPEN_2_${suffix}` },
        data: { completedAt: now() },
      })

      const listed = await listOrchestrators(
        organizationId,
        admin,
        listOrchestratorsSchema.parse({ limit: 50 })
      )

      expect(
        listed.data!.data.find((card) => card.id === lead.id)!.issue_keys
      ).toEqual(['OPEN-3', 'OPEN-4', 'OPEN-5'])
    })

    it.each([
      ['a minute ago', 60n, 'running'],
      ['20 minutes ago', 1200n, 'finished'],
    ])(
      'reads a process of a closed Run heard %s the same everywhere',
      async (_case, age, state) => {
        const lead = await startSession({
          issueKey: 'OPEN-6',
          identity: { role: 'orchestrator' },
          join: true,
        })
        const child = await startSession(
          { parent: { sessionId: lead.id }, pid: 42 },
          {
            'x-876-machine-token': machineToken,
            'x-876-agent-session': lead.id,
          }
        )
        const heard = now() - age
        await prisma.executionRuntimeBinding.update({
          where: { executionId: child.id },
          data: { heartbeatAt: heard, runtimeUpdatedAt: heard },
        })
        await prisma.run.update({
          where: { id: child.runId },
          data: { status: 'completed', completedAt: now() },
        })

        // The mapper, then the SQL of the counts.
        const agents = await listAgents(
          organizationId,
          lead.id,
          admin,
          listAgentsSchema.parse({})
        )
        const cards = await listOrchestrators(
          organizationId,
          admin,
          listOrchestratorsSchema.parse({ limit: 50 })
        )
        expect(
          agents.data!.data.find((agent) => agent.id === child.id)!.state
        ).toBe(state)
        const counts = cards.data!.data.find(
          (card) => card.id === lead.id
        )?.agent_counts
        if (counts) expect(counts).toMatchObject({ [state]: 1, total: 1 })

        // The sweep records an end only for the one that is not heard.
        await prisma.$transaction((tx) =>
          endClosedRunExecutions(tx, tenantId, now(), child.runId)
        )
        expect((await row(child.id)).finishedAt === null).toBe(
          state === 'running'
        )
      }
    )

    it('fills the person of older sessions, and changes nothing the second time', async () => {
      const client = new Client({
        connectionString: process.env.PROJECTS_DATABASE_URL,
      })
      await client.connect()
      const migration = await readFile(
        new URL(
          '../../../../prisma/migrations/20270102120000_execution_person/migration.sql',
          import.meta.url
        ),
        'utf8'
      )
      const id = (name: string) => `${name}_${suffix}`
      const run = (name: string, number: number, creator: string | null) =>
        client.query(
          `INSERT INTO projects_runs (id, tenant_id, issue_id, project_id,
             number, title, status, targets, created_by_user_id, created_at,
             updated_at)
           VALUES ($1, $2, $3, $4, $5, 'Old', 'implementing', '{}', $6, 1, 1)`,
          [id(name), tenantId, `iss_OPEN_7_${suffix}`, openId, number, creator]
        )
      const execution = (
        name: string,
        runName: string,
        parent: string | null = null
      ) =>
        client.query(
          `INSERT INTO projects_executions (id, tenant_id, run_id,
             parent_execution_id, role, status, created_at, updated_at)
           VALUES ($1, $2, $3, $4, 'implementer', 'running', 1, 1)`,
          [id(name), tenantId, id(runName), parent && id(parent)]
        )
      const persons = async () =>
        (
          await client.query(
            `SELECT e.id, e.person_user_id, r.created_by_user_id, e.xmin::text
             FROM projects_executions e
             JOIN projects_runs r ON r.id = e.run_id
             WHERE e.tenant_id = $1 AND e.id LIKE 'old%' ORDER BY e.id`,
            [tenantId]
          )
        ).rows
      try {
        await client.query('BEGIN')
        await client.query(
          'ALTER TABLE projects_executions DROP COLUMN person_user_id'
        )
        await run('run_plain', 1, null)
        await run('run_made', 2, bob)
        await execution('old_claim', 'run_plain')
        await execution('old_child', 'run_made', 'old_claim')
        await execution('old_machine', 'run_plain')
        await execution('old_run', 'run_made')
        await execution('old_nothing', 'run_plain')
        await client.query(
          `INSERT INTO projects_issue_claims (id, tenant_id, project_id,
             issue_id, run_id, execution_id, owner_user_id, scope_paths,
             started_at, last_heartbeat_at, released_at, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, '{}', 1, 1, 2, 1, 1)`,
          [
            id('claim'),
            tenantId,
            openId,
            `iss_OPEN_7_${suffix}`,
            id('run_plain'),
            id('old_claim'),
            alice,
          ]
        )
        await client.query(
          `INSERT INTO projects_execution_runtime_bindings (execution_id,
             tenant_id, provider, authority, machine_id, runtime_status,
             runtime_updated_at)
           VALUES ($1, $2, 'local', 'observed', $3, 'exited', 1)`,
          [id('old_machine'), tenantId, machineId]
        )

        await client.query(migration)
        const first = await persons()
        await client.query(migration)

        expect(await persons()).toEqual(first)
        expect(
          Object.fromEntries(
            first.map((found) => [
              found.id.replace(`_${suffix}`, ''),
              found.person_user_id,
            ])
          )
        ).toEqual({
          old_claim: alice,
          // Its parent's person comes before the creator of its Run.
          old_child: alice,
          old_machine: alice,
          old_run: bob,
          old_nothing: null,
        })
        // The open Run without a creator takes one from its sessions.
        expect(
          first.find((found) => found.id === id('old_nothing'))
            .created_by_user_id
        ).toBe(alice)
      } finally {
        await client.query('ROLLBACK')
        await client.end()
      }
    })
  }
)
