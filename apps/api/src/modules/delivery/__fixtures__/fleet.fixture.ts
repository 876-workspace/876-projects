import { prisma } from '../../../db/index.js'

/**
 * Fleet rows for a tenant that already has Executions: machines of every kind
 * a viewer meets, harnesses, accounts with a week of readings, routes, locks
 * and one running binding per Execution without one. Deleting the tenant
 * deletes them, except the locks: see `deleteFleetLocks`.
 */
export async function createFleetFixture(options: {
  tenantId: string
  now: number
  executionIds: readonly string[]
  machines: number
  accounts: number
  /** Readings each account window recorded over the last nine days. */
  readings: number
}): Promise<{ machineIds: string[]; accountRefs: string[] }> {
  const { tenantId, executionIds } = options
  const now = BigInt(options.now)
  const suffix = tenantId.slice(4, 6)
  const id = (prefix: string, value: number) =>
    `${prefix}_${suffix}${value.toString(16).padStart(8, '0')}`
  const range = (length: number) => Array.from({ length }, (_, index) => index)
  const dates = { createdAt: now - 90_000n, updatedAt: now }
  const owners = ['usr_alice', 'usr_bob', null]
  const visibilities = ['private', 'organization']
  const providers = ['anthropic', 'openai', 'google']
  const harnesses = ['claude', 'codex', 'gemini']
  const machineIds = range(options.machines).map((index) => id('fleet', index))
  const accountRefs = range(options.accounts).map((index) =>
    id('ref', index).padEnd(64, 'a')
  )
  const execution = (index: number) =>
    executionIds[index % executionIds.length]!

  await deleteFleetLocks(tenantId)
  await prisma.machine.createMany({
    data: machineIds.map((machineId, index) => ({
      ...dates,
      id: machineId,
      tenantId,
      label: `machine ${index % 4}`,
      // Two rows of one computer collapse into one machine.
      osFingerprint: index % 3 ? `print-${suffix}-${index}` : `print-${suffix}`,
      createdAt: dates.createdAt + BigInt(index),
      ownerUserId: owners[index % 3],
      visibility: visibilities[index % 2]!,
      operatingSystem: 'macOS',
      cpuCount: 8,
      memoryBytes: 17_179_869_184n + BigInt(index),
      diskTotalBytes: index % 2 ? 994_662_584_320n : null,
      harnessInventoryAt: now - 60n,
      sampledAt: index % 5 ? now - 30n : null,
      lastHeartbeatAt: index % 4 ? now - 30n : now - 9_000n,
      retiredAt: index === 7 ? now : null,
      draining: index % 5 === 1,
      snapshot: { cpuPercent: 12.5, collectedAt: options.now },
      observedProcesses: range(3).map((process) => ({
        pid: 1_000 + index * 10 + process,
        harness: harnesses[process],
        account: process ? accountRefs[index % accountRefs.length] : null,
        cwd: '/work',
        executionId: process === 1 ? execution(index) : null,
        startedAt: options.now - 600,
        protected: process === 2,
      })),
    })),
  })
  await prisma.machineEnrollment.createMany({
    data: machineIds.map((machineId, index) => ({
      id: id('enr', index),
      tenantId,
      machineId,
      tokenHash: `hash-${suffix}-${index}`,
      revokedAt: index % 6 === 5 ? now : null,
      createdAt: dates.createdAt,
    })),
  })
  await prisma.harnessInstallation.createMany({
    data: machineIds.flatMap((machineId, index) =>
      harnesses.map((harnessKey, order) => ({
        tenantId,
        machineId,
        id: id('inst', index * 3 + order),
        harnessKey,
        binary: harnessKey,
        binaryPath: `/usr/local/bin/${harnessKey}`,
        version: order ? '1.2.3' : null,
        mcpState: 'configured',
        hooksState: null,
        checkResult: 'found',
        source: 'path',
        lastSeenAt: now - 60n,
        removedAt: (index + order) % 7 === 3 ? now : null,
      }))
    ),
  })
  await prisma.aiPlan.create({
    data: {
      ...dates,
      id: id('plan', 0),
      tenantId,
      providerKey: 'anthropic',
      key: 'max',
      name: 'Max',
      kind: 'consumer',
      prices: [{ amount: '100', currency: 'USD', period: 'month' }],
      buckets: [{ key: 'claude', windowMinutes: 300, notes: null }],
    },
  })
  await prisma.account.createMany({
    data: accountRefs.map((accountRef, index) => ({
      ...dates,
      id: id('acct', index),
      createdAt: dates.createdAt + BigInt(index),
      tenantId,
      accountRef,
      ownerUserId: owners[index % 3],
      visibility: visibilities[(index + 1) % 2]!,
      providerKey: providers[index % 3]!,
      label: `account ${index}`,
      kind: 'subscription',
      planId: index % 3 ? null : id('plan', 0),
      planLabel: 'max',
      status: index % 7 === 6 ? 'disabled' : 'active',
      renewsAt: index % 2 ? now + 864_000n : null,
      keepAlive: index % 2 ? { enabled: true } : undefined,
    })),
  })
  await prisma.accountInstance.createMany({
    data: accountRefs.flatMap((_, index) =>
      range(2).map((order) => ({
        ...dates,
        id: id('ainst', index * 2 + order),
        createdAt: dates.createdAt + BigInt(index * 2 + order),
        tenantId,
        accountId: id('acct', index),
        machineId: machineIds[(index + order * 5) % machineIds.length]!,
        harnessKey: harnesses[index % 3]!,
        configLocation: `/config/${index}/${order}`,
        lastSeenAt: now - 60n,
      }))
    ),
  })
  const windows = accountRefs.flatMap((accountRef, index) =>
    ['five-hour', 'weekly', 'weekly-model'].map((windowKind, order) => ({
      tenantId,
      observedOnMachineId: machineIds[index % machineIds.length]!,
      accountRef,
      harnessKey: harnesses[index % 3]!,
      bucket: harnesses[index % 3]!,
      windowKind,
      order: index * 3 + order,
      scopeModel: order === 2 ? 'opus' : '',
    }))
  )
  await prisma.agentLimitSnapshot.createMany({
    data: windows.map(({ order, scopeModel, ...window }) => ({
      ...window,
      id: id('limit', order),
      scopeModel: scopeModel || null,
      windowMinutes: 300,
      usedPercent: (order * 7.25) % 100,
      state: order % 6 === 5 ? 'exhausted' : 'available',
      cleared: order % 8 === 7,
      resetsAt: order % 4 ? now + 3_600n : null,
      observedAt: now - BigInt(order * 30),
      receivedAt: now,
    })),
  })
  const step = Math.floor((9 * 86_400) / options.readings)
  for (const window of windows) {
    const { order, ...values } = window
    await prisma.agentLimitReading.createMany({
      data: range(options.readings).map((point) => ({
        ...values,
        id: id('read', order * options.readings + point),
        state: 'available',
        cleared: point % 11 === 10,
        usedPercent: point % 9 === 8 ? null : (point * 1.125) % 100,
        observedAt: now - BigInt(point * step + order),
      })),
    })
  }
  await prisma.accountCollectionLease.createMany({
    data: accountRefs.map((accountRef, index) => ({
      tenantId,
      accountRef,
      holderMachineId: machineIds[index % machineIds.length]!,
      acquiredAt: now - 60n,
      expiresAt: index % 3 ? now + 600n : now - 1n,
    })),
  })
  await prisma.agentRouteHealth.createMany({
    data: accountRefs.map((accountRef, index) => ({
      ...dates,
      id: id('route', index),
      tenantId,
      scopeKey: `${harnesses[index % 3]}|${accountRef}|*`,
      harnessKey: harnesses[index % 3]!,
      accountRef: index % 5 === 4 ? null : accountRef,
      status: index % 2 ? 'suspended' : 'healthy',
      reason: index % 2 ? 'quota' : null,
      resetAt: index % 4 === 1 ? now + 900n : index % 4 === 3 ? now - 1n : null,
      observedAt: now - BigInt(index * 100),
    })),
  })
  await prisma.operationLock.createMany({
    data: machineIds.map((machineId, index) => ({
      tenantId,
      scope: index % 6 === 5 ? `release:repo:${index}` : `lock-${index}`,
      holderExecutionId: execution(index),
      machineId,
      fencingToken: BigInt(index + 1),
      acquiredAt: now - 60n,
      expiresAt: index % 4 ? now + 100_000n : now - 100n,
    })),
  })
  await prisma.executionRuntimeBinding.createMany({
    data: executionIds.map((executionId, index) => ({
      executionId,
      tenantId,
      provider: index % 5 ? 'local' : 't3',
      authority: index % 2 ? 'projects' : 'external',
      harness: harnesses[index % 3],
      model: 'model',
      account: accountRefs[index % accountRefs.length],
      pid: index % 3 ? null : 1_000 + (index % machineIds.length) * 10,
      threadRef: index % 5 ? null : `thread-${index}`,
      machineId: machineIds[index % machineIds.length]!,
      runtimeStatus: ['running', 'connected', 'completed', 'starting'][
        index % 4
      ]!,
      heartbeatAt: index % 3 ? now - BigInt(index * 20) : null,
      runtimeUpdatedAt: now - BigInt(index * 40),
    })),
    // The Executions that carry a binding of their own keep it.
    skipDuplicates: true,
  })
  return { machineIds, accountRefs }
}

/** Locks have no foreign key, so they outlive their tenant. */
export const deleteFleetLocks = (tenantId: string) =>
  prisma.operationLock.deleteMany({ where: { tenantId } })
