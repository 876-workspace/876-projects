import { createHash, randomUUID } from 'node:crypto'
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
import '../delivery/index.js'
import * as delegationService from '../delivery/delivery.delegation-service.js'
import * as deliveryRuns from '../delivery/delivery.service.js'
import * as glossary from '../glossary/glossary.service.js'
import { createGlossaryRouter } from '../glossary/glossary.routes.js'
import {
  rebindSource,
  syncKnowledgeSources,
} from '../glossary/glossary.sync.js'
import * as portfolio from '../projects/project-portfolio.service.js'
import * as projectsService from '../projects/projects.service.js'
import type { KnowledgeActor } from './knowledge.actor.js'
import * as parts from './knowledge.parts.js'
import * as softwareRepository from './software.repository.js'
import * as softwareService from './software.service.js'
import { createKnowledgeRouter } from './knowledge.routes.js'
import * as statements from './knowledge.statements.js'
import { entityUnderstanding } from './knowledge.understanding.js'

const person: KnowledgeActor = {
  kind: 'person',
  userId: 'user-1',
  executionId: null,
  delegatedProjectId: null,
}
const viewer: KnowledgeActor = {
  kind: 'person',
  userId: 'user-viewer',
  executionId: null,
  delegatedProjectId: null,
}
const outsider: KnowledgeActor = {
  kind: 'person',
  userId: 'user-9',
  executionId: null,
  delegatedProjectId: null,
}
const agent: KnowledgeActor = {
  kind: 'agent',
  userId: null,
  executionId: 'agex_1',
  delegatedProjectId: null,
}

describe.runIf(process.env.PROJECTS_KNOWLEDGE_DB_TESTS === '1')(
  'knowledge data model',
  () => {
    const now = 1792199000n
    const suffix = randomUUID().slice(0, 8)
    const a = {
      tenant: generateId('tenant'),
      org: `kn-a-${suffix}`,
      project: generateId('project'),
      entity: generateId('softwareEntity'),
    }
    const b = {
      tenant: generateId('tenant'),
      org: `kn-b-${suffix}`,
      project: generateId('project'),
      entity: generateId('softwareEntity'),
    }
    const privateProject = generateId('project')
    const settingEntity = generateId('softwareEntity')
    const lifecycleEntity = generateId('softwareEntity')
    const issueId = generateId('issue')
    const repoId = generateId('repository')
    const privateRepoId = generateId('repository')

    beforeAll(async () => {
      for (const [i, t] of [a, b].entries()) {
        await prisma.tenant.create({
          data: {
            id: t.tenant,
            organizationId: t.org,
            createdAt: now,
            updatedAt: now,
          },
        })
        await prisma.project.create({
          data: {
            id: t.project,
            tenantId: t.tenant,
            key: `K${i}${suffix.slice(0, 4)}`.toUpperCase(),
            slug: `p-${t.org}`,
            name: 'P',
            createdAt: now,
            updatedAt: now,
          },
        })
        await prisma.softwareEntity.create({
          data: {
            id: t.entity,
            tenantId: t.tenant,
            projectId: t.project,
            key: 'rule-x',
            name: 'Rule X',
            kind: 'business-rule',
            createdAt: now,
            updatedAt: now,
          },
        })
      }
      await prisma.softwareEntity.create({
        data: {
          id: settingEntity,
          tenantId: a.tenant,
          projectId: a.project,
          key: 'late-fee-flag',
          name: 'Late fee flag',
          kind: 'setting',
          createdAt: now,
          updatedAt: now,
        },
      })
      await prisma.softwareEntity.create({
        data: {
          id: lifecycleEntity,
          tenantId: a.tenant,
          projectId: a.project,
          key: 'invoice-lifecycle',
          name: 'Invoice lifecycle',
          kind: 'lifecycle',
          createdAt: now,
          updatedAt: now,
        },
      })
      await prisma.project.create({
        data: {
          id: privateProject,
          tenantId: a.tenant,
          key: `PV${suffix.slice(0, 4)}`.toUpperCase(),
          slug: `pv-${suffix}`,
          name: 'Private',
          visibility: 'private',
          createdAt: now,
          updatedAt: now,
        },
      })
      await prisma.projectMember.create({
        data: {
          id: generateId('projectMember'),
          tenantId: a.tenant,
          projectId: privateProject,
          userId: 'user-1',
          role: 'member',
          createdAt: now,
        },
      })
      await prisma.projectMember.create({
        data: {
          id: generateId('projectMember'),
          tenantId: a.tenant,
          projectId: privateProject,
          userId: 'user-viewer',
          role: 'viewer',
          createdAt: now,
        },
      })
      const state = await prisma.workflowState.create({
        data: {
          id: generateId('workflowState'),
          tenantId: a.tenant,
          key: 'todo',
          name: 'Todo',
          category: 'unstarted',
          color: '#000',
          createdAt: now,
          updatedAt: now,
        },
      })
      await prisma.issue.create({
        data: {
          id: issueId,
          tenantId: a.tenant,
          number: 1,
          identifier: 'K-1',
          title: 'I',
          workflowStateId: state.id,
          projectId: a.project,
          createdAt: now,
          updatedAt: now,
        },
      })
      await prisma.repository.create({
        data: {
          id: repoId,
          tenantId: a.tenant,
          name: `repo-a-${suffix}`,
          createdAt: now,
          updatedAt: now,
        },
      })
      await prisma.projectRepository.create({
        data: {
          id: generateId('projectRepository'),
          tenantId: a.tenant,
          projectId: a.project,
          repositoryId: repoId,
          createdAt: now,
          updatedAt: now,
        },
      })
      await prisma.repository.create({
        data: {
          id: privateRepoId,
          tenantId: a.tenant,
          name: `repo-priv-${suffix}`,
          createdAt: now,
          updatedAt: now,
        },
      })
      await prisma.projectRepository.create({
        data: {
          id: generateId('projectRepository'),
          tenantId: a.tenant,
          projectId: privateProject,
          repositoryId: privateRepoId,
          createdAt: now,
          updatedAt: now,
        },
      })
    })
    afterAll(async () => {
      setServiceAuthenticatorForTests(null)
      setProvidersForTest()
      await prisma.tenant.deleteMany({
        where: { id: { in: [a.tenant, b.tenant] } },
      })
      await disconnectDb()
    })

    const input = {
      entity: 'rule-x',
      kind: 'rule' as const,
      title: 'Late fee',
      statement: 'A late fee is 2 percent.',
    }

    it('refuses an agent that marks a statement agreed, and allows a person', async () => {
      const refused = await statements.createStatement(
        agent,
        a.org,
        a.project,
        { ...input, intent: 'agreed' }
      )
      expect(refused.error?.code).toBe('projects/knowledge-person-required')
      const created = await statements.createStatement(
        agent,
        a.org,
        a.project,
        input
      )
      expect(created.data?.intent).toBe('undecided')
      const agent2 = await statements.updateStatement(
        agent,
        a.org,
        a.project,
        created.data!.id,
        { expectedRevision: 1, intent: 'agreed' }
      )
      expect(agent2.error?.code).toBe('projects/knowledge-person-required')
      const reviewedByAgent = await statements.updateStatement(
        agent,
        a.org,
        a.project,
        created.data!.id,
        { expectedRevision: 1, reviewed: true }
      )
      expect(reviewedByAgent.error?.code).toBe(
        'projects/knowledge-person-required'
      )
      const agreed = await statements.updateStatement(
        person,
        a.org,
        a.project,
        created.data!.id,
        { expectedRevision: 1, intent: 'agreed', reviewed: true }
      )
      expect(agreed.data?.intent).toBe('agreed')
      expect(agreed.data?.answeredByUserId).toBe('user-1')
      expect(agreed.data?.facts.reviewed).toBe(true)
      // Changing the text writes a revision and returns reviewed to empty.
      const edited = await statements.updateStatement(
        person,
        a.org,
        a.project,
        created.data!.id,
        { expectedRevision: 2, statement: 'A late fee is 3 percent.' }
      )
      expect(edited.data?.facts.reviewed).toBe(false)
      expect(
        (
          await statements.statementHistory(
            person,
            a.org,
            a.project,
            created.data!.id
          )
        ).data
      ).toHaveLength(2)
      // An agent cannot rewrite agreed text, and a stale revision conflicts.
      const rewrite = await statements.updateStatement(
        agent,
        a.org,
        a.project,
        created.data!.id,
        { expectedRevision: 3, statement: 'Changed' }
      )
      expect(rewrite.error?.code).toBe('projects/knowledge-person-required')
      const stale = await statements.updateStatement(
        person,
        a.org,
        a.project,
        created.data!.id,
        { expectedRevision: 1, title: 'x' }
      )
      expect(stale.error?.code).toBe('projects/knowledge-conflict')
    })

    it('needs an Issue for differs and an answer for a question', async () => {
      const differs = await statements.createStatement(
        agent,
        a.org,
        a.project,
        { ...input, key: 'differs', observed: 'differs' }
      )
      expect(differs.error?.code).toBe('projects/knowledge-issue-required')
      const linked = await statements.createStatement(agent, a.org, a.project, {
        ...input,
        key: 'differs',
        observed: 'differs',
        issueId,
      })
      expect(linked.data?.facts.observed).toBe('differs')
      const question = await statements.createStatement(
        agent,
        a.org,
        a.project,
        { ...input, key: 'q', question: 'Which rate?' }
      )
      expect(question.error?.code).toBe(
        'projects/knowledge-recommendation-required'
      )
      const proposed = await statements.createStatement(
        agent,
        a.org,
        a.project,
        {
          ...input,
          key: 'q',
          intent: 'proposed',
          question: 'Which rate?',
          recommendedAnswer: '2 percent',
        }
      )
      expect(proposed.data?.intent).toBe('proposed')
    })

    it('holds the same rules in the database', async () => {
      const base = {
        id: generateId('softwareStatement'),
        tenantId: a.tenant,
        projectId: a.project,
        entityId: a.entity,
        key: 'raw',
        kind: 'rule',
        title: 't',
        statement: 's',
        createdAt: now,
        updatedAt: now,
      }
      await expect(
        prisma.softwareStatement.create({ data: { ...base, intent: 'agreed' } })
      ).rejects.toThrow()
      await expect(
        prisma.softwareStatement.create({
          data: { ...base, observed: 'differs' },
        })
      ).rejects.toThrow()
      await expect(
        prisma.softwareStatement.create({ data: { ...base, question: 'q' } })
      ).rejects.toThrow()
      await expect(
        prisma.softwareStatement.create({ data: { ...base, reviewedAt: now } })
      ).rejects.toThrow()
      await expect(
        prisma.softwareStatement.create({
          data: { ...base, tenantId: b.tenant },
        })
      ).rejects.toThrow()
    })

    it('keeps a second organization out of every read', async () => {
      const mine = await statements.listStatements(person, a.org, a.project, {})
      expect(mine.data?.data.length).toBeGreaterThan(0)
      const id = mine.data!.data[0]!.id
      expect(
        (await statements.getStatement(person, b.org, b.project, id)).error
          ?.code
      ).toBe('projects/software-statement-not-found')
      expect(
        (await statements.getStatement(person, b.org, a.project, id)).error
          ?.code
      ).toBe('projects/project-not-found')
      expect(
        (await statements.listStatements(person, b.org, b.project, {})).data
          ?.data
      ).toHaveLength(0)
      expect(
        (await entityUnderstanding(person, b.org, b.project, 'rule-x')).data
          ?.statements
      ).toHaveLength(0)
      expect(
        (
          await parts.createExample(person, b.org, b.project, {
            entity: a.entity,
            title: 't',
            given: 'g',
            when: 'w',
            then: 't',
          })
        ).error?.code
      ).toBe('projects/software-entity-not-found')
    })

    it('hides a private project from a person who is not a member', async () => {
      expect(
        (await statements.listStatements(outsider, a.org, privateProject, {}))
          .error?.code
      ).toBe('projects/project-not-found')
      expect(
        (await statements.listStatements(person, a.org, privateProject, {}))
          .error
      ).toBeNull()
    })

    it('confirms an example only for a person and derives verified', async () => {
      const example = await parts.createExample(agent, a.org, a.project, {
        entity: 'rule-x',
        title: 'Ex',
        given: 'g',
        when: 'w',
        then: 't',
      })
      expect(
        (
          await parts.updateExample(agent, a.org, a.project, example.data!.id, {
            expectedRevision: 1,
            confirmed: true,
          })
        ).error?.code
      ).toBe('projects/knowledge-person-required')
      expect(
        (
          await parts.updateExample(
            person,
            a.org,
            a.project,
            example.data!.id,
            { expectedRevision: 1, confirmed: true }
          )
        ).data?.confirmedByUserId
      ).toBe('user-1')
      const stmt = (
        await statements.listStatements(person, a.org, a.project, {})
      ).data!.data[0]!
      expect(stmt.facts.verified).toBe(false)
      const run = await prisma.verification.create({
        data: {
          id: generateId('verification'),
          tenantId: a.tenant,
          subjectType: 'statement',
          subjectId: stmt.id,
          name: 't',
          kind: 'test',
          status: 'passed',
          createdAt: BigInt(Math.floor(Date.now() / 1000) + 60),
          updatedAt: now,
        },
      })
      expect(
        (await statements.getStatement(person, a.org, a.project, stmt.id)).data
          ?.facts.verified
      ).toBe(true)
      await prisma.verification.delete({ where: { id: run.id } })
    })

    it('covers setting, lifecycle, behaviour, glossary and knowledgeSource persistence, concurrency, and private-project exclusion (Finding 12)', async () => {
      // Setting upsert, null clearing, and optimistic concurrency.
      const createdSetting = await parts.upsertSetting(
        person,
        a.org,
        a.project,
        {
          entity: 'late-fee-flag',
          valueType: 'boolean',
          defaultValue: true,
          allowedValues: [true, false],
        }
      )
      expect(createdSetting.data?.defaultValue).toBe(true)
      const clearedSetting = await parts.upsertSetting(
        person,
        a.org,
        a.project,
        {
          entity: 'late-fee-flag',
          valueType: 'boolean',
          defaultValue: null,
          allowedValues: null,
          expectedRevision: 1,
        }
      )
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
      expect(
        (await parts.listLifecycles(person, a.org, a.project, {})).data?.data
      ).toHaveLength(1)

      // The same transition twice is a 422, never a raw unique violation (N3).
      const duplicate = await parts.replaceLifecycle(person, a.org, a.project, {
        entity: 'invoice-lifecycle',
        states: [
          { key: 'draft', label: 'Draft', meaning: 'Not sent.' },
          { key: 'sent', label: 'Sent', meaning: 'Issued.', terminal: true },
        ],
        transitions: [
          { from: 'draft', to: 'sent', trigger: 'issue' },
          { from: 'draft', to: 'sent', trigger: 'issue', guard: 'again' },
        ],
      })
      expect(duplicate.error?.code).toBe('projects/invalid-request')

      // Editing a lifecycle keeps state and transition IDs, so bindings on them survive.
      const stateIdsBefore = new Map(
        lc.data!.states.map((st) => [st.key, st.id])
      )
      const transitionBefore = lc.data!.transitions[0]!
      const owned = await softwareService.addBinding(
        a.org,
        a.project,
        lifecycleEntity,
        {
          owner: { type: 'transition', id: transitionBefore.id },
          kind: 'path',
          locator: 'src/invoice/issue.ts',
          role: 'implements',
          evidenceSource: 'agent-inference',
          confidence: 'low',
          verificationState: 'inferred',
        }
      )
      expect(owned.error).toBeNull()
      expect(owned.data?.ownerType).toBe('transition')
      expect(owned.data?.ownerId).toBe(transitionBefore.id)
      const edited = await parts.replaceLifecycle(person, a.org, a.project, {
        entity: 'invoice-lifecycle',
        states: [
          { key: 'draft', label: 'Draft (edited)', meaning: 'Not sent.' },
          { key: 'sent', label: 'Sent', meaning: 'Issued.', terminal: true },
          { key: 'paid', label: 'Paid', meaning: 'Settled.', terminal: true },
        ],
        transitions: [
          { from: 'draft', to: 'sent', trigger: 'issue', guard: 'has lines' },
          { from: 'sent', to: 'paid', trigger: 'pay' },
        ],
      })
      expect(edited.error).toBeNull()
      expect(edited.data!.states.find((st) => st.key === 'draft')!.id).toBe(
        stateIdsBefore.get('draft')
      )
      expect(edited.data!.states.find((st) => st.key === 'sent')!.id).toBe(
        stateIdsBefore.get('sent')
      )
      expect(
        edited.data!.transitions.find((t) => t.trigger === 'issue')!.id
      ).toBe(transitionBefore.id)
      expect(
        await prisma.softwareBindingLink.count({
          where: {
            tenantId: a.tenant,
            ownerType: 'transition',
            ownerId: transitionBefore.id,
          },
        })
      ).toBe(1)
      // A stale binding owned by a transition is counted and can be reviewed
      // through its entity (S8; the old code looked at `software-entity` owners only).
      await prisma.softwareBindingLink.update({
        where: { id: owned.data!.id },
        data: { freshness: 'possibly-stale' },
      })
      expect(
        await softwareRepository.countStaleBindingsForEntities(
          a.tenant,
          a.project,
          [lifecycleEntity]
        )
      ).toBe(1)
      const reviewed = await softwareService.reviewBinding(
        a.org,
        a.project,
        lifecycleEntity,
        owned.data!.id,
        { action: 'mark-current', observedRevision: 'abc123' }
      )
      expect(reviewed.error).toBeNull()
      expect(reviewed.data?.freshness).toBe('current')
      const removed = await parts.replaceLifecycle(person, a.org, a.project, {
        entity: 'invoice-lifecycle',
        states: [
          { key: 'draft', label: 'Draft', meaning: 'Not sent.' },
          { key: 'sent', label: 'Sent', meaning: 'Issued.', terminal: true },
        ],
        transitions: [],
      })
      expect(removed.error).toBeNull()
      expect(
        await prisma.softwareBindingLink.count({
          where: {
            tenantId: a.tenant,
            ownerType: 'transition',
            ownerId: transitionBefore.id,
          },
        })
      ).toBe(0)
      // Put the original shape back for the checks below.
      await parts.replaceLifecycle(person, a.org, a.project, {
        entity: 'invoice-lifecycle',
        states: [
          { key: 'draft', label: 'Draft', meaning: 'Not sent.' },
          { key: 'sent', label: 'Sent', meaning: 'Issued.', terminal: true },
        ],
        transitions: [{ from: 'draft', to: 'sent', trigger: 'issue' }],
      })

      // Behaviour change create, review (person-only), and list.
      const chg = await behaviour.createBehaviourChange(
        agent,
        a.org,
        a.project,
        {
          entity: 'rule-x',
          category: 'changed',
          summary: 'Grace period changed from 7 to 14 days.',
          issueId,
        }
      )
      expect(chg.error).toBeNull()
      expect(
        (
          await behaviour.updateBehaviourChange(
            agent,
            a.org,
            a.project,
            chg.data!.id,
            { reviewed: true }
          )
        ).error?.code
      ).toBe('projects/knowledge-person-required')
      expect(
        (
          await behaviour.updateBehaviourChange(
            person,
            a.org,
            a.project,
            chg.data!.id,
            { reviewed: true }
          )
        ).data?.reviewedByUserId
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
        (
          await glossary.createTerm(viewer, a.org, {
            project: privateProject,
            term: 'ViewerTerm',
            definition: 'Denied.',
          })
        ).error?.code
      ).toBe('projects/forbidden')

      const outsiderTerms = await glossary.listTerms(outsider, a.org, {})
      expect(outsiderTerms.data?.data.map((t) => t.term)).toContain('Invoice')
      expect(outsiderTerms.data?.data.map((t) => t.term)).not.toContain(
        'PrivateTerm'
      )
      const memberTerms = await glossary.listTerms(person, a.org, {})
      expect(memberTerms.data?.data.map((t) => t.term)).toContain('PrivateTerm')

      const outsiderProjects = await projectsService.list(a.org, {}, outsider)
      expect(outsiderProjects.data?.items.map((p) => p.id)).toContain(a.project)
      expect(outsiderProjects.data?.items.map((p) => p.id)).not.toContain(
        privateProject
      )
      const outsiderPortfolio = await portfolio.listPortfolioProjects(
        a.org,
        undefined,
        { actor: outsider }
      )
      expect(
        outsiderPortfolio.data?.items.map((p) => p.project.id)
      ).not.toContain(privateProject)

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
        (
          await glossary.upsertSource(viewer, a.org, {
            repositoryId: privateRepoId,
            path: 'docs/adr/v.md',
            kind: 'adr',
            contentHash: 'sha256:v',
          })
        ).error?.code
      ).toBe('projects/forbidden')
      expect(
        (await glossary.getSource(outsider, a.org, privSource.data!.id)).error
          ?.code
      ).toBe('projects/knowledge-source-not-found')
      const outsiderSources = await glossary.listSources(outsider, a.org, {})
      expect(outsiderSources.data?.data.map((s) => s.id)).not.toContain(
        privSource.data!.id
      )

      // HTTP route smoke over real DB.
      setServiceAuthenticatorForTests(
        createFakeServiceAuthenticator({
          svc_db_test: fakePrincipal({ scopes: ['projects.platform.manage'] }),
        })
      )
      setProvidersForTest({
        identity: {
          ...providers.identity,
          loadCoreTeamPeople: async () => [
            {
              userId: 'user-9',
              membershipId: 'mem_outsider',
              organizationRole: 'staff',
              status: 'active',
              memberType: 'member',
              projectsAccess: true,
              permissions: ['projects.view', 'docs.maintain'],
            },
          ],
        },
        entitlements: {
          resolveModules: async () => ['documentation', 'projects'],
          resolveTeamEntitlements: async () => null,
        },
      })
      const app = express()
      app.use(express.json())
      app.use(
        '/v1/organizations/:organizationId/projects/:projectId',
        createKnowledgeRouter()
      )
      app.use(
        '/v1/organizations/:organizationId/projects/:projectId/behaviour-changes',
        createBehaviourRouter()
      )
      app.use('/v1/organizations/:organizationId', createGlossaryRouter())
      app.use(errorHandler)
      const httpList = await request(app)
        .get(`/v1/organizations/${a.org}/projects/${a.project}/statements`)
        .set({ 'x-876-service-token': 'svc_db_test' })
      expect(httpList.status).toBe(200)
      expect(httpList.body.data.data.length).toBeGreaterThan(0)
    })

    it('enforces B2, B3, B4, S6, and S7 over real Postgres with a shared monorepo, private project, delegated worker credentials, and two organizations', async () => {
      const sha = (text: string) =>
        createHash('sha256').update(text, 'utf8').digest('hex')
      const monoRepoId = generateId('repository')
      await prisma.repository.create({
        data: {
          id: monoRepoId,
          tenantId: a.tenant,
          name: `mono-${suffix}`,
          createdAt: now,
          updatedAt: now,
        },
      })
      await prisma.projectRepository.createMany({
        data: [
          {
            id: generateId('projectRepository'),
            tenantId: a.tenant,
            projectId: a.project,
            repositoryId: monoRepoId,
            rootPath: 'apps/pub',
            createdAt: now,
            updatedAt: now,
          },
          {
            id: generateId('projectRepository'),
            tenantId: a.tenant,
            projectId: privateProject,
            repositoryId: monoRepoId,
            rootPath: 'apps/priv',
            createdAt: now,
            updatedAt: now,
          },
        ],
      })

      // Issue a real delegated orchestrator token scoped to a.project.
      const pubRunRes = await deliveryRuns.createRun(a.org, issueId, {
        title: 'Monorepo auth test run',
      })
      expect(pubRunRes.error).toBeNull()
      const orchExec = await prisma.execution.create({
        data: {
          id: generateId('execution'),
          tenantId: a.tenant,
          runId: pubRunRes.data!.run.id,
          role: 'orchestrator',
          status: 'running',
          startedAt: now,
          createdAt: now,
          updatedAt: now,
        },
      })
      const orchTokRes = await delegationService.issueDelegationToken(
        a.org,
        orchExec.id,
        {}
      )
      expect(orchTokRes.error).toBeNull()
      const orchToken = orchTokRes.data!.token
      const delegatedPubActor: KnowledgeActor = {
        kind: 'agent',
        userId: null,
        executionId: orchExec.id,
        delegatedProjectId: a.project,
      }
      const serviceActor: KnowledgeActor = {
        kind: 'service',
        userId: null,
        executionId: null,
        delegatedProjectId: null,
      }

      setServiceAuthenticatorForTests(
        createFakeServiceAuthenticator({
          svc_db_test: fakePrincipal({ scopes: ['projects.platform.manage'] }),
        })
      )
      setProvidersForTest({
        identity: {
          ...providers.identity,
          loadCoreTeamPeople: async () => [
            {
              userId: 'user-9',
              membershipId: 'mem_outsider',
              organizationRole: 'staff',
              status: 'active',
              memberType: 'member',
              projectsAccess: true,
              permissions: ['projects.view', 'docs.maintain'],
            },
          ],
        },
        entitlements: {
          resolveModules: async () => ['documentation', 'projects'],
          resolveTeamEntitlements: async () => null,
        },
      })
      const app = express()
      app.use(express.json())
      app.use('/v1/organizations/:organizationId', createGlossaryRouter())
      app.use(errorHandler)

      // --- B2: Shared glossary terms (project: null) denied for project-scoped worker at both service and HTTP layers ---
      const sharedTerm = await glossary.createTerm(person, a.org, {
        project: null,
        term: 'SharedCanonicalTerm',
        definition: 'Org-wide shared definition.',
      })
      expect(sharedTerm.error).toBeNull()

      expect(
        (
          await glossary.createTerm(delegatedPubActor, a.org, {
            project: null,
            term: 'WorkerForgedShared',
            definition: 'Denied.',
          })
        ).error?.code
      ).toBe('projects/forbidden')
      expect(
        (
          await glossary.updateTerm(
            delegatedPubActor,
            a.org,
            sharedTerm.data!.id,
            {
              expectedRevision: 1,
              definition: 'Hijacked.',
            }
          )
        ).error?.code
      ).toBe('projects/forbidden')

      const httpSharedCreate = await request(app)
        .post(`/v1/organizations/${a.org}/glossary-terms`)
        .set('authorization', `Bearer ${orchToken}`)
        .send({ term: 'WorkerHttpShared', definition: 'Denied over HTTP.' })
      expect(httpSharedCreate.status).toBe(403)

      const httpSharedPatch = await request(app)
        .patch(
          `/v1/organizations/${a.org}/glossary-terms/${sharedTerm.data!.id}`
        )
        .set('authorization', `Bearer ${orchToken}`)
        .send({ expectedRevision: 1, definition: 'Hijacked over HTTP.' })
      expect(httpSharedPatch.status).toBe(403)

      // --- Seed monorepo sources (public ADR, private glossary, private ADR, GLOSSARY-MAP) ---
      const pubAdr1 = `---\nstatus: accepted\ncategory: architecture\n---\n# Pub ADR One\n\nPublic choice one.\n`
      const pubAdr2 = `---\nstatus: accepted\ncategory: architecture\n---\n# Pub ADR Two\n\nPublic choice two.\n`
      const privGlossary = `# Private Domain\n\nInternal terms.\n\n## Language\n\n**SecretTerm**: Top secret definition.\n`
      const privAdr = `---\nstatus: accepted\ncategory: architecture\n---\n# Secret Architecture\n\nSecret private choice.\n`
      const pubKey = `K0${suffix.slice(0, 4)}`.toUpperCase()
      const privKey = `PV${suffix.slice(0, 4)}`.toUpperCase()
      const glossaryMap = `# Glossary Map\n\n| Context | Path | Project |\n| --- | --- | --- |\n| Public | apps/pub/GLOSSARY.md | ${pubKey} |\n| Private | apps/priv/GLOSSARY.md | ${privKey} |\n`

      const seeded = await syncKnowledgeSources(serviceActor, a.org, {
        repository: monoRepoId,
        commit: 'seed0001',
        files: [
          {
            path: 'apps/pub/.agents/adr/0001-one.md',
            kind: 'adr',
            contentHash: sha(pubAdr1),
            content: pubAdr1,
          },
          {
            path: 'apps/pub/.agents/adr/0002-two.md',
            kind: 'adr',
            contentHash: sha(pubAdr2),
            content: pubAdr2,
          },
          {
            path: 'apps/priv/GLOSSARY.md',
            kind: 'glossary',
            contentHash: sha(privGlossary),
            content: privGlossary,
          },
          {
            path: 'apps/priv/.agents/adr/0001-secret.md',
            kind: 'adr',
            contentHash: sha(privAdr),
            content: privAdr,
          },
          {
            path: 'GLOSSARY-MAP.md',
            kind: 'glossary-map',
            contentHash: sha(glossaryMap),
            content: glossaryMap,
          },
        ],
      })
      expect(seeded.error).toBeNull()
      expect(seeded.data?.errors).toEqual([])
      expect(seeded.data?.summary.created).toBe(5)
      const privGlossarySrc = await prisma.knowledgeSource.findFirstOrThrow({
        where: {
          tenantId: a.tenant,
          repositoryId: monoRepoId,
          path: 'apps/priv/GLOSSARY.md',
        },
      })
      const privAdrSrc = await prisma.knowledgeSource.findFirstOrThrow({
        where: {
          tenantId: a.tenant,
          repositoryId: monoRepoId,
          path: 'apps/priv/.agents/adr/0001-secret.md',
        },
      })
      const pubAdr1Src = await prisma.knowledgeSource.findFirstOrThrow({
        where: {
          tenantId: a.tenant,
          repositoryId: monoRepoId,
          path: 'apps/pub/.agents/adr/0001-one.md',
        },
      })
      const pubAdr2Src = await prisma.knowledgeSource.findFirstOrThrow({
        where: {
          tenantId: a.tenant,
          repositoryId: monoRepoId,
          path: 'apps/pub/.agents/adr/0002-two.md',
        },
      })
      const mapSrc = await prisma.knowledgeSource.findFirstOrThrow({
        where: {
          tenantId: a.tenant,
          repositoryId: monoRepoId,
          path: 'GLOSSARY-MAP.md',
        },
      })

      // --- B3: PUT /knowledge-sources enforces monorepo path scope, shared scope, and omitted recordId ---
      const httpPutPriv = await request(app)
        .put(`/v1/organizations/${a.org}/knowledge-sources`)
        .set('authorization', `Bearer ${orchToken}`)
        .send({
          repositoryId: monoRepoId,
          path: 'apps/priv/.agents/adr/0002-hack.md',
          kind: 'adr',
          contentHash: sha(pubAdr1),
        })
      expect(httpPutPriv.status).toBe(403)

      const httpPutMap = await request(app)
        .put(`/v1/organizations/${a.org}/knowledge-sources`)
        .set('authorization', `Bearer ${orchToken}`)
        .send({
          repositoryId: monoRepoId,
          path: 'GLOSSARY-MAP.md',
          kind: 'glossary-map',
          contentHash: sha(glossaryMap),
        })
      expect(httpPutMap.status).toBe(403)

      const httpPutOmitted = await request(app)
        .put(`/v1/organizations/${a.org}/knowledge-sources`)
        .set('authorization', `Bearer ${orchToken}`)
        .send({
          repositoryId: monoRepoId,
          path: 'apps/priv/.agents/adr/0001-secret.md',
          kind: 'adr',
          contentHash: sha(pubAdr2),
        })
      expect(httpPutOmitted.status).toBe(403)

      // --- B4 & S7: Reads hide private sources from delegated workers, non-member persons, and BFF attested callers ---
      const workerSourcesHttp = await request(app)
        .get(`/v1/organizations/${a.org}/knowledge-sources`)
        .set('authorization', `Bearer ${orchToken}`)
      expect(workerSourcesHttp.status).toBe(200)
      const workerSrcIds = (
        workerSourcesHttp.body.data.data as Array<{ id: string }>
      ).map((s) => s.id)
      expect(workerSrcIds).toContain(pubAdr1Src.id)
      expect(workerSrcIds).not.toContain(privGlossarySrc.id)
      expect(workerSrcIds).not.toContain(privAdrSrc.id)
      expect(workerSrcIds).not.toContain(mapSrc.id)

      const bffOutsiderSources = await request(app)
        .get(`/v1/organizations/${a.org}/knowledge-sources`)
        .set({
          'x-876-service-token': 'svc_db_test',
          'x-actor-membership-id': 'mem_outsider',
        })
      expect(bffOutsiderSources.status).toBe(200)
      const bffSrcIds = (
        bffOutsiderSources.body.data.data as Array<{ id: string }>
      ).map((s) => s.id)
      expect(bffSrcIds).toContain(pubAdr1Src.id)
      expect(bffSrcIds).not.toContain(privGlossarySrc.id)
      expect(bffSrcIds).not.toContain(privAdrSrc.id)
      expect(bffSrcIds).not.toContain(mapSrc.id)

      // Direct service-level S7 check with attestedUserId on real Postgres.
      const attestedList = await glossary.listSources(
        {
          kind: 'service',
          userId: null,
          executionId: null,
          delegatedProjectId: null,
          attestedUserId: 'user-9',
        },
        a.org,
        {}
      )
      expect(attestedList.error).toBeNull()
      const attestedIds = attestedList.data!.data.map((s) => s.id)
      expect(attestedIds).toContain(pubAdr1Src.id)
      expect(attestedIds).not.toContain(privGlossarySrc.id)
      expect(attestedIds).not.toContain(privAdrSrc.id)
      expect(attestedIds).not.toContain(mapSrc.id)

      // Forged frontmatter id pointing to private glossary during ADR sync leaks NOTHING.
      const forgedIdAdr = `---\nid: ${privGlossarySrc.id}\nstatus: accepted\n---\n# Probe\n\nBody.\n`
      const httpForged = await request(app)
        .post(`/v1/organizations/${a.org}/knowledge-sources/sync`)
        .set('authorization', `Bearer ${orchToken}`)
        .send({
          repository: monoRepoId,
          files: [
            {
              path: 'apps/pub/.agents/adr/0099-probe.md',
              kind: 'adr',
              contentHash: sha(forgedIdAdr),
              content: forgedIdAdr,
            },
          ],
        })
      expect(httpForged.status).toBe(403)
      const forgedText = JSON.stringify(httpForged.body)
      expect(forgedText).not.toContain('apps/priv')
      expect(forgedText).not.toContain('glossary')
      expect(forgedText).not.toContain(privGlossarySrc.id)

      // Org B cannot access Org A's monorepo or sources.
      expect(
        (await glossary.getSource(person, b.org, pubAdr1Src.id)).error?.code
      ).toBe('projects/knowledge-source-not-found')

      // --- S6 over real Postgres: duplicate path, swap (a <-> b), collision, cross-project Decision.projectId, late supersedes, Pass-2 hash isolation ---
      // 1. Duplicate normalized paths
      const dupSync = await syncKnowledgeSources(serviceActor, a.org, {
        repository: monoRepoId,
        commit: 's60001',
        files: [
          {
            path: 'apps/pub/.agents/adr/0003-dup.md',
            kind: 'adr',
            contentHash: sha(pubAdr1),
            content: pubAdr1,
          },
          {
            path: './apps/pub/.agents/adr/0003-dup.md',
            kind: 'adr',
            contentHash: sha(pubAdr2),
            content: pubAdr2,
          },
        ],
      })
      expect(dupSync.error).toBeNull()
      expect(dupSync.data?.summary.errors).toBe(1)

      // 2. Swap 0001-one.md <-> 0002-two.md in real Postgres without P2002
      const swapAdr1 = `---\nid: ${pubAdr1Src.id}\nstatus: accepted\ncategory: architecture\n---\n# Pub ADR One\n\nPublic choice one.\n`
      const swapAdr2 = `---\nid: ${pubAdr2Src.id}\nstatus: accepted\ncategory: architecture\n---\n# Pub ADR Two\n\nPublic choice two.\n`
      const swapSync = await syncKnowledgeSources(serviceActor, a.org, {
        repository: monoRepoId,
        commit: 's60002',
        files: [
          {
            path: 'apps/pub/.agents/adr/0002-two.md',
            kind: 'adr',
            contentHash: sha(swapAdr1),
            content: swapAdr1,
          },
          {
            path: 'apps/pub/.agents/adr/0001-one.md',
            kind: 'adr',
            contentHash: sha(swapAdr2),
            content: swapAdr2,
          },
        ],
      })
      expect(swapSync.error).toBeNull()
      expect(swapSync.data?.summary.errors).toBe(0)
      expect(
        (
          await prisma.knowledgeSource.findUniqueOrThrow({
            where: { id: pubAdr1Src.id },
          })
        ).path
      ).toBe('apps/pub/.agents/adr/0002-two.md')
      expect(
        (
          await prisma.knowledgeSource.findUniqueOrThrow({
            where: { id: pubAdr2Src.id },
          })
        ).path
      ).toBe('apps/pub/.agents/adr/0001-one.md')

      // 3. Cross-project ADR move updates Decision.projectId in Postgres
      const moveCross = await syncKnowledgeSources(serviceActor, a.org, {
        repository: monoRepoId,
        commit: 's60003',
        files: [
          {
            path: 'apps/priv/.agents/adr/0002-moved.md',
            kind: 'adr',
            contentHash: sha(swapAdr1),
            content: swapAdr1,
          },
        ],
      })
      expect(moveCross.error).toBeNull()
      expect(moveCross.data?.summary.errors).toBe(0)
      const movedDecision = await prisma.decision.findUniqueOrThrow({
        where: { id: pubAdr1Src.recordId! },
      })
      expect(movedDecision.projectId).toBe(privateProject)

      // 4. Late-arriving superseded-by target backfills supersededById even with unchanged hash
      const oldAdr = `---\nstatus: superseded by ADR-0008\ncategory: architecture\n---\n# Legacy Pub Choice\n\nOld.\n`
      const newAdr = `---\nstatus: accepted\ncategory: architecture\n---\n# Replacement Pub Choice\n\nNew.\n`
      await syncKnowledgeSources(serviceActor, a.org, {
        repository: monoRepoId,
        commit: 's60004',
        files: [
          {
            path: 'apps/pub/.agents/adr/0007-old.md',
            kind: 'adr',
            contentHash: sha(oldAdr),
            content: oldAdr,
          },
        ],
      })
      await syncKnowledgeSources(serviceActor, a.org, {
        repository: monoRepoId,
        commit: 's60005',
        files: [
          {
            path: 'apps/pub/.agents/adr/0007-old.md',
            kind: 'adr',
            contentHash: sha(oldAdr),
            content: oldAdr,
          },
          {
            path: 'apps/pub/.agents/adr/0008-new.md',
            kind: 'adr',
            contentHash: sha(newAdr),
            content: newAdr,
          },
        ],
      })
      const oldDecRow = await prisma.decision.findFirstOrThrow({
        where: { tenantId: a.tenant, projectId: a.project, sourceRef: 'apps/pub/.agents/adr/0007-old.md' },
      })
      const newDecRow = await prisma.decision.findFirstOrThrow({
        where: { tenantId: a.tenant, projectId: a.project, sourceRef: 'apps/pub/.agents/adr/0008-new.md' },
      })
      expect(oldDecRow.supersededById).toBe(newDecRow.id)

      // 5. Pass-2 hash-rename does NOT match privateProject's ADR hash when called by delegatedPubActor
      const hashProbe = await syncKnowledgeSources(delegatedPubActor, a.org, {
        repository: monoRepoId,
        commit: 's60006',
        files: [
          {
            path: 'apps/pub/.agents/adr/0009-hash-probe.md',
            kind: 'adr',
            contentHash: sha(privAdr),
            content: privAdr,
          },
        ],
      })
      expect(hashProbe.error).toBeNull()
      expect(hashProbe.data?.summary.renamed).toBe(0)
      expect(hashProbe.data?.summary.created).toBe(1)
      expect(
        (
          await prisma.knowledgeSource.findUniqueOrThrow({
            where: { id: privAdrSrc.id },
          })
        ).path
      ).toBe('apps/priv/.agents/adr/0001-secret.md')
    })
    it('R3-S2, R3-S3 and R3-N3 over real Postgres: a repeated front matter id is no existence oracle, a failed move never strands a parked path, and a Plan Decision keeps its number', async () => {
      const sha = (text: string) =>
        createHash('sha256').update(text, 'utf8').digest('hex')
      const monoRepoId = generateId('repository')
      await prisma.repository.create({
        data: {
          id: monoRepoId,
          tenantId: a.tenant,
          name: `mono-r3-${suffix}`,
          createdAt: now,
          updatedAt: now,
        },
      })
      await prisma.projectRepository.createMany({
        data: [
          {
            id: generateId('projectRepository'),
            tenantId: a.tenant,
            projectId: a.project,
            repositoryId: monoRepoId,
            rootPath: 'apps/pub',
            createdAt: now,
            updatedAt: now,
          },
          {
            id: generateId('projectRepository'),
            tenantId: a.tenant,
            projectId: privateProject,
            repositoryId: monoRepoId,
            rootPath: 'apps/priv',
            createdAt: now,
            updatedAt: now,
          },
        ],
      })
      const serviceActor: KnowledgeActor = {
        kind: 'service',
        userId: null,
        executionId: null,
        delegatedProjectId: null,
      }
      setProvidersForTest({
        identity: {
          ...providers.identity,
          loadCoreTeamPeople: async () => [
            {
              userId: 'user-9',
              membershipId: 'mem_outsider',
              organizationRole: 'staff',
              status: 'active',
              memberType: 'member',
              projectsAccess: true,
              permissions: ['projects.view', 'docs.maintain'],
            },
          ],
        },
        entitlements: {
          resolveModules: async () => ['documentation', 'projects'],
          resolveTeamEntitlements: async () => null,
        },
      })
      const adr = (title: string, id?: string) =>
        `---\n${id ? `id: ${id}\n` : ''}status: accepted\ncategory: architecture\n---\n# ${title}\n\n${title} body.\n`
      const file = (path: string, content: string) => ({
        path,
        kind: 'adr' as const,
        contentHash: sha(content),
        content,
      })
      const seeded = await syncKnowledgeSources(serviceActor, a.org, {
        repository: monoRepoId,
        commit: 'r3seed1',
        files: [
          file('apps/pub/.agents/adr/0001-a.md', adr('R3 Alpha')),
          file('apps/pub/.agents/adr/0002-b.md', adr('R3 Beta')),
          file('apps/pub/.agents/adr/0003-c.md', adr('R3 Gamma')),
          file('apps/priv/.agents/adr/0001-secret.md', adr('R3 Secret')),
        ],
      })
      expect(seeded.error).toBeNull()
      expect(seeded.data?.summary.created).toBe(4)
      const sources = await prisma.knowledgeSource.findMany({
        where: { tenantId: a.tenant, repositoryId: monoRepoId },
      })
      const bySourcePath = (path: string) =>
        sources.find((source) => source.path === path)!
      const srcA = bySourcePath('apps/pub/.agents/adr/0001-a.md')
      const srcB = bySourcePath('apps/pub/.agents/adr/0002-b.md')
      const srcC = bySourcePath('apps/pub/.agents/adr/0003-c.md')
      const srcSecret = bySourcePath('apps/priv/.agents/adr/0001-secret.md')
      const countSources = () =>
        prisma.knowledgeSource.count({
          where: { tenantId: a.tenant, repositoryId: monoRepoId },
        })
      const pathOf = async (id: string) =>
        (await prisma.knowledgeSource.findUniqueOrThrow({ where: { id } })).path

      // R3-S2: two files repeating one front matter id answer the same whether the id exists or not.
      const before = await countSources()
      const probe = async (probeId: string, tag: string) =>
        syncKnowledgeSources(outsider, a.org, {
          repository: monoRepoId,
          commit: `r3probe-${tag}`,
          files: [
            file(
              `apps/pub/.agents/adr/0010-${tag}-x.md`,
              adr(`Probe ${tag} X`, probeId)
            ),
            file(
              `apps/pub/.agents/adr/0011-${tag}-y.md`,
              adr(`Probe ${tag} Y`, probeId)
            ),
          ],
        })
      const unknownProbe = await probe('ksrc_does_not_exist', 'unknown')
      const privateProbe = await probe(srcSecret.id, 'private')
      expect(unknownProbe.error).toBeNull()
      expect(privateProbe.error).toBeNull()
      for (const result of [unknownProbe, privateProbe]) {
        expect(result.data?.summary.errors).toBe(2)
        expect(result.data?.summary.created).toBe(0)
      }
      expect(privateProbe.data?.summary).toEqual(unknownProbe.data?.summary)
      expect(
        JSON.stringify(privateProbe.data?.errors.map((e) => e.reason))
      ).not.toContain(srcSecret.path)
      expect(await countSources()).toBe(before)
      // Also verify complete:true forged ID at an existing public path gives zero markedMissing oracle.
      const completeProbe = async (probeId: string, tag: string) =>
        syncKnowledgeSources(outsider, a.org, {
          repository: monoRepoId,
          commit: `r3complete-${tag}`,
          complete: true,
          files: [
            file(
              'apps/pub/.agents/adr/0001-a.md',
              adr(`Complete Probe ${tag}`, probeId)
            ),
            file('apps/pub/.agents/adr/0002-b.md', adr('R3 Beta')),
            file('apps/pub/.agents/adr/0003-c.md', adr('R3 Gamma')),
          ],
        })
      const completeUnknown = await completeProbe(
        'ksrc_unknown_complete',
        'unk'
      )
      // Restore srcA state to current so privateProbe starts from identical DB state.
      await syncKnowledgeSources(serviceActor, a.org, {
        repository: monoRepoId,
        commit: 'r3restore1',
        files: [file('apps/pub/.agents/adr/0001-a.md', adr('R3 Alpha'))],
      })
      const completePrivate = await completeProbe(srcSecret.id, 'priv')
      expect(completePrivate.data?.summary).toEqual(
        completeUnknown.data?.summary
      )
      // Restore srcA state to current for subsequent assertions.
      await syncKnowledgeSources(serviceActor, a.org, {
        repository: monoRepoId,
        commit: 'r3restore2',
        files: [file('apps/pub/.agents/adr/0001-a.md', adr('R3 Alpha'))],
      })

      // A valid caller repeating the id of one of its own sources creates no duplicate either.
      const duplicateOwn = await syncKnowledgeSources(serviceActor, a.org, {
        repository: monoRepoId,
        commit: 'r3dup',
        files: [
          file('apps/pub/.agents/adr/0012-dup-x.md', adr('Dup X', srcA.id)),
          file('apps/pub/.agents/adr/0013-dup-y.md', adr('Dup Y', srcA.id)),
        ],
      })
      expect(duplicateOwn.data?.summary.errors).toBe(2)
      expect(duplicateOwn.data?.summary.created).toBe(0)
      expect(await countSources()).toBe(before)
      expect(await pathOf(srcA.id)).toBe('apps/pub/.agents/adr/0001-a.md')

      // R3-S3 (1): a -> b.md while b -> c.md and c stays: nothing moves, nothing is parked.
      const chain = await syncKnowledgeSources(serviceActor, a.org, {
        repository: monoRepoId,
        commit: 'r3chain',
        files: [
          file('apps/pub/.agents/adr/0002-b.md', adr('R3 Alpha', srcA.id)),
          file('apps/pub/.agents/adr/0003-c.md', adr('R3 Beta', srcB.id)),
        ],
      })
      expect(chain.error).toBeNull()
      expect(chain.data?.summary.errors).toBe(2)
      expect(await pathOf(srcA.id)).toBe('apps/pub/.agents/adr/0001-a.md')
      expect(await pathOf(srcB.id)).toBe('apps/pub/.agents/adr/0002-b.md')
      expect(await pathOf(srcC.id)).toBe('apps/pub/.agents/adr/0003-c.md')
      expect(
        await prisma.knowledgeSource.count({
          where: { tenantId: a.tenant, path: { startsWith: '__swap__' } },
        })
      ).toBe(0)

      // R3-S3 (2 & 3): glossary 2-way swap failing on heldTerms AND failing mid-swap
      // on an intra-batch unique term conflict both leave zero __swap__ rows and preserve original paths.
      const gloss = (
        ctxName: string,
        termName: string,
        defText: string,
        id?: string
      ) =>
        `${id ? `---\nid: ${id}\n---\n` : ''}# ${ctxName}\n\n${ctxName} terms.\n\n## Language\n\n**${termName}**: ${defText}\n`
      const gFile = (path: string, content: string) => ({
        path,
        kind: 'glossary' as const,
        contentHash: sha(content),
        content,
      })
      const gSeed = await syncKnowledgeSources(serviceActor, a.org, {
        repository: monoRepoId,
        commit: 'r3gseed',
        files: [
          gFile(
            'apps/pub/a/GLOSSARY.md',
            gloss('Pub A', 'TermAlpha', 'Alpha def.')
          ),
          gFile(
            'apps/pub/b/GLOSSARY.md',
            gloss('Pub B', 'TermBeta', 'Beta def.')
          ),
          gFile(
            'apps/pub/c/GLOSSARY.md',
            gloss('Pub C', 'TermHeld', 'Held by C.')
          ),
        ],
      })
      expect(gSeed.error).toBeNull()
      const gSrcA = await prisma.knowledgeSource.findFirstOrThrow({
        where: {
          tenantId: a.tenant,
          repositoryId: monoRepoId,
          path: 'apps/pub/a/GLOSSARY.md',
        },
      })
      const gSrcB = await prisma.knowledgeSource.findFirstOrThrow({
        where: {
          tenantId: a.tenant,
          repositoryId: monoRepoId,
          path: 'apps/pub/b/GLOSSARY.md',
        },
      })

      // Swap a <-> b where b tries to claim TermHeld (held by c in the same context):
      // heldTerms pre-check fails cleanly before parking, and collision fixed-point cascades to a.
      const gSeedShared = await syncKnowledgeSources(serviceActor, a.org, {
        repository: monoRepoId,
        commit: 'r3gseed-ctx',
        files: [
          gFile(
            'apps/pub/c/GLOSSARY.md',
            gloss('Pub Shared', 'TermHeld', 'Held by C.')
          ),
        ],
      })
      expect(gSeedShared.error).toBeNull()
      const heldSwap = await syncKnowledgeSources(serviceActor, a.org, {
        repository: monoRepoId,
        commit: 'r3gheld',
        files: [
          gFile(
            'apps/pub/b/GLOSSARY.md',
            gloss('Pub Shared', 'TermAlpha', 'Alpha def.', gSrcA.id)
          ),
          gFile(
            'apps/pub/a/GLOSSARY.md',
            gloss(
              'Pub Shared',
              'TermHeld',
              'Trying to steal held term.',
              gSrcB.id
            )
          ),
        ],
      })
      expect(heldSwap.error).toBeNull()
      expect(heldSwap.data?.summary.errors).toBe(2)
      expect(await pathOf(gSrcA.id)).toBe('apps/pub/a/GLOSSARY.md')
      expect(await pathOf(gSrcB.id)).toBe('apps/pub/b/GLOSSARY.md')
      expect(
        await prisma.knowledgeSource.count({
          where: { tenantId: a.tenant, path: { startsWith: '__swap__' } },
        })
      ).toBe(0)

      // Swap a <-> b where both define the SAME new term SwapClashTerm in the same context
      // inside one swap tx: the second write hits P2002 and the atomic swap transaction
      // rolls back BOTH moves and ALL __swap__ parks.
      const intraSwap = await syncKnowledgeSources(serviceActor, a.org, {
        repository: monoRepoId,
        commit: 'r3gclash',
        files: [
          gFile(
            'apps/pub/b/GLOSSARY.md',
            gloss('Pub Shared', 'SwapClashTerm', 'From A.', gSrcA.id)
          ),
          gFile(
            'apps/pub/a/GLOSSARY.md',
            gloss('Pub Shared', 'SwapClashTerm', 'From B.', gSrcB.id)
          ),
        ],
      })
      expect(intraSwap.error).toBeNull()
      expect(intraSwap.data?.summary.errors).toBe(2)
      expect(await pathOf(gSrcA.id)).toBe('apps/pub/a/GLOSSARY.md')
      expect(await pathOf(gSrcB.id)).toBe('apps/pub/b/GLOSSARY.md')
      expect(
        await prisma.knowledgeSource.count({
          where: { tenantId: a.tenant, path: { startsWith: '__swap__' } },
        })
      ).toBe(0)

      // A cross-project ADR move allocates a destination number and detaches the source Plan.
      const r3PlanId = generateId('plan')
      await prisma.plan.create({
        data: {
          id: r3PlanId,
          tenantId: a.tenant,
          projectId: a.project,
          key: `r3-n3-plan-${suffix}`,
          title: 'R3-N3 Plan',
          kind: 'implementation',
          status: 'draft',
          createdAt: now,
          updatedAt: now,
        },
      })
      const planDecId = generateId('decision')
      await prisma.decision.create({
        data: {
          id: planDecId,
          tenantId: a.tenant,
          projectId: a.project,
          planId: r3PlanId,
          number: 500,
          title: 'Plan-owned Decision',
          kind: 'decision',
          bodyMarkdown: 'Plan decision body.',
          status: 'accepted',
          provenance: 'git',
          sourceRef: 'apps/pub/.agents/adr/0099-plan.md',
          currentRevision: 1,
          createdAt: now,
          updatedAt: now,
        },
      })
      const planSrcId = generateId('knowledgeSource')
      await prisma.knowledgeSource.create({
        data: {
          id: planSrcId,
          tenantId: a.tenant,
          repositoryId: monoRepoId,
          path: 'apps/pub/.agents/adr/0099-plan.md',
          kind: 'adr',
          recordType: 'decision',
          recordId: planDecId,
          contentHash: sha('plan-dec-n3'),
          state: 'current',
          lastSeenAt: now,
          createdAt: now,
          updatedAt: now,
        },
      })
      const rebound = await rebindSource(serviceActor, a.org, planSrcId, {
        path: 'apps/priv/.agents/adr/0099-plan.md',
      })
      expect(rebound.error).toBeNull()
      const movedPlanDecision = await prisma.decision.findUniqueOrThrow({
        where: { id: planDecId },
      })
      expect(movedPlanDecision.projectId).toBe(privateProject)
      expect(movedPlanDecision.planId).toBeNull()
      expect(movedPlanDecision.number).toBeGreaterThan(0)
      expect(movedPlanDecision.number).not.toBe(500)
      // Org B cannot rebind Org A's source.
      const crossOrgRebind = await rebindSource(
        serviceActor,
        b.org,
        planSrcId,
        {
          path: 'apps/pub/.agents/adr/0099-plan.md',
        }
      )
      expect(crossOrgRebind.error).not.toBeNull()
    })
  }
)
