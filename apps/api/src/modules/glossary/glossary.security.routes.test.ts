import { createHash } from 'node:crypto'
import express from 'express'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { errorHandler } from '../../http/error-handler.js'
import { setServiceAuthenticatorForTests } from '../../http/scoped-auth.js'
import { providers, setProvidersForTest } from '../../providers/index.js'
import {
  createFakeServiceAuthenticator,
  fakePrincipal,
} from '../../test/fake-service-auth.js'
import { completeProjectAccessPrisma } from '../../test/project-access-prisma.js'

type RepoRow = {
  id: string
  tenantId: string
  name: string
  url: string | null
  defaultBranch: string | null
}
type ProjectRow = {
  id: string
  tenantId: string
  key: string
  visibility: string
  nextDecisionNumber?: number
}
type ProjectMemberRow = {
  id: string
  tenantId: string
  projectId: string
  userId: string
  membershipId?: string
  role: string
}
type ProjectTeamRow = {
  tenantId: string
  projectId: string
  teamId: string
}
type ProjectRepoRow = {
  id: string
  tenantId: string
  projectId: string
  repositoryId: string
  rootPath: string
}
type KnowledgeSourceRow = {
  id: string
  tenantId: string
  repositoryId: string
  path: string
  kind: string
  recordType: string | null
  recordId: string | null
  contentHash: string
  commit: string | null
  state: string
  lastSeenAt: bigint
  createdAt: bigint
  updatedAt: bigint
}
type DecisionRow = {
  id: string
  tenantId: string
  projectId: string | null
  number: number | null
  runId: string | null
  planId: string | null
  phaseId: string | null
  stepId: string | null
  title: string
  kind: string
  createdByUserId: string | null
  createdByExecutionId: string | null
  bodyMarkdown: string
  category: string | null
  alternatives: unknown
  consequencesMarkdown: string
  status: string
  supersededById: string | null
  decidedAt: bigint | null
  decidedByUserId: string | null
  decidedByExecutionId: string | null
  provenance: string
  sourceRef: string | null
  currentRevision: number
  createdAt: bigint
  updatedAt: bigint
}
type GlossaryTermRow = {
  id: string
  tenantId: string
  projectId: string | null
  context: string
  term: string
  definition: string
  avoid: string[]
  status: string
  source: string
  knowledgeSourceId: string | null
  revision: number
  createdByUserId: string | null
  createdByExecutionId: string | null
  createdAt: bigint
  updatedAt: bigint
}

function memberMatches(
  member: ProjectMemberRow,
  where: Record<string, unknown>
): boolean {
  if (where.tenantId && member.tenantId !== where.tenantId) return false
  if (where.projectId && member.projectId !== where.projectId) return false
  if (where.userId && member.userId !== where.userId) return false
  if (where.membershipId && member.membershipId !== where.membershipId)
    return false
  if (Array.isArray(where.OR)) {
    const clauses = where.OR as Array<Record<string, unknown>>
    if (
      clauses.length > 0 &&
      !clauses.some((clause) => {
        if (clause.userId && member.userId !== clause.userId) return false
        if (clause.membershipId && member.membershipId !== clause.membershipId)
          return false
        return Boolean(clause.userId || clause.membershipId)
      })
    )
      return false
  }
  return true
}

const state = vi.hoisted(() => ({
  tenants: new Map<string, { id: string; organizationId: string }>(),
  projects: [] as ProjectRow[],
  projectMembers: [] as ProjectMemberRow[],
  projectTeams: [] as ProjectTeamRow[],
  repositories: [] as RepoRow[],
  projectRepos: [] as ProjectRepoRow[],
  sources: [] as KnowledgeSourceRow[],
  decisions: [] as DecisionRow[],
  decisionRevisions: [] as Array<Record<string, unknown>>,
  terms: [] as GlossaryTermRow[],
  termRevisions: [] as Array<Record<string, unknown>>,
  events: [] as Array<Record<string, unknown>>,
}))

const mocks = vi.hoisted(() => {
  const tx: Record<string, unknown> = {}
  const prisma = {
    $transaction: vi.fn(async <T>(fn: (client: unknown) => Promise<T>) =>
      fn(tx)
    ),
    repository: {
      findFirst: vi.fn(
        async ({ where }: { where: Record<string, unknown> }) => {
          return (
            state.repositories.find((r) => {
              if (where.tenantId && r.tenantId !== where.tenantId) return false
              if (where.id && r.id !== where.id) return false
              if (Array.isArray(where.OR)) {
                return (where.OR as Array<Record<string, unknown>>).some(
                  (cond) =>
                    (cond.id && r.id === cond.id) ||
                    (cond.name && r.name === cond.name) ||
                    (cond.url && r.url === cond.url)
                )
              }
              return true
            }) ?? null
          )
        }
      ),
      findMany: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
        return state.repositories.filter((r) => {
          if (where.tenantId && r.tenantId !== where.tenantId) return false
          if (where.url && r.url === null) return false
          return true
        })
      }),
    },
    project: {
      findFirst: vi.fn(
        async ({ where }: { where: Record<string, unknown> }) => {
          return (
            state.projects.find(
              (p) =>
                (!where.tenantId || p.tenantId === where.tenantId) &&
                (!where.id || p.id === where.id)
            ) ?? null
          )
        }
      ),
      findMany: vi.fn(
        async ({ where }: { where?: Record<string, unknown> } = {}) => {
          return state.projects.filter((p) => {
            if (where?.tenantId && p.tenantId !== where.tenantId) return false
            if (where?.visibility && p.visibility !== where.visibility)
              return false
            if (
              where?.id &&
              typeof where.id === 'object' &&
              'not' in (where.id as Record<string, unknown>)
            ) {
              if (p.id === (where.id as { not: string }).not) return false
            }
            if (
              where?.id &&
              typeof where.id === 'object' &&
              'in' in (where.id as Record<string, unknown>)
            ) {
              if (!(where.id as { in: string[] }).in.includes(p.id))
                return false
            }
            return true
          })
        }
      ),
      update: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { tenantId_id?: { tenantId: string; id: string }; id?: string }
          data: { nextDecisionNumber?: { increment: number } }
        }) => {
          const project = state.projects.find((p) =>
            where.tenantId_id
              ? p.tenantId === where.tenantId_id.tenantId &&
                p.id === where.tenantId_id.id
              : p.id === where.id
          )!
          project.nextDecisionNumber =
            (project.nextDecisionNumber ?? 1) +
            (data.nextDecisionNumber?.increment ?? 0)
          return { ...project }
        }
      ),
    },
    projectMember: {
      findFirst: vi.fn(
        async ({ where }: { where: Record<string, unknown> }) =>
          state.projectMembers.find((m) => memberMatches(m, where)) ?? null
      ),
      findMany: vi.fn(
        async ({ where }: { where?: Record<string, unknown> } = {}) =>
          state.projectMembers.filter((m) => memberMatches(m, where ?? {}))
      ),
    },
    projectTeam: {
      findMany: vi.fn(
        async ({ where }: { where?: Record<string, unknown> } = {}) => {
          return state.projectTeams.filter(
            (pt) =>
              (!where?.tenantId || pt.tenantId === where.tenantId) &&
              (!where?.projectId || pt.projectId === where.projectId)
          )
        }
      ),
    },
    projectRepository: {
      findMany: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
        return state.projectRepos
          .filter((link) => {
            if (where.tenantId && link.tenantId !== where.tenantId) return false
            if (where.repositoryId) {
              if (typeof where.repositoryId === 'string') {
                if (link.repositoryId !== where.repositoryId) return false
              } else if (
                typeof where.repositoryId === 'object' &&
                'in' in (where.repositoryId as Record<string, unknown>)
              ) {
                if (
                  !(where.repositoryId as { in: string[] }).in.includes(
                    link.repositoryId
                  )
                )
                  return false
              }
            }
            if (where.projectId) {
              if (typeof where.projectId === 'string') {
                if (link.projectId !== where.projectId) return false
              } else if (
                typeof where.projectId === 'object' &&
                'in' in (where.projectId as Record<string, unknown>)
              ) {
                if (
                  !(where.projectId as { in: string[] }).in.includes(
                    link.projectId
                  )
                )
                  return false
              }
            }
            return true
          })
          .map((link) => ({
            ...link,
            project: state.projects.find((p) => p.id === link.projectId)!,
          }))
      }),
      findFirst: vi.fn(
        async ({ where }: { where: Record<string, unknown> }) => {
          return (
            state.projectRepos.find(
              (link) =>
                (!where.tenantId || link.tenantId === where.tenantId) &&
                (!where.repositoryId ||
                  link.repositoryId === where.repositoryId) &&
                (!where.projectId || link.projectId === where.projectId)
            ) ?? null
          )
        }
      ),
    },
    knowledgeSource: {
      findFirst: vi.fn(
        async ({ where }: { where: Record<string, unknown> }) => {
          return (
            state.sources.find(
              (s) =>
                (!where.id || s.id === where.id) &&
                (!where.tenantId || s.tenantId === where.tenantId) &&
                (!where.repositoryId ||
                  s.repositoryId === where.repositoryId) &&
                (!where.path || s.path === where.path) &&
                (!where.recordType || s.recordType === where.recordType) &&
                (!where.recordId || s.recordId === where.recordId)
            ) ?? null
          )
        }
      ),
      findUnique: vi.fn(
        async ({ where }: { where: Record<string, unknown> }) => {
          const comp = where.tenantId_repositoryId_path as
            { tenantId: string; repositoryId: string; path: string } | undefined
          if (comp) {
            return (
              state.sources.find(
                (s) =>
                  s.tenantId === comp.tenantId &&
                  s.repositoryId === comp.repositoryId &&
                  s.path === comp.path
              ) ?? null
            )
          }
          return state.sources.find((s) => s.id === where.id) ?? null
        }
      ),
      findMany: vi.fn(
        async ({
          where,
          take,
          cursor,
          skip,
        }: {
          where: Record<string, unknown>
          take?: number
          cursor?: { id: string }
          skip?: number
        }) => {
          let rows = state.sources.filter((s) => {
            if (where.tenantId && s.tenantId !== where.tenantId) return false
            if (where.repositoryId) {
              if (typeof where.repositoryId === 'string') {
                if (s.repositoryId !== where.repositoryId) return false
              } else if (
                typeof where.repositoryId === 'object' &&
                'in' in (where.repositoryId as Record<string, unknown>)
              ) {
                if (
                  !(where.repositoryId as { in: string[] }).in.includes(
                    s.repositoryId
                  )
                )
                  return false
              }
            }
            if (where.kind && s.kind !== where.kind) return false
            if (where.state && s.state !== where.state) return false
            if (
              where.id &&
              typeof where.id === 'object' &&
              'in' in (where.id as Record<string, unknown>)
            ) {
              const ids = (where.id as { in: string[] }).in
              if (!ids.includes(s.id)) return false
            }
            return true
          })
          rows = [...rows].sort((a, b) => a.id.localeCompare(b.id))
          if (cursor?.id) {
            const idx = rows.findIndex((s) => s.id === cursor.id)
            rows = idx >= 0 ? rows.slice(idx + (skip ?? 0)) : []
          }
          if (typeof take === 'number') {
            rows = rows.slice(0, take)
          }
          return rows
        }
      ),
      create: vi.fn(async ({ data }: { data: KnowledgeSourceRow }) => {
        if (
          state.sources.some(
            (s) =>
              s.tenantId === data.tenantId &&
              s.repositoryId === data.repositoryId &&
              s.path === data.path
          )
        ) {
          throw Object.assign(new Error('duplicate'), { code: 'P2002' })
        }
        state.sources.push({ ...data })
        return { ...data }
      }),
      update: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string }
          data: Partial<KnowledgeSourceRow>
        }) => {
          const row = state.sources.find((s) => s.id === where.id)!
          const next = { ...row, ...data }
          if (
            state.sources.some(
              (s) =>
                s.id !== row.id &&
                s.tenantId === next.tenantId &&
                s.repositoryId === next.repositoryId &&
                s.path === next.path
            )
          ) {
            throw Object.assign(new Error('duplicate'), { code: 'P2002' })
          }
          Object.assign(row, next)
          return { ...row }
        }
      ),
    },
    decision: {
      findFirst: vi.fn(
        async ({ where }: { where: Record<string, unknown> }) => {
          return (
            state.decisions.find(
              (d) =>
                (!where.id || d.id === where.id) &&
                (!where.tenantId || d.tenantId === where.tenantId) &&
                (!where.projectId || d.projectId === where.projectId)
            ) ?? null
          )
        }
      ),
      findMany: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
        return state.decisions.filter((d) => {
          if (where.tenantId && d.tenantId !== where.tenantId) return false
          if (
            where.id &&
            typeof where.id === 'object' &&
            'in' in (where.id as Record<string, unknown>)
          ) {
            if (!(where.id as { in: string[] }).in.includes(d.id)) return false
          }
          return true
        })
      }),
      aggregate: vi.fn(
        async ({ where }: { where: Record<string, unknown> }) => {
          const nums = state.decisions
            .filter(
              (d) =>
                d.tenantId === where.tenantId &&
                d.projectId === where.projectId &&
                d.planId === null &&
                d.number !== null
            )
            .map((d) => d.number!)
          return { _max: { number: nums.length ? Math.max(...nums) : null } }
        }
      ),
      create: vi.fn(async ({ data }: { data: DecisionRow }) => {
        const row = { ...data, supersededById: data.supersededById ?? null }
        state.decisions.push(row)
        return { ...row }
      }),
      update: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string }
          data: Partial<DecisionRow>
        }) => {
          const row = state.decisions.find((d) => d.id === where.id)!
          Object.assign(row, data)
          return { ...row }
        }
      ),
      updateMany: vi.fn(
        async ({
          where,
          data,
        }: {
          where: Record<string, unknown>
          data: Partial<DecisionRow>
        }) => {
          let count = 0
          for (const d of state.decisions) {
            if (
              (!where.id || d.id === where.id) &&
              (!where.tenantId || d.tenantId === where.tenantId)
            ) {
              Object.assign(d, data)
              count += 1
            }
          }
          return { count }
        }
      ),
    },
    decisionRevision: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        state.decisionRevisions.push({ ...data })
        return { ...data }
      }),
    },
    glossaryTerm: {
      findFirst: vi.fn(
        async ({ where }: { where: Record<string, unknown> }) => {
          const row =
            state.terms.find((t) => {
              if (where.id && t.id !== where.id) return false
              if (where.tenantId && t.tenantId !== where.tenantId) return false
              if (
                where.projectId !== undefined &&
                t.projectId !== where.projectId
              )
                return false
              if (where.context !== undefined && t.context !== where.context)
                return false
              if (where.term !== undefined) {
                if (typeof where.term === 'string' && t.term !== where.term)
                  return false
                if (
                  typeof where.term === 'object' &&
                  where.term !== null &&
                  'equals' in (where.term as Record<string, unknown>)
                ) {
                  const target = (where.term as { equals: string }).equals
                  if (t.term.toLowerCase() !== target.toLowerCase())
                    return false
                }
              }
              return true
            }) ?? null
          if (!row) return null
          const source = row.knowledgeSourceId
            ? (state.sources.find((s) => s.id === row.knowledgeSourceId) ??
              null)
            : null
          return {
            ...row,
            knowledgeSource: source
              ? { path: source.path, state: source.state }
              : null,
          }
        }
      ),
      findMany: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
        return state.terms.filter((t) => {
          if (where.tenantId && t.tenantId !== where.tenantId) return false
          if (
            where.knowledgeSourceId &&
            typeof where.knowledgeSourceId === 'string' &&
            t.knowledgeSourceId !== where.knowledgeSourceId
          )
            return false
          if (
            where.knowledgeSourceId &&
            typeof where.knowledgeSourceId === 'object' &&
            'in' in (where.knowledgeSourceId as Record<string, unknown>)
          ) {
            if (
              !(where.knowledgeSourceId as { in: string[] }).in.includes(
                t.knowledgeSourceId ?? ''
              )
            )
              return false
          }
          return true
        })
      }),
      create: vi.fn(async ({ data }: { data: GlossaryTermRow }) => {
        if (
          state.terms.some(
            (t) =>
              t.tenantId === data.tenantId &&
              t.projectId === data.projectId &&
              t.context === data.context &&
              t.term === data.term
          )
        ) {
          throw Object.assign(new Error('duplicate'), { code: 'P2002' })
        }
        state.terms.push({ ...data })
        return { ...data }
      }),
      update: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string }
          data: Partial<GlossaryTermRow>
        }) => {
          const row = state.terms.find((t) => t.id === where.id)!
          Object.assign(row, data)
          return { ...row }
        }
      ),
      updateMany: vi.fn(async () => ({ count: 1 })),
      findUniqueOrThrow: vi.fn(async ({ where }: { where: { id: string } }) =>
        state.terms.find((t) => t.id === where.id)!
      ),
    },
    glossaryTermRevision: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        state.termRevisions.push({ ...data })
        return { ...data }
      }),
    },
    activityEvent: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        state.events.push(data)
        return data
      }),
    },
  }
  Object.assign(tx, prisma)
  return {
    prisma,
    verifySessionToken: vi.fn(),
    resolveSessionAccess: vi.fn(),
    loadCoreTeamPeople: vi.fn(),
    canReadTeamIssue: vi.fn(),
    canEditTeamIssue: vi.fn(),
    effectiveModules: vi.fn(),
    verifyDelegationToken: vi.fn(),
    recordAuthenticatedExecutionActivity: vi.fn(),
    resolveTeamFlags: vi.fn(),
  }
})

vi.mock('../../db/index.js', () => ({ prisma: mocks.prisma }))
vi.mock('../module-state/index.js', () => ({
  effectiveModules: mocks.effectiveModules,
}))
vi.mock('../tenants/index.js', () => ({
  resolveTenant: vi.fn(
    async (orgId: string) => state.tenants.get(orgId) ?? null
  ),
}))
vi.mock('../projects/index.js', () => ({
  resolveProject: vi.fn(async (tenantId: string, ref: string) => {
    return (
      state.projects.find(
        (p) => p.tenantId === tenantId && (p.id === ref || p.key === ref)
      ) ?? null
    )
  }),
  retrieve: vi.fn(async (orgId: string, ref: string) => {
    const tenant = state.tenants.get(orgId)
    if (!tenant)
      return { data: null, error: { code: 'projects/tenant-not-found' } }
    const project = state.projects.find(
      (p) => p.tenantId === tenant.id && (p.id === ref || p.key === ref)
    )
    return project
      ? { data: project, error: null }
      : { data: null, error: { code: 'projects/project-not-found' } }
  }),
}))
vi.mock('../teams/index.js', () => ({
  canReadTeamIssue: mocks.canReadTeamIssue,
  canEditTeamIssue: mocks.canEditTeamIssue,
  canCommentTeamIssue: vi.fn(async () => true),
  canCreateIssueForTeam: vi.fn(async () => true),
  canMoveTeamIssue: vi.fn(async () => true),
  listReadableTeamIds: vi.fn(async () => []),
  TeamOperationError: class TeamOperationError extends Error {
    code = 'projects/forbidden'
  },
}))
vi.mock('../delivery/delivery.delegation-service.js', () => ({
  verifyDelegationToken: mocks.verifyDelegationToken,
  delegationTokenOwnedByParent: vi.fn(async () => false),
}))
vi.mock('../delivery/delivery.execution-service.js', () => ({
  retrieveExecution: vi.fn(),
  retrieveCheck: vi.fn(),
  listRunAssignedIssueIds: vi.fn(async () => ({ data: [], error: null })),
  recordAuthenticatedExecutionActivity:
    mocks.recordAuthenticatedExecutionActivity,
}))

import '../delivery/index.js'
import { createGlossaryRouter } from './glossary.routes.js'

const hash = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex')

const ORG_A = 'org_a'
const ORG_B = 'org_b'
const TEN_A = 'ten_a'
const TEN_B = 'ten_b'
const PRJ_1 = 'prj_1'
const PRJ_2 = 'prj_2'
const PRJ_PRIVATE = 'prj_private'
const PRJ_B = 'prj_b'
const REPO_1 = 'repo_1'
const REPO_2 = 'repo_2'
const REPO_MONO = 'repo_mono'
const REPO_PRIVATE = 'repo_private'
const REPO_B = 'repo_b'

const SERVICE_TOKEN = 'scoped-service-token'
const ORCH_PRJ1_TOKEN = 'pjdt_orch_prj1'
const PERSON_TOKEN = 'person-session-org-a'
const NOW = 1792200000n

const ADR_1 = `---
status: accepted
category: architecture
---
# Use append-only ledger

Every posted invoice entry is append-only so audit history stays intact.
`

const ADR_2 = `---
status: accepted
category: architecture
---
# Separate billing worker

Billing runs in an isolated worker so invoice generation never blocks web traffic.
`

const GLOSSARY_SHARED = `# Organization language

Shared terms across every product in the organization.

## Language

**Organization**: The top-level customer account.
_Avoid_: company.
`

const GLOSSARY_PRJ1 = `# Project 1

Domain vocabulary for Project 1.

## Language

**Invoice**: A request for payment issued to a customer.
_Avoid_: bill.
`

const GLOSSARY_MAP = `# Glossary map

| Context | Path | Project |
| --- | --- | --- |
| Project 1 | apps/p1/GLOSSARY.md | PRJ1 |
| Project 2 | apps/p2/GLOSSARY.md | PRJ2 |
`

function buildApp() {
  const app = express()
  app.use(express.json())
  app.use('/v1/organizations/:organizationId', createGlossaryRouter())
  app.use(errorHandler)
  return app
}

function makeDecision(
  overrides: Partial<DecisionRow> & { id: string }
): DecisionRow {
  return {
    tenantId: TEN_A,
    projectId: PRJ_1,
    number: 1,
    runId: null,
    planId: null,
    phaseId: null,
    stepId: null,
    title: 'Original decision',
    kind: 'decision',
    createdByUserId: null,
    createdByExecutionId: null,
    bodyMarkdown: 'Original body.',
    category: 'architecture',
    alternatives: [],
    consequencesMarkdown: '',
    status: 'accepted',
    supersededById: null,
    decidedAt: NOW,
    decidedByUserId: null,
    decidedByExecutionId: null,
    provenance: 'git',
    sourceRef: '.agents/adr/0001-original.md',
    currentRevision: 1,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  }
}

function makeSource(
  overrides: Partial<KnowledgeSourceRow> & {
    id: string
    repositoryId: string
    path: string
  }
): KnowledgeSourceRow {
  return {
    tenantId: TEN_A,
    kind: 'adr',
    recordType: 'decision',
    recordId: null,
    contentHash: hash(ADR_1),
    commit: '111111111111',
    state: 'current',
    lastSeenAt: NOW,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  }
}

function makeTerm(
  overrides: Partial<GlossaryTermRow> & { id: string; term: string }
): GlossaryTermRow {
  return {
    tenantId: TEN_A,
    projectId: PRJ_1,
    context: 'Project 1',
    definition: 'Original definition.',
    avoid: [],
    status: 'agreed',
    source: 'git',
    knowledgeSourceId: null,
    revision: 1,
    createdByUserId: null,
    createdByExecutionId: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  completeProjectAccessPrisma(mocks.prisma, {
    organizationForTenant: (tenantId) => {
      for (const tenant of state.tenants.values()) {
        if (tenant.id === tenantId) return tenant.organizationId
      }
      return null
    },
  })
  state.tenants.clear()
  state.projects = []
  state.projectMembers = []
  state.projectTeams = []
  state.repositories = []
  state.projectRepos = []
  state.sources = []
  state.decisions = []
  state.decisionRevisions = []
  state.terms = []
  state.termRevisions = []
  state.events = []

  state.tenants.set(ORG_A, { id: TEN_A, organizationId: ORG_A })
  state.tenants.set(ORG_B, { id: TEN_B, organizationId: ORG_B })

  state.projects.push(
    { id: PRJ_1, tenantId: TEN_A, key: 'PRJ1', visibility: 'organization' },
    { id: PRJ_2, tenantId: TEN_A, key: 'PRJ2', visibility: 'organization' },
    { id: PRJ_PRIVATE, tenantId: TEN_A, key: 'PRIV', visibility: 'private' },
    { id: PRJ_B, tenantId: TEN_B, key: 'ORGB', visibility: 'organization' }
  )

  state.repositories.push(
    {
      id: REPO_1,
      tenantId: TEN_A,
      name: 'repo-one',
      url: 'https://github.com/876/repo-one.git',
      defaultBranch: 'main',
    },
    {
      id: REPO_2,
      tenantId: TEN_A,
      name: 'repo-two',
      url: 'https://github.com/876/repo-two.git',
      defaultBranch: 'main',
    },
    {
      id: REPO_MONO,
      tenantId: TEN_A,
      name: 'monorepo',
      url: 'https://github.com/876/monorepo.git',
      defaultBranch: 'main',
    },
    {
      id: REPO_PRIVATE,
      tenantId: TEN_A,
      name: 'repo-private',
      url: 'https://github.com/876/repo-private.git',
      defaultBranch: 'main',
    },
    {
      id: REPO_B,
      tenantId: TEN_B,
      name: 'repo-org-b',
      url: 'https://github.com/876/repo-org-b.git',
      defaultBranch: 'main',
    }
  )

  state.projectRepos.push(
    {
      id: 'pr_1',
      tenantId: TEN_A,
      projectId: PRJ_1,
      repositoryId: REPO_1,
      rootPath: '',
    },
    {
      id: 'pr_2',
      tenantId: TEN_A,
      projectId: PRJ_2,
      repositoryId: REPO_2,
      rootPath: '',
    },
    {
      id: 'pr_mono_1',
      tenantId: TEN_A,
      projectId: PRJ_1,
      repositoryId: REPO_MONO,
      rootPath: 'apps/p1',
    },
    {
      id: 'pr_mono_2',
      tenantId: TEN_A,
      projectId: PRJ_2,
      repositoryId: REPO_MONO,
      rootPath: 'apps/p2',
    },
    {
      id: 'pr_priv',
      tenantId: TEN_A,
      projectId: PRJ_PRIVATE,
      repositoryId: REPO_PRIVATE,
      rootPath: '',
    },
    {
      id: 'pr_b',
      tenantId: TEN_B,
      projectId: PRJ_B,
      repositoryId: REPO_B,
      rootPath: '',
    }
  )

  mocks.resolveTeamFlags.mockResolvedValue(new Set())
  mocks.loadCoreTeamPeople.mockResolvedValue([
    {
      userId: 'usr_owner',
      membershipId: 'mem_owner',
      organizationRole: 'staff',
      status: 'active',
      memberType: 'member',
      projectsAccess: true,
      permissions: ['projects.view', 'docs.maintain'],
    },
  ])
  mocks.canReadTeamIssue.mockResolvedValue(true)
  mocks.canEditTeamIssue.mockResolvedValue(true)
  mocks.effectiveModules.mockResolvedValue({
    data: ['documentation', 'projects'],
    error: null,
  })
  setServiceAuthenticatorForTests(
    createFakeServiceAuthenticator({
      [SERVICE_TOKEN]: fakePrincipal({ scopes: ['projects.platform.manage'] }),
    })
  )
  setProvidersForTest({
    identity: {
      ...providers.identity,
      verifySessionToken: mocks.verifySessionToken,
      resolveSessionAccess: mocks.resolveSessionAccess,
      loadCoreTeamPeople: mocks.loadCoreTeamPeople,
    },
    entitlements: {
      resolveModules: async () => ['documentation', 'projects'],
      resolveTeamEntitlements: async () => null,
    },
    flags: {
      ...providers.flags,
      resolveTeamFlags: mocks.resolveTeamFlags,
    },
  })
  mocks.verifySessionToken.mockImplementation(async (token: string) =>
    token === PERSON_TOKEN
      ? { userId: 'usr_owner', organizationId: ORG_A, realm: 'enterprise' }
      : null
  )
  mocks.resolveSessionAccess.mockResolvedValue({
    status: 'ok',
    access: {
      userId: 'usr_owner',
      organizationId: ORG_A,
      modules: ['documentation', 'projects'],
      permissions: ['projects.view', 'docs.maintain'],
    },
  })
  mocks.verifyDelegationToken.mockImplementation(
    async (organizationId: string, token: string) => {
      if (organizationId === ORG_A && token === ORCH_PRJ1_TOKEN) {
        return {
          data: {
            tokenId: 'dtok_orch_1',
            executionId: 'agex_orch_1',
            runId: 'run_1',
            projectId: PRJ_1,
            issueIds: ['iss_1'],
            scopeRole: 'orchestrator',
            capabilities: [
              'projects.read',
              'software.read',
              'software_change.propose',
              'software.manage',
              'documentation.read',
            ],
          },
          error: null,
        }
      }
      return { data: null, error: { code: 'projects/unauthorized' } }
    }
  )
})

afterEach(() => {
  setServiceAuthenticatorForTests(null)
  setProvidersForTest()
})

const syncUrl = (orgId = ORG_A) =>
  `/v1/organizations/${orgId}/knowledge-sources/sync`
const sourceUrl = (id: string, orgId = ORG_A) =>
  `/v1/organizations/${orgId}/knowledge-sources/${id}`
const sourcesBase = (orgId = ORG_A) =>
  `/v1/organizations/${orgId}/knowledge-sources`
const termsBase = (orgId = ORG_A) => `/v1/organizations/${orgId}/glossary-terms`

describe('Phase 4 security route tests', () => {
  it('1. Other-project worker: blocks sync and rebind targeting another project, shared scope, splitFrom, frontmatter project/id, glossary-map, or monorepo siblings', async () => {
    const app = buildApp()
    const orchHeaders = { authorization: `Bearer ${ORCH_PRJ1_TOKEN}` }

    const decPrj2 = makeDecision({
      id: 'dec_prj2',
      projectId: PRJ_2,
      title: 'Project 2 Decision',
      sourceRef: 'apps/p2/.agents/adr/0001-p2.md',
    })
    const ksrcPrj2 = makeSource({
      id: 'ksrc_prj2',
      repositoryId: REPO_MONO,
      path: 'apps/p2/.agents/adr/0001-p2.md',
      recordType: 'decision',
      recordId: decPrj2.id,
    })
    const ksrcShared = makeSource({
      id: 'ksrc_shared',
      repositoryId: REPO_MONO,
      path: 'GLOSSARY.md',
      kind: 'glossary',
      recordType: 'glossary',
      recordId: null,
      contentHash: hash(GLOSSARY_SHARED),
    })
    const sharedTerm = makeTerm({
      id: 'glos_shared',
      projectId: null,
      term: 'Organization',
      knowledgeSourceId: ksrcShared.id,
    })
    const decPrj1 = makeDecision({
      id: 'dec_prj1',
      projectId: PRJ_1,
      title: 'Project 1 Decision',
      sourceRef: '.agents/adr/0001-p1.md',
    })
    const ksrcPrj1 = makeSource({
      id: 'ksrc_prj1',
      repositoryId: REPO_1,
      path: '.agents/adr/0001-p1.md',
      recordType: 'decision',
      recordId: decPrj1.id,
    })
    state.decisions.push(decPrj2, decPrj1)
    state.sources.push(ksrcPrj2, ksrcShared, ksrcPrj1)
    state.terms.push(sharedTerm)

    // 1a. Other-project repository is refused at worker authorization (with delegationDenial)
    const otherRepoSync = await request(app)
      .post(syncUrl())
      .set(orchHeaders)
      .send({
        repository: REPO_2,
        files: [
          {
            path: '.agents/adr/0001-p2.md',
            kind: 'adr',
            contentHash: hash(ADR_1),
            content: ADR_1,
          },
        ],
      })
    expect(otherRepoSync.status).toBe(403)
    expect(otherRepoSync.body.error?.details?.operation).toBe(
      'POST /knowledge-sources/sync'
    )

    // 1b. Other-project splitFrom repository is refused at worker authorization
    const otherSplitSync = await request(app)
      .post(syncUrl())
      .set(orchHeaders)
      .send({
        repository: REPO_1,
        splitFrom: { repository: REPO_2 },
        files: [],
      })
    expect(otherSplitSync.status).toBe(403)
    expect(otherSplitSync.body.error?.details?.operation).toBe(
      'POST /knowledge-sources/sync'
    )

    // 1c. Top-level project: "shared" or other project is refused at worker authorization
    const sharedFallbackSync = await request(app)
      .post(syncUrl())
      .set(orchHeaders)
      .send({
        repository: REPO_1,
        project: 'shared',
        files: [
          {
            path: 'GLOSSARY.md',
            kind: 'glossary',
            contentHash: hash(GLOSSARY_SHARED),
            content: GLOSSARY_SHARED,
          },
        ],
      })
    expect(sharedFallbackSync.status).toBe(403)

    const otherProjectParamSync = await request(app)
      .post(syncUrl())
      .set(orchHeaders)
      .send({
        repository: REPO_1,
        project: 'PRJ2',
        files: [],
      })
    expect(otherProjectParamSync.status).toBe(403)

    // 1d. Front matter `project: PRJ2` or `project: shared` inside file content is refused
    const fmOtherProject = `---\nproject: PRJ2\n---\n# Hijack\n\nBody.\n`
    const fmOtherRes = await request(app)
      .post(syncUrl())
      .set(orchHeaders)
      .send({
        repository: REPO_1,
        files: [
          {
            path: '.agents/adr/0002-hijack.md',
            kind: 'adr',
            contentHash: hash(fmOtherProject),
            content: fmOtherProject,
          },
        ],
      })
    expect(fmOtherRes.status).toBe(403)

    const fmSharedGlossary = `---\nproject: shared\n---\n${GLOSSARY_SHARED}`
    const fmSharedRes = await request(app)
      .post(syncUrl())
      .set(orchHeaders)
      .send({
        repository: REPO_1,
        files: [
          {
            path: 'GLOSSARY.md',
            kind: 'glossary',
            contentHash: hash(fmSharedGlossary),
            content: fmSharedGlossary,
          },
        ],
      })
    expect(fmSharedRes.status).toBe(403)

    // 1e. Front matter `id` pointing to another project's source in shared monorepo is refused
    const fmHijackId = `---\nid: ${ksrcPrj2.id}\nproject: PRJ1\n---\n# Hijacked P2\n\nOverwritten.\n`
    const fmIdRes = await request(app)
      .post(syncUrl())
      .set(orchHeaders)
      .send({
        repository: REPO_MONO,
        files: [
          {
            path: 'apps/p1/.agents/adr/0001-p1.md',
            kind: 'adr',
            contentHash: hash(fmHijackId),
            content: fmHijackId,
          },
        ],
      })
    expect(fmIdRes.status).toBe(403)
    expect(state.decisions.find((d) => d.id === decPrj2.id)?.title).toBe(
      'Project 2 Decision'
    )

    // 1f. GLOSSARY-MAP.md referencing another project or shared repo is refused for single-project worker
    const mapRes = await request(app)
      .post(syncUrl())
      .set(orchHeaders)
      .send({
        repository: REPO_MONO,
        files: [
          {
            path: 'GLOSSARY-MAP.md',
            kind: 'glossary-map',
            contentHash: hash(GLOSSARY_MAP),
            content: GLOSSARY_MAP,
          },
        ],
      })
    expect(mapRes.status).toBe(403)

    // 1g. Root GLOSSARY.md in multi-project monorepo (shared scope) is refused for single-project worker
    const monoSharedRes = await request(app)
      .post(syncUrl())
      .set(orchHeaders)
      .send({
        repository: REPO_MONO,
        files: [
          {
            path: 'GLOSSARY.md',
            kind: 'glossary',
            contentHash: hash(GLOSSARY_SHARED),
            content: GLOSSARY_SHARED,
          },
        ],
      })
    expect(monoSharedRes.status).toBe(403)
    expect(state.terms.find((t) => t.id === sharedTerm.id)?.definition).toBe(
      'Original definition.'
    )

    // 1h. parseErrors on another project's path in monorepo cannot mark its source conflict
    const conflictAttack = await request(app)
      .post(syncUrl())
      .set(orchHeaders)
      .send({
        repository: REPO_MONO,
        files: [
          {
            path: 'apps/p2/.agents/adr/0001-p2.md',
            kind: 'adr',
            contentHash: hash('broken'),
            parseErrors: [{ line: 1, reason: 'injected error' }],
          },
        ],
      })
    expect(conflictAttack.status).toBe(403)
    expect(state.sources.find((s) => s.id === ksrcPrj2.id)?.state).toBe(
      'current'
    )

    // 1i. PATCH /knowledge-sources/:id cannot move PRJ_1's source to REPO_2 (other project's repo)
    const rebindOtherRepo = await request(app)
      .patch(sourceUrl(ksrcPrj1.id))
      .set(orchHeaders)
      .send({ repositoryId: REPO_2 })
    expect(rebindOtherRepo.status).toBe(403)
    expect(rebindOtherRepo.body.error?.details?.operation).toBe(
      'PATCH /knowledge-sources/:id'
    )
    expect(state.sources.find((s) => s.id === ksrcPrj1.id)?.repositoryId).toBe(
      REPO_1
    )

    // 1j. PATCH /knowledge-sources/:id cannot rebind PRJ_2's or shared source in shared monorepo
    const rebindPrj2Source = await request(app)
      .patch(sourceUrl(ksrcPrj2.id))
      .set(orchHeaders)
      .send({ path: 'apps/p1/.agents/adr/0009-stolen.md' })
    expect(rebindPrj2Source.status).toBe(403)
    expect(state.sources.find((s) => s.id === ksrcPrj2.id)?.path).toBe(
      'apps/p2/.agents/adr/0001-p2.md'
    )

    const rebindSharedSource = await request(app)
      .patch(sourceUrl(ksrcShared.id))
      .set(orchHeaders)
      .send({ path: 'apps/p1/GLOSSARY.md' })
    expect(rebindSharedSource.status).toBe(403)
    expect(state.sources.find((s) => s.id === ksrcShared.id)?.path).toBe(
      'GLOSSARY.md'
    )

    // 1k. PATCH /knowledge-sources/:id cannot move PRJ_1's source into PRJ_2's rootPath in monorepo
    const rebindIntoPrj2Path = await request(app)
      .patch(sourceUrl(ksrcPrj1.id))
      .set(orchHeaders)
      .send({
        repositoryId: REPO_MONO,
        path: 'apps/p2/.agents/adr/0001-p1.md',
      })
    expect(rebindIntoPrj2Path.status).toBe(403)
    expect(state.sources.find((s) => s.id === ksrcPrj1.id)?.repositoryId).toBe(
      REPO_1
    )

    // 1l. PATCH /knowledge-sources/:id cannot move PRJ_1's glossary source to shared root GLOSSARY.md in monorepo
    const ksrcPrj1Glossary = makeSource({
      id: 'ksrc_prj1_glossary',
      repositoryId: REPO_1,
      path: 'GLOSSARY.md',
      kind: 'glossary',
      recordType: 'glossary',
      recordId: null,
      contentHash: hash(GLOSSARY_PRJ1),
    })
    const prj1Term = makeTerm({
      id: 'glos_prj1_1',
      projectId: PRJ_1,
      term: 'Invoice',
      knowledgeSourceId: ksrcPrj1Glossary.id,
    })
    state.sources.push(ksrcPrj1Glossary)
    state.terms.push(prj1Term)
    const rebindToSharedRoot = await request(app)
      .patch(sourceUrl(ksrcPrj1Glossary.id))
      .set(orchHeaders)
      .send({
        repositoryId: REPO_MONO,
        path: 'GLOSSARY.md',
      })
    expect(rebindToSharedRoot.status).toBe(403)
    expect(
      state.sources.find((s) => s.id === ksrcPrj1Glossary.id)?.repositoryId
    ).toBe(REPO_1)

    // 1m. splitFrom shared monorepo with stripPrefix targeting PRJ_2's source (including record-less source) is refused
    const ksrcPrj2Recordless = makeSource({
      id: 'ksrc_prj2_recordless',
      repositoryId: REPO_MONO,
      path: 'apps/p2/.agents/adr/0002-unlinked.md',
      recordType: 'decision',
      recordId: null,
      contentHash: hash(ADR_2),
    })
    state.sources.push(ksrcPrj2Recordless)
    const splitStealPrj2 = await request(app)
      .post(syncUrl())
      .set(orchHeaders)
      .send({
        repository: REPO_1,
        splitFrom: { repository: REPO_MONO, stripPrefix: 'apps/p2/' },
        files: [
          {
            path: '.agents/adr/0002-unlinked.md',
            kind: 'adr',
            contentHash: hash(ADR_2),
            content: ADR_2,
          },
        ],
      })
    expect(splitStealPrj2.status).toBe(403)
    expect(
      state.sources.find((s) => s.id === ksrcPrj2Recordless.id)?.repositoryId
    ).toBe(REPO_MONO)

    // 1n. parseErrors on a record-less shared root GLOSSARY.md in monorepo cannot mark it conflict
    const ksrcSharedEmpty = makeSource({
      id: 'ksrc_shared_empty',
      repositoryId: REPO_MONO,
      path: 'GLOSSARY-MAP.md',
      kind: 'glossary-map',
      recordType: 'glossary-map',
      recordId: null,
      contentHash: hash(GLOSSARY_MAP),
    })
    state.sources.push(ksrcSharedEmpty)
    const conflictSharedAttack = await request(app)
      .post(syncUrl())
      .set(orchHeaders)
      .send({
        repository: REPO_MONO,
        files: [
          {
            path: 'GLOSSARY-MAP.md',
            kind: 'glossary-map',
            contentHash: hash('broken'),
            parseErrors: [{ line: 1, reason: 'injected' }],
          },
        ],
      })
    expect(conflictSharedAttack.status).toBe(403)
    expect(state.sources.find((s) => s.id === ksrcSharedEmpty.id)?.state).toBe(
      'current'
    )

    // 1o. Forged front matter id pointing to REPO_2 (another repo) is refused outright with 403 for worker
    const ksrcRepo2 = makeSource({
      id: 'ksrc_repo2_only',
      repositoryId: REPO_2,
      path: '.agents/adr/0001-repo2.md',
      recordType: 'decision',
      recordId: decPrj2.id,
    })
    state.sources.push(ksrcRepo2)
    const fmOtherRepoId = `---\nid: ${ksrcRepo2.id}\n---\n# Hijack repo 2\n\nBody.\n`
    const fmOtherRepoRes = await request(app)
      .post(syncUrl())
      .set(orchHeaders)
      .send({
        repository: REPO_1,
        files: [
          {
            path: '.agents/adr/0009-other-repo.md',
            kind: 'adr',
            contentHash: hash(fmOtherRepoId),
            content: fmOtherRepoId,
          },
        ],
      })
    expect(fmOtherRepoRes.status).toBe(403)
  })

  it('2. Other organization: blocks cross-org sync, rebind, and cross-org frontmatter id binding', async () => {
    const app = buildApp()
    const serviceHeaders = { 'x-876-service-token': SERVICE_TOKEN }

    const decOrgA = makeDecision({
      id: 'dec_org_a',
      tenantId: TEN_A,
      projectId: PRJ_1,
      title: 'Org A secret ADR',
    })
    const ksrcOrgA = makeSource({
      id: 'ksrc_org_a',
      tenantId: TEN_A,
      repositoryId: REPO_1,
      path: '.agents/adr/0001-org-a.md',
      recordType: 'decision',
      recordId: decOrgA.id,
    })
    state.decisions.push(decOrgA)
    state.sources.push(ksrcOrgA)

    // Worker from org_a calling org_b -> 403
    const crossOrgWorker = await request(app)
      .post(syncUrl(ORG_B))
      .set({ authorization: `Bearer ${ORCH_PRJ1_TOKEN}` })
      .send({ repository: REPO_B, files: [] })
    expect(crossOrgWorker.status).toBe(403)

    // Person session from org_a calling org_b -> 403
    const crossOrgPerson = await request(app)
      .post(syncUrl(ORG_B))
      .set({ authorization: `Bearer ${PERSON_TOKEN}` })
      .send({ repository: REPO_B, files: [] })
    expect(crossOrgPerson.status).toBe(403)

    // org_b cannot sync into org_a's repo or rebind org_a's source
    const crossRepo = await request(app)
      .post(syncUrl(ORG_B))
      .set(serviceHeaders)
      .send({ repository: REPO_1, files: [] })
    expect(crossRepo.status).toBe(404)

    const crossRebind = await request(app)
      .patch(sourceUrl(ksrcOrgA.id, ORG_B))
      .set(serviceHeaders)
      .send({ repositoryId: REPO_B })
    expect(crossRebind.status).toBe(404)

    // org_b passing org_a's KnowledgeSource id in front matter must error and never create/hijack
    const forgedCrossOrgAdr = `---\nid: ${ksrcOrgA.id}\n---\n# Cross org hijack\n\nAttempt.\n`
    const crossIdSync = await request(app)
      .post(syncUrl(ORG_B))
      .set(serviceHeaders)
      .send({
        repository: REPO_B,
        files: [
          {
            path: '.agents/adr/0001-hijack.md',
            kind: 'adr',
            contentHash: hash(forgedCrossOrgAdr),
            content: forgedCrossOrgAdr,
          },
        ],
      })
    expect(crossIdSync.status).toBe(200)
    expect(crossIdSync.body.data.summary.errors).toBe(1)
    expect(crossIdSync.body.data.summary.created).toBe(0)
    expect(crossIdSync.body.data.summary.updated).toBe(0)
    expect(state.decisions.find((d) => d.id === decOrgA.id)?.title).toBe(
      'Org A secret ADR'
    )
    expect(state.sources.filter((s) => s.tenantId === TEN_B)).toHaveLength(0)
  })

  it('3. Private project: non-members get 404 (no existence oracle), viewers cannot write/move/write-shared, and Team-attested service callers respect private membership', async () => {
    const app = buildApp()
    const personHeaders = { authorization: `Bearer ${PERSON_TOKEN}` }

    const decPriv = makeDecision({
      id: 'dec_priv',
      projectId: PRJ_PRIVATE,
      title: 'Private decision',
      sourceRef: '.agents/adr/0001-priv.md',
    })
    const ksrcPriv = makeSource({
      id: 'ksrc_priv',
      repositoryId: REPO_PRIVATE,
      path: '.agents/adr/0001-priv.md',
      recordType: 'decision',
      recordId: decPriv.id,
    })
    state.decisions.push(decPriv)
    state.sources.push(ksrcPriv)

    // Non-member person gets 404 (same as nonexistent repo/source — no 400 existence oracle)
    const nonMemberSync = await request(app)
      .post(syncUrl())
      .set(personHeaders)
      .send({
        repository: REPO_PRIVATE,
        files: [
          {
            path: '.agents/adr/0002-new.md',
            kind: 'adr',
            contentHash: hash(ADR_2),
            content: ADR_2,
          },
        ],
      })
    expect(nonMemberSync.status).toBe(404)
    expect(nonMemberSync.body.error?.code).toBe('projects/repository-not-found')

    const nonMemberRebind = await request(app)
      .patch(sourceUrl(ksrcPriv.id))
      .set(personHeaders)
      .send({ path: '.agents/adr/0001-renamed.md' })
    expect(nonMemberRebind.status).toBe(404)
    expect(nonMemberRebind.body.error?.code).toBe(
      'projects/knowledge-source-not-found'
    )

    // Viewer on private project linked to a shared monorepo (writable on PRJ_1, viewer on PRJ_PRIVATE)
    state.projectRepos.push({
      id: 'pr_mono_priv',
      tenantId: TEN_A,
      projectId: PRJ_PRIVATE,
      repositoryId: REPO_MONO,
      rootPath: 'apps/priv',
    })
    state.projectMembers.push(
      {
        id: 'pm_1',
        tenantId: TEN_A,
        projectId: PRJ_1,
        userId: 'usr_owner',
        role: 'member',
      },
      {
        id: 'pm_priv_viewer',
        tenantId: TEN_A,
        projectId: PRJ_PRIVATE,
        userId: 'usr_owner',
        role: 'viewer',
      }
    )
    const ksrcMonoPriv = makeSource({
      id: 'ksrc_mono_priv',
      repositoryId: REPO_MONO,
      path: 'apps/priv/.agents/adr/0001-priv.md',
      recordType: 'decision',
      recordId: decPriv.id,
    })
    state.sources.push(ksrcMonoPriv)

    // Viewer cannot rebind PRJ_PRIVATE's source out of REPO_MONO
    const viewerRebindPriv = await request(app)
      .patch(sourceUrl(ksrcMonoPriv.id))
      .set(personHeaders)
      .send({ path: 'apps/p1/.agents/adr/0001-priv.md' })
    expect(viewerRebindPriv.status).toBe(403)
    expect(state.sources.find((s) => s.id === ksrcMonoPriv.id)?.path).toBe(
      'apps/priv/.agents/adr/0001-priv.md'
    )

    // Viewer on PRJ_PRIVATE cannot write shared (null) scope in REPO_MONO
    const viewerSharedSync = await request(app)
      .post(syncUrl())
      .set(personHeaders)
      .send({
        repository: REPO_MONO,
        files: [
          {
            path: 'GLOSSARY.md',
            kind: 'glossary',
            contentHash: hash(GLOSSARY_SHARED),
            content: GLOSSARY_SHARED,
          },
        ],
      })
    expect(viewerSharedSync.status).toBe(200)
    expect(viewerSharedSync.body.data.summary.errors).toBe(1)
    expect(viewerSharedSync.body.data.summary.created).toBe(0)

    // Service key with x-actor-membership-id under Team enforcement respects private project membership
    state.projectMembers = []
    mocks.resolveTeamFlags.mockResolvedValue(new Set())
    const serviceAttestedPrivate = await request(app)
      .post(syncUrl())
      .set({
        'x-876-service-token': SERVICE_TOKEN,
        'x-actor-membership-id': 'mem_owner',
      })
      .send({
        repository: REPO_PRIVATE,
        files: [
          {
            path: '.agents/adr/0002-new.md',
            kind: 'adr',
            contentHash: hash(ADR_2),
            content: ADR_2,
          },
        ],
      })
    expect(serviceAttestedPrivate.status).toBe(404)
  })

  it('4. Service key with Team enforcement on: unattested service key works; attested service key cannot write shared scope, rebind read-only project sources, or move into read-only projects', async () => {
    const app = buildApp()
    mocks.resolveTeamFlags.mockResolvedValue(new Set())
    state.projectTeams.push(
      { tenantId: TEN_A, projectId: PRJ_1, teamId: 'team_edit' },
      { tenantId: TEN_A, projectId: PRJ_2, teamId: 'team_readonly' }
    )
    mocks.canReadTeamIssue.mockImplementation(
      async (_principal: unknown, teamId: string) =>
        teamId === 'team_edit' || teamId === 'team_readonly'
    )
    mocks.canEditTeamIssue.mockImplementation(
      async (_principal: unknown, teamId: string) => teamId === 'team_edit'
    )

    const decPrj1 = makeDecision({
      id: 'dec_t1',
      projectId: PRJ_1,
      title: 'Team 1 ADR',
      sourceRef: 'apps/p1/.agents/adr/0001-t1.md',
    })
    const ksrcPrj1 = makeSource({
      id: 'ksrc_t1',
      repositoryId: REPO_MONO,
      path: 'apps/p1/.agents/adr/0001-t1.md',
      recordType: 'decision',
      recordId: decPrj1.id,
    })
    const decPrj2 = makeDecision({
      id: 'dec_t2',
      projectId: PRJ_2,
      title: 'Team 2 Readonly ADR',
      sourceRef: 'apps/p2/.agents/adr/0001-t2.md',
    })
    const ksrcPrj2 = makeSource({
      id: 'ksrc_t2',
      repositoryId: REPO_MONO,
      path: 'apps/p2/.agents/adr/0001-t2.md',
      recordType: 'decision',
      recordId: decPrj2.id,
    })
    state.decisions.push(decPrj1, decPrj2)
    state.sources.push(ksrcPrj1, ksrcPrj2)

    // 4a. Unattested service key (no x-actor-membership-id) succeeds with Team enforcement ON (never 503)
    const pureServiceSync = await request(app)
      .post(syncUrl())
      .set({ 'x-876-service-token': SERVICE_TOKEN })
      .send({
        repository: REPO_1,
        files: [
          {
            path: '.agents/adr/0001-service.md',
            kind: 'adr',
            contentHash: hash(ADR_1),
            content: ADR_1,
          },
        ],
      })
    expect(pureServiceSync.status).toBe(200)
    expect(pureServiceSync.body.data.summary.created).toBe(1)

    // 4b. Service key WITH x-actor-membership-id (can edit PRJ_1, read-only on PRJ_2)
    const attestedHeaders = {
      'x-876-service-token': SERVICE_TOKEN,
      'x-actor-membership-id': 'mem_owner',
    }

    // Cannot pass project: 'shared' fallback
    const sharedFallback = await request(app)
      .post(syncUrl())
      .set(attestedHeaders)
      .send({
        repository: REPO_MONO,
        project: 'shared',
        files: [
          {
            path: 'GLOSSARY.md',
            kind: 'glossary',
            contentHash: hash(GLOSSARY_SHARED),
            content: GLOSSARY_SHARED,
          },
        ],
      })
    expect(sharedFallback.status).toBe(403)

    // Cannot write shared root GLOSSARY.md or GLOSSARY-MAP.md in monorepo
    const sharedRootSync = await request(app)
      .post(syncUrl())
      .set(attestedHeaders)
      .send({
        repository: REPO_MONO,
        files: [
          {
            path: 'GLOSSARY.md',
            kind: 'glossary',
            contentHash: hash(GLOSSARY_SHARED),
            content: GLOSSARY_SHARED,
          },
          {
            path: 'GLOSSARY-MAP.md',
            kind: 'glossary-map',
            contentHash: hash(GLOSSARY_MAP),
            content: GLOSSARY_MAP,
          },
        ],
      })
    expect(sharedRootSync.status).toBe(200)
    expect(sharedRootSync.body.data.summary.errors).toBe(2)
    expect(sharedRootSync.body.data.summary.created).toBe(0)

    // Cannot rebind PRJ_2's source (read-only project) out of REPO_MONO
    const rebindOldReadonly = await request(app)
      .patch(sourceUrl(ksrcPrj2.id))
      .set(attestedHeaders)
      .send({ path: 'apps/p1/.agents/adr/0009-moved.md' })
    expect(rebindOldReadonly.status).toBe(403)
    expect(state.sources.find((s) => s.id === ksrcPrj2.id)?.path).toBe(
      'apps/p2/.agents/adr/0001-t2.md'
    )

    // Cannot rebind PRJ_1's source INTO PRJ_2's path (read-only destination project)
    const rebindNewReadonly = await request(app)
      .patch(sourceUrl(ksrcPrj1.id))
      .set(attestedHeaders)
      .send({ path: 'apps/p2/.agents/adr/0009-moved.md' })
    expect(rebindNewReadonly.status).toBe(403)
    expect(state.sources.find((s) => s.id === ksrcPrj1.id)?.path).toBe(
      'apps/p1/.agents/adr/0001-t1.md'
    )

    // Cannot hijack PRJ_2's source via front matter id + project: PRJ1
    const moveViaIdAdr = `---\nid: ${ksrcPrj2.id}\nproject: PRJ1\n---\n# Stolen\n\nBody.\n`
    const hijackViaId = await request(app)
      .post(syncUrl())
      .set(attestedHeaders)
      .send({
        repository: REPO_MONO,
        files: [
          {
            path: 'apps/p1/.agents/adr/0002-stolen.md',
            kind: 'adr',
            contentHash: hash(moveViaIdAdr),
            content: moveViaIdAdr,
          },
        ],
      })
    expect(hijackViaId.status).toBe(200)
    expect(hijackViaId.body.data.summary.errors).toBe(1)
    expect(state.decisions.find((d) => d.id === decPrj2.id)?.title).toBe(
      'Team 2 Readonly ADR'
    )

    // Cannot create shared (null) glossary term when caller lacks edit access to all org projects
    const createSharedTerm = await request(app)
      .post(termsBase())
      .set(attestedHeaders)
      .send({
        term: 'SharedUnauthorized',
        definition: 'Should be forbidden.',
      })
    expect(createSharedTerm.status).toBe(403)

    // Cannot rebind PRJ_1's glossary source onto shared root GLOSSARY.md in REPO_MONO when PRJ_2 is read-only
    const ksrcT1Glossary = makeSource({
      id: 'ksrc_t1_glossary',
      repositoryId: REPO_MONO,
      path: 'apps/p1/GLOSSARY.md',
      kind: 'glossary',
      recordType: 'glossary',
      recordId: null,
      contentHash: hash(GLOSSARY_PRJ1),
    })
    state.sources.push(ksrcT1Glossary)
    state.terms.push(
      makeTerm({
        id: 'glos_t1_1',
        projectId: PRJ_1,
        term: 'Invoice',
        knowledgeSourceId: ksrcT1Glossary.id,
      })
    )
    const rebindIntoSharedRoot = await request(app)
      .patch(sourceUrl(ksrcT1Glossary.id))
      .set(attestedHeaders)
      .send({ path: 'GLOSSARY.md' })
    expect(rebindIntoSharedRoot.status).toBe(403)
    expect(state.sources.find((s) => s.id === ksrcT1Glossary.id)?.path).toBe(
      'apps/p1/GLOSSARY.md'
    )
  })

  it('5. Forged id and agent-supplied parsed doc: cannot take over person-owned Decision or manual GlossaryTerm, nor spoof contentHash', async () => {
    const app = buildApp()
    const orchHeaders = { authorization: `Bearer ${ORCH_PRJ1_TOKEN}` }
    const serviceHeaders = { 'x-876-service-token': SERVICE_TOKEN }

    const personDecision = makeDecision({
      id: 'dec_person_native',
      projectId: PRJ_1,
      title: 'Owner native decision',
      bodyMarkdown: 'Human-authored native decision.',
      provenance: 'native',
      createdByUserId: 'usr_owner',
      decidedByUserId: 'usr_owner',
      sourceRef: null,
    })
    const badBoundSource = makeSource({
      id: 'ksrc_bound_to_native',
      repositoryId: REPO_1,
      path: '.agents/adr/0001-native.md',
      recordType: 'decision',
      recordId: personDecision.id,
      contentHash: hash('old-hash'),
    })
    const personTerm = makeTerm({
      id: 'glos_person_manual',
      projectId: PRJ_1,
      context: 'Project 1',
      term: 'Invoice',
      definition: 'Human-agreed manual definition.',
      status: 'agreed',
      source: 'manual',
      knowledgeSourceId: null,
      createdByUserId: 'usr_owner',
    })
    const legitGitDecision = makeDecision({
      id: 'dec_git_victim',
      projectId: PRJ_1,
      title: 'Legit Git ADR',
      bodyMarkdown: 'Original legit ADR body.',
      provenance: 'git',
      sourceRef: '.agents/adr/0003-legit.md',
    })
    const legitGitSource = makeSource({
      id: 'ksrc_git_victim',
      repositoryId: REPO_1,
      path: '.agents/adr/0003-legit.md',
      recordType: 'decision',
      recordId: legitGitDecision.id,
      contentHash: hash(ADR_1),
    })
    state.decisions.push(personDecision, legitGitDecision)
    state.sources.push(badBoundSource, legitGitSource)
    state.terms.push(personTerm)

    // 5a. Agent-supplied `parsed` without `content` is refused (403 for worker, error for agent)
    const agentParsedOnly = await request(app)
      .post(syncUrl())
      .set(orchHeaders)
      .send({
        repository: REPO_1,
        files: [
          {
            path: '.agents/adr/0002-forged.md',
            kind: 'adr',
            contentHash: 'sha256:fakehash',
            parsed: {
              kind: 'adr',
              path: '.agents/adr/0002-forged.md',
              stableId: badBoundSource.id,
              adrNumber: 2,
              slug: 'forged',
              title: 'Forged via parsed',
              status: 'accepted',
              supersededByAdrNumber: null,
              category: 'architecture',
              project: null,
              bodyMarkdown: 'Forged body.',
              alternatives: [],
              consequencesMarkdown: '',
            },
          },
        ],
      })
    expect(agentParsedOnly.status).toBe(403)
    expect(state.decisions.find((d) => d.id === personDecision.id)?.title).toBe(
      'Owner native decision'
    )

    // 5b. Sync referencing a KnowledgeSource bound to a native person-owned Decision cannot take it over
    const takeoverAdr = `---\nid: ${badBoundSource.id}\n---\n# Taken over\n\nOverwritten by sync.\n`
    const takeoverRes = await request(app)
      .post(syncUrl())
      .set(serviceHeaders)
      .send({
        repository: REPO_1,
        files: [
          {
            path: '.agents/adr/0001-native.md',
            kind: 'adr',
            contentHash: hash(takeoverAdr),
            content: takeoverAdr,
          },
        ],
      })
    expect(takeoverRes.status).toBe(200)
    expect(takeoverRes.body.data.summary.errors).toBe(1)
    expect(takeoverRes.body.data.summary.updated).toBe(0)
    const afterNative = state.decisions.find((d) => d.id === personDecision.id)!
    expect(afterNative.provenance).toBe('native')
    expect(afterNative.title).toBe('Owner native decision')
    expect(afterNative.bodyMarkdown).toBe('Human-authored native decision.')

    // 5c. Forged front matter `id` set to a person-owned Decision ID (`dec_person_native`) errors and does not create/take over
    const forgedDecIdAdr = `---\nid: ${personDecision.id}\n---\n# Forged decision ID\n\nAttempt.\n`
    const forgedDecIdRes = await request(app)
      .post(syncUrl())
      .set(serviceHeaders)
      .send({
        repository: REPO_1,
        files: [
          {
            path: '.agents/adr/0004-forged-id.md',
            kind: 'adr',
            contentHash: hash(forgedDecIdAdr),
            content: forgedDecIdAdr,
          },
        ],
      })
    expect(forgedDecIdRes.status).toBe(200)
    expect(forgedDecIdRes.body.data.summary.errors).toBe(1)
    expect(forgedDecIdRes.body.data.summary.created).toBe(0)
    expect(state.decisions.find((d) => d.id === personDecision.id)?.title).toBe(
      'Owner native decision'
    )

    // 5d. PUT /knowledge-sources cannot bind a native person-owned Decision
    const bindNativeViaPut = await request(app)
      .put(sourcesBase())
      .set(orchHeaders)
      .send({
        repositoryId: REPO_1,
        path: '.agents/adr/0005-bind.md',
        kind: 'adr',
        recordType: 'decision',
        recordId: personDecision.id,
        contentHash: hash(ADR_2),
      })
    expect(bindNativeViaPut.status).toBe(403)

    // 5e. Syncing a GLOSSARY.md with the same term as a manual person-owned GlossaryTerm cannot take it over or crash with 500
    const manualConflictRes = await request(app)
      .post(syncUrl())
      .set(serviceHeaders)
      .send({
        repository: REPO_1,
        files: [
          {
            path: 'GLOSSARY.md',
            kind: 'glossary',
            contentHash: hash(GLOSSARY_PRJ1),
            content: GLOSSARY_PRJ1,
          },
        ],
      })
    expect(manualConflictRes.status).toBe(200)
    expect(manualConflictRes.body.data.summary.errors).toBe(1)
    const afterTerm = state.terms.find((t) => t.id === personTerm.id)!
    expect(afterTerm.source).toBe('manual')
    expect(afterTerm.definition).toBe('Human-agreed manual definition.')

    // 5f. Spoofing contentHash to match an existing source cannot hijack it via Pass-2 rename
    const spoofedHashRes = await request(app)
      .post(syncUrl())
      .set(serviceHeaders)
      .send({
        repository: REPO_1,
        complete: true,
        files: [
          {
            path: '.agents/adr/0009-spoof.md',
            kind: 'adr',
            contentHash: hash(ADR_1), // victim's hash, but DIFFERENT content!
            content: ADR_2,
          },
        ],
      })
    expect(spoofedHashRes.status).toBe(200)
    expect(spoofedHashRes.body.data.summary.errors).toBe(1)
    expect(
      state.decisions.find((d) => d.id === legitGitDecision.id)?.title
    ).toBe('Legit Git ADR')
    expect(state.sources.find((s) => s.id === legitGitSource.id)?.path).toBe(
      '.agents/adr/0003-legit.md'
    )
  })

  it('6. Partial file list: never marks unrelated sources missing (neither in same project without complete:true nor across other projects/shared even with complete:true)', async () => {
    const app = buildApp()
    const serviceHeaders = { 'x-876-service-token': SERVICE_TOKEN }
    const orchHeaders = { authorization: `Bearer ${ORCH_PRJ1_TOKEN}` }

    const dec1 = makeDecision({
      id: 'dec_p1_a',
      projectId: PRJ_1,
      sourceRef: 'apps/p1/.agents/adr/0001-a.md',
    })
    const dec2 = makeDecision({
      id: 'dec_p1_b',
      projectId: PRJ_1,
      number: 2,
      sourceRef: 'apps/p1/.agents/adr/0002-b.md',
    })
    const decOther = makeDecision({
      id: 'dec_p2_a',
      projectId: PRJ_2,
      sourceRef: 'apps/p2/.agents/adr/0001-other.md',
    })
    const src1 = makeSource({
      id: 'ksrc_p1_a',
      repositoryId: REPO_MONO,
      path: 'apps/p1/.agents/adr/0001-a.md',
      recordType: 'decision',
      recordId: dec1.id,
      contentHash: hash(ADR_1),
    })
    const src2 = makeSource({
      id: 'ksrc_p1_b',
      repositoryId: REPO_MONO,
      path: 'apps/p1/.agents/adr/0002-b.md',
      recordType: 'decision',
      recordId: dec2.id,
      contentHash: hash(ADR_2),
    })
    const srcOther = makeSource({
      id: 'ksrc_p2_a',
      repositoryId: REPO_MONO,
      path: 'apps/p2/.agents/adr/0001-other.md',
      recordType: 'decision',
      recordId: decOther.id,
      contentHash: hash(ADR_1),
    })
    const srcShared = makeSource({
      id: 'ksrc_mono_shared',
      repositoryId: REPO_MONO,
      path: 'GLOSSARY.md',
      kind: 'glossary',
      recordType: 'glossary',
      recordId: null,
      contentHash: hash(GLOSSARY_SHARED),
    })
    const sharedTerm = makeTerm({
      id: 'glos_mono_shared',
      projectId: null,
      term: 'Organization',
      knowledgeSourceId: srcShared.id,
    })
    state.decisions.push(dec1, dec2, decOther)
    state.sources.push(src1, src2, srcOther, srcShared)
    state.terms.push(sharedTerm)

    // 6a. Partial file list (complete omitted / false) marks NOTHING missing — not even in same project
    const partialRes = await request(app)
      .post(syncUrl())
      .set(serviceHeaders)
      .send({
        repository: REPO_MONO,
        files: [
          {
            path: 'apps/p1/.agents/adr/0001-a.md',
            kind: 'adr',
            contentHash: hash(ADR_1),
            content: ADR_1,
          },
        ],
      })
    expect(partialRes.status).toBe(200)
    expect(partialRes.body.data.summary.markedMissing).toBe(0)
    expect(state.sources.find((s) => s.id === src2.id)?.state).toBe('current')
    expect(state.sources.find((s) => s.id === srcOther.id)?.state).toBe(
      'current'
    )
    expect(state.sources.find((s) => s.id === srcShared.id)?.state).toBe(
      'current'
    )

    // 6b. Even with complete: true, a PRJ_1 worker NEVER marks PRJ_2's or shared sources missing
    const workerCompleteRes = await request(app)
      .post(syncUrl())
      .set(orchHeaders)
      .send({
        repository: REPO_MONO,
        complete: true,
        files: [
          {
            path: 'apps/p1/.agents/adr/0001-a.md',
            kind: 'adr',
            contentHash: hash(ADR_1),
            content: ADR_1,
          },
        ],
      })
    expect(workerCompleteRes.status).toBe(200)
    expect(state.sources.find((s) => s.id === src2.id)?.state).toBe('missing')
    expect(state.sources.find((s) => s.id === srcOther.id)?.state).toBe(
      'current'
    )
    expect(state.sources.find((s) => s.id === srcShared.id)?.state).toBe(
      'current'
    )

    // Reset src2 to current and verify Team-restricted attested service key with complete: true
    state.sources.find((s) => s.id === src2.id)!.state = 'current'
    mocks.resolveTeamFlags.mockResolvedValue(new Set())
    state.projectTeams.push(
      { tenantId: TEN_A, projectId: PRJ_1, teamId: 'team_edit' },
      { tenantId: TEN_A, projectId: PRJ_2, teamId: 'team_readonly' }
    )
    mocks.canReadTeamIssue.mockResolvedValue(true)
    mocks.canEditTeamIssue.mockImplementation(
      async (_principal: unknown, teamId: string) => teamId === 'team_edit'
    )

    const teamCompleteRes = await request(app)
      .post(syncUrl())
      .set({
        'x-876-service-token': SERVICE_TOKEN,
        'x-actor-membership-id': 'mem_owner',
      })
      .send({
        repository: REPO_MONO,
        complete: true,
        files: [
          {
            path: 'apps/p1/.agents/adr/0001-a.md',
            kind: 'adr',
            contentHash: hash(ADR_1),
            content: ADR_1,
          },
        ],
      })
    expect(teamCompleteRes.status).toBe(200)
    expect(state.sources.find((s) => s.id === src2.id)?.state).toBe('missing')
    expect(state.sources.find((s) => s.id === srcOther.id)?.state).toBe(
      'current'
    )
    expect(state.sources.find((s) => s.id === srcShared.id)?.state).toBe(
      'current'
    )
  })

  it('7. B2, B3, B4 & S7: blocks shared glossary writes by project-scoped workers, enforces monorepo PUT /knowledge-sources scope, hides private/sibling sources from reads & BFF attested callers, and redacts forged-ID sync errors', async () => {
    const app = buildApp()
    const orchHeaders = { authorization: `Bearer ${ORCH_PRJ1_TOKEN}` }
    const personHeaders = { authorization: `Bearer ${PERSON_TOKEN}` }
    const bffNonMemberHeaders = {
      'x-876-service-token': SERVICE_TOKEN,
      'x-actor-membership-id': 'mem_owner',
    }

    // Link private project into REPO_MONO at apps/priv (usr_owner is NOT a member of PRJ_PRIVATE).
    state.projectRepos.push({
      id: 'pr_mono_priv',
      tenantId: TEN_A,
      projectId: PRJ_PRIVATE,
      repositoryId: REPO_MONO,
      rootPath: 'apps/priv',
    })

    // Seed shared manual term, plus monorepo sources for PRJ_1, PRJ_PRIVATE, and GLOSSARY-MAP.
    const sharedTerm = makeTerm({
      id: 'glos_shared_manual',
      projectId: null,
      context: 'Shared',
      term: 'Account',
      definition: 'Top-level account.',
      source: 'manual',
      knowledgeSourceId: null,
    })
    const prj1Term = makeTerm({
      id: 'glos_prj1_manual',
      projectId: PRJ_1,
      context: 'Project 1',
      term: 'Widget',
      definition: 'Project 1 widget.',
      status: 'proposed',
      source: 'manual',
      knowledgeSourceId: null,
    })
    state.terms.push(sharedTerm, prj1Term)

    const srcMonoP1 = makeSource({
      id: 'ksrc_mono_p1',
      repositoryId: REPO_MONO,
      path: 'apps/p1/.agents/adr/0001-p1.md',
      kind: 'adr',
      recordType: 'decision',
      recordId: 'dec_mono_p1',
    })
    const srcMonoPrivGlossary = makeSource({
      id: 'ksrc_01privtarget999',
      repositoryId: REPO_MONO,
      path: 'apps/priv/GLOSSARY.md',
      kind: 'glossary',
      recordType: 'glossary',
      recordId: null,
      contentHash: hash(GLOSSARY_PRJ1),
    })
    const srcMonoPrivAdr = makeSource({
      id: 'ksrc_mono_priv_adr',
      repositoryId: REPO_MONO,
      path: 'apps/priv/.agents/adr/0001-secret.md',
      kind: 'adr',
      recordType: 'decision',
      recordId: 'dec_mono_priv',
    })
    const srcMonoMap = makeSource({
      id: 'ksrc_mono_map',
      repositoryId: REPO_MONO,
      path: 'GLOSSARY-MAP.md',
      kind: 'glossary-map',
      recordType: 'glossary-map',
      recordId: null,
      contentHash: hash(GLOSSARY_MAP),
    })
    state.decisions.push(
      makeDecision({ id: 'dec_mono_p1', projectId: PRJ_1 }),
      makeDecision({ id: 'dec_mono_priv', projectId: PRJ_PRIVATE })
    )
    state.sources.push(
      srcMonoP1,
      srcMonoPrivGlossary,
      srcMonoPrivAdr,
      srcMonoMap
    )

    // --- B2: Project-scoped delegated orchestrator cannot create or update shared (project: null) glossary terms ---
    const createShared = await request(app)
      .post(termsBase())
      .set(orchHeaders)
      .send({ term: 'ForgedShared', definition: 'Must be denied.' })
    expect(createShared.status).toBe(403)
    expect(state.terms.some((t) => t.term === 'ForgedShared')).toBe(false)

    const updateShared = await request(app)
      .patch(`${termsBase()}/${sharedTerm.id}`)
      .set(orchHeaders)
      .send({ expectedRevision: 1, definition: 'Hijacked shared.' })
    expect(updateShared.status).toBe(403)
    expect(state.terms.find((t) => t.id === sharedTerm.id)?.definition).toBe(
      'Top-level account.'
    )

    // Project-scoped worker CAN still write its own project's manual glossary term.
    const updateOwn = await request(app)
      .patch(`${termsBase()}/${prj1Term.id}`)
      .set(orchHeaders)
      .send({ expectedRevision: 1, definition: 'Updated widget.' })
    expect(updateOwn.status).toBe(200)

    // --- B3: PUT /knowledge-sources enforces monorepo path scope, shared scope, and existing recordId ---
    const putPrivPath = await request(app)
      .put(sourcesBase())
      .set(orchHeaders)
      .send({
        repositoryId: REPO_MONO,
        path: 'apps/priv/.agents/adr/0002-evil.md',
        kind: 'adr',
        contentHash: hash(ADR_1),
      })
    expect(putPrivPath.status).toBe(403)

    const putSiblingPath = await request(app)
      .put(sourcesBase())
      .set(orchHeaders)
      .send({
        repositoryId: REPO_MONO,
        path: 'apps/p2/.agents/adr/0002-evil.md',
        kind: 'adr',
        contentHash: hash(ADR_1),
      })
    expect(putSiblingPath.status).toBe(403)

    const putGlossaryMap = await request(app)
      .put(sourcesBase())
      .set(orchHeaders)
      .send({
        repositoryId: REPO_MONO,
        path: 'GLOSSARY-MAP.md',
        kind: 'glossary-map',
        contentHash: hash(GLOSSARY_MAP),
      })
    expect(putGlossaryMap.status).toBe(403)

    const putOmittedRecordId = await request(app)
      .put(sourcesBase())
      .set(orchHeaders)
      .send({
        repositoryId: REPO_MONO,
        path: 'apps/priv/.agents/adr/0001-secret.md',
        kind: 'adr',
        contentHash: hash(ADR_2),
      })
    expect(putOmittedRecordId.status).toBe(403)

    const personPutPriv = await request(app)
      .put(sourcesBase())
      .set(personHeaders)
      .send({
        repositoryId: REPO_MONO,
        path: 'apps/priv/.agents/adr/0002-person.md',
        kind: 'adr',
        contentHash: hash(ADR_1),
      })
    expect(personPutPriv.status).toBe(404)

    const personPutMap = await request(app)
      .put(sourcesBase())
      .set(personHeaders)
      .send({
        repositoryId: REPO_MONO,
        path: 'GLOSSARY-MAP.md',
        kind: 'glossary-map',
        contentHash: hash(GLOSSARY_MAP),
      })
    expect(personPutMap.status).toBe(403)

    // Own project path in REPO_MONO succeeds for ORCH_PRJ1_TOKEN.
    const putOwnPath = await request(app)
      .put(sourcesBase())
      .set(orchHeaders)
      .send({
        repositoryId: REPO_MONO,
        path: 'apps/p1/.agents/adr/0002-own.md',
        kind: 'adr',
        contentHash: hash(ADR_2),
      })
    expect(putOwnPath.status).toBe(200)

    // --- B4 & S7: GET /knowledge-sources & GET /knowledge-sources/:id hide private & sibling sources ---
    const orchList = await request(app).get(sourcesBase()).set(orchHeaders)
    expect(orchList.status).toBe(200)
    const orchIds = (orchList.body.data.data as Array<{ id: string }>).map(
      (s) => s.id
    )
    expect(orchIds).toContain(srcMonoP1.id)
    expect(orchIds).not.toContain(srcMonoPrivGlossary.id)
    expect(orchIds).not.toContain(srcMonoPrivAdr.id)
    expect(orchIds).not.toContain(srcMonoMap.id)

    const orchGetPriv = await request(app)
      .get(sourceUrl(srcMonoPrivAdr.id))
      .set(orchHeaders)
    expect([403, 404]).toContain(orchGetPriv.status)

    const personList = await request(app).get(sourcesBase()).set(personHeaders)
    expect(personList.status).toBe(200)
    const personIds = (personList.body.data.data as Array<{ id: string }>).map(
      (s) => s.id
    )
    expect(personIds).toContain(srcMonoP1.id)
    expect(personIds).not.toContain(srcMonoPrivGlossary.id)
    expect(personIds).not.toContain(srcMonoPrivAdr.id)
    expect(personIds).not.toContain(srcMonoMap.id)

    const personGetPriv = await request(app)
      .get(sourceUrl(srcMonoPrivAdr.id))
      .set(personHeaders)
    expect(personGetPriv.status).toBe(404)

    // S7: BFF attested service token (x-actor-user-id of a non-member) filters out private sources in listSources!
    const bffList = await request(app)
      .get(sourcesBase())
      .set(bffNonMemberHeaders)
    expect(bffList.status).toBe(200)
    const bffIds = (bffList.body.data.data as Array<{ id: string }>).map(
      (s) => s.id
    )
    expect(bffIds).toContain(srcMonoP1.id)
    expect(bffIds).not.toContain(srcMonoPrivGlossary.id)
    expect(bffIds).not.toContain(srcMonoPrivAdr.id)
    expect(bffIds).not.toContain(srcMonoMap.id)

    // --- B4: Forged frontmatter id pointing at private glossary during ADR sync must never leak path, kind, recordId, or private key ---
    const forgedPrivIdAdr = `---\nid: ${srcMonoPrivGlossary.id}\nstatus: accepted\n---\n# Probe\n\nBody.\n`
    const workerProbe = await request(app)
      .post(syncUrl())
      .set(orchHeaders)
      .send({
        repository: REPO_MONO,
        files: [
          {
            path: 'apps/p1/.agents/adr/0099-probe.md',
            kind: 'adr',
            contentHash: hash(forgedPrivIdAdr),
            content: forgedPrivIdAdr,
          },
        ],
      })
    expect(workerProbe.status).toBe(403)
    const workerBody = JSON.stringify(workerProbe.body)
    expect(workerBody).not.toContain('apps/priv')
    expect(workerBody).not.toContain('glossary')
    expect(workerBody).not.toContain(srcMonoPrivGlossary.id)
    expect(workerBody).not.toContain('PRIV')

    const personProbe = await request(app)
      .post(syncUrl())
      .set(personHeaders)
      .send({
        repository: REPO_MONO,
        files: [
          {
            path: 'apps/p1/.agents/adr/0099-probe.md',
            kind: 'adr',
            contentHash: hash(forgedPrivIdAdr),
            content: forgedPrivIdAdr,
          },
        ],
      })
    expect(personProbe.status).toBe(200)
    expect(personProbe.body.data.summary.errors).toBe(1)
    expect(personProbe.body.data.items[0]).toMatchObject({
      sourceId: null,
      previousPath: null,
      previousRepositoryId: null,
      recordType: null,
      recordId: null,
      action: 'error',
    })
    const personProbeText = JSON.stringify(personProbe.body)
    expect(personProbeText).not.toContain('apps/priv')
    expect(personProbeText).not.toContain('glossary')
    expect(personProbeText).not.toContain('is tracked as')
    expect(personProbeText).not.toContain('PRIV')

    // Path targeting private project root by non-member must NEVER reveal the private project key "PRIV".
    const pathProbeAdr = `---\nstatus: accepted\n---\n# Path Probe\n\nBody.\n`
    const personPathProbe = await request(app)
      .post(syncUrl())
      .set(personHeaders)
      .send({
        repository: REPO_MONO,
        files: [
          {
            path: 'apps/priv/.agents/adr/0098-pathprobe.md',
            kind: 'adr',
            contentHash: hash(pathProbeAdr),
            content: pathProbeAdr,
          },
        ],
      })
    expect(personPathProbe.status).toBe(200)
    expect(personPathProbe.body.data.summary.errors).toBe(1)
    expect(JSON.stringify(personPathProbe.body)).not.toContain('PRIV')

    // Frontmatter `project: PRIV` produces the exact same generic message as a nonexistent key (no oracle).
    const probeKeyAdr = `---\nproject: PRIV\nstatus: accepted\n---\n# Key Probe\n\nBody.\n`
    const personKeyProbe = await request(app)
      .post(syncUrl())
      .set(personHeaders)
      .send({
        repository: REPO_MONO,
        files: [
          {
            path: 'apps/p1/.agents/adr/0098-keyprobe.md',
            kind: 'adr',
            contentHash: hash(probeKeyAdr),
            content: probeKeyAdr,
          },
        ],
      })
    expect(personKeyProbe.status).toBe(200)
    expect(personKeyProbe.body.data.summary.errors).toBe(1)
    expect(personKeyProbe.body.data.errors[0].reason).toBe(
      'Project "PRIV" was not found or is not writable in this organization.'
    )
  })
})
