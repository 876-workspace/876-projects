import { randomUUID } from 'node:crypto'
import { Client } from 'pg'
import { expect, it } from 'vitest'

// Run only against a migrated scratch database. The fixture has no dependencies
// on a project's workflow or membership, and never leaves the transaction.
const url = process.env.PROJECTS_TEST_DATABASE_URL
it.skipIf(!url || !new URL(url).pathname.startsWith('/work_cal_'))(
  'queues every target in the transaction that changes it',
  async () => {
    const db = new Client({ connectionString: url })
    await db.connect()
    const tenant = randomUUID()
    try {
      await db.query('BEGIN')
      await db.query(
        'INSERT INTO projects_tenants(id,organization_id,created_at,updated_at) VALUES ($1,$1,0,0)',
        [tenant]
      )
      await db.query(
        "INSERT INTO projects_projects(id,tenant_id,name,key,slug,created_at,updated_at) VALUES ($1,$1,'Project',$1,$1,0,0)",
        [tenant]
      )
      await db.query(
        "INSERT INTO projects_workflow_states(id,tenant_id,key,name,category,color,created_at,updated_at) VALUES ($1,$1,$1,'Open','unstarted','blue',0,0)",
        [tenant]
      )
      await db.query(
        "INSERT INTO projects_issues(id,tenant_id,number,identifier,title,workflow_state_id,created_at,updated_at) VALUES ($1,$1,1,$1,'Task',$1,0,0)",
        [tenant]
      )
      await db.query(
        "INSERT INTO projects_goals(id,tenant_id,project_id,key,name,created_at,updated_at) VALUES ($1,$1,$1,$1,'Goal',0,0)",
        [tenant]
      )
      await db.query(
        'INSERT INTO projects_event_links(event_id,tenant_id,project_id,created_at,updated_at) VALUES ($1,$1,$1,0,0)',
        [tenant]
      )
      await db.query(
        `INSERT INTO projects_reminder_offsets(reminder_id,tenant_id,target_kind,target_id,user_id,minutes)
      SELECT $1 || kind,$1,kind,$1,'user',2880 FROM unnest(ARRAY['issue','goal','event']) AS kind`,
        [tenant]
      )
      await db.query(
        'UPDATE projects_issues SET due_date=2100000000 WHERE id=$1',
        [tenant]
      )
      await db.query('UPDATE projects_goals SET target_date=NULL WHERE id=$1', [
        tenant,
      ])
      await db.query(
        'UPDATE projects_event_links SET updated_at=1 WHERE event_id=$1',
        [tenant]
      )
      const result = await db.query(
        'SELECT target_kind FROM projects_reminder_offsets WHERE tenant_id=$1 AND pending ORDER BY target_kind',
        [tenant]
      )
      expect(result.rows.map((row) => row.target_kind)).toEqual([
        'event',
        'goal',
        'issue',
      ])
      await db.query('DELETE FROM projects_event_links WHERE event_id=$1', [
        tenant,
      ])
      const event = await db.query(
        "SELECT revision FROM projects_reminder_offsets WHERE tenant_id=$1 AND target_kind='event'",
        [tenant]
      )
      expect(event.rows[0].revision).toBe(2)
    } finally {
      await db.query('ROLLBACK')
      await db.end()
    }
  }
)
