import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { Pool } from 'pg'
import { createTeamSchema, type HumanPrincipal } from '@876/projects/teams'

// Disposable fixture only. Refuse every production/shared development database.
const url =
  process.env.PROJECTS_TEAMS_TEST_DATABASE_URL ??
  'postgresql://postgres@127.0.0.1:55468/teams_test'
const target = new URL(url)
if (
  target.hostname !== '127.0.0.1' ||
  target.port !== '55468' ||
  target.pathname !== '/teams_test'
)
  throw new Error('Requires isolated teams_test on loopback port 55468.')
const admin = new Pool({ connectionString: url })
const databaseName = `teams_test_${Date.now()}`
await admin.query(`CREATE DATABASE "${databaseName}"`)
target.pathname = `/${databaseName}`
process.env.PROJECTS_DATABASE_URL = target.toString()
const pool = new Pool({ connectionString: target.toString() })
const { prisma, disconnectDb } = await import('../src/db/index.js')
const service = await import('../src/modules/teams/teams.service.js')
const { parseSchemaModels, tenantScope, isIdentityField } =
  await import('../src/modules/teams/identity-inventory.js')
const human: HumanPrincipal = {
  kind: 'human',
  tenantId: 't1',
  membershipId: 'm1',
  activeMembership: true,
  activeAppAssignment: true,
  memberType: 'member',
  permissions: ['projects.team.create', 'projects.team.claim_ownership'],
}
const person = (id: string) => ({
  membershipId: id,
  userId: `u${id}`,
  organizationRole: 'staff',
  status: 'active',
  memberType: 'member' as const,
  projectsAccess: true,
  permissions: [],
})
const people = [person('m1'), person('m2'), person('m3')]
try {
  // Minimal pre-expansion tables include legacy work and counters. A nonempty DB fails here.
  await pool.query(`
    CREATE TABLE projects_tenants (id TEXT PRIMARY KEY, organization_id TEXT UNIQUE NOT NULL);
    CREATE TABLE projects_projects (id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, key TEXT NOT NULL, next_issue_number INTEGER NOT NULL);
    CREATE TABLE projects_issues (id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, project_id TEXT NOT NULL, number INTEGER NOT NULL, identifier TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'todo');
    INSERT INTO projects_tenants VALUES ('t1','org1'),('t2','org2');
    INSERT INTO projects_projects VALUES ('p1','t1','LEG',143),('p2','t2','OTHER',1);
    INSERT INTO projects_issues(id,tenant_id,project_id,number,identifier) VALUES ('i1','t1','p1',142,'LEG-142');
  `)
  await pool.query(
    await readFile(
      new URL(
        '../prisma/migrations/20261023090000_teams_foundation/migration.sql',
        import.meta.url
      ),
      'utf8'
    )
  )
  assert.deepEqual(
    (
      await pool.query(
        'SELECT identifier, number, team_id FROM projects_issues'
      )
    ).rows,
    [{ identifier: 'LEG-142', number: 142, team_id: null }]
  )
  assert.equal(
    (
      await pool.query(
        "SELECT next_issue_number FROM projects_projects WHERE id='p1'"
      )
    ).rows[0].next_issue_number,
    143
  )
  const team = await service.create(
    human,
    createTeamSchema.parse({ name: 'Platform', key: 'PLAT', slug: 'platform' }),
    { maxTeams: 10 }
  )
  assert.equal(
    await prisma.teamMembership.count({
      where: { teamId: team.id, effectiveRole: 'owner' },
    }),
    1
  )
  assert.equal(
    await prisma.teamAuditEvent.count({
      where: { teamId: team.id, type: 'team.created' },
    }),
    1
  )
  await assert.rejects(
    service.removeDirectMember(human, team.id, 'm1', people),
    /active owner/
  )
  await service.addMember(human, team.id, 'm2', 'owner', people)
  // Both callers start with two owners; the row lock forces one to observe the other's removal.
  const removals = await Promise.allSettled([
    service.removeDirectMember(human, team.id, 'm1', people),
    service.removeDirectMember(
      { ...human, membershipId: 'm2' },
      team.id,
      'm2',
      people
    ),
  ])
  assert.equal(removals.filter((r) => r.status === 'fulfilled').length, 1)
  assert.equal(
    await prisma.teamMembership.count({
      where: { teamId: team.id, effectiveRole: 'owner' },
    }),
    1
  )
  const owner = await prisma.teamMembership.findFirstOrThrow({
    where: { teamId: team.id, effectiveRole: 'owner' },
  })
  const acting = { ...human, membershipId: owner.membershipId }
  await service.addMember(acting, team.id, 'm3', 'member', people)
  const m3 = await prisma.teamMembership.findUniqueOrThrow({
    where: { teamId_membershipId: { teamId: team.id, membershipId: 'm3' } },
  })
  await prisma.teamMembershipSource.create({
    data: {
      id: 'group-source',
      teamMembershipId: m3.id,
      sourceType: 'org_group',
      sourceId: 'g1',
      grantedRole: 'member',
      createdAt: 1n,
    },
  })
  assert.deepEqual(
    await service.removeDirectMember(acting, team.id, 'm3', people),
    { membershipId: 'm3', membershipRetained: true }
  )
  assert.equal(
    await prisma.teamMembershipSource.count({
      where: { teamMembershipId: m3.id },
    }),
    1
  )
  await assert.rejects(
    prisma.teamMembershipSource.create({
      data: {
        id: 'bad-group-owner',
        teamMembershipId: m3.id,
        sourceType: 'org_group',
        sourceId: 'g2',
        grantedRole: 'owner',
        createdAt: 1n,
      },
    })
  )
  await assert.rejects(
    prisma.projectTeam.create({
      data: {
        id: 'cross-tenant',
        tenantId: 't2',
        projectId: 'p2',
        teamId: team.id,
        role: 'lead',
        createdAt: 1n,
      },
    })
  )
  // Private recovery metadata is separate from ordinary discovery/content permission.
  await prisma.team.update({
    where: { id: team.id },
    data: { accessMode: 'private' },
  })
  const recovery = { ...human, membershipId: 'recovery' }
  const withoutOldOwners = [
    ...people.filter((p) => p.membershipId !== owner.membershipId),
    person('recovery'),
  ]
  assert.equal(
    (await service.ownerlessMetadata(recovery, withoutOldOwners)).length,
    1
  )
  await assert.rejects(
    service.ownerlessMetadata(
      { ...recovery, activeAppAssignment: false },
      withoutOldOwners
    ),
    /not authorized|forbidden|permission/i
  )
  await assert.rejects(service.retrieve(recovery, team.id), /Team not found/)
  await service.claimOwnership(recovery, team.id, withoutOldOwners)
  assert.equal((await service.retrieve(recovery, team.id)).id, team.id)
  assert.equal(
    await prisma.teamAuditEvent.count({
      where: { teamId: team.id, type: 'team.owner_claimed' },
    }),
    1
  )
  await assert.rejects(
    service.claimOwnership(recovery, team.id, withoutOldOwners),
    /Team not found/
  )
  await service.setRetired(recovery, team.id, true, withoutOldOwners)
  await assert.rejects(
    service.addMember(recovery, team.id, 'm3', 'member', withoutOldOwners),
    /Restore/
  )
  await service.setRetired(recovery, team.id, false, withoutOldOwners)
  await assert.rejects(
    service.addMember(recovery, team.id, 'guest', 'owner', [
      ...withoutOldOwners,
      { ...person('guest'), memberType: 'guest' as const },
    ]),
    /Guests cannot own/
  )
  const creations = await Promise.allSettled([
    service.create(
      human,
      createTeamSchema.parse({ name: 'Second', key: 'SEC', slug: 'second' }),
      { maxTeams: 2 }
    ),
    service.create(
      human,
      createTeamSchema.parse({ name: 'Third', key: 'THI', slug: 'third' }),
      { maxTeams: 2 }
    ),
  ])
  assert.equal(creations.filter((r) => r.status === 'fulfilled').length, 1)
  assert.equal(await prisma.team.count({ where: { tenantId: 't1' } }), 2)
  const beforeDuplicate = await prisma.teamAuditEvent.count()
  await assert.rejects(
    service.create(
      human,
      createTeamSchema.parse({
        name: 'Duplicate',
        key: 'PLAT',
        slug: 'duplicate',
      }),
      { maxTeams: null }
    )
  )
  assert.equal(await prisma.teamAuditEvent.count(), beforeDuplicate)
  const models = parseSchemaModels([
    `model Project {\n id String @id\n tenantId String @map("tenant_id")\n @@map("projects_projects")\n}`,
    `model ProjectMember {\n id String @id\n projectId String @map("project_id")\n userId String @map("user_id")\n project Project @relation(fields: [projectId], references: [id])\n @@map("projects_project_members")\n}`,
  ])
  assert.deepEqual(tenantScope(models[1], models), {
    joins: 'JOIN "projects_projects" s1 ON s0."project_id" = s1."id"',
    where: 's1."tenant_id" = $1',
  })
  assert.equal(isIdentityField('teamMembershipId'), false)
  assert.equal(isIdentityField('actorUserId'), true)
  console.log(
    'Teams expansion, legacy preservation, tenant isolation, provenance, owner recovery, concurrency, rollback and entitlement checks passed.'
  )
} catch (error) {
  // Expected application assertions must never be confused with migration success.
  throw error
} finally {
  await disconnectDb()
  await pool.end()
  await admin.query(`DROP DATABASE "${databaseName}"`)
  await admin.end()
}
