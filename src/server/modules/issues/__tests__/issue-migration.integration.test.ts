import { readFile } from 'node:fs/promises'
import { Client } from 'pg'
import { describe, expect, it } from 'vitest'

describe.runIf(process.env.PROJECTS_ISSUES_DB_TESTS === '1')(
  'Issue foundation migration',
  () => {
    it('backfills a legacy workspace without changing its Issue identity or actor history', async () => {
      const client = new Client({
        connectionString: process.env.PROJECTS_DATABASE_URL,
      })
      await client.connect()
      try {
        await client.query('BEGIN')
        await client.query(`
        CREATE SCHEMA issue_migration_fixture;
        SET LOCAL search_path = issue_migration_fixture;
        CREATE TABLE projects_tenants (id TEXT PRIMARY KEY, created_at BIGINT, updated_at BIGINT);
        CREATE TABLE projects_projects (id TEXT PRIMARY KEY, tenant_id TEXT, key TEXT, next_issue_number INTEGER);
        CREATE TABLE projects_workflow_states (id TEXT PRIMARY KEY, tenant_id TEXT, key TEXT, name TEXT,
          category TEXT, color TEXT, is_default BOOLEAN, position INTEGER, archived_at BIGINT, created_at BIGINT, updated_at BIGINT, UNIQUE(tenant_id,key));
        CREATE TABLE projects_issues (id TEXT PRIMARY KEY, tenant_id TEXT, project_id TEXT NOT NULL,
          number INTEGER, identifier TEXT, title TEXT, status TEXT, workflow_state_id TEXT, priority TEXT,
          creator_user_id TEXT, assignee_user_id TEXT, completed_at BIGINT, canceled_at BIGINT, created_at BIGINT, updated_at BIGINT,
          CONSTRAINT projects_issues_project_id_fkey FOREIGN KEY(project_id) REFERENCES projects_projects(id),
          CONSTRAINT projects_issues_workflow_state_id_fkey FOREIGN KEY(workflow_state_id) REFERENCES projects_workflow_states(id));
        CREATE UNIQUE INDEX projects_issues_project_id_number_key ON projects_issues(project_id,number);
        CREATE TABLE projects_issue_events (id TEXT PRIMARY KEY, tenant_id TEXT, issue_id TEXT, actor_user_id TEXT,
          type TEXT, from_value TEXT, to_value TEXT, created_at BIGINT);
        INSERT INTO projects_tenants VALUES ('t1',1,2);
        INSERT INTO projects_projects VALUES ('p1','t1','RENAMED',20);
        INSERT INTO projects_issues VALUES ('iss_legacy','t1','p1',12,'OLD-12','A durable record','done',NULL,'high','user_1',NULL,NULL,9,1,2);
        INSERT INTO projects_issue_events VALUES ('event1','t1','iss_legacy','automation:rule','status-changed','todo','done',2);
      `)
        const sql = await readFile(
          new URL(
            '../../../../../prisma/migrations/20261023100000_issue_tracking_foundation/migration.sql',
            import.meta.url
          ),
          'utf8'
        )
        await client.query(sql)
        const issue = (await client.query('SELECT * FROM projects_issues'))
          .rows[0]
        expect(issue.identifier).toBe('OLD-12')
        expect(issue.creator_actor_type).toBe('user')
        expect(issue.creator_actor_id).toBe('user_1')
        expect(issue.completed_at).toBe('2')
        expect(issue.canceled_at).toBeNull()
        const states = (
          await client.query(
            'SELECT key,category,is_default FROM projects_workflow_states ORDER BY position'
          )
        ).rows
        expect(states.map((s) => s.category)).toEqual([
          'backlog',
          'unstarted',
          'started',
          'completed',
          'canceled',
        ])
        expect(states.find((s) => s.is_default)?.key).toBe('todo')
        const event = (
          await client.query('SELECT * FROM projects_activity_events')
        ).rows[0]
        expect(event.actor_type).toBe('system')
        expect(event.actor_id).toBe('automation:rule')
        expect(event.event_type).toBe('issue.status_changed')
        const sequences = (
          await client.query(
            'SELECT prefix,next_number FROM projects_issue_sequences ORDER BY prefix'
          )
        ).rows
        expect(sequences).toEqual([
          { prefix: 'OLD', next_number: 13 },
          { prefix: 'RENAMED', next_number: 20 },
        ])
      } finally {
        await client.query('ROLLBACK')
        await client.end()
      }
    })
  }
)
