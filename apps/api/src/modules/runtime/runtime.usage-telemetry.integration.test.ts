import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { UsageObservationInput } from '@876/projects'
import { disconnectDb, prisma } from '../../db/index.js'
import {
  createUsageOrganization,
  usageReading,
} from '../delivery/__tests__/usage.fixture.js'
import { recordUsage } from '../delivery/delivery.usage-records.js'
import {
  encodeLogsRequest,
  jsonLogsRequest,
  type FixtureAttribute,
  type FixtureLog,
} from './__tests__/otlp-fixtures.js'
import {
  mintObserverCredential,
  registerObserver,
} from './runtime.observer.service.js'
import { receiveOtlp } from './runtime.otlp.service.js'

const RESOURCE: FixtureAttribute[] = [
  ['service.name', 'claude-code'],
  ['service.version', '2.1.300'],
]

describe.runIf(process.env.PROJECTS_DELIVERY_DB_TESTS === '1')(
  'request telemetry in Postgres',
  () => {
    let org: Awaited<ReturnType<typeof createUsageOrganization>>
    beforeAll(async () => {
      org = await createUsageOrganization()
    })
    afterAll(async () => {
      await org.remove()
      await disconnectDb()
    })

    /** A launched Claude session with the credential that its launch got. */
    async function launch(name: string) {
      const nativeSessionId = org.id(name)
      const executionId = await org.addExecution(name, {
        nativeRef: `claude-code:${nativeSessionId}`,
      })
      const observer = await registerObserver(org.organizationId, {
        projectId: org.main.projectId,
        executionId,
        adapterInstanceId: executionId,
        externalSessionId: nativeSessionId,
        harnessKey: 'claude-code',
        capabilities: [],
      })
      if (observer.error) throw new Error(observer.error.code)
      const minted = await mintObserverCredential(
        org.organizationId,
        observer.data.id,
        {}
      )
      if (minted.error) throw new Error(minted.error.code)
      expect(minted.data.acceptsLogs).toBe(true)
      return { executionId, nativeSessionId, token: minted.data.token }
    }

    const apiRequest = (
      requestId: string,
      sessionId: string,
      attributes: FixtureAttribute[] = []
    ): FixtureLog => ({
      timeSeconds: 1_798_000_000,
      body: 'claude_code.api_request',
      attributes: [
        ['event.name', 'api_request'],
        ['session.id', sessionId],
        ['user.email', 'person@example.com'],
        ['request_id', requestId],
        ['model', 'claude-opus-5-5[1m]'],
        ['query_source', 'repl_main_thread'],
        ['input_tokens', '100'],
        ['cache_read_tokens', 800],
        ['cache_creation_tokens', 100],
        ['output_tokens', 40],
        ['cost_usd_micros', 21_000],
        ['speed', 'normal'],
        ...attributes,
      ],
    })

    async function send(
      token: string,
      logs: FixtureLog[],
      format: 'json' | 'protobuf' = 'protobuf'
    ) {
      const json = format === 'json'
      const result = await receiveOtlp(org.organizationId, token, {
        contentType: json ? 'application/json' : 'application/x-protobuf',
        body: (json ? jsonLogsRequest : encodeLogsRequest)(RESOURCE, logs),
        signal: 'logs',
        harnessKey: null,
        harnessVersion: null,
      })
      if (result.error) throw new Error(result.error.code)
      return result.data
    }

    const records = (executionId: string) =>
      prisma.usageObservation.findMany({
        where: { tenantId: org.tenantId, executionId },
        orderBy: { requestKey: 'asc' },
      })

    it('keeps one record of a request from telemetry and its session file, in both orders', async () => {
      const stored = []
      for (const [index, format] of (['json', 'protobuf'] as const).entries()) {
        const session = await launch(`order_${index}`)
        const requestId = org.id(`req_${index}`)
        const file: Partial<UsageObservationInput> = {
          nativeSessionId: session.nativeSessionId,
          rawModel: 'claude-opus-5-5',
          querySource: 'main',
          cacheWrite5mTokens: 0,
          cacheWrite1hTokens: 100,
          outputTokens: 40,
        }
        const readFile = async () => {
          const result = await recordUsage(
            org.organizationId,
            session.executionId,
            {
              observations: [usageReading(`claude:${requestId}`, file)],
              final: true,
            }
          )
          expect(result.error).toBeNull()
        }
        if (index === 0) await readFile()
        expect(
          await send(
            session.token,
            [apiRequest(requestId, session.nativeSessionId)],
            format
          )
        ).toMatchObject({ requests: 1, accepted: 0 })
        if (index === 1) await readFile()

        const rows = await records(session.executionId)
        expect(rows).toHaveLength(1)
        expect(rows[0]).toMatchObject({
          source: 'transcript',
          inputTokens: 1_000,
          cachedInputTokens: 800,
          cacheWrite5mTokens: 0,
          cacheWrite1hTokens: 100,
          outputTokens: 40,
          rawModel: 'claude-opus-5-5',
          querySource: 'main',
          speed: 'standard',
        })
        expect(rows[0]!.harnessEstimate?.toString()).toBe('0.021')
        stored.push(
          await prisma.executionUsage.findUniqueOrThrow({
            where: {
              tenantId_executionId: {
                tenantId: org.tenantId,
                executionId: session.executionId,
              },
            },
          })
        )
      }
      for (const total of stored)
        expect(total).toMatchObject({ requestCount: 1, inputTokens: 1_000n })
    })

    it('stores the requests of another session for the execution of the credential', async () => {
      const session = await launch('owner')
      const other = await org.addExecution('named', {
        nativeRef: 'claude-code:named-session',
      })
      const own = org.id('req_own')
      const named = org.id('req_named')
      await send(session.token, [
        apiRequest(own, session.nativeSessionId),
        apiRequest(named, 'named-session', [
          ['query_source', 'compact'],
          ['request_status', 'cancelled'],
        ]),
        { ...apiRequest('', 'named-session'), body: 'secret text' },
      ])
      expect(await records(other)).toEqual([])
      const rows = await records(session.executionId)
      expect(rows.map((row) => row.requestKey).sort()).toEqual(
        [`claude:${named}`, `claude:${own}`].sort()
      )
      // A total without a split stays one count, and a cancelled output is unknown.
      expect(
        rows.find((row) => row.requestKey === `claude:${named}`)
      ).toMatchObject({
        querySource: 'background',
        cacheWrite5mTokens: 100,
        cacheWrite1hTokens: null,
        outputTokens: null,
      })
      expect(JSON.stringify(rows, (_key, value) => String(value))).not.toMatch(
        /example\.com|secret/
      )
    })
  }
)
