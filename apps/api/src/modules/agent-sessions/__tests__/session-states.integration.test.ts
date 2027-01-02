import { createHash, randomUUID } from 'node:crypto'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import {
  todosFingerprint,
  type ReportedTodo,
} from '@876/projects/session-states'
import { createApp } from '../../../application.js'
import { prisma, disconnectDb } from '../../../db/index.js'
import { createIssueFixture } from '../../../test/issue-fixture.js'

vi.mock('../../../platform/team-identity.js', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('../../../platform/team-identity.js')
  >()),
  loadCoreTeamPeople: async () => [
    {
      membershipId: 'mem_states',
      userId: 'user_states',
      organizationRole: 'member',
      status: 'active',
      memberType: 'member',
      projectsAccess: true,
      permissions: [],
    },
  ],
  resolveTeamFlags: async () => new Set(),
}))

const sha = (value: string) => createHash('sha256').update(value).digest('hex')
const now = () => BigInt(Math.floor(Date.now() / 1000))
const HOUR = 3600n

describe.runIf(process.env.PROJECTS_DELIVERY_DB_TESTS === '1')(
  'the state a machine reports about its sessions',
  () => {
    const suffix = randomUUID().replaceAll('-', '')
    const tenantId = `prjten_${suffix}`
    const organizationId = `org_${suffix}`
    const otherTenantId = `prjten_other_${suffix}`
    const machineId = `mach_${suffix}`
    const otherMachineId = `mach_other_${suffix}`
    const token = `machine-token-${suffix}`
    const otherToken = `machine-token-other-${suffix}`
    const app = createApp()
    const base = `/v1/organizations/${organizationId}`
    const url = `${base}/delivery/machines/${machineId}/session-states`
    const key = { 'x-876-service-token': 'scoped-test-token' }
    let made = 0

    const open = async (
      options: {
        /** The machine its process is on; null for a sub-agent. */
        machine?: string | null
        parent?: string
        tenant?: string
        /** In a private Project that the person is no member of. */
        secret?: boolean
        finished?: boolean
      } = {}
    ) => {
      const tenant = options.tenant ?? tenantId
      const id = `agex_${(made += 1)}_${suffix}`
      const at = now() - HOUR
      const stamp = { createdAt: at, updatedAt: at }
      await prisma.execution.create({
        data: {
          id,
          tenantId: tenant,
          runId: `imprun_${options.secret ? `secret_${suffix}` : tenant}`,
          parentExecutionId: options.parent ?? null,
          delegationDepth: options.parent ? 1 : 0,
          role: options.parent ? 'implementer' : 'orchestrator',
          personUserId: 'user_states',
          status: 'running',
          sessionTitle: 'Reported session',
          startedAt: at,
          lastServerActivityAt: at,
          lastSessionUpdateAt: at,
          ...(options.finished ? { finishedAt: at, status: 'completed' } : {}),
          ...stamp,
        },
      })
      const machine =
        options.machine === undefined ? machineId : options.machine
      if (machine)
        await prisma.executionRuntimeBinding.create({
          data: {
            executionId: id,
            tenantId: tenant,
            provider: 'local',
            authority: 'observed',
            runtimeStatus: 'running',
            machineId: machine,
            heartbeatAt: at,
            runtimeUpdatedAt: at,
          },
        })
      return id
    }
    const row = (id: string) =>
      prisma.execution.findUniqueOrThrow({
        where: { id },
        include: {
          runtimeBinding: true,
          assignedTasks: { orderBy: { position: 'asc' } },
        },
      })
    const report = (sessions: unknown[], machineToken: string | null = token) =>
      request(app)
        .post(url)
        .set(machineToken ? { 'x-876-machine-token': machineToken } : {})
        .send({ sessions })
    const entry = (session: string, extra: Record<string, unknown> = {}) => ({
      session,
      process: 'running',
      todos: null,
      ...extra,
    })
    const todo = (
      key: string,
      title: string,
      status: ReportedTodo['status'] = 'pending'
    ): ReportedTodo => ({ key, title, status })
    /** The list with its entries, or only its fingerprint. */
    const list = async (items: ReportedTodo[], withItems = true) => ({
      fingerprint: await todosFingerprint(items),
      ...(withItems ? { items } : {}),
    })
    const send = async (session: string, items: ReportedTodo[]) => {
      const sent = await report([entry(session, { todos: await list(items) })])
      expect(sent.body.data.data).toEqual([{ session, state: 'confirmed' }])
    }
    const titles = async (id: string) =>
      (await row(id)).assignedTasks.map((task) => task.title)

    beforeAll(async () => {
      const at = now()
      const stamp = { createdAt: at, updatedAt: at }
      for (const [tenant, organization] of [
        [tenantId, organizationId],
        [otherTenantId, `org_other_${suffix}`],
      ] as const) {
        await prisma.tenant.create({
          data: { id: tenant, organizationId: organization, ...stamp },
        })
        await prisma.project.create({
          data: {
            id: `prj_${tenant}`,
            tenantId: tenant,
            key: 'STATE',
            slug: tenant,
            name: 'States',
            ...stamp,
          },
        })
        await createIssueFixture({
          data: {
            id: `iss_${tenant}`,
            tenantId: tenant,
            projectId: `prj_${tenant}`,
            number: 1,
            identifier: 'STATE-1',
            title: 'Reported work',
            ...stamp,
          },
        })
        await prisma.run.create({
          data: {
            id: `imprun_${tenant}`,
            tenantId: tenant,
            projectId: `prj_${tenant}`,
            issueId: `iss_${tenant}`,
            number: 1,
            title: 'Run',
            targets: [],
            status: 'implementing',
            executionPattern: 'direct',
            ...stamp,
          },
        })
      }
      const secretProjectId = `prj_secret_${suffix}`
      await prisma.project.create({
        data: {
          id: secretProjectId,
          tenantId,
          key: 'SEC',
          slug: secretProjectId,
          name: 'Secret',
          visibility: 'private',
          ...stamp,
        },
      })
      await createIssueFixture({
        data: {
          id: `iss_secret_${suffix}`,
          tenantId,
          projectId: secretProjectId,
          number: 1,
          identifier: 'SEC-1',
          title: 'Secret work',
          ...stamp,
        },
      })
      await prisma.run.create({
        data: {
          id: `imprun_secret_${suffix}`,
          tenantId,
          projectId: secretProjectId,
          issueId: `iss_secret_${suffix}`,
          number: 2,
          title: 'Secret run',
          targets: [],
          status: 'implementing',
          executionPattern: 'direct',
          ...stamp,
        },
      })
      for (const [id, machineToken] of [
        [machineId, token],
        [otherMachineId, otherToken],
      ] as const) {
        await prisma.machine.create({
          data: {
            id,
            tenantId,
            label: id,
            osFingerprint: id,
            lastHeartbeatAt: at,
            ...stamp,
          },
        })
        await prisma.machineEnrollment.create({
          data: {
            id: `mcr_${id}`,
            tenantId,
            machineId: id,
            tokenHash: sha(machineToken),
            createdAt: at,
          },
        })
      }
    })

    afterAll(async () => {
      await prisma.tenant.deleteMany({
        where: { id: { in: [tenantId, otherTenantId] } },
      })
      await disconnectDb()
    })

    it('asks for the list again after something else changed a to-do', async () => {
      const id = await open()
      const items = [todo('1', 'Read'), todo('2', 'Write', 'in_progress')]
      await send(id, items)
      const same = async () =>
        (await report([entry(id, { todos: await list(items, false) })])).body
          .data.data[0].state
      expect(await same()).toBe('confirmed')

      const [first, second] = (await row(id)).assignedTasks
      const changes = [
        () =>
          prisma.runTask.updateMany({
            where: { tenantId, assignedExecutionId: id },
            data: { status: 'skipped' },
          }),
        () =>
          prisma.runTask.update({
            where: { id: first!.id },
            data: { title: 'Something else' },
          }),
        () => prisma.runTask.delete({ where: { id: second!.id } }),
      ]
      for (const change of changes) {
        await change()
        expect(await same()).toBe('todos-needed')
        await send(id, items)
        expect(
          (await row(id)).assignedTasks.map(({ title, status }) => [
            title,
            status,
          ])
        ).toEqual([
          ['Read', 'pending'],
          ['Write', 'in-progress'],
        ])
        expect(await same()).toBe('confirmed')
      }
    })

    it('refuses what is unknown, elsewhere or ended, and changes none of it', async () => {
      const foreign = await open({ tenant: otherTenantId, machine: null })
      const elsewhere = await open({ machine: otherMachineId })
      const ended = await open({ finished: true })
      const before = await Promise.all([foreign, elsewhere, ended].map(row))

      const answered = await report([
        entry(foreign),
        entry(`agex_unknown_${suffix}`),
        entry(elsewhere),
        entry(ended),
      ])

      expect(answered.status).toBe(200)
      expect(answered.body.data).toEqual({
        object: 'list',
        data: [
          { session: foreign, state: 'refused', reason: 'not-found' },
          {
            session: `agex_unknown_${suffix}`,
            state: 'refused',
            reason: 'not-found',
          },
          {
            session: elsewhere,
            state: 'refused',
            reason: 'not-on-this-machine',
          },
          { session: ended, state: 'refused', reason: 'session-ended' },
        ],
      })
      expect(await Promise.all([foreign, elsewhere, ended].map(row))).toEqual(
        before
      )
    })

    it('confirms activity and process of a session without a list', async () => {
      const lead = await open()
      const sub = await open({ parent: lead, machine: null })
      const at = Number(now()) - 5
      const activity = { text: 'Running tests', kind: 'running', at }

      const answered = await report([
        entry(lead, { activity, model: 'model-x', unreadable: 'no file' }),
        entry(sub, { process: null, activity: null }),
      ])

      expect(answered.body.data.data).toEqual([
        { session: lead, state: 'confirmed' },
        { session: sub, state: 'confirmed' },
      ])
      const stored = await row(lead)
      expect(stored).toMatchObject({
        sessionActivityText: 'Running tests',
        sessionActivitySource: 'tool',
        sessionActivityAt: BigInt(at),
        rawModelIdentifier: 'model-x',
        stateUnreadable: 'no file',
        todosConfirmedAt: null,
        todoSource: null,
      })
      expect(stored.activityConfirmedAt).toBeGreaterThan(now() - 30n)
      expect(stored.lastServerActivityAt).toBeGreaterThan(now() - 30n)
      expect(stored.runtimeBinding!.heartbeatAt).toBeGreaterThan(now() - 30n)
      expect((await row(sub)).activityConfirmedAt).not.toBeNull()
    })

    it('handles a confirmed, a changed and a foreign session each by itself', async () => {
      const same = await open()
      const changed = await open()
      const elsewhere = await open({ machine: otherMachineId })
      const items = [todo('1', 'Read the plan')]
      await send(same, items)
      await send(changed, items)
      await prisma.execution.updateMany({
        where: { id: { in: [same, changed] } },
        data: { todosConfirmedAt: 1n },
      })
      const next = [todo('1', 'Read the plan', 'done')]

      const asked = await report([
        entry(same, { todos: await list(items, false) }),
        entry(changed, {
          todos: await list(next, false),
          activity: { text: 'Editing', kind: 'editing', at: Number(now()) },
        }),
        entry(elsewhere, { todos: await list(next) }),
      ])

      expect(
        asked.body.data.data.map((d: { state: string }) => d.state)
      ).toEqual(['confirmed', 'todos-needed', 'refused'])
      expect((await row(same)).todosConfirmedAt).toBeGreaterThan(1n)
      expect(await row(changed)).toMatchObject({
        todosConfirmedAt: 1n,
        sessionActivityText: 'Editing',
      })
      expect(await titles(elsewhere)).toEqual([])

      await send(changed, next)
      const stored = await row(changed)
      expect(stored.todoSource).toBe('tool')
      expect(stored.todosFingerprint).toBe(await todosFingerprint(next))
      expect(stored.assignedTasks[0]!.status).toBe('completed')
    })

    it('stores no secret, and keeps the fingerprint of what was sent', async () => {
      const id = await open()
      const items = [todo('1', 'Try sk-ant-api03-abcdefghijklmnop1234567890')]

      await send(id, items)

      expect((await titles(id))[0]).not.toContain('abcdefghijklmnop')
      expect((await row(id)).todosFingerprint).toBe(
        await todosFingerprint(items)
      )
    })

    it('refuses a request whose entries do not give their fingerprint', async () => {
      const good = await open()
      const bad = await open()

      const answered = await report([
        entry(good, { todos: await list([todo('1', 'Good')]) }),
        entry(bad, {
          todos: {
            fingerprint: await todosFingerprint([todo('1', 'Other')]),
            items: [todo('1', 'Bad')],
          },
        }),
      ])

      expect(answered.status).toBe(400)
      expect(answered.body.error.param).toBe('sessions.1.todos.fingerprint')
      expect(await titles(good)).toEqual([])
      expect(await titles(bad)).toEqual([])
    })

    it('agrees with the machine on a list with odd titles', async () => {
      const id = await open()
      const items = [
        todo('1', '  Read \t the   plan '),
        todo('2', `${'a'.repeat(299)}\u{1F600} tail`),
      ]

      await send(id, items)

      expect(await titles(id)).toEqual(['Read the plan', 'a'.repeat(299)])
      const again = await report([
        entry(id, { todos: await list(items, false) }),
      ])
      expect(again.body.data.data[0].state).toBe('confirmed')
    })

    it('refuses 201 entries by name', async () => {
      const id = await open()
      const items = Array.from({ length: 201 }, (_, i) =>
        todo(String(i), `Step ${i}`)
      )

      const answered = await report([entry(id, { todos: await list(items) })])

      expect(answered.status).toBe(400)
      expect(answered.body.error.param).toContain('sessions.0.todos.items')
    })

    it('keeps a record and its start through a new title, and two equal titles apart', async () => {
      const id = await open()
      await send(id, [
        todo('1', 'Read'),
        todo('2', 'Check'),
        todo('3', 'Write', 'in_progress'),
        todo('4', 'Check'),
      ])
      await prisma.runTask.updateMany({
        where: { assignedExecutionId: id, nativeKey: '3' },
        data: { startedAt: 5n },
      })
      const before = (await row(id)).assignedTasks

      await send(id, [
        todo('1', 'Read'),
        todo('2', 'Check'),
        todo('3', 'Write the route', 'in_progress'),
        todo('4', 'Check', 'in_progress'),
      ])

      const after = (await row(id)).assignedTasks
      expect(after.map((task) => task.id)).toEqual(before.map((t) => t.id))
      expect(after[2]).toMatchObject({
        title: 'Write the route',
        startedAt: 5n,
        status: 'in-progress',
      })
      // Two entries in progress are both stored.
      expect(after[3]!.status).toBe('in-progress')
      expect(after[3]!.startedAt).toBeGreaterThan(5n)
    })

    it('keeps a finished list that the tool cleared, and clears an open one', async () => {
      const finished = await open()
      const running = await open()
      await send(finished, [todo('1', 'Read', 'done')])
      await send(running, [todo('1', 'Read', 'done'), todo('2', 'Write')])

      await send(finished, [])
      await send(running, [])

      expect(await titles(finished)).toEqual(['Read'])
      expect((await row(finished)).todosFingerprint).toBe(
        await todosFingerprint([])
      )
      expect(await titles(running)).toEqual([])
    })

    it('keeps the list of the tool against a list by hand, and takes its links', async () => {
      const lead = await open()
      const worker = await open({ parent: lead, machine: null })
      const items = Array.from({ length: 24 }, (_, i) =>
        todo(String(i), `Step ${i}`)
      )
      await send(lead, items)

      const updated = await request(app)
        .post(`${base}/delivery/agent-sessions/${lead}/update`)
        .set({
          ...key,
          'x-876-machine-token': token,
          'x-876-agent-session': lead,
          'x-issue-actor-type': 'agent',
        })
        .send({
          tasks: [
            { title: 'Step 3', status: 'done', workerExecutionIds: [worker] },
            ...[0, 1, 2, 99].map((i) => ({
              title: `Step ${i}`,
              status: 'done',
            })),
          ],
        })

      expect(updated.body.error).toBeNull()
      expect(updated.body.data.todosIgnored).toBe(true)
      const stored = await row(lead)
      expect(stored.assignedTasks).toHaveLength(24)
      expect(stored.assignedTasks[3]!.status).toBe('pending')
      expect((await row(worker)).taskId).toBe(stored.assignedTasks[3]!.id)
    })

    it('opens a chat again that was ended only because its machine was silent', async () => {
      const items = [todo('1', 'Read'), todo('2', 'Write', 'in_progress')]
      const lose = async (id: string, runtimeStatus: string) => {
        await send(id, items)
        await prisma.execution.update({
          where: { id },
          data: {
            status: 'canceled',
            sessionOutcome: 'canceled',
            finishedAt: now(),
            reportSummary: 'Lost',
          },
        })
        await prisma.executionRuntimeBinding.update({
          where: { executionId: id },
          data: { runtimeStatus },
        })
        await prisma.runTask.updateMany({
          where: { assignedExecutionId: id },
          data: { status: 'skipped' },
        })
      }
      const silent = await open()
      const stopped = await open()
      const replaced = await open()
      const successor = await open()
      const worker = await open()
      await lose(silent, 'lost')
      await lose(stopped, 'cancelled')
      await lose(replaced, 'lost')
      await lose(worker, 'lost')
      await prisma.execution.updateMany({
        where: { id: { in: [replaced, successor] } },
        data: { nativeRef: `claude:${suffix}` },
      })
      await prisma.executionRuntimeBinding.update({
        where: { executionId: worker },
        data: { authority: 'projects' },
      })
      const todos = await list(items, false)

      const answered = await report(
        [silent, stopped, replaced, worker].map((id) => entry(id, { todos }))
      )

      expect(
        answered.body.data.data.map((d: { state: string }) => d.state)
      ).toEqual(['todos-needed', 'refused', 'refused', 'refused'])
      expect(await row(silent)).toMatchObject({
        status: 'running',
        finishedAt: null,
        sessionOutcome: null,
        reportSummary: null,
        runtimeBinding: { runtimeStatus: 'running' },
      })
      await send(silent, items)
      expect(
        (await row(silent)).assignedTasks.map((task) => task.status)
      ).toEqual(['pending', 'in-progress'])
    })

    it('takes the states that go along in the heartbeat of the machine', async () => {
      const id = await open()
      const todos = await list([todo('1', 'Read')], false)
      const beat = (sessionStates?: unknown[]) =>
        request(app)
          .post(`${base}/delivery/machines/${machineId}/heartbeat`)
          .set({ 'x-876-machine-token': token })
          .send(sessionStates ? { sessionStates } : {})

      const answered = await beat([entry(id, { todos, activity: null })])

      expect(answered.body.data.sessionStates).toEqual([
        { session: id, state: 'todos-needed' },
      ])
      expect((await row(id)).activityConfirmedAt).not.toBeNull()
      expect((await beat()).body.data).not.toHaveProperty('sessionStates')
    })

    it('takes no report without the key of this machine', async () => {
      const id = await open()
      const before = await row(id)

      const refused = [
        await report([entry(id)], null),
        await report([entry(id)], otherToken),
        await request(app)
          .post(url)
          .set({ ...key, 'x-actor-user-id': 'user_states' })
          .send({ sessions: [entry(id)] }),
      ]

      expect(refused.map((response) => response.status)).toEqual([
        403, 403, 403,
      ])
      expect(await row(id)).toEqual(before)
    })

    it('counts no refused call as activity', async () => {
      const id = await open()
      const secret = await open({ secret: true, machine: null })
      const before = await row(id)
      const headers = {
        ...key,
        'x-876-agent-session': id,
        'x-issue-actor-type': 'agent',
      }

      // The Project check refuses a session of a private Project of others.
      const refused = await request(app)
        .get(`${base}/delivery/agent-sessions/${secret}`)
        .set(headers)
      expect([403, 404]).toContain(refused.status)
      await new Promise((resolve) => setTimeout(resolve, 300))
      expect(await row(id)).toEqual(before)

      const answered = await request(app)
        .get(`${base}/delivery/agent-sessions/${id}`)
        .set(headers)
      expect(answered.status).toBe(200)
      await vi.waitFor(async () => {
        expect((await row(id)).lastServerActivityAt).toBeGreaterThan(
          before.lastServerActivityAt!
        )
      })
      // A call of the session is no proof that its process runs.
      expect((await row(id)).runtimeBinding).toEqual(before.runtimeBinding)
    })

    it('reads and confirms 100 equal sessions with at most five statements', async () => {
      const items = [todo('1', 'Read the plan', 'in_progress')]
      const ids: string[] = []
      for (let i = 0; i < 100; i += 1) ids.push(await open())
      const todos = await list(items, false)
      await prisma.execution.updateMany({
        where: { id: { in: ids } },
        data: { todoSource: 'tool', todosFingerprint: todos.fingerprint },
      })
      const sessions = ids.map((id) => entry(id, { todos, activity: null }))

      for (const size of [20, 100]) {
        const statements: string[] = []
        const count = (event: { query: string }) => {
          if (!/^(BEGIN|COMMIT|DEALLOCATE|ROLLBACK|SET )/.test(event.query))
            statements.push(event.query)
        }
        const { Client } = await import('pg')
        const original = Client.prototype.query
        const spy = vi
          .spyOn(Client.prototype, 'query')
          .mockImplementation(function (this: unknown, ...args: never[]) {
            const first = args[0] as string | { text: string }
            count({ query: typeof first === 'string' ? first : first.text })
            return Reflect.apply(original, this, args)
          } as never)
        const started = performance.now()
        const answered = await report(sessions.slice(0, size))
        const took = performance.now() - started
        spy.mockRestore()

        expect(
          answered.body.data.data.every(
            (d: { state: string }) => d.state === 'confirmed'
          )
        ).toBe(true)
        process.stderr.write(
          `session-states: ${size} equal sessions, ${statements.length} statements, ${took.toFixed(0)} ms\n`
        )
        expect(statements.length).toBeGreaterThan(0)
        expect(statements.length).toBeLessThanOrEqual(5)
      }
    })
  }
)
