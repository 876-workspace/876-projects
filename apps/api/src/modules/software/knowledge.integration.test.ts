import { randomUUID } from 'node:crypto'
import express from 'express'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { disconnectDb, prisma } from '../../db/index.js'
import { errorHandler } from '../../http/error-handler.js'
import { setServiceAuthenticatorForTests } from '../../http/scoped-auth.js'
import { generateId } from '../../platform/ids.js'
import { providers, setProvidersForTest } from '../../providers/index.js'
import {
  createFakeServiceAuthenticator,
  fakePrincipal,
} from '../../test/fake-service-auth.js'
import { createBehaviourRouter } from '../behaviour/behaviour.routes.js'
import * as behaviour from '../behaviour/behaviour.service.js'
import * as glossary from '../glossary/glossary.service.js'
import { createGlossaryRouter } from '../glossary/glossary.routes.js'
import * as portfolio from '../projects/project-portfolio.service.js'
import * as projectsService from '../projects/projects.service.js'
import type { KnowledgeActor } from './knowledge.actor.js'
import * as parts from './knowledge.parts.js'
import { createKnowledgeRouter } from './knowledge.routes.js'
import * as statements from './knowledge.statements.js'
import { entityUnderstanding } from './knowledge.understanding.js'

const person: KnowledgeActor = { kind: 'person', userId: 'user-1', executionId: null, delegatedProjectId: null }
const viewer: KnowledgeActor = { kind: 'person', userId: 'user-viewer', executionId: null, delegatedProjectId: null }
const outsider: KnowledgeActor = { kind: 'person', userId: 'user-9', executionId: null, delegatedProjectId: null }
const agent: KnowledgeActor = { kind: 'agent', userId: null, executionId: 'agex_1', delegatedProjectId: null }

describe.runIf(process.env.PROJECTS_KNOWLEDGE_DB_TESTS === '1')('knowledge data model', () => {
  const now = 1792199000n
  const suffix = randomUUID().slice(0, 8)
  const a = { tenant: generateId('tenant'), org: `kn-a-${suffix}`, project: generateId('project'), entity: generateId('softwareEntity') }
  const b = { tenant: generateId('tenant'), org: `kn-b-${suffix}`, project: generateId('project'), entity: generateId('softwareEntity') }
  const privateProject = generateId('project')
  const settingEntity = generateId('softwareEntity')
  const lifecycleEntity = generateId('softwareEntity')
  const issueId = generateId('issue')
  const repoId = generateId('repository')
  const privateRepoId = generateId('repository')

  beforeAll(async () => {
    for (const [i, t] of [a, b].entries()) {
      await prisma.tenant.create({ data: { id: t.tenant, organizationId: t.org, createdAt: now, updatedAt: now } })
      await prisma.project.create({ data: { id: t.project, tenantId: t.tenant, key: `K${i}${suffix.slice(0, 4)}`.toUpperCase(), slug: `p-${t.org}`, name: 'P', createdAt: now, updatedAt: now } })
      await prisma.softwareEntity.create({ data: { id: t.entity, tenantId: t.tenant, projectId: t.project, key: 'rule-x', name: 'Rule X', kind: 'business-rule', createdAt: now, updatedAt: now } })
    }
    await prisma.softwareEntity.create({ data: { id: settingEntity, tenantId: a.tenant, projectId: a.project, key: 'late-fee-flag', name: 'Late fee flag', kind: 'setting', createdAt: now, updatedAt: now } })
    await prisma.softwareEntity.create({ data: { id: lifecycleEntity, tenantId: a.tenant, projectId: a.project, key: 'invoice-lifecycle', name: 'Invoice lifecycle', kind: 'lifecycle', createdAt: now, updatedAt: now } })
    await prisma.project.create({ data: { id: privateProject, tenantId: a.tenant, key: `PV${suffix.slice(0, 4)}`.toUpperCase(), slug: `pv-${suffix}`, name: 'Private', visibility: 'private', createdAt: now, updatedAt: now } })
    await prisma.projectMember.create({ data: { id: generateId('projectMember'), tenantId: a.tenant, projectId: privateProject, userId: 'user-1', role: 'member', createdAt: now } })
    await prisma.projectMember.create({ data: { id: generateId('projectMember'), tenantId: a.tenant, projectId: privateProject, userId: 'user-viewer', role: 'viewer', createdAt: now } })
    const state = await prisma.workflowState.create({ data: { id: generateId('workflowState'), tenantId: a.tenant, key: 'todo', name: 'Todo', category: 'unstarted', color: '#000', createdAt: now, updatedAt: now } })
    await prisma.issue.create({ data: { id: issueId, tenantId: a.tenant, number: 1, identifier: 'K-1', title: 'I', workflowStateId: state.id, projectId: a.project, createdAt: now, updatedAt: now } })
    await prisma.repository.create({ data: { id: repoId, tenantId: a.tenant, name: `repo-a-${suffix}`, createdAt: now, updatedAt: now } })
    await prisma.projectRepository.create({ data: { id: generateId('projectRepository'), tenantId: a.tenant, projectId: a.project, repositoryId: repoId, createdAt: now, updatedAt: now } })
    await prisma.repository.create({ data: { id: privateRepoId, tenantId: a.tenant, name: `repo-priv-${suffix}`, createdAt: now, updatedAt: now } })
    await prisma.projectRepository.create({ data: { id: generateId('projectRepository'), tenantId: a.tenant, projectId: privateProject, repositoryId: privateRepoId, createdAt: now, updatedAt: now } })
  })
  afterAll(async () => {
    setServiceAuthenticatorForTests(null)
    setProvidersForTest()
    await prisma.tenant.deleteMany({ where: { id: { in: [a.tenant, b.tenant] } } })
    await disconnectDb()
  })

  const input = { entity: 'rule-x', kind: 'rule' as const, title: 'Late fee', statement: 'A late fee is 2 percent.' }

  it('refuses an agent that marks a statement agreed, and allows a person', async () => {
    const refused = await statements.createStatement(agent, a.org, a.project, { ...input, intent: 'agreed' })
    expect(refused.error?.code).toBe('projects/knowledge-person-required')
    const created = await statements.createStatement(agent, a.org, a.project, input)
    expect(created.data?.intent).toBe('undecided')
    const agent2 = await statements.updateStatement(agent, a.org, a.project, created.data!.id, { expectedRevision: 1, intent: 'agreed' })
    expect(agent2.error?.code).toBe('projects/knowledge-person-required')
    const reviewedByAgent = await statements.updateStatement(agent, a.org, a.project, created.data!.id, { expectedRevision: 1, reviewed: true })
    expect(reviewedByAgent.error?.code).toBe('projects/knowledge-person-required')
    const agreed = await statements.updateStatement(person, a.org, a.project, created.data!.id, { expectedRevision: 1, intent: 'agreed', reviewed: true })
    expect(agreed.data?.intent).toBe('agreed')
    expect(agreed.data?.answeredByUserId).toBe('user-1')
    expect(agreed.data?.facts.reviewed).toBe(true)
    // Changing the text writes a revision and returns reviewed to empty.
    const edited = await statements.updateStatement(person, a.org, a.project, created.data!.id, { expectedRevision: 2, statement: 'A late fee is 3 percent.' })
    expect(edited.data?.facts.reviewed).toBe(false)
    expect((await statements.statementHistory(person, a.org, a.project, created.data!.id)).data).toHaveLength(2)
    // An agent cannot rewrite agreed text, and a stale revision conflicts.
    const rewrite = await statements.updateStatement(agent, a.org, a.project, created.data!.id, { expectedRevision: 3, statement: 'Changed' })
    expect(rewrite.error?.code).toBe('projects/knowledge-person-required')
    const stale = await statements.updateStatement(person, a.org, a.project, created.data!.id, { expectedRevision: 1, title: 'x' })
    expect(stale.error?.code).toBe('projects/knowledge-conflict')
  })

  it('needs an Issue for differs and an answer for a question', async () => {
    const differs = await statements.createStatement(agent, a.org, a.project, { ...input, key: 'differs', observed: 'differs' })
    expect(differs.error?.code).toBe('projects/knowledge-issue-required')
    const linked = await statements.createStatement(agent, a.org, a.project, { ...input, key: 'differs', observed: 'differs', issueId })
    expect(linked.data?.facts.observed).toBe('differs')
    const question = await statements.createStatement(agent, a.org, a.project, { ...input, key: 'q', question: 'Which rate?' })
    expect(question.error?.code).toBe('projects/knowledge-recommendation-required')
    const proposed = await statements.createStatement(agent, a.org, a.project, { ...input, key: 'q', intent: 'proposed', question: 'Which rate?', recommendedAnswer: '2 percent' })
    expect(proposed.data?.intent).toBe('proposed')
  })

  it('holds the same rules in the database', async () => {
    const base = { id: generateId('softwareStatement'), tenantId: a.tenant, projectId: a.project, entityId: a.entity, key: 'raw', kind: 'rule', title: 't', statement: 's', createdAt: now, updatedAt: now }
    await expect(prisma.softwareStatement.create({ data: { ...base, intent: 'agreed' } })).rejects.toThrow()
    await expect(prisma.softwareStatement.create({ data: { ...base, observed: 'differs' } })).rejects.toThrow()
    await expect(prisma.softwareStatement.create({ data: { ...base, question: 'q' } })).rejects.toThrow()
    await expect(prisma.softwareStatement.create({ data: { ...base, reviewedAt: now } })).rejects.toThrow()
    await expect(prisma.softwareStatement.create({ data: { ...base, tenantId: b.tenant } })).rejects.toThrow()
  })

  it('keeps a second organization out of every read', async () => {
    const mine = await statements.listStatements(person, a.org, a.project, {})
    expect(mine.data?.data.length).toBeGreaterThan(0)
    const id = mine.data!.data[0]!.id
    expect((await statements.getStatement(person, b.org, b.project, id)).error?.code).toBe('projects/software-statement-not-found')
    expect((await statements.getStatement(person, b.org, a.project, id)).error?.code).toBe('projects/project-not-found')
    expect((await statements.listStatements(person, b.org, b.project, {})).data?.data).toHaveLength(0)
    expect((await entityUnderstanding(person, b.org, b.project, 'rule-x')).data?.statements).toHaveLength(0)
    expect((await parts.createExample(person, b.org, b.project, { entity: a.entity, title: 't', given: 'g', when: 'w', then: 't' })).error?.code).toBe('projects/software-entity-not-found')
  })

  it('hides a private project from a person who is not a member', async () => {
    expect((await statements.listStatements(outsider, a.org, privateProject, {})).error?.code).toBe('projects/project-not-found')
    expect((await statements.listStatements(person, a.org, privateProject, {})).error).toBeNull()
  })

  it('confirms an example only for a person and derives verified', async () => {
    const example = await parts.createExample(agent, a.org, a.project, { entity: 'rule-x', title: 'Ex', given: 'g', when: 'w', then: 't' })
    expect((await parts.updateExample(agent, a.org, a.project, example.data!.id, { expectedRevision: 1, confirmed: true })).error?.code).toBe('projects/knowledge-person-required')
    expect((await parts.updateExample(person, a.org, a.project, example.data!.id, { expectedRevision: 1, confirmed: true })).data?.confirmedByUserId).toBe('user-1')
    const stmt = (await statements.listStatements(person, a.org, a.project, {})).data!.data[0]!
    expect(stmt.facts.verified).toBe(false)
    const run = await prisma.verification.create({ data: { id: generateId('verification'), tenantId: a.tenant, subjectType: 'statement', subjectId: stmt.id, name: 't', kind: 'test', status: 'passed', createdAt: BigInt(Math.floor(Date.now() / 1000) + 60), updatedAt: now } })
    expect((await statements.getStatement(person, a.org, a.project, stmt.id)).data?.facts.verified).toBe(true)
    await prisma.verification.delete({ where: { id: run.id } })
  })

  it('covers setting, lifecycle, behaviour, glossary and knowledgeSource persistence, concurrency, and private-project exclusion (Finding 12)', async () => {
    // Setting upsert, null clearing, and optimistic concurrency.
    const createdSetting = await parts.upsertSetting(person, a.org, a.project, {
      entity: 'late-fee-flag',
      valueType: 'boolean',
      defaultValue: true,
      allowedValues: [true, false],
    })
    expect(createdSetting.data?.defaultValue).toBe(true)
    const clearedSetting = await parts.upsertSetting(person, a.org, a.project, {
      entity: 'late-fee-flag',
      valueType: 'boolean',
      defaultValue: null,
      allowedValues: null,
      expectedRevision: 1,
    })
    expect(clearedSetting.data?.defaultValue).toBeNull()
    expect(clearedSetting.data?.allowedValues).toBeNull()
    const staleSetting = await parts.upsertSetting(person, a.org, a.project, {
      entity: 'late-fee-flag',
      valueType: 'boolean',
      expectedRevision: 1,
    })
    expect(staleSetting.error?.code).toBe('projects/knowledge-conflict')

    // Lifecycle replace and read.
    const lc = await parts.replaceLifecycle(person, a.org, a.project, {
      entity: 'invoice-lifecycle',
      states: [
        { key: 'draft', label: 'Draft', meaning: 'Not sent.' },
        { key: 'sent', label: 'Sent', meaning: 'Issued.', terminal: true },
      ],
      transitions: [{ from: 'draft', to: 'sent', trigger: 'issue' }],
    })
    expect(lc.data?.states).toHaveLength(2)
    expect((await parts.listLifecycles(person, a.org, a.project, {})).data?.data).toHaveLength(1)

    // Behaviour change create, review (person-only), and list.
    const chg = await behaviour.createBehaviourChange(agent, a.org, a.project, {
      entity: 'rule-x',
      category: 'changed',
      summary: 'Grace period changed from 7 to 14 days.',
      issueId,
    })
    expect(chg.error).toBeNull()
    expect(
      (await behaviour.updateBehaviourChange(agent, a.org, a.project, chg.data!.id, { reviewed: true })).error?.code
    ).toBe('projects/knowledge-person-required')
    expect(
      (await behaviour.updateBehaviourChange(person, a.org, a.project, chg.data!.id, { reviewed: true })).data?.reviewedByUserId
    ).toBe('user-1')

    // Glossary terms and private-project exclusion across projects.list, portfolio, and glossary.listTerms.
    const pubTerm = await glossary.createTerm(person, a.org, {
      project: a.project,
      term: 'Invoice',
      definition: 'Payment request.',
    })
    const privTerm = await glossary.createTerm(person, a.org, {
      project: privateProject,
      term: 'PrivateTerm',
      definition: 'Hidden from outsiders.',
    })
    expect(pubTerm.error).toBeNull()
    expect(privTerm.error).toBeNull()
    expect(
      (await glossary.createTerm(viewer, a.org, { project: privateProject, term: 'ViewerTerm', definition: 'Denied.' })).error?.code
    ).toBe('projects/forbidden')

    const outsiderTerms = await glossary.listTerms(outsider, a.org, {})
    expect(outsiderTerms.data?.data.map((t) => t.term)).toContain('Invoice')
    expect(outsiderTerms.data?.data.map((t) => t.term)).not.toContain('PrivateTerm')
    const memberTerms = await glossary.listTerms(person, a.org, {})
    expect(memberTerms.data?.data.map((t) => t.term)).toContain('PrivateTerm')

    const outsiderProjects = await projectsService.list(a.org, {}, outsider)
    expect(outsiderProjects.data?.items.map((p) => p.id)).toContain(a.project)
    expect(outsiderProjects.data?.items.map((p) => p.id)).not.toContain(privateProject)
    const outsiderPortfolio = await portfolio.listPortfolioProjects(
      a.org,
      undefined,
      { actor: outsider }
    )
    expect(outsiderPortfolio.data?.items.map((p) => p.project.id)).not.toContain(
      privateProject
    )

    // KnowledgeSource visibility and viewer write denial.
    const pubSource = await glossary.upsertSource(person, a.org, {
      repositoryId: repoId,
      path: 'docs/adr/001.md',
      kind: 'adr',
      contentHash: 'sha256:pub',
    })
    const privSource = await glossary.upsertSource(person, a.org, {
      repositoryId: privateRepoId,
      path: 'docs/adr/secret.md',
      kind: 'adr',
      contentHash: 'sha256:priv',
    })
    expect(pubSource.error).toBeNull()
    expect(privSource.error).toBeNull()
    expect(
      (await glossary.upsertSource(viewer, a.org, { repositoryId: privateRepoId, path: 'docs/adr/v.md', kind: 'adr', contentHash: 'sha256:v' })).error?.code
    ).toBe('projects/forbidden')
    expect((await glossary.getSource(outsider, a.org, privSource.data!.id)).error?.code).toBe('projects/knowledge-source-not-found')
    const outsiderSources = await glossary.listSources(outsider, a.org, {})
    expect(outsiderSources.data?.data.map((s) => s.id)).not.toContain(privSource.data!.id)

    // HTTP route smoke over real DB.
    setServiceAuthenticatorForTests(
      createFakeServiceAuthenticator({
        svc_db_test: fakePrincipal({ scopes: ['projects.platform.manage'] }),
      })
    )
    setProvidersForTest({
      entitlements: {
        resolveModules: async () => ['documentation', 'projects'],
        resolveTeamEntitlements: async () => null,
      },
    })
    const app = express()
    app.use(express.json())
    app.use('/v1/organizations/:organizationId/projects/:projectId', createKnowledgeRouter())
    app.use('/v1/organizations/:organizationId/projects/:projectId/behaviour-changes', createBehaviourRouter())
    app.use('/v1/organizations/:organizationId', createGlossaryRouter())
    app.use(errorHandler)
    const httpList = await request(app)
      .get(`/v1/organizations/${a.org}/projects/${a.project}/statements`)
      .set({ 'x-876-service-token': 'svc_db_test' })
    expect(httpList.status).toBe(200)
    expect(httpList.body.data.data.length).toBeGreaterThan(0)
  })
})
