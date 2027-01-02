import { createHash, randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import request from 'supertest'
import { createApp } from '../../../application.js'
import { prisma, disconnectDb } from '../../../db/index.js'
import { createIssueFixture } from '../../../test/issue-fixture.js'
import { issueDelegationToken } from '../../delivery/delivery.delegation-service.js'

vi.mock('../../../platform/team-identity.js', async (importOriginal) => ({
  ...(await importOriginal<
    typeof import('../../../platform/team-identity.js')
  >()),
  resolveTeamFlags: async () => new Set(),
}))

const sha = (value: string) => createHash('sha256').update(value).digest('hex')
const now = () => BigInt(Math.floor(Date.now() / 1000))

/** The row version: it changes on every write, even one that changes nothing. */
async function version(table: string, id: string) {
  const rows = await prisma.$queryRawUnsafe<{ version: string }[]>(
    `SELECT xmin::text AS version FROM ${table} WHERE id = $1`,
    id
  )
  return rows[0]!.version
}

describe.runIf(process.env.PROJECTS_DELIVERY_DB_TESTS === '1')(
  'polling a session, and moving only clocks when nothing changed',
  () => {
    const suffix = randomUUID().replaceAll('-', '')
    const tenantId = `prjten_${suffix}`
    const organizationId = `org_${suffix}`
    const otherOrganizationId = `org_other_${suffix}`
    const projectId = `prj_${suffix}`
    const issueId = `iss_${suffix}`
    const runId = `imprun_${suffix}`
    const otherRunId = `imprun_other_${suffix}`
    const parentId = `agex_parent_${suffix}`
    const workerId = `agex_worker_${suffix}`
    const endedId = `agex_ended_${suffix}`
    const strangerId = `agex_stranger_${suffix}`
    const machineId = `mach_${suffix}`
    const machineToken = `machine-token-${suffix}`
    const observerToken = `pjot_${suffix}`
    const app = createApp()
    const base = `/v1/organizations/${organizationId}`
    const session = (id: string, organization = organizationId) =>
      `/v1/organizations/${organization}/delivery/agent-sessions/${id}`
    const service = { 'x-876-service-token': 'scoped-test-token' }
    let workerToken: string
    const worker = () => ({ authorization: `Bearer ${workerToken}` })

    beforeAll(async () => {
      const at = now()
      const stamp = { createdAt: at, updatedAt: at }
      await prisma.tenant.create({
        data: { id: tenantId, organizationId, ...stamp },
      })
      await prisma.tenant.create({
        data: {
          id: `prjten_other_${suffix}`,
          organizationId: otherOrganizationId,
          ...stamp,
        },
      })
      await prisma.project.create({
        data: {
          id: projectId,
          tenantId,
          key: 'POLL',
          slug: suffix,
          name: 'Polling',
          ...stamp,
        },
      })
      await createIssueFixture({
        data: {
          id: issueId,
          tenantId,
          projectId,
          number: 1,
          identifier: 'POLL-1',
          title: 'Polled work',
          ...stamp,
        },
      })
      for (const [id, number] of [
        [runId, 1],
        [otherRunId, 2],
      ] as const)
        await prisma.run.create({
          data: {
            id,
            tenantId,
            projectId,
            issueId,
            number,
            title: `Run ${number}`,
            targets: [],
            status: 'implementing',
            executionPattern: 'direct',
            ...stamp,
          },
        })
      for (const [id, run, parent] of [
        [parentId, runId, null],
        [workerId, runId, parentId],
        [endedId, runId, parentId],
        [strangerId, otherRunId, null],
      ] as const)
        await prisma.execution.create({
          data: {
            id,
            tenantId,
            runId: run,
            parentExecutionId: parent,
            delegationDepth: parent ? 1 : 0,
            role: parent ? 'implementer' : 'orchestrator',
            status: 'running',
            harnessKey: 'codex',
            sessionTitle: 'Polled session',
            sessionStage: 'implementing',
            startedAt: at,
            lastServerActivityAt: at,
            lastSessionUpdateAt: at,
            ...stamp,
          },
        })
      await prisma.executionRuntimeBinding.create({
        data: {
          executionId: workerId,
          tenantId,
          provider: 'local',
          authority: 'observed',
          runtimeStatus: 'running',
          runtimeUpdatedAt: at,
          heartbeatAt: at,
        },
      })
      await prisma.runTask.create({
        data: {
          id: `tsk_${suffix}`,
          tenantId,
          projectId,
          issueId,
          title: 'Write the test',
          activeForm: 'Writing the test',
          status: 'in-progress',
          position: 0,
          assignedExecutionId: workerId,
          createdByExecutionId: workerId,
          startedAt: at,
          ...stamp,
        },
      })
      await prisma.machine.create({
        data: {
          id: machineId,
          tenantId,
          label: 'box',
          osFingerprint: 'fp',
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
      const observerId = `obs_${suffix}`
      await prisma.runtimeObserverInstance.create({
        data: {
          id: observerId,
          tenantId,
          projectId,
          adapterInstanceId: observerId,
          externalSessionId: `ext_${suffix}`,
          harnessKey: 'codex',
          health: 'healthy',
          startedAt: at,
          ...stamp,
        },
      })
      await prisma.runtimeObserverCredential.create({
        data: {
          id: `roc_${suffix}`,
          tenantId,
          observerInstanceId: observerId,
          tokenHash: sha(observerToken),
          scopes: ['runtime:ingest'],
          expiresAt: at + 3600n,
          createdAt: at,
        },
      })
      await prisma.runtimeSessionBinding.create({
        data: {
          id: `rsb_${suffix}`,
          tenantId,
          projectId,
          externalSessionId: `ext_${suffix}`,
          executionId: workerId,
          bindingGeneration: 1,
          observerInstanceId: observerId,
          boundAt: at,
        },
      })
      const issued = await issueDelegationToken(organizationId, workerId, {})
      if (issued.error) throw new Error(issued.error.message)
      workerToken = issued.data.token
    }, 60_000)

    afterAll(async () => {
      await disconnectDb()
    })

    it('answers the state alone under its revision', async () => {
      const whole = await request(app).get(session(workerId)).set(service)
      const small = await request(app)
        .get(`${session(workerId)}?view=status`)
        .set(service)

      expect(small.status).toBe(200)
      expect(small.body.data).toMatchObject({
        object: 'agent_session_status',
        id: workerId,
        runId,
        parentId,
        currentTask: 'Writing the test',
        quotaWait: null,
      })
      expect(small.headers.etag).toBe(`"${small.body.data.revision}"`)
      expect(small.text.length).toBeLessThan(whole.text.length / 2)
    })

    it.each(['', '?view=status'])(
      'answers 304 to %s until the session changes',
      async (query) => {
        const url = `${session(workerId)}${query}`
        const first = await request(app).get(url).set(worker())
        const tag = first.headers.etag!
        const known = (value: string) =>
          request(app).get(url).set(worker()).set('if-none-match', value)

        // A proxy that compresses the answer weakens the tag.
        for (const value of [tag, `W/${tag}`, `"other", ${tag}`]) {
          const again = await known(value)
          expect(again.status).toBe(304)
          expect(again.text).toBe('')
          expect(again.headers.etag).toBe(tag)
        }

        const stage =
          first.body.data.stage === 'verifying' ? 'reviewing' : 'verifying'
        await request(app)
          .post(`${session(workerId)}/update`)
          .set(worker())
          .send({ stage })
          .expect(200)
        const changed = await known(tag)
        expect(changed.status).toBe(200)
        expect(changed.body.data.stage).toBe(stage)
        expect(changed.headers.etag).not.toBe(tag)
      }
    )

    it('refuses a view it does not have', async () => {
      const answer = await request(app)
        .get(`${session(workerId)}?view=everything`)
        .set(service)
      expect(answer.status).toBe(400)
      expect(answer.body.error.param).toBe('view')
    })

    it("does not show one organization's session to another", async () => {
      for (const query of ['', '?view=status']) {
        const answer = await request(app)
          .get(`${session(workerId, otherOrganizationId)}${query}`)
          .set(service)
        expect(answer.status).toBe(404)
        expect(answer.body.data).toBeNull()
      }
    })

    it('lets a worker read its own Run and nothing else, in either view', async () => {
      const own = await request(app)
        .get(`${session(parentId)}?view=status`)
        .set(worker())
      expect(own.status).toBe(200)

      const open = await request(app)
        .get(`${session(strangerId)}?view=status`)
        .set(service)
      for (const query of ['', '?view=status']) {
        const answer = await request(app)
          .get(`${session(strangerId)}${query}`)
          .set(worker())
          // Knowing the current tag must not turn a refusal into a 304.
          .set('if-none-match', open.headers.etag!)
        expect(answer.status).toBe(403)
        expect(answer.body.data ?? null).toBeNull()
      }
    })

    it('moves only the clocks of a session that reports nothing new', async () => {
      const input = {
        stage: 'verifying',
        note: 'Same note',
        activity: { text: 'Reading files', kind: 'reading', source: 'tool' },
        tasks: [{ title: 'Write the test', status: 'in_progress' }],
      }
      const update = () =>
        request(app)
          .post(`${session(workerId)}/update`)
          .set(worker())
          .send(input)
          .expect(200)
      const stored = () =>
        prisma.execution.findUniqueOrThrow({ where: { id: workerId } })
      await update()
      const past = now() - 600n
      await prisma.execution.update({
        where: { id: workerId },
        data: {
          lastServerActivityAt: past,
          lastSessionUpdateAt: past,
          sessionActivityAt: past,
          updatedAt: past,
        },
      })
      await prisma.executionRuntimeBinding.update({
        where: { executionId: workerId },
        data: { heartbeatAt: past, runtimeUpdatedAt: past },
      })
      const before = await stored()
      const task = await version('projects_run_tasks', `tsk_${suffix}`)

      const repeated = await update()

      expect(repeated.body.data.note).toBe('Same note')
      expect(repeated.body.data.state).toBe('active')
      const { lastServerActivityAt, lastSessionUpdateAt, sessionActivityAt } =
        await stored()
      for (const clock of [
        lastServerActivityAt,
        lastSessionUpdateAt,
        sessionActivityAt,
      ])
        expect(clock! > past + 500n).toBe(true)
      expect(await stored()).toEqual({
        ...before,
        lastServerActivityAt,
        lastSessionUpdateAt,
        sessionActivityAt,
      })
      expect(await version('projects_run_tasks', `tsk_${suffix}`)).toBe(task)
      const binding = await prisma.executionRuntimeBinding.findUniqueOrThrow({
        where: { executionId: workerId },
      })
      // A call is no proof of a running process; only the machine reports that.
      expect(binding.heartbeatAt).toBe(past)
    })

    it('refuses an unchanged update of a session that has ended', async () => {
      await prisma.execution.update({
        where: { id: endedId },
        data: { finishedAt: now(), sessionOutcome: 'completed' },
      })
      const answer = await request(app)
        .post(`${session(endedId)}/update`)
        .set(service)
        .send({ stage: 'implementing' })
      expect(answer.status).toBe(409)
      expect(answer.body.error.code).toBe('agent-sessions/ended')
    })

    it('keeps both of two updates sent at once', async () => {
      await prisma.execution.update({
        where: { id: workerId },
        data: { sessionStage: 'verifying' },
      })
      const stages = () =>
        prisma.deliveryEvent.count({
          where: {
            tenantId,
            executionId: workerId,
            eventType: 'execution.stage-changed',
          },
        })
      const before = await stages()
      const send = (body: object) =>
        request(app)
          .post(`${session(workerId)}/update`)
          .set(worker())
          .send(body)

      const answers = await Promise.all([
        send({ note: 'First of two' }),
        send({ stage: 'reviewing' }),
        send({ stage: 'reviewing' }),
      ])

      expect(answers.map((answer) => answer.status)).toEqual([200, 200, 200])
      const stored = await prisma.execution.findUniqueOrThrow({
        where: { id: workerId },
      })
      expect(stored.sessionNote).toBe('First of two')
      expect(stored.sessionStage).toBe('reviewing')
      expect((await stages()) - before).toBe(1)
    })

    it('moves only the clock of a machine that reports nothing new', async () => {
      const beat = (body: object) =>
        request(app)
          .post(`${base}/delivery/machines/${machineId}/heartbeat`)
          .set('x-876-machine-token', machineToken)
          .send(body)
          .expect(200)
      const processes = [
        {
          pid: 42,
          startTime: '1',
          harness: 'codex',
          parents: [],
          cwd: null,
          cpuPercent: null,
          rssBytes: null,
          account: null,
          executionId: workerId,
          protected: false,
          protectedReason: null,
        },
      ]
      const where = { tenantId_id: { tenantId, id: machineId } }
      const stored = () => prisma.machine.findUniqueOrThrow({ where })
      await beat({ processes })
      const past = now() - 5n
      await prisma.machine.update({
        where,
        data: { lastHeartbeatAt: past, updatedAt: past },
      })
      const before = await stored()

      await beat({ processes })

      const { lastHeartbeatAt, updatedAt } = await stored()
      // Even a repeat a few seconds later moves the clock lost detection reads.
      expect(lastHeartbeatAt! > past).toBe(true)
      expect(await stored()).toEqual({ ...before, lastHeartbeatAt, updatedAt })

      await beat({ processes: [] })
      expect((await stored()).observedProcesses).toEqual([])
    })

    it('answers a machine with its commands, repositories, warm threads and claims', async () => {
      const at = now()
      const beat = async () =>
        (
          await request(app)
            .post(`${base}/delivery/machines/${machineId}/heartbeat`)
            .set('x-876-machine-token', machineToken)
            .send({ sampledAt: Number(at) })
            .expect(200)
        ).body.data
      const empty = await beat()
      expect(empty).toMatchObject({
        draining: false,
        repositories: [],
        commands: [],
        acceptedT3Executions: [],
      })
      await prisma.repository.create({
        data: {
          id: `repo_${suffix}`,
          tenantId,
          name: 'polled',
          url: 'https://git.example.test/polled',
          createdAt: at,
          updatedAt: at,
        },
      })
      await prisma.machineCommand.create({
        data: {
          id: `mcmd_${suffix}`,
          tenantId,
          machineId,
          kind: 'stop',
          pid: 42,
          startTime: '1',
          requestedBy: parentId,
          requestedAt: at,
        },
      })
      const accepted = `agex_accepted_${suffix}`
      await prisma.execution.create({
        data: {
          id: accepted,
          tenantId,
          runId,
          delegationDepth: 0,
          role: 'implementer',
          status: 'completed',
          accepted: true,
          createdAt: at,
          updatedAt: at,
        },
      })
      await prisma.executionRuntimeBinding.create({
        data: {
          executionId: accepted,
          tenantId,
          provider: 't3',
          authority: 'projects',
          machineId,
          threadRef: 'thr_1',
          runtimeStatus: 'exited',
        },
      })
      await prisma.uncommittedWork.create({
        data: {
          id: `ucw_${suffix}`,
          tenantId,
          machineId,
          checkout: '/srv/work',
          repository: 'git.example.test/polled',
          branch: 'main',
          paths: ['a.ts'],
          reportedAt: at,
        },
      })

      const answer = await beat()

      expect(answer.repositories).toEqual([
        { id: `repo_${suffix}`, url: 'https://git.example.test/polled' },
      ])
      expect(answer.commands).toEqual([
        {
          id: `mcmd_${suffix}`,
          kind: 'stop',
          runId: null,
          pid: 42,
          startTime: '1',
          requestedBy: parentId,
          requestedAt: Number(at),
        },
      ])
      expect(answer.acceptedT3Executions).toEqual([
        {
          executionId: accepted,
          organizationId: tenantId,
          threadRef: 'thr_1',
          runRef: null,
          environmentUrl: null,
        },
      ])
      expect(answer.claimsVersion).not.toBe(empty.claimsVersion)
      const command = await prisma.machineCommand.findUniqueOrThrow({
        where: { id: `mcmd_${suffix}` },
      })
      expect(command.deliveredAt).not.toBeNull()
      // An unanswered command is told again, and stays delivered when it was.
      expect((await beat()).commands).toEqual(answer.commands)
      expect(
        await prisma.machineCommand.findUniqueOrThrow({
          where: { id: `mcmd_${suffix}` },
        })
      ).toEqual(command)
    })

    describe('a process heartbeat', () => {
      const beat = (id = workerId) =>
        request(app)
          .post(`${base}/delivery/executions/${id}/runtime-update`)
          .set(service)
          .send({ heartbeat: true })
      const binding = () =>
        prisma.executionRuntimeBinding.findUniqueOrThrow({
          where: { executionId: workerId },
        })
      const silentFor = async (seconds: bigint) => {
        const at = now() - seconds
        await prisma.executionRuntimeBinding.update({
          where: { executionId: workerId },
          data: { heartbeatAt: at, runtimeStatus: 'running' },
        })
        return at
      }

      it('moves the heartbeat and renews an open dispatch request, and nothing else', async () => {
        const at = now()
        const past = await silentFor(300n)
        const item = `rdi_${suffix}`
        await prisma.runDispatchItem.create({
          data: {
            id: item,
            tenantId,
            runId,
            parentExecutionId: parentId,
            issueId,
            taskId: workerId,
            briefId: `impbrf_${suffix}`,
            spec: {},
            policy: {},
            state: 'reserved',
            reasonCode: 'MACHINE_AT_CAPACITY',
            leaseExpiresAt: past,
            createdAt: past,
            updatedAt: past,
          },
        })
        await prisma.runDispatchAttempt.create({
          data: {
            id: `rda_${suffix}`,
            tenantId,
            itemId: item,
            attemptNumber: 1,
            leaseId: 'lease',
            harness: 'codex',
            startedAt: past,
            heartbeatAt: past,
            leaseExpiresAt: past,
          },
        })
        const execution = await version('projects_executions', workerId)
        const before = await binding()

        const answer = await beat().expect(200)

        expect(answer.body.data).toEqual({ updated: true })
        const { heartbeatAt } = await binding()
        expect(heartbeatAt! >= at).toBe(true)
        expect(await binding()).toEqual({ ...before, heartbeatAt })
        expect(await version('projects_executions', workerId)).toBe(execution)
        const renewed = await prisma.runDispatchItem.findUniqueOrThrow({
          where: { id: item },
          include: { attempts: true },
        })
        expect(renewed).toMatchObject({ state: 'running', reasonCode: null })
        expect(renewed.leaseExpiresAt! > at).toBe(true)
        expect(renewed.attempts[0]!.heartbeatAt).toBe(heartbeatAt)
        expect(renewed.attempts[0]!.leaseExpiresAt).toBe(renewed.leaseExpiresAt)
      })

      it('writes nothing when the last one is under ten seconds old', async () => {
        const recent = await silentFor(3n)
        await beat().expect(200)
        expect((await binding()).heartbeatAt).toBe(recent)
      })

      it('never revives a lost process or a canceled Execution', async () => {
        const past = await silentFor(300n)
        await prisma.executionRuntimeBinding.update({
          where: { executionId: workerId },
          data: { runtimeStatus: 'lost' },
        })
        expect((await beat()).body.error.code).toBe(
          'projects/runtime-status-terminal'
        )
        await silentFor(300n)
        await prisma.execution.update({
          where: { id: workerId },
          data: { status: 'canceled' },
        })
        expect((await beat()).body.error.code).toBe(
          'projects/runtime-status-terminal'
        )
        expect((await binding()).heartbeatAt! <= past + 5n).toBe(true)
        await prisma.execution.update({
          where: { id: workerId },
          data: { status: 'running' },
        })
      })

      it('answers an unknown Execution as before', async () => {
        expect((await beat('agex_none')).status).toBe(404)
      })
    })

    it('counts and folds a batch of runtime events', async () => {
      const events = ['tool.started', 'tool.completed', 'tool.completed'].map(
        (kind, index) => ({
          sourceEventId: `evt-${index}`,
          credentialId: `roc_${suffix}`,
          occurredAt: Number(now()),
          organizationId,
          externalSessionId: `ext_${suffix}`,
          harnessKey: 'codex',
          source: 'hook',
          kind,
          safeAttributes: { toolName: 'Edit' },
        })
      )
      const send = () =>
        request(app)
          .post(`${base}/runtime/events`)
          .set('authorization', `Bearer ${observerToken}`)
          .send({ events })

      const first = await send()
      const second = await send()

      expect(first.status).toBe(202)
      expect(
        first.body.data.map((entry: { duplicate: boolean }) => entry.duplicate)
      ).toEqual([false, false, false])
      expect(
        second.body.data.map((entry: { duplicate: boolean }) => entry.duplicate)
      ).toEqual([true, true, true])
      const observer = await prisma.runtimeObserverInstance.findUniqueOrThrow({
        where: { id: `obs_${suffix}` },
      })
      expect(observer.recognizedEventCount).toBe(3)
      expect(observer.recognizedClassCounts).toEqual({
        'tool.started': 1,
        'tool.completed': 2,
      })
      const projection =
        await prisma.executionRuntimeProjection.findUniqueOrThrow({
          where: { executionId: workerId },
        })
      expect(projection.currentActivity).toContain('Edit')
    })

    it('attaches the events of a batch to the turn open when each happened', async () => {
      const kinds = [
        'tool.started',
        'turn.started',
        'tool.started',
        'tool.started',
        'turn.completed',
        'tool.started',
      ]
      const answer = await request(app)
        .post(`${base}/runtime/events`)
        .set('authorization', `Bearer ${observerToken}`)
        .send({
          events: kinds.map((kind, index) => ({
            sourceEventId: `turn-evt-${index}`,
            credentialId: `roc_${suffix}`,
            occurredAt: Number(now()),
            organizationId,
            externalSessionId: `ext_${suffix}`,
            harnessKey: 'codex',
            source: 'hook',
            kind,
            turnId: 'native-turn',
            safeAttributes: {},
          })),
        })
        .expect(202)
      const turn = await prisma.executionTurn.findFirstOrThrow({
        where: { tenantId, nativeTurnId: 'native-turn' },
      })
      expect(turn.endedAt).not.toBeNull()
      expect(
        answer.body.data.map((entry: { turnId: string | null }) => entry.turnId)
      ).toEqual([null, turn.id, turn.id, turn.id, turn.id, null])
    })

    it('closes in one batch what an earlier one opened, and what it opened itself', async () => {
      const at = Number(now())
      const send = async (
        events: { kind: string; item: string; after?: number }[]
      ) =>
        (
          await request(app)
            .post(`${base}/runtime/events`)
            .set('authorization', `Bearer ${observerToken}`)
            .send({
              events: events.map(({ kind, item, after = 0 }) => ({
                sourceEventId: `${kind}-${item}`,
                credentialId: `roc_${suffix}`,
                occurredAt: at + after,
                organizationId,
                externalSessionId: `ext_${suffix}`,
                harnessKey: 'codex',
                source: 'hook',
                kind,
                nativeItemId: item,
                safeAttributes: { toolName: 'Edit', model: 'm', tokensIn: 7 },
              })),
            })
            .expect(202)
        ).body.data.map((entry: { itemId: string }) => entry.itemId) as string[]
      const [tool] = await send([{ kind: 'tool.started', item: 'call' }])

      const [closed, opened, answered] = await send([
        { kind: 'tool.failed', item: 'call', after: 3 },
        { kind: 'model.started', item: 'response' },
        { kind: 'model.completed', item: 'response', after: 2 },
      ])

      expect(closed).toBe(tool)
      expect(answered).toBe(opened)
      const items = await prisma.executionItem.findMany({
        where: { tenantId, id: { in: [tool!, opened!] } },
        include: { modelCall: true },
      })
      expect(items.find((item) => item.id === tool)).toMatchObject({
        status: 'failed',
        startedAt: BigInt(at),
        endedAt: BigInt(at + 3),
        modelCall: null,
      })
      expect(items.find((item) => item.id === opened)).toMatchObject({
        status: 'completed',
        endedAt: BigInt(at + 2),
        modelCall: { tokensIn: 7 },
      })
    })
  }
)
