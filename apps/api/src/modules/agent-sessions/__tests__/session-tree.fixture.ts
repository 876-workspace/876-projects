import { prisma } from '../../../db/index.js'
import { Prisma } from '../../../db/generated/prisma/client.js'
import { createIssueFixture } from '../../../test/issue-fixture.js'

/** A seeded generator, so a failing comparison can be repeated. */
function seeded(seed: number) {
  let state = seed
  const next = () => {
    state = (state * 1_664_525 + 1_013_904_223) % 4_294_967_296
    return state / 4_294_967_296
  }
  return {
    chance: (probability: number) => next() < probability,
    int: (max: number) => Math.floor(next() * max),
    pick: <T>(values: readonly T[]): T =>
      values[Math.floor(next() * values.length)]!,
  }
}

/** Ids look like the generated ones: a prefix and fixed-width lower-case hex. */
const hex = (prefix: string, tenant: string, value: number) =>
  `${prefix}_${tenant}${value.toString(16).padStart(8, '0')}`

export type SessionTreeFixture = {
  tenantId: string
  organizationId: string
  projectIds: [string, string]
  /** The Run with `size` executions over three levels. */
  runId: string
  rootId: string
  /** The first worker under the root, which has workers of its own. */
  workerId: string
  /** The first worker of that worker. */
  leafId: string
  nativeRef: string
  issueKey: string
  executionIds: string[]
}

/**
 * A tenant with one large Run over three levels and `otherRuns` smaller ones.
 * Every input a session shows is present: reports of each kind, access
 * requests, stage events, runtime items and events with archived payloads,
 * Brief attempts, linked tasks, bindings in each state and broken lineage.
 */
export async function createSessionTreeFixture(options: {
  /** Two lower-case hex characters that keep parallel fixtures apart. */
  tenant: string
  now: number
  size: number
  otherRuns?: number
  eventsPerExecution?: number
}): Promise<SessionTreeFixture> {
  const { tenant, size } = options
  const otherRuns = options.otherRuns ?? 8
  const eventsPerExecution = options.eventsPerExecution ?? 12
  const random = seeded(size * 31 + otherRuns)
  const now = BigInt(options.now)
  const id = (prefix: string, value: number) => hex(prefix, tenant, value)
  const tenantId = id('tnt', 1)
  const organizationId = id('org', 1)
  const projectIds: [string, string] = [id('prj', 1), id('prj', 2)]
  const base = { tenantId, createdAt: now - 90_000n, updatedAt: now }

  await deleteSessionTreeFixture(tenantId)
  await prisma.tenant.create({
    data: {
      id: tenantId,
      organizationId,
      createdAt: base.createdAt,
      updatedAt: now,
    },
  })
  await prisma.project.createMany({
    data: projectIds.map((projectId, index) => ({
      ...base,
      id: projectId,
      name: `Project ${index}`,
      key: `${tenant.toUpperCase()}P${index}`,
      slug: `${tenant}-p${index}`,
    })),
  })
  await prisma.goal.create({
    data: {
      ...base,
      id: id('goal', 1),
      projectId: projectIds[0],
      key: 'reads',
      name: 'Cheaper reads',
    },
  })
  const issueIds: string[] = []
  for (let index = 0; index < 4; index++) {
    issueIds.push(id('iss', index))
    await createIssueFixture({
      data: {
        ...base,
        id: id('iss', index),
        projectId: projectIds[index === 3 ? 1 : 0],
        number: index + 1,
        identifier: `${tenant.toUpperCase()}-${index + 1}`,
        title: `Issue ${index}`,
        ...(index === 0 ? { goalId: id('goal', 1) } : {}),
        ...(index === 2
          ? {
              creatorActorType: 'system',
              creatorActorId: 'agent-sessions:standing',
            }
          : {}),
      },
    })
  }
  const runCount = otherRuns + 1
  await prisma.run.createMany({
    data: Array.from({ length: runCount }, (_, index) => ({
      ...base,
      id: id('run', index),
      // Run 0 is the large one; the rest rotate over the other Issues.
      issueId: issueIds[index === 0 ? 0 : 1 + (index % 3)]!,
      projectId: projectIds[index !== 0 && index % 3 === 2 ? 1 : 0],
      number: index + 1,
      title: `Run ${index}`,
      status: index !== 0 && index % 5 === 4 ? 'completed' : 'implementing',
      targets: [],
    })),
  })
  await prisma.runStep.createMany({
    data: Array.from({ length: 12 }, (_, index) => ({
      ...base,
      id: id('step', index),
      runId: id('run', index < 8 ? 0 : 1),
      key: `step-${index}`,
      title: `Step ${index}`,
      position: index,
      completionCriteria: index % 2 ? ['It works'] : Prisma.DbNull,
      startedAt: index % 3 ? now - 500n : null,
    })),
  })
  await prisma.brief.createMany({
    data: Array.from({ length: 12 }, (_, index) => ({
      ...base,
      id: id('brief', index),
      runId: id('run', index < 8 ? 0 : 1),
      key: `brief-${index}`,
      // A worker without a step of its own shows its Brief's.
      stepId: id('step', index),
      // Two Briefs share a title, so siblings have to fall through to another name.
      title: `Brief ${index % 5}`,
      bodyMarkdown: 'Body',
      scopePaths: [],
      forbiddenPaths: [],
    })),
  })
  await prisma.briefRevision.createMany({
    data: Array.from({ length: 12 }, (_, index) => ({
      id: id('brev', index),
      tenantId,
      briefId: id('brief', index),
      revision: 1,
      title: `Brief ${index % 5}`,
      bodyMarkdown: 'Body',
      scopePaths: [],
      forbiddenPaths: [],
      createdAt: base.createdAt,
    })),
  })

  // Lineage: a root, about a twelfth of the Run under it, the rest under those.
  type Node = {
    index: number
    runIndex: number
    parent: number | null
    depth: number
  }
  const nodes: Node[] = []
  const workers = Math.max(1, Math.round(size / 13))
  for (let index = 0; index < size; index++)
    nodes.push({
      index,
      runIndex: 0,
      parent:
        index === 0 ? null : index <= workers ? 0 : 1 + ((index - 1) % workers),
      depth: index === 0 ? 0 : index <= workers ? 1 : 2,
    })
  for (let run = 1; run < runCount; run++) {
    const rootIndex = nodes.length
    nodes.push({ index: rootIndex, runIndex: run, parent: null, depth: 0 })
    for (let child = 0; child < 5; child++)
      nodes.push({
        index: nodes.length,
        runIndex: run,
        parent: rootIndex,
        depth: 1,
      })
    // A second top-level session on the same Run, and one with broken lineage.
    nodes.push({ index: nodes.length, runIndex: run, parent: null, depth: 0 })
    nodes.push({ index: nodes.length, runIndex: run, parent: null, depth: 1 })
  }
  // A worker of the large Run whose work sits on another Run, and its worker.
  if (runCount > 1) {
    nodes.push({ index: nodes.length, runIndex: 1, parent: 1, depth: 2 })
    nodes.push({
      index: nodes.length,
      runIndex: 1,
      parent: nodes.length - 1,
      depth: 3,
    })
  }
  const executionId = (index: number) => id('exec', index)
  const isFixed = (node: Node) => node.runIndex === 0 && node.index <= 1
  const endedNodes = new Set(
    nodes
      .filter((node) => !isFixed(node) && random.chance(0.45))
      .map((node) => node.index)
  )
  await prisma.execution.createMany({
    data: nodes.map((node) => {
      const ended = endedNodes.has(node.index)
      const age = BigInt(random.int(80_000))
      const startedAt = isFixed(node) ? now - 4_000n : now - age
      const briefIndex =
        node.parent !== null && node.runIndex <= 1 && random.chance(0.6)
          ? node.runIndex === 0
            ? random.int(8)
            : 8 + random.int(4)
          : null
      const activity = random.chance(0.7)
      const longGone = ended && random.chance(0.2)
      return {
        ...base,
        id: executionId(node.index),
        runId: id('run', node.runIndex),
        parentExecutionId:
          node.parent === null ? null : executionId(node.parent),
        delegationDepth: node.depth,
        role:
          node.parent === null
            ? random.chance(0.5)
              ? 'orchestrator'
              : ''
            : 'implementer',
        status: ended
          ? random.pick(['completed', 'failed', 'cancelled', 'canceled'])
          : random.chance(0.1) && !isFixed(node)
            ? 'queued'
            : 'running',
        // Some siblings share a title on purpose.
        sessionTitle: random.chance(0.85)
          ? `Session ${random.int(40)}`
          : random.pick([null, 'Explore sub-agent', 'Agent session']),
        sessionStage: random.pick([null, 'planning', 'implementing', 'review']),
        sessionNote: random.chance(0.2) ? 'A note' : null,
        sessionActivityText: activity
          ? random.pick(['Editing files', 'Host busy: 3 ahead', 'Waiting'])
          : null,
        sessionActivityKind: activity
          ? random.pick(['editing', 'waiting', 'delegating'])
          : null,
        sessionActivitySource: activity ? 'tool' : null,
        sessionActivityTitle: null,
        sessionActivityAt: activity ? startedAt + 10n : null,
        sessionOutcome:
          ended && random.chance(0.8)
            ? random.pick(['completed', 'failed', 'cancelled'])
            : null,
        identitySources: random.chance(0.5)
          ? { harness: 'observed', model: 'reported' }
          : Prisma.DbNull,
        harnessKey: random.pick([null, 'codex', 'claude']),
        harnessVersion: random.pick([null, '1.2.3']),
        rawModelIdentifier: random.pick([null, 'raw-model']),
        modelKey: random.pick([null, 'model']),
        rawReasoningEffort: random.pick([null, 'high']),
        startedAt: random.chance(0.95) || isFixed(node) ? startedAt : null,
        finishedAt: ended
          ? longGone
            ? now - 200_000n
            : startedAt + BigInt(random.int(3_000))
          : null,
        terminationReason: ended
          ? random.pick([null, 'usage-limit: Limit reached', 'lost: Gone'])
          : null,
        reportSummary: ended && random.chance(0.4) ? 'Summary' : null,
        lastServerActivityAt: isFixed(node)
          ? now - 30n
          : random.chance(0.9)
            ? now - BigInt(random.int(6_000))
            : null,
        lastSessionUpdateAt: random.chance(0.5)
          ? now - BigInt(random.int(900))
          : null,
        assignedIssueId:
          node.parent !== null && random.chance(0.6)
            ? issueIds[random.int(3)]!
            : null,
        stepId:
          briefIndex !== null && random.chance(0.5)
            ? id('step', briefIndex)
            : null,
        briefId: briefIndex === null ? null : id('brief', briefIndex),
        briefRevisionId: briefIndex === null ? null : id('brev', briefIndex),
        nativeRef:
          node.index === 0
            ? `codex:${tenant}-root`
            : random.chance(0.3)
              ? `claude:${tenant}-${node.index}#agent-${node.index}`
              : null,
        runtimeConfiguration: random.chance(0.3)
          ? { changedPaths: ['a.ts', 'b.ts'] }
          : Prisma.DbNull,
        createdAt: startedAt - BigInt(random.int(3)),
        updatedAt: now,
      }
    }),
  })
  const executionIds = nodes.map((node) => executionId(node.index))

  // Attempts of one Brief that were made in the same second keep their chain.
  await prisma.execution.updateMany({
    where: { tenantId, id: executionId(3) },
    data: { continuationOfExecutionId: executionId(2) },
  })

  const tasks: Prisma.RunTaskCreateManyInput[] = []
  const attempts: Prisma.RunTaskAttemptCreateManyInput[] = []
  for (const node of nodes) {
    if (node.index !== 0 && !random.chance(0.25)) continue
    for (let position = 0; position < 4; position++) {
      const taskId = id('task', tasks.length)
      tasks.push({
        ...base,
        id: taskId,
        projectId: projectIds[0],
        issueId: issueIds[0]!,
        title: `Task ${random.int(30)}`,
        activeForm: random.chance(0.5) ? ' Doing it ' : null,
        status: random.pick(['pending', 'in-progress', 'completed', 'skipped']),
        position,
        assignedExecutionId: executionId(node.index),
        updatedAt: now - BigInt(random.int(900)),
      })
      attempts.push({
        ...base,
        id: id('tatt', attempts.length),
        taskId,
        runId: id('run', node.runIndex),
        executionId: executionId(node.index),
        createdAt: now - BigInt(3_000 + random.int(500)),
      })
    }
  }
  await prisma.runTask.createMany({ data: tasks })
  await prisma.runTaskAttempt.createMany({ data: attempts })
  // Workers linked to the root's first two tasks.
  await prisma.execution.updateMany({
    where: { tenantId, id: { in: [1, 2, 3].map(executionId) } },
    data: { taskId: id('task', 0) },
  })
  await prisma.execution.updateMany({
    where: { tenantId, id: { in: [4, 5].map(executionId) } },
    data: { taskId: id('task', 1) },
  })

  const reports: Prisma.ExecutionReportCreateManyInput[] = []
  for (const node of nodes) {
    const count = random.pick([0, 0, 1, 1, 2, 3])
    for (let sequence = 1; sequence <= count; sequence++) {
      const status = random.pick(['partial', 'final', 'final', 'superseded'])
      const submittedAt = now - BigInt(random.int(2_000))
      reports.push({
        ...base,
        id: id('rep', reports.length),
        executionId: executionId(node.index),
        sequence,
        kind: random.pick(['implementation', 'verification', 'recovery']),
        status,
        result: random.pick([null, 'completed', 'failed', 'partial']),
        title: `Report ${reports.length}`,
        summary: 'What happened',
        bodyMarkdown: 'Body '.repeat(200),
        submittedAt,
        finalizedAt: status === 'final' ? submittedAt + 1n : null,
      })
    }
  }
  await prisma.executionReport.createMany({ data: reports })
  await prisma.workItemDevelopmentLink.createMany({
    data: [
      { runId: id('run', 0), kind: 'pull-request', state: 'merged' },
      { runId: null, kind: 'pull-request', state: 'open' },
      { runId: null, kind: 'deploy', state: 'succeeded' },
      { runId: id('run', 1), kind: 'deploy', state: 'failed' },
    ].map((link, index) => ({
      ...base,
      ...link,
      id: id('link', index),
      workItemId: issueIds[0]!,
      executionId: executionId(1),
      externalId: `link-${index}`,
      url: `https://example.com/${index}`,
      createdAt: now - BigInt(1_000 - index * 10),
    })),
  })

  await prisma.deliveryEvent.createMany({
    data: nodes.flatMap((node) =>
      Array.from({ length: 1 + random.int(3) }, (_, index) => ({
        id: id('evt', node.index * 8 + index),
        tenantId,
        projectId: projectIds[0],
        issueId: issueIds[0]!,
        runId: id('run', node.runIndex),
        subjectType: 'execution',
        subjectId: executionId(node.index),
        executionId: executionId(node.index),
        eventType: 'execution.stage-changed',
        actorType: 'execution',
        actorExecutionId: executionId(node.index),
        metadata: {
          stage: random.pick(['planning', 'implementing', 'review', 'unknown']),
          sequence: index,
        },
        occurredAt: now - BigInt(random.int(3_000)),
        createdAt: now,
      }))
    ),
  })

  await prisma.machine.create({
    data: { ...base, id: id('mach', 1), label: 'machine' },
  })
  const provider = (index: number) =>
    index % 17 === 9 ? 'handoff' : random.pick(['local', 'host', 't3', 'rex'])
  await prisma.executionRuntimeBinding.createMany({
    data: nodes
      .filter((node) => node.index === 0 || random.chance(0.7))
      .map((node) => ({
        executionId: executionId(node.index),
        tenantId,
        provider: node.index === 0 ? 'local' : provider(node.index),
        authority:
          node.index === 0
            ? 'observed'
            : random.pick(['projects', 'observed', 'external']),
        harness: random.pick([null, 'codex']),
        model: random.pick([null, 'bound-model']),
        machineId: random.pick([null, id('mach', 1)]),
        pid: random.pick([null, 1_000 + node.index]),
        runtimeStatus:
          node.index === 0
            ? 'running'
            : random.pick([
                'pending',
                'running',
                'connected',
                'exited',
                'lost',
              ]),
        heartbeatAt: random.chance(0.8)
          ? now - BigInt(random.int(1_200))
          : null,
        runtimeUpdatedAt: now - BigInt(random.int(1_200)),
        attemptNumber: 1 + random.int(3),
        metadata: random.chance(0.3) ? { note: 'x' } : Prisma.DbNull,
      })),
  })
  await prisma.executionRuntimeProjection.createMany({
    data: nodes
      .filter(() => random.chance(0.7))
      .map((node) => ({
        executionId: executionId(node.index),
        tenantId,
        runtimeActivity: 'working',
        observerHealth: random.pick([null, 'healthy', 'nonsense']),
        nativeSessionState: random.pick([null, 'awaiting-input', 'working']),
        currentActivity: random.pick([null, 'Asking']),
        currentActivityAt: random.pick([null, now - 100n]),
        lastRuntimeEventAt: random.pick([null, now - 50n]),
        lastMcpActivityAt: random.pick([null, now - 20n, now - 7_000n]),
        quotaStateJson: random.chance(0.3)
          ? { detail: 'Weekly limit' }
          : Prisma.DbNull,
        openTurnStartedAt: random.pick([null, now - 70n]),
        approvalRequestedAt: random.pick([null, null, now - 60n]),
        approvalDecidedAt: random.pick([null, now - 90n, now - 10n]),
        quotaExhaustedAt: random.pick([null, null, now - 1_000n]),
        updatedAt: now,
      })),
  })

  const observers = 6
  await prisma.runtimeObserverInstance.createMany({
    data: Array.from({ length: observers }, (_, index) => ({
      ...base,
      id: id('obs', index),
      externalSessionId: `ext-${tenant}-${index}`,
      harnessKey: 'codex',
      adapterInstanceId: `adapter-${index}`,
      capabilitiesJson:
        index % 3 === 0
          ? [{ key: 'events', expected: false }]
          : [{ key: 'events', expected: true }],
      lastHeartbeatAt: index % 2 ? now - 900n : now - 20n,
      startedAt: now - 5_000n,
      stoppedAt: index === 5 ? now : null,
    })),
  })
  await prisma.runtimeSessionBinding.createMany({
    data: nodes
      .filter(() => random.chance(0.6))
      .map((node) => ({
        id: id('rsb', node.index),
        tenantId,
        externalSessionId: `ext-${tenant}-b${node.index}`,
        executionId: executionId(node.index),
        bindingGeneration: 1,
        observerInstanceId: id('obs', random.int(observers)),
        boundAt: now - 4_000n,
        endedAt: random.chance(0.2) ? now : null,
      })),
  })

  const items: Prisma.ExecutionItemCreateManyInput[] = []
  const calls: Prisma.ModelCallCreateManyInput[] = []
  const events: Prisma.RuntimeEventCreateManyInput[] = []
  const archived: Prisma.RuntimeEventPayloadArchiveCreateManyInput[] = []
  for (const node of nodes) {
    if (random.chance(0.15)) continue
    const withCalls = random.chance(0.4)
    const count = random.int(eventsPerExecution)
    for (let index = 0; index < count; index++) {
      const kind = random.pick([
        'tool_call',
        'command',
        'edit',
        'approval',
        'message',
      ])
      const itemId = id('item', items.length)
      const open = random.chance(0.15)
      items.push({
        id: itemId,
        tenantId,
        executionId: executionId(node.index),
        externalSessionId: `ext-${tenant}`,
        bindingGeneration: 1,
        kind,
        title: `Item ${items.length}`,
        status: open ? random.pick(['running', 'completed']) : 'completed',
        startedAt: now - BigInt(random.int(300)),
        endedAt: open ? null : now - BigInt(random.int(200)),
        safeAttributesJson: random.pick([
          { toolName: 'Edit', filePaths: [`f${random.int(30)}.ts`, 'x.ts'] },
          { tool_name: 'Bash', command_category: 'test' },
          { file_paths: ['', `g${random.int(9)}.ts`, 7] },
          Prisma.DbNull,
          Prisma.JsonNull,
        ]),
        provenance: 'hook',
      })
      if (withCalls && random.chance(0.4))
        calls.push({
          itemId,
          tenantId,
          tokensIn: random.pick([null, random.int(500)]),
          tokensOut: random.pick([null, random.int(500)]),
          tokensCached: random.pick([null, 0, 5]),
        })
    }
    const eventCount = random.int(eventsPerExecution)
    for (let index = 0; index < eventCount; index++) {
      const sourceEventId = `src-${tenant}-${events.length}`
      const attributes = random.pick([
        { filePaths: [`f${random.int(30)}.ts`] },
        { inputTokens: random.int(100), outputTokens: random.int(100) },
        { tokensIn: 5, cacheReadTokens: 2 },
        { tokensIn: '5', cachedTokens: 1.5 },
        { provenance: random.pick(['transcript', 'nope', 'stream']) },
        { endClass: random.pick(['quota', 'odd', 'ok']) },
      ])
      const isArchived = random.chance(0.3)
      events.push({
        id: id('rev', events.length),
        tenantId,
        sourceEventId,
        executionId: executionId(node.index),
        externalSessionId: `ext-${tenant}`,
        bindingGeneration: 1,
        observerInstanceId: id('obs', 0),
        kind: random.pick([
          'model.completed',
          'model.failed',
          'tool.completed',
          'session.ended',
          'session.idle',
          'subagent.started',
        ]),
        occurredAt: now - BigInt(random.int(1_500)),
        receivedAt: now - BigInt(random.int(20)),
        source: random.pick(['hook', 'process', 'native-log', 'otlp', 'other']),
        safeAttributesJson: isArchived ? Prisma.DbNull : attributes,
        credentialId: 'cred',
        sessionBindingId: 'binding',
        transportAuthVersion: 1,
      })
      if (isArchived)
        archived.push({
          tenantId,
          observerInstanceId: id('obs', 0),
          sourceEventId,
          safeAttributesJson: attributes,
          archivedAt: now,
        })
    }
  }
  await prisma.executionItem.createMany({ data: items })
  await prisma.modelCall.createMany({ data: calls })
  await prisma.runtimeEvent.createMany({ data: events })
  await prisma.runtimeEventPayloadArchive.createMany({ data: archived })

  await prisma.delegationToken.createMany({
    data: nodes
      .filter((node) => node.parent !== null)
      .map((node) => ({
        id: id('tok', node.index),
        tenantId,
        executionId: executionId(node.index),
        runId: id('run', node.runIndex),
        projectId: projectIds[0],
        issueIds: [],
        tokenHash: `hash-${tenant}-${node.index}`,
        expiresAt: node.index % 4 ? now + 900n : now - 1n,
        revokedAt: node.index % 7 ? null : now,
        createdAt: now,
      })),
  })
  await prisma.delegationAccessRequest.createMany({
    data: nodes
      .filter((node) => node.parent !== null && random.chance(0.3))
      .map((node, index) => ({
        id: id('req', index),
        tenantId,
        executionId: executionId(node.index),
        parentExecutionId: executionId(node.parent!),
        tokenId: id('tok', node.index),
        issueId: issueIds[0]!,
        capability: 'issues.edit',
        access: 'write',
        reason: 'Needs it',
        status: random.pick(['pending', 'pending', 'approved', 'denied']),
        createdAt: now - BigInt(random.int(400)),
      })),
  })
  await prisma.$executeRaw`ANALYZE`

  return {
    tenantId,
    organizationId,
    projectIds,
    runId: id('run', 0),
    rootId: executionId(0),
    workerId: executionId(1),
    leafId: executionId(workers + 1),
    nativeRef: `codex:${tenant}-root`,
    issueKey: `${tenant.toUpperCase()}-1`,
    executionIds,
  }
}

export async function deleteSessionTreeFixture(tenantId: string) {
  // Events restrict the delete of their observer, so they go first.
  await prisma.runtimeEvent.deleteMany({ where: { tenantId } })
  await prisma.runtimeSessionBinding.deleteMany({ where: { tenantId } })
  await prisma.tenant.deleteMany({ where: { id: tenantId } })
}
