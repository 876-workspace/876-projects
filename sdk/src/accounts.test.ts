import { describe, expect, it, vi } from 'vitest'
import {
  accountListSchema,
  accountSchema,
  agentLine,
  createProjectsClient,
  fleetStatusSchema,
  formatLimitQuantity,
  formatResetDuration,
  limitSnapshotInputSchema,
  machineEnrollmentSchema,
  updateAccountInputSchema,
  upsertAccountInputSchema,
  upsertAccountInstanceInputSchema,
  usageSummarySchema,
} from './index.js'
import {
  accountSchema as contractAccountSchema,
  usageLimitReadingSchema as contractReadingSchema,
} from './contracts.js'
import { testCredential } from './test-credential.js'

describe('accounts and open quota window contracts', () => {
  it('exposes matching account and limit schemas from index and contracts entrypoints', () => {
    expect(contractAccountSchema).toBe(accountSchema)
    expect(contractReadingSchema).toBeDefined()
  })

  it('validates account and instance write schemas strictly', () => {
    const validAccount = upsertAccountInputSchema.safeParse({
      accountRef: 'a'.repeat(64),
      providerKey: 'anthropic',
      label: 'Claude Personal',
      kind: 'subscription',
      visibility: 'private',
      status: 'active',
      renewsAt: 1765000000,
      renew: 'monthly',
      notes: 'Primary pro seat',
    })
    expect(validAccount.success).toBe(true)

    expect(
      upsertAccountInputSchema.safeParse({
        accountRef: 'bad|ref',
        providerKey: 'anthropic',
        label: 'Bad',
        kind: 'subscription',
      }).success
    ).toBe(false)

    expect(updateAccountInputSchema.safeParse({}).success).toBe(false)
    expect(
      updateAccountInputSchema.safeParse({
        label: 'Claude Team',
        visibility: 'organization',
      }).success
    ).toBe(true)

    expect(
      upsertAccountInstanceInputSchema.safeParse({
        accountRef: 'a'.repeat(64),
        machineId: 'mach_1',
        harnessKey: 'claude-code',
        configLocation: '/home/dev/.claude-2',
        t3InstanceId: 't3_inst_1',
        lastSeenAt: 1762640000,
      }).success
    ).toBe(true)
  })

  it('requires accountRefSalt on machine enrollment and supports open limit snapshots', () => {
    expect(
      machineEnrollmentSchema.safeParse({
        machineId: 'mach_1',
        credential: 'tok_1',
      }).success
    ).toBe(false)
    expect(
      machineEnrollmentSchema.safeParse({
        machineId: 'mach_1',
        credential: 'tok_1',
        accountRefSalt: 'salt_abc',
      }).success
    ).toBe(true)

    const parsed = limitSnapshotInputSchema.parse({
      observedOnMachineId: 'mach_1',
      harnessKey: 'openrouter',
      accountRef: 'b'.repeat(64),
      bucket: 'openrouter',
      windowKind: 'balance',
      windowMinutes: null,
      scopeModel: null,
      unit: 'usd',
      used: 12.5,
      limit: 50,
      usedPercent: 25,
      state: 'available',
      provenance: 'reader',
      confidence: 'high',
      resetsAt: null,
      observedAt: 1762640000,
    })
    expect(parsed.scope).toBe('account')
    expect(parsed.rawId).toBeNull()
    expect(parsed.unit).toBe('usd')
    expect(parsed.confidence).toBe('high')

    const defaulted = limitSnapshotInputSchema.parse({
      observedOnMachineId: 'mach_1',
      harnessKey: 't3',
      accountRef: 'c'.repeat(64),
      bucket: 'codex',
      windowKind: 'custom_rolling_12h',
      windowMinutes: 720,
      scopeModel: null,
      usedPercent: 60,
      state: 'available',
      provenance: 't3',
      resetsAt: 1762645000,
      observedAt: 1762640000,
    })
    expect(defaulted.scope).toBe('account')
    expect(defaulted.confidence).toBe('medium')
    expect(defaulted.provenance).toBe('t3')
  })

  it('validates account-grouped fleet and usage summary payloads and agent lines', () => {
    const reading = {
      harnessKey: 'claude-code',
      accountRef: 'a'.repeat(64),
      bucket: 'claude',
      windowKind: 'five_hour',
      windowMinutes: 300,
      scope: 'account',
      rawId: null,
      scopeModel: null,
      unit: 'percent',
      used: 42,
      limit: 100,
      usedPercent: 42,
      state: 'available' as const,
      provenance: 'reader' as const,
      confidence: 'high' as const,
      resetsAt: 1762645000,
      resetsIn: 3600,
      observedAt: 1762641400,
      observedOnMachineId: 'mach_1',
    }

    const fleet = fleetStatusSchema.parse({
      object: 'fleet',
      machines: [],
      protectedRules: [],
      suspendedRoutes: [],
      accounts: [
        {
          accountRef: 'a'.repeat(64),
          label: 'Claude Personal',
          providerKey: 'anthropic',
          kind: 'subscription',
          status: 'active',
          machines: ['mach_1'],
          tightestWindow: reading,
          suspendedModels: [],
          stale: false,
          nextAvailableAt: null,
          windows: [reading],
        },
      ],
    })
    expect(fleet.accounts[0]?.tightestWindow?.usedPercent).toBe(42)

    const summary = usageSummarySchema.parse({
      since: '2026-11-01',
      until: '2026-11-15',
      groupBy: 'model',
      groups: [],
      limits: [
        {
          accountRef: 'a'.repeat(64),
          label: 'Claude Personal',
          providerKey: 'anthropic',
          kind: 'subscription',
          status: 'active',
          tightestWindow: reading,
          windows: [reading],
        },
      ],
    })
    expect(summary.limits[0]?.windows).toHaveLength(1)

    expect(
      agentLine(
        {
          provenance: 'managed',
          harness: 'claude',
          accountRef: 'a'.repeat(64),
          accountLabel: 'Claude Personal',
          model: 'claude-sonnet-4-6',
          runId: 'run_1',
          executionId: 'exe_1',
          pid: 123,
          state: 'running',
          linked: true,
          protected: false,
          startedAt: 1000,
          cwd: '/root',
        },
        4600
      )
    ).toContain('claude · Claude Personal · claude-sonnet-4-6')

    expect(formatResetDuration(3900)).toBe('1h5m')
    expect(
      formatLimitQuantity({
        used: 12.5,
        limit: 50,
        unit: 'usd',
        usedPercent: 25,
        windowKind: 'credits',
        resetsAt: null,
      })
    ).toBe('$37.50 of $50.00 pass left')
    expect(
      formatLimitQuantity({
        used: 0.04,
        limit: 5,
        unit: 'usd',
        usedPercent: 0.8,
        windowKind: 'monthly',
        resetsAt: Date.parse('2027-01-19T00:00:00Z') / 1000,
      })
    ).toBe('$4.96 of $5.00 pass left, resets 2027-01-19')
    expect(
      formatLimitQuantity({
        used: 0.04,
        limit: 1,
        unit: 'usd',
        usedPercent: 4,
        windowKind: 'daily',
        resetsAt: Date.parse('2026-12-20T00:02:00Z') / 1000,
      })
    ).toBe('$0.0400 of $1.00 today, resets 00:02 UTC')
    expect(
      formatLimitQuantity({
        used: 0.04,
        limit: 5,
        unit: 'usd',
        usedPercent: 0.8,
        windowKind: 'credits',
        resetsAt: Date.parse('2027-01-19T00:00:00Z') / 1000,
      })
    ).toBe('$4.96 of $5.00 pass left, resets 2027-01-19')
  })

  it('wires client.delivery.accounts CRUD methods to REST endpoints', async () => {
    const fetchMock = vi.fn<typeof fetch>()
    const accountRecord = {
      id: 'acct_1',
      accountRef: 'a'.repeat(64),
      ownerUserId: null,
      visibility: 'private',
      providerKey: 'anthropic',
      label: 'Claude Personal',
      kind: 'subscription',
      planId: null,
      planLabel: 'Max',
      trainsOnInputs: null,
      zeroRetention: null,
      status: 'active',
      renewsAt: null,
      renew: 'monthly',
      notes: null,
      createdAt: 1762640000,
      updatedAt: 1762640000,
    }
    const instanceRecord = {
      id: 'aci_1',
      accountId: 'acct_1',
      accountRef: 'a'.repeat(64),
      machineId: 'mach_1',
      harnessKey: 'claude-code',
      configLocation: '/home/dev/.claude',
      t3InstanceId: null,
      lastSeenAt: 1762640000,
      createdAt: 1762640000,
      updatedAt: 1762640000,
    }
    const withInstances = { ...accountRecord, instances: [instanceRecord] }

    const jsonResponse = (data: unknown) =>
      new Response(JSON.stringify({ data, error: null }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })

    fetchMock
      .mockResolvedValueOnce(jsonResponse(accountRecord))
      .mockResolvedValueOnce(jsonResponse(accountListSchema.parse({ accounts: [withInstances] })))
      .mockResolvedValueOnce(jsonResponse(withInstances))
      .mockResolvedValueOnce(
        jsonResponse({ ...accountRecord, visibility: 'organization' })
      )
      .mockResolvedValueOnce(jsonResponse(instanceRecord))

    const client = createProjectsClient({
      baseUrl: 'https://projects.example.test',
      credential: testCredential().credential,
      fetch: fetchMock,
    })

    const upserted = await client.delivery.accounts.upsert('org_1', {
      accountRef: 'a'.repeat(64),
      providerKey: 'anthropic',
      label: 'Claude Personal',
      kind: 'subscription',
    })
    expect(upserted.data?.id).toBe('acct_1')

    const listed = await client.delivery.accounts.list('org_1', {
      providerKey: 'anthropic',
    })
    expect(listed.data?.accounts).toHaveLength(1)

    const retrieved = await client.delivery.accounts.retrieve(
      'org_1',
      'a'.repeat(64)
    )
    expect(retrieved.data?.instances).toHaveLength(1)

    const updated = await client.delivery.accounts.update(
      'org_1',
      'a'.repeat(64),
      { visibility: 'organization' }
    )
    expect(updated.data?.visibility).toBe('organization')

    const instance = await client.delivery.accounts.upsertInstance('org_1', {
      accountRef: 'a'.repeat(64),
      machineId: 'mach_1',
      harnessKey: 'claude-code',
      configLocation: '/home/dev/.claude',
    })
    expect(instance.data?.id).toBe('aci_1')

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      'https://projects.example.test/v1/organizations/org_1/delivery/accounts',
      expect.objectContaining({ method: 'POST' })
    )
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      'https://projects.example.test/v1/organizations/org_1/delivery/accounts?providerKey=anthropic',
      expect.objectContaining({ method: 'GET' })
    )
    expect(fetchMock).toHaveBeenNthCalledWith(
      3,
      `https://projects.example.test/v1/organizations/org_1/delivery/accounts/${'a'.repeat(64)}`,
      expect.objectContaining({ method: 'GET' })
    )
    expect(fetchMock).toHaveBeenNthCalledWith(
      4,
      `https://projects.example.test/v1/organizations/org_1/delivery/accounts/${'a'.repeat(64)}`,
      expect.objectContaining({ method: 'PATCH' })
    )
    expect(fetchMock).toHaveBeenNthCalledWith(
      5,
      'https://projects.example.test/v1/organizations/org_1/delivery/account-instances',
      expect.objectContaining({ method: 'POST' })
    )
  })
})
