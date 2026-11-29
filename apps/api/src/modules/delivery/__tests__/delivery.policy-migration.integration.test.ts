import { readFile } from 'node:fs/promises'
import { Client } from 'pg'
import { describe, expect, it } from 'vitest'

describe.runIf(process.env.PROJECTS_DELIVERY_DB_TESTS === '1')(
  'tracking policy SQL migration',
  () => {
    it('preserves a v1 row and gives future rows v2 defaults', async () => {
      const client = new Client({
        connectionString: process.env.PROJECTS_DATABASE_URL,
      })
      await client.connect()
      try {
        await client.query('BEGIN')
        // Temporary tables shadow the real tables; the actual migration SQL
        // runs against a v1-shaped fixture without changing application data.
        await client.query(`
        CREATE TEMP TABLE projects_project_development_policies (
          id TEXT PRIMARY KEY, tracking_mode TEXT DEFAULT 'light',
          report_policy TEXT DEFAULT 'delegated-only',
          docs_impact_policy TEXT DEFAULT 'ask-on-change'
        );
        CREATE TEMP TABLE projects_implementation_runs (id TEXT PRIMARY KEY);
        CREATE TEMP TABLE projects_software_entity_links (id TEXT PRIMARY KEY);
        INSERT INTO projects_project_development_policies (id) VALUES ('legacy');
      `)
        for (const name of [
          '20261012000000_tracking_v2_policy',
          '20261012000001_tracking_v2_corrections',
        ]) {
          const sql = await readFile(
            new URL(
              `../../../../prisma/migrations/${name}/migration.sql`,
              import.meta.url
            ),
            'utf8'
          )
          await client.query(sql)
        }
        await client.query(
          "INSERT INTO projects_project_development_policies (id) VALUES ('new')"
        )
        const { rows } = await client.query(
          'SELECT * FROM projects_project_development_policies ORDER BY id'
        )
        expect(rows).toEqual([
          {
            id: 'legacy',
            tracking_mode: 'light',
            report_policy: 'delegated-only',
            docs_impact_policy: 'ask-on-change',
            policy_version: 1,
            reconciliation_policy: 'recommended',
            development_link_policy: 'when-known',
          },
          {
            id: 'new',
            tracking_mode: 'standard',
            report_policy: 'all-executions',
            docs_impact_policy: 'required',
            policy_version: 2,
            reconciliation_policy: 'required',
            development_link_policy: 'when-known',
          },
        ])
      } finally {
        await client.query('ROLLBACK')
        await client.end()
      }
    })

    it('materializes v1 policies, strips snapshot versions, expires v1 tokens, and drops version columns', async () => {
      const client = new Client({
        connectionString: process.env.PROJECTS_DATABASE_URL,
      })
      await client.connect()
      try {
        await client.query('BEGIN')
        await client.query(`
          CREATE TEMP TABLE projects_project_development_policies (
            id TEXT PRIMARY KEY,
            policy_version INTEGER NOT NULL DEFAULT 2,
            tracking_mode TEXT,
            plan_policy TEXT,
            report_policy TEXT,
            verification_policy TEXT,
            docs_impact_policy TEXT,
            docs_enforcement_policy TEXT,
            reconciliation_policy TEXT,
            development_link_policy TEXT
          );
          CREATE TEMP TABLE projects_runs (
            id TEXT PRIMARY KEY,
            tracking_policy_snapshot TEXT
          );
          CREATE TEMP TABLE projects_delegation_tokens (
            id TEXT PRIMARY KEY,
            scope_version INTEGER NOT NULL DEFAULT 1,
            expires_at BIGINT NOT NULL
          );
        `)
        await client.query(`
          INSERT INTO projects_project_development_policies (
            id, policy_version, tracking_mode, plan_policy, report_policy,
            verification_policy, docs_impact_policy, docs_enforcement_policy,
            reconciliation_policy, development_link_policy
          ) VALUES
            ('legacy', 1, 'light', NULL, 'delegated-only', NULL, 'ask-on-change', 'required-for-health', 'required', NULL),
            ('current', 2, 'strict', 'required', 'all-executions', 'required', 'required', 'required-for-health', 'required', 'required-for-health');
          INSERT INTO projects_runs (id, tracking_policy_snapshot) VALUES
            ('run_v1', '{"version":1,"trackingMode":"light","reportPolicy":"delegated-only","docsEnforcementPolicy":"required-for-health","reconciliationPolicy":"required","developmentLinkPolicy":"off"}'),
            ('run_v2', '{"version":2,"trackingMode":"strict","planPolicy":"required","reportPolicy":"all-executions","verificationPolicy":"required","docsImpactPolicy":"required","docsEnforcementPolicy":"required-for-health","reconciliationPolicy":"required","developmentLinkPolicy":"required-for-health"}'),
            ('run_null', NULL);
          INSERT INTO projects_delegation_tokens (id, scope_version, expires_at) VALUES
            ('tok_v1', 1, 9999999999),
            ('tok_v2', 2, 9999999999);
        `)
        const sql = await readFile(
          new URL(
            '../../../../prisma/migrations/20261115172125_one_tracking_policy/migration.sql',
            import.meta.url
          ),
          'utf8'
        )
        await client.query(sql)

        const policies = await client.query(
          'SELECT * FROM projects_project_development_policies ORDER BY id'
        )
        expect(policies.rows).toEqual([
          {
            id: 'current',
            tracking_mode: 'strict',
            plan_policy: 'required',
            report_policy: 'all-executions',
            verification_policy: 'required',
            docs_impact_policy: 'required',
            docs_enforcement_policy: 'required-for-health',
            reconciliation_policy: 'required',
            development_link_policy: 'required-for-health',
          },
          {
            id: 'legacy',
            tracking_mode: 'light',
            plan_policy: 'on-demand',
            report_policy: 'delegated-only',
            verification_policy: 'recommended',
            docs_impact_policy: 'ask-on-change',
            docs_enforcement_policy: 'advisory',
            reconciliation_policy: 'recommended',
            development_link_policy: 'when-known',
          },
        ])

        const runs = await client.query(
          'SELECT id, tracking_policy_snapshot FROM projects_runs ORDER BY id'
        )
        const byId = Object.fromEntries(
          runs.rows.map((r) => [
            r.id,
            JSON.parse(r.tracking_policy_snapshot as string),
          ])
        )
        expect(byId.run_v1).toEqual({
          trackingMode: 'light',
          planPolicy: 'on-demand',
          reportPolicy: 'delegated-only',
          verificationPolicy: 'recommended',
          docsImpactPolicy: 'ask-on-change',
          docsEnforcementPolicy: 'advisory',
          reconciliationPolicy: 'recommended',
          developmentLinkPolicy: 'when-known',
        })
        expect(byId.run_v2).toEqual({
          trackingMode: 'strict',
          planPolicy: 'required',
          reportPolicy: 'all-executions',
          verificationPolicy: 'required',
          docsImpactPolicy: 'required',
          docsEnforcementPolicy: 'required-for-health',
          reconciliationPolicy: 'required',
          developmentLinkPolicy: 'required-for-health',
        })
        expect(byId.run_null).toEqual({
          trackingMode: 'light',
          planPolicy: 'on-demand',
          reportPolicy: 'delegated-only',
          verificationPolicy: 'recommended',
          docsImpactPolicy: 'ask-on-change',
          docsEnforcementPolicy: 'advisory',
          reconciliationPolicy: 'recommended',
          developmentLinkPolicy: 'when-known',
        })

        const tokens = await client.query(
          'SELECT * FROM projects_delegation_tokens ORDER BY id'
        )
        expect(tokens.rows).toHaveLength(2)
        expect('scope_version' in tokens.rows[0]).toBe(false)
        expect(Number(tokens.rows[0].expires_at)).toBeLessThanOrEqual(
          Math.floor(Date.now() / 1000) + 5
        )
        expect(tokens.rows[1].expires_at).toBe('9999999999')
      } finally {
        await client.query('ROLLBACK')
        await client.end()
      }
    })
  }
)
