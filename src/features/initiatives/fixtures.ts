import type {
  Initiative,
  InitiativeProject,
  InitiativeRollup,
  StatusUpdate,
} from '@876/projects/contracts'

export function makeInitiative(
  overrides: Partial<Initiative> = {}
): Initiative {
  return {
    object: 'projects.initiative',
    id: 'ini_1',
    tenantId: 'tenant_1',
    name: 'Reliability',
    slug: 'reliability',
    summary: null,
    description: null,
    status: 'active',
    health: 'on-track',
    priority: 'high',
    ownerUserId: 'user_1',
    leadTeamId: null,
    startDate: null,
    targetDate: Date.UTC(2026, 5, 30) / 1000,
    startDatePrecision: 'day',
    targetDatePrecision: 'quarter',
    parentInitiativeId: null,
    position: 0,
    revision: 3,
    archivedAt: null,
    updateCadence: 'off',
    updateStale: false,
    nextUpdateDue: null,
    createdAt: 1_700_000_000,
    updatedAt: 1_700_000_000,
    ...overrides,
  }
}

export function makeRollup(
  overrides: Partial<InitiativeRollup> = {}
): InitiativeRollup {
  return {
    object: 'projects.initiative-rollup',
    schemaVersion: 1,
    initiativeId: 'ini_1',
    generatedAt: 1,
    initiativeCount: 1,
    percentage: null,
    measurableProjects: 0,
    completedProjects: 0,
    canceledProjects: 0,
    unknownProgressProjects: 0,
    totalProjects: 0,
    activeProjectsHealth: { onTrack: 0, atRisk: 0, offTrack: 0, noUpdate: 0 },
    completionRatePerWeek: [],
    ...overrides,
  }
}

export function makeUpdate(
  overrides: Partial<StatusUpdate> = {}
): StatusUpdate {
  return {
    object: 'projects.status-update',
    id: 'upd_1',
    tenantId: 'tenant_1',
    subjectType: 'initiative',
    subjectId: 'ini_1',
    health: 'at-risk',
    body: 'Slipping on the migration',
    contentFormat: 'markdown',
    content: null,
    source: 'manual',
    actor: null,
    authorUserId: 'user_1',
    authorExecutionId: null,
    progress: null,
    publishedAt: 1_700_000_100,
    publishedByUserId: 'user_1',
    revision: 0,
    editedAt: null,
    createdAt: 1_700_000_000,
    updatedAt: 1_700_000_000,
    ...overrides,
  }
}

export function makeInitiativeProject(
  overrides: Partial<InitiativeProject> = {}
): InitiativeProject {
  return {
    object: 'projects.initiative-project',
    id: 'link_1',
    initiativeId: 'ini_1',
    projectId: 'proj_1',
    position: 0,
    createdAt: 1_700_000_000,
    project: {
      id: 'proj_1',
      name: 'Core API',
      key: 'CORE',
      slug: 'core-api',
      status: 'active',
      health: 'on-track',
      priority: 'high',
      targetDate: 1_750_000_000,
      archivedAt: null,
    },
    ...overrides,
  }
}
