import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { Client } from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { disconnectDb, prisma } from '../../db/index.js'

describe.runIf(process.env.PROJECTS_DELIVERY_DB_TESTS === '1')(
  'usage ledger migrations and unique keys',
  () => {
    const suffix = randomUUID().replaceAll('-', '')
    const tenantId = `prjten_${suffix}`
    const at = BigInt(Math.floor(Date.now() / 1000))

    beforeAll(async () => {
      await prisma.tenant.create({
        data: {
          id: tenantId,
          organizationId: `org_${suffix}`,
          createdAt: at,
          updatedAt: at,
        },
      })
      await prisma.machine.create({
        data: { id: 'h', tenantId, label: 'h', createdAt: at, updatedAt: at },
      })
    })

    afterAll(async () => {
      await prisma.tenant.delete({ where: { id: tenantId } })
      await disconnectDb()
    })

    it('turns the records of every old source into request records', async () => {
      const client = new Client({
        connectionString: process.env.PROJECTS_DATABASE_URL,
      })
      await client.connect()
      try {
        await client.query('BEGIN')
        // The real migration runs on tables of the shape before it, in a schema
        // of its own that is rolled back.
        await client.query(`
          CREATE SCHEMA usage_before;
          SET LOCAL search_path = usage_before;
          CREATE TABLE projects_accounts (
            tenant_id TEXT, id TEXT, UNIQUE (tenant_id, id));
          CREATE TABLE projects_ai_routes (
            key TEXT, kind TEXT, gateway_provider_key TEXT);
          CREATE TABLE projects_executions (
            id TEXT, tenant_id TEXT, route_key TEXT);
          CREATE TABLE projects_execution_usage (
            tenant_id TEXT, execution_id TEXT, reported_currency TEXT);
          CREATE TABLE projects_usage_observations (
            id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL DEFAULT 't',
            execution_id TEXT NOT NULL, run_id TEXT, project_id TEXT,
            harness_key TEXT, model_key TEXT, raw_model TEXT,
            source TEXT NOT NULL, source_event_id TEXT NOT NULL,
            source_fingerprint TEXT,
            input_tokens INTEGER NOT NULL DEFAULT 0,
            cached_input_tokens INTEGER NOT NULL DEFAULT 0,
            cache_write_tokens INTEGER NOT NULL DEFAULT 0,
            output_tokens INTEGER NOT NULL DEFAULT 0,
            reasoning_tokens INTEGER NOT NULL DEFAULT 0,
            reported_cost DECIMAL(18,8), quality TEXT NOT NULL DEFAULT 'reported',
            observed_at BIGINT NOT NULL DEFAULT 1,
            created_at BIGINT NOT NULL DEFAULT 2);
          CREATE UNIQUE INDEX projects_usage_observations_tenant_id_source_source_event_i_key
            ON projects_usage_observations (tenant_id, source, source_event_id);
          INSERT INTO projects_ai_routes VALUES
            ('gateway', 'gateway', 'gw'), ('plan', 'subscription', NULL);
          INSERT INTO projects_executions VALUES
            ('paid', 't', 'gateway'), ('plan', 't', 'plan'), ('agent', 't', NULL);
          INSERT INTO projects_execution_usage VALUES
            ('t', 'paid', 'EUR'), ('t', 'plan', NULL), ('t', 'agent', NULL);
          INSERT INTO projects_usage_observations
            (id, execution_id, source, source_event_id, input_tokens,
             cache_write_tokens, output_tokens, reported_cost, quality, observed_at)
          VALUES
            ('scan', 'paid', 'history-scan', 'claude:s:m:r', 10, 4, 5, 0.25, 'reported', 1),
            ('live', 'plan', 'live-event', 'e1', 10, 0, 0, 0.5, 'estimated', 1),
            ('probe', 'plan', 'probe', 'p1', 1, 0, 1, NULL, 'reported', 1),
            ('older', 'agent', 'client-report', 'x', 1, 0, 1, NULL, 'reported', 1),
            ('client', 'agent', 'client-report', 'client:agent', 0, 0, 7, 0.75, 'reported', 9),
            ('unused', 'plan', 'probe', 'p2', 1, 0, 1, NULL, 'derived', 1);
        `)
        const sql = await readFile(
          new URL(
            '../../../prisma/migrations/20261225230000_usage_records_by_request/migration.sql',
            import.meta.url
          ),
          'utf8'
        )
        await client.query(sql)
        const { rows } = await client.query(`
          SELECT id, request_key, source, grain, input_tokens, output_tokens,
            cache_write_5m_tokens AS written, billed_cost::text,
            billed_currency, harness_estimate::text, updated_at
          FROM projects_usage_observations ORDER BY id`)
        const row = (values: Record<string, unknown>) => ({
          grain: 'request',
          written: 0,
          billed_cost: null,
          billed_currency: null,
          harness_estimate: null,
          updated_at: '2',
          ...values,
        })
        expect(rows).toEqual([
          row({
            id: 'client',
            request_key: 'client:agent',
            source: 'self-report',
            grain: 'session-total',
            input_tokens: null,
            output_tokens: 7,
            harness_estimate: '0.75000000',
          }),
          row({
            id: 'live',
            request_key: 'legacy:live-event:e1',
            source: 'telemetry',
            input_tokens: 10,
            output_tokens: 0,
            harness_estimate: '0.50000000',
          }),
          row({
            id: 'older',
            request_key: 'legacy:client-report:x',
            source: 'self-report',
            input_tokens: 1,
            output_tokens: 1,
          }),
          row({
            id: 'probe',
            request_key: 'legacy:probe:p1',
            source: 'self-report',
            input_tokens: 1,
            output_tokens: 1,
          }),
          row({
            id: 'scan',
            request_key: 'legacy:history-scan:claude:s:m:r',
            source: 'transcript',
            input_tokens: 10,
            output_tokens: 5,
            written: 4,
            billed_cost: '0.25000000',
            billed_currency: 'EUR',
          }),
        ])
        const usage = await client.query(
          `SELECT execution_id, completeness, incomplete_reasons
           FROM projects_execution_usage ORDER BY execution_id`
        )
        expect(usage.rows).toEqual(
          ['agent', 'paid', 'plan'].map((execution_id) => ({
            execution_id,
            completeness: 'partial',
            incomplete_reasons: ['older-reader'],
          }))
        )
      } finally {
        await client.query('ROLLBACK')
        await client.end()
      }
    })

    it('turns every stored budget into one that warns about paid usage', async () => {
      const client = new Client({
        connectionString: process.env.PROJECTS_DATABASE_URL,
      })
      await client.connect()
      try {
        await client.query(`
          BEGIN;
          CREATE SCHEMA budget_before;
          SET LOCAL search_path = budget_before;
          CREATE TABLE projects_tenants (id TEXT PRIMARY KEY);
          CREATE TABLE projects_executions (
            id TEXT, tenant_id TEXT, UNIQUE (tenant_id, id));
          CREATE TABLE preference_values (id INTEGER, key TEXT, value JSONB);
          INSERT INTO preference_values VALUES
            (1, 'usage.budget', '{"amount": 5, "mode": "warn"}'),
            (2, 'usage.budget', '{"amount": 6, "mode": "block-delegation"}'),
            (3, 'usage.budget', 'null'),
            (4, 'other', '{"mode": "warn"}');`)
        await client.query(
          await readFile(
            new URL(
              '../../../prisma/migrations/20261226120000_usage_daily_totals/migration.sql',
              import.meta.url
            ),
            'utf8'
          )
        )
        const { rows } = await client.query(
          'SELECT value FROM preference_values ORDER BY id'
        )
        expect(rows.map((row) => row.value)).toEqual([
          { amount: 5, measure: 'cash' },
          { amount: 6, measure: 'cash' },
          null,
          { mode: 'warn' },
        ])
      } finally {
        await client.query('ROLLBACK')
        await client.end()
      }
    })

    it('treats a null model scope as one key', async () => {
      const row = (id: string) => ({
        id,
        tenantId,
        observedOnMachineId: 'h',
        harnessKey: 'claude-code',
        accountRef: 'a'.repeat(64),
        bucket: 'claude',
        windowKind: 'weekly',
        scopeModel: null,
        usedPercent: 1,
        observedAt: at,
      })
      await prisma.agentLimitSnapshot.create({
        data: row(`lmtsnap_${suffix}a`),
      })
      await expect(
        prisma.agentLimitSnapshot.create({ data: row(`lmtsnap_${suffix}b`) })
      ).rejects.toMatchObject({ code: 'P2002' })
    })
  }
)
