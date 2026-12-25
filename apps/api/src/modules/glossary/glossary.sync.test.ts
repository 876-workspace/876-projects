import { createHash } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { providers, setProvidersForTest } from '../../providers/index.js'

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
type DecisionRevisionRow = {
  id: string
  tenantId: string
  decisionId: string
  revision: number
  title: string
  bodyMarkdown: string
  alternatives: unknown
  consequencesMarkdown: string
  note: string | null
  createdByUserId: string | null
  createdByExecutionId: string | null
  createdAt: bigint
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
type GlossaryTermRevisionRow = {
  id: string
  tenantId: string
  termId: string
  revision: number
  term: string
  definition: string
  avoid: string[]
  status: string
  note: string | null
  createdByUserId: string | null
  createdByExecutionId: string | null
  createdAt: bigint
}

const state = vi.hoisted(() => ({
  tenants: new Map<string, { id: string; organizationId: string }>(),
  projects: [] as ProjectRow[],
  repositories: [] as RepoRow[],
  projectRepos: [] as ProjectRepoRow[],
  sources: [] as KnowledgeSourceRow[],
  decisions: [] as DecisionRow[],
  decisionRevisions: [] as DecisionRevisionRow[],
  terms: [] as GlossaryTermRow[],
  termRevisions: [] as GlossaryTermRevisionRow[],
  events: [] as Array<Record<string, unknown>>,
}))

const fakePrisma = vi.hoisted(() => {
  const tx: Record<string, unknown> = {}
  const api = {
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
                    (cond.name && r.name === cond.name)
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
    tenant: {
      findUnique: vi.fn(
        async ({
          where,
        }: {
          where?: { id?: string; organizationId?: string }
        }) => {
          for (const tenant of state.tenants.values()) {
            if (where?.id && tenant.id === where.id) return tenant
            if (
              where?.organizationId &&
              tenant.organizationId === where.organizationId
            )
              return tenant
          }
          return null
        }
      ),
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
      findMany: vi.fn(async () => []),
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
      findFirst: vi.fn(async () => null),
      findMany: vi.fn(async () => []),
    },
    projectTeam: {
      findMany: vi.fn(async () => []),
    },
    projectRepository: {
      findMany: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
        return state.projectRepos
          .filter(
            (link) =>
              (!where.tenantId || link.tenantId === where.tenantId) &&
              (!where.repositoryId || link.repositoryId === where.repositoryId)
          )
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
            state.sources.find((s) => {
              if (where.id && s.id !== where.id) return false
              if (where.tenantId && s.tenantId !== where.tenantId) return false
              if (where.repositoryId && s.repositoryId !== where.repositoryId)
                return false
              if (where.recordType && s.recordType !== where.recordType)
                return false
              if (where.recordId && s.recordId !== where.recordId) return false
              if (where.path) {
                if (typeof where.path === 'string' && s.path !== where.path)
                  return false
                if (
                  typeof where.path === 'object' &&
                  'startsWith' in (where.path as Record<string, unknown>) &&
                  !s.path.startsWith(
                    (where.path as { startsWith: string }).startsWith
                  )
                )
                  return false
              }
              return true
            }) ?? null
          )
        }
      ),
      findMany: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
        return state.sources.filter((s) => {
          if (where.tenantId && s.tenantId !== where.tenantId) return false
          if (where.repositoryId && s.repositoryId !== where.repositoryId)
            return false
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
      }),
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
      findMany: vi.fn(async ({ where }: { where: Record<string, unknown> }) => {
        const ids = (where.id as { in: string[] }).in
        return state.decisions.filter(
          (d) => d.tenantId === where.tenantId && ids.includes(d.id)
        )
      }),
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
      create: vi.fn(async ({ data }: { data: DecisionRevisionRow }) => {
        state.decisionRevisions.push({ ...data })
        return { ...data }
      }),
    },
    glossaryTerm: {
      findFirst: vi.fn(
        async ({ where }: { where: Record<string, unknown> }) => {
          const row =
            state.terms.find(
              (t) =>
                (!where.id || t.id === where.id) &&
                (!where.tenantId || t.tenantId === where.tenantId) &&
                (where.projectId === undefined ||
                  t.projectId === where.projectId) &&
                (where.context === undefined || t.context === where.context) &&
                (where.term === undefined ||
                  t.term.toLowerCase() ===
                    (where.term as { equals: string }).equals.toLowerCase())
            ) ?? null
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
        return state.terms.filter(
          (t) =>
            (!where.tenantId || t.tenantId === where.tenantId) &&
            (!where.knowledgeSourceId ||
              (typeof where.knowledgeSourceId === 'object'
                ? (where.knowledgeSourceId as { in: string[] }).in.includes(
                    t.knowledgeSourceId ?? ''
                  )
                : t.knowledgeSourceId === where.knowledgeSourceId))
        )
      }),
      create: vi.fn(async ({ data }: { data: GlossaryTermRow }) => {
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
    },
    glossaryTermRevision: {
      create: vi.fn(async ({ data }: { data: GlossaryTermRevisionRow }) => {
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
  Object.assign(tx, api)
  return api
})

vi.mock('../../db/index.js', () => ({ prisma: fakePrisma }))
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
}))
vi.mock('../delivery/delivery.service.js', () => ({
  allocateDecisionNumber: vi.fn(
    async (
      tx: {
        project: {
          update: (args: {
            where: { tenantId_id: { tenantId: string; id: string } }
            data: { nextDecisionNumber?: { increment: number } }
            select: { nextDecisionNumber: true }
          }) => Promise<{ nextDecisionNumber: number }>
        }
      },
      tenantId: string,
      projectId: string
    ) => {
      const { nextDecisionNumber } = await tx.project.update({
        where: { tenantId_id: { tenantId, id: projectId } },
        data: { nextDecisionNumber: { increment: 1 } },
        select: { nextDecisionNumber: true },
      })
      return nextDecisionNumber - 1
    }
  ),
  flagDecisionDependentsForReview: vi.fn(async () => undefined),
  assertRunMutable: vi.fn(() => null),
  resolveEnabledTenant: vi.fn(async (orgId: string) => {
    const t = state.tenants.get(orgId)
    return t
      ? { data: t, error: null }
      : {
          data: null,
          error: {
            code: 'projects/tenant-not-found',
            httpStatus: 404,
            message: 'not found',
          },
        }
  }),
  resolveRun: vi.fn(),
  validateExecution: vi.fn(async () => null),
}))

import { rebindSource, syncKnowledgeSources } from './glossary.sync.js'
import { updateTerm } from './glossary.service.js'
import { updateDecision } from '../delivery/delivery.plan-service.js'

const hash = (s: string) => createHash('sha256').update(s, 'utf8').digest('hex')

const SERVICE_ACTOR = {
  kind: 'service' as const,
  userId: null,
  executionId: null,
  delegatedProjectId: null,
}

const PERSON_ACTOR = {
  kind: 'person' as const,
  userId: 'user_owner',
  executionId: null,
  delegatedProjectId: null,
}

const ADR_V1 = `---
status: accepted
category: architecture
---
# Keep decisions in Git

Agents need architectural choices without network calls. Decisions live in .agents/adr and sync one way into Projects so Git stays the source of truth.

## Considered options

- **Two-way sync**: drifts silently when edited on both sides.

## Consequences

Git-owned decisions are read-only inside Projects.
`

const ADR_V2 = `---
status: accepted
category: architecture
---
# Keep decisions in Git

Agents need architectural choices without network calls. Decisions live in .agents/adr and sync one way into Projects so Git stays the single source of truth.

## Considered options

- **Two-way sync**: drifts silently when edited on both sides.

## Consequences

Git-owned decisions are read-only across API, MCP, and web.
`

const GLOSSARY_V1 = `# 876 Projects

Work tracking and delivery coordination across repositories.

## Language

**Brief**: The single scoped assignment for a plan phase, revised in place.
_Avoid_: prompt, chunk.

**Execution**: One agent run attempt pinned to a Brief revision.
_Avoid_: worker thread.
`

const GLOSSARY_V2 = `# 876 Projects

Work tracking and delivery coordination across repositories.

## Language

**Brief**: The single scoped assignment for a plan phase, revised in place when scope shifts.
_Avoid_: prompt, chunk, sub-brief.
`

afterEach(() => {
  setProvidersForTest()
})

beforeEach(() => {
  vi.clearAllMocks()
  setProvidersForTest({
    identity: {
      ...providers.identity,
      loadCoreTeamPeople: async () => [
        {
          membershipId: 'mem_owner',
          userId: 'user_owner',
          organizationRole: 'member',
          status: 'active',
          memberType: 'member',
          projectsAccess: true,
          permissions: [],
        },
      ],
    },
  })
  state.tenants.clear()
  state.projects = []
  state.repositories = []
  state.projectRepos = []
  state.sources = []
  state.decisions = []
  state.decisionRevisions = []
  state.terms = []
  state.termRevisions = []
  state.events = []

  state.tenants.set('org_a', { id: 'ten_a', organizationId: 'org_a' })
  state.tenants.set('org_b', { id: 'ten_b', organizationId: 'org_b' })

  state.projects.push(
    { id: 'prj_a', tenantId: 'ten_a', key: 'PROJ', visibility: 'organization' },
    {
      id: 'prj_inv',
      tenantId: 'ten_a',
      key: 'INV',
      visibility: 'organization',
    },
    { id: 'prj_b', tenantId: 'ten_b', key: 'OTHER', visibility: 'organization' }
  )
  state.repositories.push(
    {
      id: 'repo_a',
      tenantId: 'ten_a',
      name: '876-projects',
      url: 'https://github.com/876/876-projects.git',
      defaultBranch: 'main',
    },
    {
      id: 'repo_split',
      tenantId: 'ten_a',
      name: '876-invoice',
      url: 'https://github.com/876/876-invoice.git',
      defaultBranch: 'main',
    },
    {
      id: 'repo_b',
      tenantId: 'ten_b',
      name: '876-projects',
      url: 'https://github.com/876/876-projects.git',
      defaultBranch: 'main',
    }
  )
  state.projectRepos.push(
    {
      id: 'pr_1',
      tenantId: 'ten_a',
      projectId: 'prj_a',
      repositoryId: 'repo_a',
      rootPath: '',
    },
    {
      id: 'pr_1_inv',
      tenantId: 'ten_a',
      projectId: 'prj_inv',
      repositoryId: 'repo_a',
      rootPath: 'apps/invoice',
    },
    {
      id: 'pr_2',
      tenantId: 'ten_a',
      projectId: 'prj_inv',
      repositoryId: 'repo_split',
      rootPath: '',
    },
    {
      id: 'pr_b',
      tenantId: 'ten_b',
      projectId: 'prj_b',
      repositoryId: 'repo_b',
      rootPath: '',
    }
  )
})

describe('Phase 4 knowledge sync, lifecycle fixtures, read-only enforcement, and tenant isolation', () => {
  it('syncs ADRs and glossaries idempotently: syncing twice changes nothing', async () => {
    const payload = {
      repository: 'https://github.com/876/876-projects',
      commit: 'aaaa1111bbbb2222',
      defaultBranch: 'main',
      files: [
        {
          path: '.agents/adr/0001-git-decisions.md',
          kind: 'adr' as const,
          contentHash: hash(ADR_V1),
          content: ADR_V1,
        },
        {
          path: 'GLOSSARY.md',
          kind: 'glossary' as const,
          contentHash: hash(GLOSSARY_V1),
          content: GLOSSARY_V1,
        },
      ],
    }

    const first = await syncKnowledgeSources(SERVICE_ACTOR, 'org_a', payload)
    expect(first.error).toBeNull()
    expect(first.data?.summary).toEqual({
      created: 2,
      updated: 0,
      renamed: 0,
      movedRepository: 0,
      markedMissing: 0,
      unchanged: 0,
      errors: 0,
    })
    expect(state.decisions).toHaveLength(1)
    expect(state.decisionRevisions).toHaveLength(1)
    expect(state.terms).toHaveLength(2)

    const second = await syncKnowledgeSources(SERVICE_ACTOR, 'org_a', payload)
    expect(second.error).toBeNull()
    expect(second.data?.summary).toEqual({
      created: 0,
      updated: 0,
      renamed: 0,
      movedRepository: 0,
      markedMissing: 0,
      unchanged: 2,
      errors: 0,
    })
    expect(state.decisions).toHaveLength(1)
    expect(state.decisionRevisions).toHaveLength(1)
    expect(state.terms).toHaveLength(2)
    expect(state.termRevisions).toHaveLength(0)
  })

  it('handles rename, edit, delete (missing), bad file, and repository split without losing records or history', async () => {
    // 1. Initial sync
    const init = await syncKnowledgeSources(SERVICE_ACTOR, 'org_a', {
      repository: 'repo_a',
      commit: '111111111111',
      files: [
        {
          path: '.agents/adr/0001-git-decisions.md',
          kind: 'adr',
          contentHash: hash(ADR_V1),
          content: ADR_V1,
        },
        {
          path: 'apps/invoice/GLOSSARY.md',
          kind: 'glossary',
          contentHash: hash(GLOSSARY_V1),
          content: GLOSSARY_V1,
        },
      ],
    })
    expect(init.error).toBeNull()
    const adrSourceId = state.sources.find((s) => s.kind === 'adr')!.id
    const glossarySourceId = state.sources.find(
      (s) => s.kind === 'glossary'
    )!.id
    const decisionId = state.decisions[0]!.id
    const briefTermId = state.terms.find((t) => t.term === 'Brief')!.id

    // 2. Rename fixture: move ADR file with identical hash -> keeps same sourceId and decisionId
    const renamed = await syncKnowledgeSources(SERVICE_ACTOR, 'org_a', {
      repository: 'repo_a',
      commit: '222222222222',
      files: [
        {
          path: '.agents/adr/0001-decisions-in-git.md',
          kind: 'adr',
          contentHash: hash(ADR_V1),
          content: ADR_V1,
        },
        {
          path: 'apps/invoice/GLOSSARY.md',
          kind: 'glossary',
          contentHash: hash(GLOSSARY_V1),
          content: GLOSSARY_V1,
        },
      ],
    })
    expect(renamed.error).toBeNull()
    expect(renamed.data?.summary.renamed).toBe(1)
    expect(renamed.data?.summary.unchanged).toBe(1)
    expect(state.sources.find((s) => s.id === adrSourceId)?.path).toBe(
      '.agents/adr/0001-decisions-in-git.md'
    )
    expect(state.decisions).toHaveLength(1)
    expect(state.decisions[0]!.id).toBe(decisionId)
    expect(state.decisions[0]!.sourceRef).toBe(
      '.agents/adr/0001-decisions-in-git.md'
    )
    expect(state.decisionRevisions).toHaveLength(1)

    // 3. Edit fixture: update ADR + GLOSSARY -> keeps IDs and appends revisions; removed term is retired
    const edited = await syncKnowledgeSources(SERVICE_ACTOR, 'org_a', {
      repository: 'repo_a',
      commit: '333333333333',
      files: [
        {
          path: '.agents/adr/0001-decisions-in-git.md',
          kind: 'adr',
          contentHash: hash(ADR_V2),
          content: ADR_V2,
        },
        {
          path: 'apps/invoice/GLOSSARY.md',
          kind: 'glossary',
          contentHash: hash(GLOSSARY_V2),
          content: GLOSSARY_V2,
        },
      ],
    })
    expect(edited.error).toBeNull()
    expect(edited.data?.summary.updated).toBe(2)
    expect(state.decisions[0]!.id).toBe(decisionId)
    expect(state.decisions[0]!.currentRevision).toBe(2)
    expect(state.decisionRevisions).toHaveLength(2)
    expect(state.terms.find((t) => t.id === briefTermId)?.revision).toBe(2)
    expect(state.terms.find((t) => t.term === 'Execution')?.status).toBe(
      'retired'
    )
    expect(state.termRevisions).toHaveLength(2)

    // 4. Bad file fixture: malformed ADR reports exact line & reason and keeps existing records intact
    const badAdr = '---\nstatus: bogus\n---\n# Broken\n\nBody.\n'
    const withBadFile = await syncKnowledgeSources(SERVICE_ACTOR, 'org_a', {
      repository: 'repo_a',
      commit: '444444444444',
      files: [
        {
          path: '.agents/adr/0001-decisions-in-git.md',
          kind: 'adr',
          contentHash: hash(badAdr),
          content: badAdr,
        },
        {
          path: 'apps/invoice/GLOSSARY.md',
          kind: 'glossary',
          contentHash: hash(GLOSSARY_V2),
          content: GLOSSARY_V2,
        },
      ],
    })
    expect(withBadFile.error).toBeNull()
    expect(withBadFile.data?.summary.errors).toBe(1)
    expect(withBadFile.data?.errors[0]).toMatchObject({
      path: '.agents/adr/0001-decisions-in-git.md',
      line: 2,
    })
    expect(withBadFile.data?.errors[0]!.reason).toContain('Invalid status')
    expect(state.sources.find((s) => s.id === adrSourceId)?.state).toBe(
      'conflict'
    )
    expect(state.decisions[0]!.currentRevision).toBe(2)

    // 5. Delete fixture: a partial list marks nothing; a complete list marks the ADR source missing and keeps the Decision record
    const partial = await syncKnowledgeSources(SERVICE_ACTOR, 'org_a', {
      repository: 'repo_a',
      commit: '555555555555',
      files: [
        {
          path: 'apps/invoice/GLOSSARY.md',
          kind: 'glossary',
          contentHash: hash(GLOSSARY_V2),
          content: GLOSSARY_V2,
        },
      ],
    })
    expect(partial.data?.summary.markedMissing).toBe(0)
    expect(state.sources.find((s) => s.id === adrSourceId)?.state).not.toBe(
      'missing'
    )
    const deleted = await syncKnowledgeSources(SERVICE_ACTOR, 'org_a', {
      repository: 'repo_a',
      commit: '555555555555',
      complete: true,
      files: [
        {
          path: 'apps/invoice/GLOSSARY.md',
          kind: 'glossary',
          contentHash: hash(GLOSSARY_V2),
          content: GLOSSARY_V2,
        },
      ],
    })
    expect(deleted.error).toBeNull()
    expect(deleted.data?.summary.markedMissing).toBe(1)
    expect(state.sources.find((s) => s.id === adrSourceId)?.state).toBe(
      'missing'
    )
    expect(state.decisions.find((d) => d.id === decisionId)).toBeDefined()

    // 6. Repository split fixture: split apps/invoice/GLOSSARY.md into repo_split/GLOSSARY.md
    const split = await syncKnowledgeSources(SERVICE_ACTOR, 'org_a', {
      repository: 'repo_split',
      commit: '666666666666',
      splitFrom: {
        repository: 'repo_a',
        stripPrefix: 'apps/invoice/',
      },
      files: [
        {
          path: 'GLOSSARY.md',
          kind: 'glossary',
          contentHash: hash(GLOSSARY_V2),
          content: GLOSSARY_V2,
        },
      ],
    })
    expect(split.error).toBeNull()
    expect(split.data?.summary.movedRepository).toBe(1)
    const movedGlossarySource = state.sources.find(
      (s) => s.id === glossarySourceId
    )!
    expect(movedGlossarySource.repositoryId).toBe('repo_split')
    expect(movedGlossarySource.path).toBe('GLOSSARY.md')
    expect(
      state.terms.find((t) => t.id === briefTermId)?.knowledgeSourceId
    ).toBe(glossarySourceId)
    expect(state.termRevisions).toHaveLength(2)

    // Direct PATCH rebind on ADR source also moves repository while preserving decision & history
    const rebound = await rebindSource(PERSON_ACTOR, 'org_a', adrSourceId, {
      repositoryId: 'repo_split',
      path: '.agents/adr/0001-decisions-in-git.md',
    })
    expect(rebound.error).toBeNull()
    expect(rebound.data?.id).toBe(adrSourceId)
    expect(rebound.data?.repositoryId).toBe('repo_split')
    expect(state.decisions[0]!.id).toBe(decisionId)
    expect(state.decisionRevisions).toHaveLength(2)
  })

  it('refuses API edits to Git-owned GlossaryTerm and Decision with a message naming the file', async () => {
    await syncKnowledgeSources(SERVICE_ACTOR, 'org_a', {
      repository: 'repo_a',
      commit: 'aaaa',
      files: [
        {
          path: '.agents/adr/0001-git-decisions.md',
          kind: 'adr',
          contentHash: hash(ADR_V1),
          content: ADR_V1,
        },
        {
          path: 'GLOSSARY.md',
          kind: 'glossary',
          contentHash: hash(GLOSSARY_V1),
          content: GLOSSARY_V1,
        },
      ],
    })

    const term = state.terms[0]!
    const termEdit = await updateTerm(PERSON_ACTOR, 'org_a', term.id, {
      expectedRevision: term.revision,
      definition: 'Tried editing via API',
    })
    expect(termEdit.error?.code).toBe('projects/knowledge-git-owned')
    expect(termEdit.error?.httpStatus).toBe(409)
    expect(termEdit.error?.message).toContain('GLOSSARY.md')

    const decision = state.decisions[0]!
    const decisionEdit = await updateDecision(
      'org_a',
      decision.id,
      { title: 'Tried editing via API' },
      { actorUserId: 'user_owner', verifiedPersonId: 'user_owner' }
    )
    expect(decisionEdit.error?.code).toBe('projects/knowledge-git-owned')
    expect(decisionEdit.error?.httpStatus).toBe(409)
    expect(decisionEdit.error?.message).toContain(
      '.agents/adr/0001-git-decisions.md'
    )
  })

  it('isolates tenants: org_b cannot sync into, rebind, or edit org_a sources and records', async () => {
    await syncKnowledgeSources(SERVICE_ACTOR, 'org_a', {
      repository: 'repo_a',
      commit: 'aaaa',
      files: [
        {
          path: '.agents/adr/0001-git-decisions.md',
          kind: 'adr',
          contentHash: hash(ADR_V1),
          content: ADR_V1,
        },
        {
          path: 'GLOSSARY.md',
          kind: 'glossary',
          contentHash: hash(GLOSSARY_V1),
          content: GLOSSARY_V1,
        },
      ],
    })

    const sourceA = state.sources[0]!
    const termA = state.terms[0]!
    const decisionA = state.decisions[0]!

    // org_b cannot sync using org_a's repository ID
    const crossRepoSync = await syncKnowledgeSources(SERVICE_ACTOR, 'org_b', {
      repository: 'repo_a',
      files: [],
    })
    expect(crossRepoSync.error?.code).toBe('projects/repository-not-found')

    // org_b cannot splitFrom org_a's repository
    const crossSplit = await syncKnowledgeSources(SERVICE_ACTOR, 'org_b', {
      repository: 'repo_b',
      splitFrom: { repository: 'repo_a' },
      files: [],
    })
    expect(crossSplit.error?.code).toBe('projects/repository-not-found')

    // org_b cannot rebind org_a's source
    const crossRebind = await rebindSource(SERVICE_ACTOR, 'org_b', sourceA.id, {
      repositoryId: 'repo_b',
    })
    expect(crossRebind.error?.code).toBe('projects/knowledge-source-not-found')

    // org_b cannot edit org_a's glossary term or decision
    const crossTerm = await updateTerm(PERSON_ACTOR, 'org_b', termA.id, {
      expectedRevision: 1,
      definition: 'Cross-tenant hijack',
    })
    expect(crossTerm.error?.code).toBe('projects/glossary-term-not-found')

    const crossDecision = await updateDecision('org_b', decisionA.id, {
      title: 'Cross-tenant hijack',
    })
    expect(crossDecision.error?.code).toBe('projects/decision-not-found')

    // org_a's source remains completely untouched
    expect(state.sources.find((s) => s.id === sourceA.id)?.repositoryId).toBe(
      'repo_a'
    )
  })

  it('S6: handles duplicate normalized paths, filename swaps, path collisions, cross-project Decision.projectId moves, late-arriving supersedes, and Pass-2 hash oracle isolation', async () => {
    const adrA = `---\nstatus: accepted\ncategory: architecture\n---\n# Alpha choice\n\nAlpha body.\n`
    const adrB = `---\nstatus: accepted\ncategory: architecture\n---\n# Beta choice\n\nBeta body.\n`

    // 1. Seed two ADRs at 0001-a.md and 0002-b.md.
    const seed = await syncKnowledgeSources(SERVICE_ACTOR, 'org_a', {
      repository: 'repo_a',
      commit: '1000',
      files: [
        {
          path: '.agents/adr/0001-a.md',
          kind: 'adr',
          contentHash: hash(adrA),
          content: adrA,
        },
        {
          path: '.agents/adr/0002-b.md',
          kind: 'adr',
          contentHash: hash(adrB),
          content: adrB,
        },
      ],
    })
    expect(seed.error).toBeNull()
    expect(seed.data?.summary.created).toBe(2)
    const srcA = state.sources.find((s) => s.path === '.agents/adr/0001-a.md')!
    const srcB = state.sources.find((s) => s.path === '.agents/adr/0002-b.md')!
    const decA = state.decisions.find((d) => d.id === srcA.recordId)!
    const decB = state.decisions.find((d) => d.id === srcB.recordId)!

    // 2. Duplicate normalized paths in the same payload -> item error, no P2002 crash.
    const dupRes = await syncKnowledgeSources(SERVICE_ACTOR, 'org_a', {
      repository: 'repo_a',
      commit: '1001',
      files: [
        {
          path: '.agents/adr/0003-dup.md',
          kind: 'adr',
          contentHash: hash(adrA),
          content: adrA,
        },
        {
          path: './.agents/adr/0003-dup.md',
          kind: 'adr',
          contentHash: hash(adrB),
          content: adrB,
        },
      ],
    })
    expect(dupRes.error).toBeNull()
    expect(dupRes.data?.summary.errors).toBe(1)
    expect(dupRes.data?.errors[0]?.reason).toMatch(/duplicate path/i)

    // 3. Filename swap (0001-a.md <-> 0002-b.md via stable IDs) succeeds cleanly without P2002.
    const swappedA = `---\nid: ${srcA.id}\nstatus: accepted\ncategory: architecture\n---\n# Alpha choice\n\nAlpha body.\n`
    const swappedB = `---\nid: ${srcB.id}\nstatus: accepted\ncategory: architecture\n---\n# Beta choice\n\nBeta body.\n`
    const swapRes = await syncKnowledgeSources(SERVICE_ACTOR, 'org_a', {
      repository: 'repo_a',
      commit: '1002',
      files: [
        {
          path: '.agents/adr/0002-b.md',
          kind: 'adr',
          contentHash: hash(swappedA),
          content: swappedA,
        },
        {
          path: '.agents/adr/0001-a.md',
          kind: 'adr',
          contentHash: hash(swappedB),
          content: swappedB,
        },
      ],
    })
    expect(swapRes.error).toBeNull()
    expect(swapRes.data?.summary.errors).toBe(0)
    expect(state.sources.find((s) => s.id === srcA.id)?.path).toBe(
      '.agents/adr/0002-b.md'
    )
    expect(state.sources.find((s) => s.id === srcB.id)?.path).toBe(
      '.agents/adr/0001-a.md'
    )
    expect(state.decisions.find((d) => d.id === decA.id)?.title).toBe(
      'Alpha choice'
    )
    expect(state.decisions.find((d) => d.id === decB.id)?.title).toBe(
      'Beta choice'
    )

    // 4. Non-swap path collision (moving srcA onto srcB's live path without moving srcB) reports item error (not 500).
    const collideRes = await syncKnowledgeSources(SERVICE_ACTOR, 'org_a', {
      repository: 'repo_a',
      commit: '1003',
      files: [
        {
          path: '.agents/adr/0001-a.md',
          kind: 'adr',
          contentHash: hash(swappedA),
          content: swappedA,
        },
      ],
    })
    expect(collideRes.error).toBeNull()
    expect(collideRes.data?.summary.errors).toBe(1)
    expect(collideRes.data?.errors[0]?.reason).toMatch(/already occupies/i)
    expect(state.sources.find((s) => s.id === srcB.id)?.path).toBe(
      '.agents/adr/0001-a.md'
    )

    // 5. Cross-project ADR move updates Decision.projectId (both via sync and via rebindSource).
    expect(state.decisions.find((d) => d.id === decA.id)?.projectId).toBe(
      'prj_a'
    )
    const crossMoveRes = await syncKnowledgeSources(SERVICE_ACTOR, 'org_a', {
      repository: 'repo_a',
      commit: '1004',
      files: [
        {
          path: 'apps/invoice/.agents/adr/0002-b.md',
          kind: 'adr',
          contentHash: hash(swappedA),
          content: swappedA,
        },
      ],
    })
    expect(crossMoveRes.error).toBeNull()
    expect(crossMoveRes.data?.summary.errors).toBe(0)
    expect(state.decisions.find((d) => d.id === decA.id)?.projectId).toBe(
      'prj_inv'
    )

    const rebindBack = await rebindSource(SERVICE_ACTOR, 'org_a', srcA.id, {
      path: '.agents/adr/0002-b.md',
    })
    expect(rebindBack.error).toBeNull()
    expect(state.decisions.find((d) => d.id === decA.id)?.projectId).toBe(
      'prj_a'
    )

    // 6. Late-arriving superseded-by target backfills supersededById even when ADR-0005 contentHash is unchanged.
    const adrOld = `---\nstatus: superseded by ADR-0006\ncategory: architecture\n---\n# Old choice\n\nOld body.\n`
    const adrNew = `---\nstatus: accepted\ncategory: architecture\n---\n# New choice\n\nNew body.\n`
    const firstPass = await syncKnowledgeSources(SERVICE_ACTOR, 'org_a', {
      repository: 'repo_a',
      commit: '1005',
      files: [
        {
          path: '.agents/adr/0005-old.md',
          kind: 'adr',
          contentHash: hash(adrOld),
          content: adrOld,
        },
      ],
    })
    expect(firstPass.error).toBeNull()
    const oldDec = state.decisions.find(
      (d) => d.sourceRef === '.agents/adr/0005-old.md'
    )!
    expect(oldDec.supersededById).toBeNull()

    const secondPass = await syncKnowledgeSources(SERVICE_ACTOR, 'org_a', {
      repository: 'repo_a',
      commit: '1006',
      files: [
        {
          path: '.agents/adr/0005-old.md',
          kind: 'adr',
          contentHash: hash(adrOld),
          content: adrOld,
        },
        {
          path: '.agents/adr/0006-new.md',
          kind: 'adr',
          contentHash: hash(adrNew),
          content: adrNew,
        },
      ],
    })
    expect(secondPass.error).toBeNull()
    const newDec = state.decisions.find(
      (d) => d.sourceRef === '.agents/adr/0006-new.md'
    )!
    expect(
      state.decisions.find((d) => d.id === oldDec.id)?.supersededById
    ).toBe(newDec.id)

    // 7. Pass-2 hash-rename never matches or reveals another project's deleted source.
    const secretAdr = `---\nstatus: accepted\ncategory: architecture\n---\n# Invoice secret\n\nUnique invoice secret body.\n`
    const invSeed = await syncKnowledgeSources(SERVICE_ACTOR, 'org_a', {
      repository: 'repo_a',
      commit: '1007',
      files: [
        {
          path: 'apps/invoice/.agents/adr/0007-secret.md',
          kind: 'adr',
          contentHash: hash(secretAdr),
          content: secretAdr,
        },
      ],
    })
    expect(invSeed.error).toBeNull()
    const invSource = state.sources.find(
      (s) => s.path === 'apps/invoice/.agents/adr/0007-secret.md'
    )!

    const delegatedPrjA = {
      kind: 'agent' as const,
      userId: null,
      executionId: 'agex_prj_a',
      delegatedProjectId: 'prj_a',
    }
    const probe = await syncKnowledgeSources(delegatedPrjA, 'org_a', {
      repository: 'repo_a',
      commit: '1008',
      files: [
        {
          path: '.agents/adr/0007-probe.md',
          kind: 'adr',
          contentHash: hash(secretAdr),
          content: secretAdr,
        },
      ],
    })
    expect(probe.error).toBeNull()
    expect(probe.data?.summary.renamed).toBe(0)
    expect(probe.data?.summary.created).toBe(1)
    // Invoice source was NOT moved or matched; probe created a fresh source in prj_a.
    expect(state.sources.find((s) => s.id === invSource.id)?.path).toBe(
      'apps/invoice/.agents/adr/0007-secret.md'
    )
    expect(probe.data?.items[0]?.sourceId).not.toBe(invSource.id)
  })
})
