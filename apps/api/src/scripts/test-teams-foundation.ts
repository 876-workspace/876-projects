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
const { prisma, disconnectDb } = await import('../db/index.js')
const service = await import('../modules/teams/teams.service.js')
const { applyDocsTeamspaceMembershipSnapshot } =
  await import('../modules/docs/docs.teamspace-membership-sync.js')
const { parseSchemaModels, tenantScope, isIdentityField } =
  await import('../modules/teams/identity-inventory.js')
const human: HumanPrincipal = {
  kind: 'human',
  tenantId: 't1',
  membershipId: 'm1',
  activeMembership: true,
  activeAppAssignment: true,
  memberType: 'member',
  permissions: [
    'teams.create',
    'teams.claim-ownership',
    'teams.manage-hierarchy',
  ],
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
    CREATE TABLE projects_projects (
      id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, name TEXT NOT NULL DEFAULT '',
      key TEXT NOT NULL, slug TEXT NOT NULL DEFAULT '', description TEXT,
      manual_identity JSONB, detected_identity JSONB, identity_observation JSONB,
      lead_user_id TEXT,
      status TEXT NOT NULL DEFAULT 'planned', health TEXT NOT NULL DEFAULT 'on-track',
      start_date BIGINT, target_date BIGINT,
      next_issue_number INTEGER NOT NULL, customer_id TEXT,
      default_work_item_type_id TEXT, position INTEGER NOT NULL DEFAULT 0,
      archived_at BIGINT, created_at BIGINT NOT NULL DEFAULT 1,
      updated_at BIGINT NOT NULL DEFAULT 1
    );
    CREATE TABLE projects_project_members (
      id TEXT PRIMARY KEY, project_id TEXT NOT NULL, user_id TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'member', created_at BIGINT NOT NULL DEFAULT 1
    );
    CREATE TABLE projects_issues (id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, project_id TEXT NOT NULL, number INTEGER NOT NULL, identifier TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'todo', created_at BIGINT NOT NULL DEFAULT 1);
    CREATE UNIQUE INDEX projects_issues_project_id_number_key ON projects_issues(project_id, number);
    CREATE UNIQUE INDEX projects_issues_tenant_id_identifier_key ON projects_issues(tenant_id, identifier);
    CREATE TABLE projects_issue_events (id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL, issue_id TEXT NOT NULL, actor_user_id TEXT, type TEXT NOT NULL, from_value TEXT, to_value TEXT, created_at BIGINT NOT NULL);
    CREATE TABLE projects_docs_pages (id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL);
    INSERT INTO projects_tenants VALUES ('t1','org1'),('t2','org2');
    INSERT INTO projects_projects(id,tenant_id,key,next_issue_number)
      VALUES ('p1','t1','LEG',143),('p2','t2','OTHER',1),('p3','t1','EMPTY',1);
    INSERT INTO projects_issues(id,tenant_id,project_id,number,identifier) VALUES ('i1','t1','p1',142,'LEG-142');
    INSERT INTO projects_docs_pages VALUES ('doc1','t1');
  `)
  await pool.query(
    await readFile(
      new URL(
        '../../prisma/migrations/20261023090000_teams_foundation/migration.sql',
        import.meta.url
      ),
      'utf8'
    )
  )
  for (const migration of [
    '20261024100000_team_group_bindings/migration.sql',
    '20261024120000_issue_team_move_event_metadata/migration.sql',
    '20261025100000_docs_teamspaces/migration.sql',
    '20261025110000_multi_team_issue_numbering/migration.sql',
    '20261025120000_docs_teamspace_sync_health/migration.sql',
    '20261025130000_issue_identifier_alias_backfill/migration.sql',
  ]) {
    await pool.query(
      await readFile(
        new URL(`../../prisma/migrations/${migration}`, import.meta.url),
        'utf8'
      )
    )
  }
  assert.deepEqual(
    (
      await pool.query(
        'SELECT identifier, number, team_id FROM projects_issues'
      )
    ).rows,
    [{ identifier: 'LEG-142', number: 142, team_id: null }]
  )
  assert.deepEqual(
    (
      await pool.query(
        'SELECT tenant_id, issue_id, identifier FROM projects_issue_identifier_aliases'
      )
    ).rows,
    [{ tenant_id: 't1', issue_id: 'i1', identifier: 'LEG-142' }]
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
  const secondTenantTeam = await service.create(
    { ...human, tenantId: 't2' },
    createTeamSchema.parse({ name: 'Team', key: 'TEAM', slug: 'team' }),
    { maxTeams: 10 }
  )
  // Team and legacy Project allocators may legitimately produce the same
  // numeric suffix inside one Project; the identifier remains unambiguous.
  await pool.query(
    `INSERT INTO projects_issues(id, tenant_id, project_id, number, identifier)
     VALUES ('i-legacy-one', 't2', 'p2', 1, 'OTHER-1')`
  )
  await pool.query(
    `INSERT INTO projects_issues(id, tenant_id, project_id, number, identifier, team_id)
     VALUES ('i-team-one', 't2', 'p2', 1, 'TEAM-1', $1)`,
    [secondTenantTeam.id]
  )
  assert.equal(
    (
      await pool.query(
        `SELECT count(*)::int AS count FROM projects_issues WHERE project_id = 'p2' AND number = 1`
      )
    ).rows[0].count,
    2
  )
  const projectRepository =
    await import('../modules/projects/projects.repository.js')
  const createdProject = await projectRepository.create({
    id: 'pnew',
    tenantId: 't1',
    name: 'New project',
    key: 'NEW',
    slug: 'new-project',
    description: null,
    status: 'planned',
    health: 'on-track',
    nextIssueNumber: 1,
    position: 0,
    createdAt: 2n,
    updatedAt: 2n,
    leadTeamId: team.id,
  })
  assert.equal(createdProject?.id, 'pnew')
  const collaboratorService =
    await import('../modules/teams/project-collaborators.service.js')
  const projectEditor = { ...human, permissions: ['projects.edit'] }
  const leadCollaborator = await collaboratorService.add(
    projectEditor,
    'pnew',
    'm2',
    'lead',
    people
  )
  assert.equal(leadCollaborator.role, 'lead')
  assert.equal(
    (await prisma.project.findUniqueOrThrow({ where: { id: 'pnew' } }))
      .leadMembershipId,
    'm2'
  )
  await assert.rejects(collaboratorService.remove(projectEditor, 'pnew', 'm2'))
  const editorCollaborator = await collaboratorService.add(
    projectEditor,
    'pnew',
    'm1',
    'editor',
    people
  )
  assert.equal(editorCollaborator.role, 'editor')
  assert.equal(
    (await collaboratorService.list(projectEditor, 'pnew')).length,
    2
  )
  await collaboratorService.remove(projectEditor, 'pnew', 'm1')
  assert.equal(
    await prisma.projectCollaborator.count({
      where: { projectId: 'pnew', membershipId: 'm1' },
    }),
    0
  )
  assert.equal(
    await prisma.projectTeam.count({
      where: { projectId: 'pnew', teamId: team.id, role: 'lead' },
    }),
    1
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
  await prisma.team.update({
    where: { id: team.id },
    data: { nextIssueNumber: 143 },
  })
  await prisma.projectTeam.create({
    data: {
      id: 'project-team-lead',
      tenantId: 't1',
      projectId: 'p1',
      teamId: team.id,
      role: 'lead',
      createdAt: 1n,
    },
  })
  await assert.rejects(
    service.attachProjectTeam(human, 'p3', team.id, 'contributor'),
    /lead Team/
  )
  await assert.rejects(
    service.attachProjectTeam(human, 'p1', team.id, 'contributor'),
    /lead Team/
  )
  const issueRepository =
    await import('../modules/issues/issues.repository.js')
  assert.equal(
    await issueRepository.transaction((tx) =>
      tx.teamIsActiveOnProject('p1', team.id)
    ),
    true
  )
  assert.equal(
    await issueRepository.transaction((tx) =>
      tx.teamIsActiveOnProject('p3', team.id)
    ),
    false
  )
  const teamAllocations = await Promise.all(
    Array.from({ length: 20 }, () =>
      issueRepository.transaction((tx) => tx.allocateIssueNumber('p1', team.id))
    )
  )
  assert.deepEqual(
    teamAllocations
      .map((allocation) => allocation?.number)
      .sort((a, b) => (a ?? 0) - (b ?? 0)),
    Array.from({ length: 20 }, (_, index) => index + 143)
  )
  assert.ok(teamAllocations.every((allocation) => allocation?.key === 'PLAT'))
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
  const groupBinding = await service.createGroupBinding(
    acting,
    team.id,
    'g1',
    'convert_to_direct',
    { membershipIds: ['m3'] },
    people
  )
  assert.equal(groupBinding.sync.addedMembershipCount, 1)
  assert.equal(groupBinding.sync.retainedMembershipCount, 0)
  assert.deepEqual(
    await service.removeDirectMember(acting, team.id, 'm3', people),
    { membershipId: 'm3', membershipRetained: true }
  )
  await service.syncGroupBindingFromSystem(
    't1',
    team.id,
    groupBinding.binding.id,
    { membershipIds: ['m2', 'm3'] },
    people
  )
  assert.equal(
    await prisma.teamMembershipSource.count({
      where: {
        teamMembershipId: m3.id,
        sourceType: 'org_group',
        sourceId: 'g1',
      },
    }),
    1
  )
  assert.equal(
    await prisma.teamMembershipSource.count({
      where: {
        sourceType: 'org_group',
        sourceId: 'g1',
        teamMembership: { membershipId: 'm2', teamId: team.id },
      },
    }),
    1
  )
  const sourcesBeforeCoreFailure = await prisma.teamMembershipSource.count({
    where: { teamMembership: { teamId: team.id } },
  })
  await service.markGroupBindingSyncFailedFromSystem(
    't1',
    team.id,
    groupBinding.binding.id,
    'Core unavailable'
  )
  assert.equal(
    await prisma.teamMembershipSource.count({
      where: { teamMembership: { teamId: team.id } },
    }),
    sourcesBeforeCoreFailure
  )
  assert.equal(
    await prisma.teamMembershipSource.count({
      where: { teamMembershipId: m3.id },
    }),
    1
  )
  const unbindPreview = await service.previewGroupUnbind(
    acting,
    team.id,
    groupBinding.binding.id
  )
  assert.equal(unbindPreview.membershipLosses, 1)
  const unbound = await service.unbindGroup(
    acting,
    team.id,
    groupBinding.binding.id,
    'convert_to_direct'
  )
  assert.equal(unbound.convertedMembershipCount, 1)
  assert.equal(
    await prisma.teamMembershipSource.count({
      where: { teamMembershipId: m3.id, sourceType: 'direct' },
    }),
    1
  )
  await assert.rejects(
    prisma.teamMembershipSource.create({
      data: {
        id: 'bad-group-owner',
        tenantId: m3.tenantId,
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
  await assert.rejects(
    service.update(human, team.id, { accessMode: 'private' }, people)
  )
  assert.equal(
    (await prisma.team.findUniqueOrThrow({ where: { id: team.id } }))
      .accessMode,
    'open'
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
  const teamspace = await prisma.docsTeamspace.create({
    data: {
      id: 'docs-teamspace-1',
      tenantId: 't1',
      name: 'Engineering Docs',
      slug: 'engineering-docs',
      accessMode: 'open',
      isDefault: true,
      createdAt: 2n,
      updatedAt: 2n,
    },
  })
  await prisma.docsTeamspaceMembership.create({
    data: {
      id: 'docs-teamspace-member-1',
      tenantId: 't1',
      teamspaceId: teamspace.id,
      membershipId: 'm2',
      createdAt: 2n,
      updatedAt: 2n,
      sources: {
        create: {
          id: 'docs-teamspace-default-source',
          sourceType: 'org_default',
          sourceId: '',
          createdAt: 2n,
        },
      },
    },
  })
  await prisma.docsTeamspaceTeamBinding.create({
    data: {
      id: 'docs-teamspace-team-link',
      tenantId: 't1',
      teamspaceId: teamspace.id,
      teamId: team.id,
      createdAt: 2n,
    },
  })
  await prisma.docsPageTeamspace.create({
    data: {
      tenantId: 't1',
      pageId: 'doc1',
      teamspaceId: teamspace.id,
      createdAt: 2n,
    },
  })
  const linkedMembership = await applyDocsTeamspaceMembershipSnapshot({
    tenantId: 't1',
    teamspaceId: teamspace.id,
    sourceType: 'team_link',
    sourceId: team.id,
    membershipIds: ['m2', 'm3'],
    allowGuests: false,
    people,
  })
  assert.equal(linkedMembership.added, 2)
  const unlinkedMembership = await applyDocsTeamspaceMembershipSnapshot({
    tenantId: 't1',
    teamspaceId: teamspace.id,
    sourceType: 'team_link',
    sourceId: team.id,
    membershipIds: [],
    allowGuests: false,
    people,
  })
  assert.equal(unlinkedMembership.retainedByOtherSource, 1)
  assert.equal(
    await prisma.docsTeamspaceMembership.count({
      where: {
        teamspaceId: teamspace.id,
        membershipId: 'm2',
        status: 'active',
      },
    }),
    1
  )
  assert.equal(
    await prisma.docsTeamspaceMembership.count({
      where: {
        teamspaceId: teamspace.id,
        membershipId: 'm3',
        status: 'active',
      },
    }),
    0
  )
  assert.equal(
    await prisma.docsTeamspaceMembershipSource.count({
      where: { sourceType: 'org_default' },
    }),
    1
  )
  await assert.rejects(
    prisma.docsPageTeamspace.create({
      data: {
        tenantId: 't2',
        pageId: 'doc1',
        teamspaceId: teamspace.id,
        createdAt: 2n,
      },
    })
  )
  await service.update(
    recovery,
    team.id,
    { accessMode: 'open' },
    withoutOldOwners
  )
  const child = await service.create(
    recovery,
    createTeamSchema.parse({
      name: 'Mobile',
      key: 'MOB',
      slug: 'mobile',
      allowGuests: true,
    }),
    { maxTeams: 5, maxHierarchyDepth: 3 }
  )
  const guestPerson = { ...person('guest'), memberType: 'guest' as const }
  const hierarchyPeople = [...withoutOldOwners, guestPerson]
  await service.addMember(
    recovery,
    child.id,
    'guest',
    'member',
    hierarchyPeople
  )
  const hierarchyEntitlements = { maxTeams: 5, maxHierarchyDepth: 3 }
  let hierarchyPreview = await service.previewParentChange(
    recovery,
    child.id,
    team.id,
    hierarchyEntitlements,
    hierarchyPeople
  )
  assert.equal(hierarchyPreview.change.toParentTeamId, team.id)
  assert.equal(hierarchyPreview.membershipEffects.guestMembershipsExempt, 1)
  await prisma.team.update({
    where: { id: child.id },
    data: { updatedAt: BigInt(hierarchyPreview.teamUpdatedAt + 1) },
  })
  await assert.rejects(
    service.changeParent(
      recovery,
      child.id,
      team.id,
      hierarchyPreview.teamUpdatedAt,
      hierarchyEntitlements,
      hierarchyPeople
    ),
    /after the preview/
  )
  hierarchyPreview = await service.previewParentChange(
    recovery,
    child.id,
    team.id,
    hierarchyEntitlements,
    hierarchyPeople
  )
  await service.changeParent(
    recovery,
    child.id,
    team.id,
    hierarchyPreview.teamUpdatedAt,
    hierarchyEntitlements,
    hierarchyPeople
  )
  assert.equal(
    await prisma.teamMembershipSource.count({
      where: {
        sourceType: 'child_team_requirement',
        sourceId: child.id,
        teamMembership: { membershipId: 'guest' },
      },
    }),
    0
  )
  await service.removeDirectMember(
    recovery,
    child.id,
    recovery.membershipId,
    withoutOldOwners
  )
  assert.equal(
    await prisma.teamMembership.findUnique({
      where: {
        teamId_membershipId: {
          teamId: child.id,
          membershipId: recovery.membershipId,
        },
      },
    }),
    null
  )
  assert.equal((await service.retrieve(recovery, child.id)).id, child.id)
  await service.addMember(recovery, child.id, 'm3', 'member', hierarchyPeople)
  assert.ok(
    await prisma.teamMembershipSource.findFirst({
      where: {
        sourceType: 'child_team_requirement',
        sourceId: child.id,
        teamMembership: { teamId: team.id, membershipId: 'm3' },
      },
    })
  )
  await assert.rejects(
    service.removeDirectMember(recovery, team.id, 'm3', hierarchyPeople),
    /child Team still requires/
  )
  await service.removeDirectMember(recovery, child.id, 'm3', hierarchyPeople)
  assert.equal(
    await prisma.teamMembershipSource.count({
      where: {
        sourceType: 'child_team_requirement',
        sourceId: child.id,
        teamMembership: { membershipId: 'm3' },
      },
    }),
    0
  )
  const m4 = person('m4')
  const m4Principal = { ...human, membershipId: 'm4' }
  const hierarchyPeopleWithM4 = [...hierarchyPeople, m4]
  await service.addMember(
    recovery,
    child.id,
    'm4',
    'member',
    hierarchyPeopleWithM4
  )
  await prisma.team.update({
    where: { id: team.id },
    data: { accessMode: 'private' },
  })
  await prisma.team.update({
    where: { id: child.id },
    data: { visibilityUnderPrivateParent: 'fully_private' },
  })
  await prisma.projectTeam.create({
    data: {
      id: 'private-child-project-link',
      tenantId: 't1',
      projectId: 'pnew',
      teamId: child.id,
      role: 'contributor',
      createdAt: 2n,
    },
  })
  const projectTeams = await import('../modules/teams/teams.service.js')
  const outsiderProjectTeams = await projectTeams.listProjectTeams(
    recovery,
    'pnew'
  )
  assert.equal(
    outsiderProjectTeams.some((association) => association.teamId === child.id),
    false
  )
  const childMemberProjectTeams = await projectTeams.listProjectTeams(
    m4Principal,
    'pnew'
  )
  assert.equal(
    childMemberProjectTeams.some(
      (association) => association.teamId === child.id
    ),
    true
  )
  const teamRepository =
    await import('../modules/teams/teams.repository.js')
  const outsiderTeams = await teamRepository.listForPrincipal('t1', 'm5', {
    limit: 50,
    includeRetired: false,
    regularMember: true,
  })
  assert.equal(
    outsiderTeams.some((item) => item.id === child.id),
    false
  )
  const childMemberTeams = await teamRepository.listForPrincipal('t1', 'm4', {
    limit: 50,
    includeRetired: false,
    regularMember: true,
  })
  assert.equal(
    childMemberTeams.some((item) => item.id === child.id),
    true
  )
  await assert.rejects(service.retrieve(recovery, child.id), /Team not found/)
  assert.equal((await service.retrieve(m4Principal, child.id)).id, child.id)
  await assert.rejects(
    service.previewParentChange(
      recovery,
      team.id,
      child.id,
      hierarchyEntitlements,
      hierarchyPeopleWithM4
    ),
    /descendant/
  )
  const detachPreview = await service.previewParentChange(
    recovery,
    child.id,
    null,
    hierarchyEntitlements,
    hierarchyPeopleWithM4
  )
  await service.changeParent(
    recovery,
    child.id,
    null,
    detachPreview.teamUpdatedAt,
    hierarchyEntitlements,
    hierarchyPeopleWithM4
  )
  await prisma.team.update({
    where: { id: team.id },
    data: { accessMode: 'open' },
  })
  await prisma.team.update({
    where: { id: child.id },
    data: { visibilityUnderPrivateParent: null },
  })
  assert.equal(
    (await prisma.team.findUniqueOrThrow({ where: { id: child.id } }))
      .parentTeamId,
    null
  )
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
    'Teams expansion, legacy preservation, tenant isolation, Project lead invariants, membership provenance, Group unbind, owner recovery, hierarchy preview/moves and privacy, Project collaborator lead invariants, private Project-Team filtering, Project and Team issue-number concurrency, rollback and entitlement checks passed.'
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
