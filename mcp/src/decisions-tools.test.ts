import type { McpServer } from '@modelcontextprotocol/server'
import { describe, expect, it, vi } from 'vitest'
import type {
  Decision,
  DecisionHistory,
  DecisionImpact,
  DecisionReference,
} from '@876/projects/contracts'
import type { ProjectsOperatorClient } from '@876/projects/operator'

import type { Config } from './config.js'
import {
  formatDecision,
  formatDecisionHistory,
  formatDecisionImpact,
  formatDecisionList,
  formatDecisionReferences,
} from './format.js'
import {
  handleDecisionHistory,
  handleDecisionImpactGet,
  handleDecisionReferencesList,
  handleDecisionReferencesUpdate,
  handleDecisionsCreate,
  handleDecisionsGet,
  handleDecisionsList,
  handleDecisionsUpdate,
} from './handlers.js'
import {
  decisionHistorySchema,
  decisionImpactGetSchema,
  decisionReferencesListSchema,
  decisionReferencesUpdateSchema,
  decisionsCreateSchema,
  decisionsListSchema,
  decisionsUpdateSchema,
} from './schemas.js'
import { registerProjectTools } from './tool-definitions.js'
import { MCP_TOOL_POLICY } from './tool-policy.js'

function testConfig(): Config {
  return {
    apiUrl: 'https://projects.example',
    secretKey: 'test-secret',
    organizationId: 'org_test',
  }
}

function textOf(
  result: { content: { type: string; text?: string }[] },
  index = 0
): string {
  const block = result.content[index]
  if (block && 'text' in block && typeof block.text === 'string') {
    return block.text
  }
  return ''
}

function makeDecision(overrides: Partial<Decision> = {}): Decision {
  return {
    object: 'projects.decision',
    id: 'dec_1',
    tenantId: 'org_test',
    runId: 'run_1',
    planId: 'plan_1',
    phaseId: null,
    stepId: null,
    title: 'Test Decision',
    kind: 'decision',
    createdByUserId: 'usr_1',
    createdByExecutionId: null,
    bodyMarkdown: 'Decision text',
    status: 'accepted',
    supersededById: null,
    projectId: 'prj_1',
    number: 8,
    displayId: '#0008',
    planKey: 'PLAN',
    category: null,
    alternatives: [{ option: 'Alt 1', reason: 'Too slow' }],
    consequencesMarkdown: 'Consequences text',
    decidedAt: 1700000000,
    decidedByUserId: 'usr_1',
    decidedByExecutionId: null,
    provenance: 'native',
    sourceRef: null,
    currentRevision: 1,
    createdAt: 1700000000,
    updatedAt: 1700000000,
    ...overrides,
  }
}

describe('1. formatDecision and formatDecisionList', () => {
  it('formats the project number for a Plan Decision', () => {
    const decision = makeDecision({
      displayId: '#0008',
      planId: 'plan_1',
      planKey: 'PLAN',
    })
    expect(formatDecision(decision)).toBe('#0008 [accepted] Test Decision (ID: dec_1)')
  })

  it('formats the same project number without a Plan', () => {
    const decision = makeDecision({
      displayId: '#0008',
      planId: null,
      planKey: null,
    })
    const text = formatDecision(decision)
    expect(text).toBe('#0008 [accepted] Test Decision (ID: dec_1)')
  })

  it('formats without label when displayId is null', () => {
    const decision = makeDecision({ displayId: null, number: null })
    const text = formatDecision(decision)
    expect(text).toBe('[accepted] Test Decision (ID: dec_1)')
  })

  it('formats empty list with exact string', () => {
    expect(formatDecisionList({ data: [] })).toBe('0 Decisions found.')
  })
})

describe('2. History, impact and reference formatters', () => {
  it('formats decision references with block and pinned revision and referencedBy', () => {
    const refs: DecisionReference[] = [
      {
        object: 'projects.decision-reference',
        id: 'ref_1',
        decisionId: 'dec_1',
        targetType: 'doc',
        targetId: 'arch-doc',
        targetBlockId: '',
        relation: 'governs',
        pinnedRevision: null,
        provenance: 'native',
        createdAt: 1700000000,
      },
      {
        object: 'projects.decision-reference',
        id: 'ref_2',
        decisionId: 'dec_1',
        targetType: 'code-path',
        targetId: 'repo_1:src/*.ts',
        targetBlockId: 'block1',
        relation: 'implements',
        pinnedRevision: 2,
        provenance: 'native',
        createdAt: 1700000000,
      },
    ]
    const referencedBy: DecisionReference[] = [
      {
        object: 'projects.decision-reference',
        id: 'ref_3',
        decisionId: 'dec_2',
        targetType: 'decision',
        targetId: 'dec_1',
        targetBlockId: '',
        relation: 'conflicts-with',
        pinnedRevision: null,
        provenance: 'native',
        createdAt: 1700000000,
      },
    ]

    const text = formatDecisionReferences(
      { references: refs, referencedBy },
      (id) => (id === 'dec_2' ? 'D02' : id)
    )
    expect(text).toBe(
      'governs doc arch-doc\n' +
        'implements code-path repo_1:src/*.ts#block1 (pinned r2)\n' +
        'referenced by D02 (conflicts-with)'
    )
  })

  it('formats decision history with author, note, supersedes and superseded by', () => {
    const history: DecisionHistory = {
      revisions: [
        {
          object: 'projects.decision-revision',
          id: 'rev_1',
          decisionId: 'dec_3',
          revision: 1,
          title: 'Title',
          bodyMarkdown: 'Decision text',
          alternatives: [],
          consequencesMarkdown: '',
          note: 'initial revision',
          createdByUserId: 'usr_1',
          createdByExecutionId: null,
          createdAt: 1794182400, // 2026-11-09
        },
        {
          object: 'projects.decision-revision',
          id: 'rev_2',
          decisionId: 'dec_3',
          revision: 2,
          title: 'Title',
          bodyMarkdown: 'Decision text',
          alternatives: [],
          consequencesMarkdown: '',
          note: null,
          createdByUserId: null,
          createdByExecutionId: 'ex_1',
          createdAt: 1794182400,
        },
      ],
      supersedes: [
        makeDecision({ id: 'dec_1', displayId: '#0001' }),
        makeDecision({ id: 'dec_2', displayId: '#0002' }),
      ],
      supersededBy: makeDecision({ id: 'dec_4', displayId: '#0004' }),
    }

    const text = formatDecisionHistory(history, '#0003')
    expect(text).toBe(
      'r1 2026-11-09 usr_1: initial revision\n' +
        'r2 2026-11-09 ex_1: (no note)\n' +
        'supersedes: #0001, #0002\n' +
        'superseded by: #0004'
    )
  })

  it('formats impact when nothing is linked: Nothing links to D03 yet.', () => {
    const emptyImpact: DecisionImpact = {
      decisionId: 'dec_3',
      docs: [],
      briefs: [],
      issues: [],
      goals: [],
      plans: [],
      phases: [],
      softwareEntities: [],
      codePaths: [],
      pullRequests: [],
      conflicts: [],
    }
    const text = formatDecisionImpact(emptyImpact, 'D03')
    expect(text).toBe('Nothing links to D03 yet.')
  })

  it('formats impact when items are linked', () => {
    const impact: DecisionImpact = {
      decisionId: 'dec_3',
      docs: [
        {
          type: 'doc',
          id: 'doc_1',
          label: 'Architecture Overview',
          status: null,
          relation: 'documents',
        },
      ],
      briefs: [
        {
          type: 'brief',
          id: 'brf_1',
          label: 'Brief 01',
          status: 'open',
          relation: 'implements',
        },
      ],
      issues: [],
      goals: [],
      plans: [],
      phases: [],
      softwareEntities: [],
      codePaths: [
        {
          type: 'code-path',
          id: 'repo_1:src/*.ts',
          label: 'src/*.ts',
          status: null,
          relation: 'governs',
        },
      ],
      pullRequests: [],
      conflicts: [
        {
          type: 'decision',
          id: 'dec_2',
          label: 'Database Choice',
          status: 'accepted',
          relation: 'conflicts-with',
        },
      ],
    }

    const text = formatDecisionImpact(impact, 'D03')
    expect(text).toBe(
      'Impact of D03: 1 doc pages, 1 open Briefs, 0 Issues, 0 Goals, 0 Plans, 0 phases, 0 software entities, 1 code paths, 0 pull requests, 1 conflicting Decisions.\n' +
        '- doc Architecture Overview (documents)\n' +
        '- brief Brief 01 (implements)\n' +
        '- code-path src/*.ts (governs)\n' +
        '- decision Database Choice (conflicts-with)'
    )
  })
})

describe('project number lookup', () => {
  it.each([
    { decision: 'PROJ#0010' },
    { decision: '0010', project: 'PROJ' },
  ])('retrieves a Decision by a project number with %o', async (args) => {
    const record = makeDecision({ number: 10, displayId: '#0010' })
    const byProjectNumber = vi.fn().mockResolvedValue({ data: record, error: null })
    const list = vi.fn().mockResolvedValue({ data: { references: [], referencedBy: [] }, error: null })
    const client = { delivery: { decisions: { byProjectNumber, references: { list } } } } as unknown as ProjectsOperatorClient
    const result = await handleDecisionsGet(client, testConfig(), args)
    expect(byProjectNumber).toHaveBeenCalledWith('org_test', 'PROJ', '0010')
    expect(textOf(result)).toContain('#0010 [accepted] Test Decision')
  })

  it('amends and supersedes a Decision addressed by project number', async () => {
    const original = makeDecision({ id: 'dec_10', number: 10, displayId: '#0010', projectId: 'prj_1' })
    const replacement = makeDecision({ id: 'dec_11', number: 11, displayId: '#0011', projectId: 'prj_1' })
    const updated = makeDecision({
      id: 'dec_10',
      number: 10,
      displayId: '#0010',
      status: 'superseded',
      supersededById: 'dec_11',
    })
    const byProjectNumber = vi
      .fn()
      .mockResolvedValueOnce({ data: original, error: null })
      .mockResolvedValueOnce({ data: replacement, error: null })
    const update = vi.fn().mockResolvedValue({ data: updated, error: null })
    const client = {
      delivery: { decisions: { byProjectNumber, update } },
    } as unknown as ProjectsOperatorClient

    const result = await handleDecisionsUpdate(client, testConfig(), {
      decision: 'PROJ#0010',
      status: 'superseded',
      supersededById: '0011',
      revisionNote: 'Replaced by new policy',
    })
    expect(byProjectNumber).toHaveBeenNthCalledWith(1, 'org_test', 'PROJ', '0010')
    expect(byProjectNumber).toHaveBeenNthCalledWith(2, 'org_test', 'prj_1', '0011')
    expect(update).toHaveBeenCalledWith('org_test', 'dec_10', {
      status: 'superseded',
      supersededById: 'dec_11',
      revisionNote: 'Replaced by new policy',
    })
    expect(textOf(result)).toContain('#0010 [superseded] Test Decision')
  })
})

describe('3. decision.create with references and error handling', () => {
  it('calls references.update after successful create', async () => {
    const mockDecision = makeDecision({
      id: 'dec_new',
      displayId: '#0001',
      title: 'New Decision',
      planId: 'plan_1',
    })
    const createSpy = vi
      .fn()
      .mockResolvedValue({ data: mockDecision, error: null })
    const updateRefsSpy = vi.fn().mockResolvedValue({
      data: { references: [], referencedBy: [] },
      error: null,
    })

    const client = {
      delivery: {
        decisions: {
          create: createSpy,
          references: {
            update: updateRefsSpy,
          },
        },
      },
    } as unknown as ProjectsOperatorClient

    const result = await handleDecisionsCreate(client, testConfig(), {
      run: 'run_1',
      title: 'New Decision',
      bodyMarkdown: 'We decide X',
      references: [
        {
          targetType: 'doc',
          targetId: 'doc_1',
          relation: 'governs',
        },
      ],
    })

    expect(createSpy).toHaveBeenCalledOnce()
    expect(updateRefsSpy).toHaveBeenCalledWith(
      'org_test',
      'dec_new',
      expect.objectContaining({
        add: [{ targetType: 'doc', targetId: 'doc_1', relation: 'governs' }],
      })
    )
    expect(result.isError).toBeUndefined()
    expect(textOf(result)).toBe('#0001 [accepted] New Decision (ID: dec_new)')
  })

  it('returns success line when references update fails', async () => {
    const mockDecision = makeDecision({ id: 'dec_new', displayId: '#0001' })
    const createSpy = vi
      .fn()
      .mockResolvedValue({ data: mockDecision, error: null })
    const updateRefsSpy = vi.fn().mockResolvedValue({
      data: null,
      error: {
        code: 'projects/invalid-ref',
        message: 'Target doc_1 not found',
      },
    })

    const client = {
      delivery: {
        decisions: {
          create: createSpy,
          references: {
            update: updateRefsSpy,
          },
        },
      },
    } as unknown as ProjectsOperatorClient

    const result = await handleDecisionsCreate(client, testConfig(), {
      run: 'run_1',
      title: 'New Decision',
      bodyMarkdown: 'We decide X',
      references: [
        {
          targetType: 'doc',
          targetId: 'doc_1',
          relation: 'governs',
        },
      ],
    })

    expect(result.isError).toBeUndefined()
    expect(textOf(result)).toContain(
      'Decision created, but its links failed: Target doc_1 not found'
    )
  })
})

describe('4. decision_reference.list by number without plan', () => {
  it('returns projects/decision-plan-required when decision is number and plan is omitted', async () => {
    const client = {
      delivery: {
        decisions: {
          byNumber: vi.fn(),
          references: {
            list: vi.fn(),
          },
        },
      },
    } as unknown as ProjectsOperatorClient

    const result = await handleDecisionReferencesList(client, testConfig(), {
      decision: 'D04',
    })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain(
      'A Decision number such as D04 needs the plan it belongs to.'
    )
  })
})

describe('5. Descriptions equal tools.md strings exactly', () => {
  it('registers tool descriptions exactly as defined in tools.md', () => {
    const recorded: Record<string, string> = {}
    const stub = {
      registerTool: (name: string, def: { description: string }) => {
        recorded[name] = def.description
      },
    }
    registerProjectTools(
      stub as unknown as McpServer,
      {} as ProjectsOperatorClient,
      testConfig()
    )

    expect(recorded['decision.list']).toBe(
      'List Decisions for a Run, a Plan, a Plan phase or a whole project. Provide run, plan, phase or project; filter project lists by status.'
    )
    expect(recorded['decision.create']).toBe(
      'Record one choice as a Decision for a Plan, Plan phase or Run (phase wins over plan). Give the context that made the choice necessary, the decision stated so it can be checked, the rationale, the alternatives you rejected and the consequences. A new decision gets the next project number. Only a signed-in person may agree or supersede; agents may propose. Link the Decision to what it governs with references. Requires the projects:write scope.'
    )
    expect(recorded['decision.get']).toBe(
      'Retrieve one Decision with its status, rationale, alternatives, consequences, current revision, and what it references and is referenced by.'
    )
    expect(recorded['decision.update']).toBe(
      "Update a Decision. Editing its text creates a new revision; changing the choice itself should supersede it instead: create the new Decision, then set supersededById here. Accepting or rejecting follows the project's decision approval setting. Requires the projects:write scope."
    )
    expect(recorded['decision_reference.update']).toBe(
      'Add or remove links between a Decision and what it governs: Plans, phases, Briefs, Issues, Goals, doc pages, software entities, code paths (repository and path glob), pull requests or other Decisions. A link records how they relate: governs, implements, documents, supports or conflicts-with. Requires the projects:write scope.'
    )
    expect(recorded['decision_reference.list']).toBe(
      'List links of one Decision, or find the Decisions that apply to a record or file. Pass decision to see what it governs; pass targetType and targetId (for example a doc page, an Issue, or code-path "<repository id>:<path>") to see which Decisions apply to it.'
    )
    expect(recorded['decision.history']).toBe(
      'List the revisions of a Decision with who changed it, when and why, and the supersede chain before and after it.'
    )
    expect(recorded['decision_impact.get']).toBe(
      'List what may need review because of a Decision: linked doc pages, open Briefs, Issues, software entities, code paths and Decisions that conflict with it. Nothing is changed. Use it before superseding or rejecting an accepted Decision.'
    )
  })

  it('matches parameter descriptions in schemas', () => {
    // decisionsCreateSchema
    const createShape = decisionsCreateSchema.shape
    expect(createShape.bodyMarkdown.description).toBe(
      'One short paragraph of one to three sentences: the situation, what was chosen (stated so it can be checked), and why.'
    )
    expect(createShape.alternatives.description).toBe(
      'Options you rejected, each with the reason.'
    )
    expect(createShape.consequencesMarkdown.description).toBe(
      'What follows from this choice, including costs and limits.'
    )
    expect(createShape.references.description).toBe(
      'Records and code this Decision governs or relates to; see projects_write resource decision_reference action update.'
    )

    // decisionsUpdateSchema
    const updateShape = decisionsUpdateSchema.shape
    expect(updateShape.bodyMarkdown.description).toBe(
      'One short paragraph of one to three sentences: the situation, what was chosen (stated so it can be checked), and why.'
    )
    expect(updateShape.alternatives.description).toBe(
      'Options you rejected, each with the reason.'
    )
    expect(updateShape.consequencesMarkdown.description).toBe(
      'What follows from this choice, including costs and limits.'
    )
    expect(updateShape.revisionNote.description).toBe(
      'What this edit changed, shown in the Decision history.'
    )

    // decisionsListSchema
    const listShape = decisionsListSchema.shape
    expect(listShape.project.description).toBe(
      'Project id or key; lists every Decision in the project.'
    )
    expect(listShape.status.description).toBe(
      'Only Decisions with these statuses; project lists default to all.'
    )

    // decisionReferencesUpdateSchema
    const refUpdateShape = decisionReferencesUpdateSchema.shape
    expect(refUpdateShape.decision.description).toBe(
      'Decision id, or a plan-scoped number such as D04 together with plan.'
    )
    expect(refUpdateShape.plan.description).toBe(
      'Plan id or key, required when decision is a number such as D04.'
    )
    expect(refUpdateShape.add.description).toBe(
      'Links to add. targetType is plan, plan-document, phase, brief, issue, goal, doc, software-entity, code-path, pull-request or decision. For code-path, targetId is "<repository id>:<path glob>".'
    )
    expect(refUpdateShape.remove.description).toBe('Links to remove.')

    // decisionReferencesListSchema
    const refListShape = decisionReferencesListSchema.shape
    expect(refListShape.decision.description).toBe(
      'Decision id, or a plan-scoped number such as D04 together with plan.'
    )
    expect(refListShape.plan.description).toBe(
      'Plan id or key, required when decision is a number such as D04.'
    )
    expect(refListShape.relation.description).toBe(
      'Only links with this relation.'
    )

    // decisionHistorySchema
    const histShape = decisionHistorySchema.shape
    expect(histShape.decision.description).toBe(
      'Decision id, or a plan-scoped number such as D04 together with plan.'
    )
    expect(histShape.plan.description).toBe(
      'Plan id or key, required when decision is a number such as D04.'
    )

    // decisionImpactGetSchema
    const impactShape = decisionImpactGetSchema.shape
    expect(impactShape.decision.description).toBe(
      'Decision id, or a plan-scoped number such as D04 together with plan.'
    )
    expect(impactShape.plan.description).toBe(
      'Plan id or key, required when decision is a number such as D04.'
    )
  })
})

describe('7. Additional handler tests for decision tools', () => {
  it('handleDecisionsList with project calls listForProject with statuses', async () => {
    const listForProjectSpy = vi.fn().mockResolvedValue({
      data: {
        data: [makeDecision({ id: 'dec_1', displayId: '#0001' })],
        total_count: 1,
        has_more: false,
      },
      error: null,
    })
    const client = {
      projects: {
        list: vi.fn().mockResolvedValue({
          data: { data: [{ id: 'prj_1', key: 'PROJ' }] },
          error: null,
        }),
      },
      delivery: {
        decisions: {
          listForProject: listForProjectSpy,
        },
      },
    } as unknown as ProjectsOperatorClient

    const result = await handleDecisionsList(client, testConfig(), {
      project: 'PROJ',
      status: ['proposed'],
    })
    expect(listForProjectSpy).toHaveBeenCalledWith('org_test', 'prj_1', {
      status: ['proposed'],
    })
    expect(textOf(result)).toContain('#0001 [accepted] Test Decision')
  })

  it('handleDecisionsGet fetches references and appends formatted references', async () => {
    const mockDecision = makeDecision({
      id: 'dec_1',
      displayId: '#0001',
      planId: 'plan_1',
    })
    const retrieveSpy = vi
      .fn()
      .mockResolvedValue({ data: mockDecision, error: null })
    const listRefsSpy = vi.fn().mockResolvedValue({
      data: {
        references: [
          {
            object: 'projects.decision-reference',
            id: 'ref_1',
            decisionId: 'dec_1',
            targetType: 'doc',
            targetId: 'doc_1',
            targetBlockId: '',
            relation: 'governs',
            pinnedRevision: null,
            provenance: 'native',
            createdAt: 1700000000,
          },
        ],
        referencedBy: [],
      },
      error: null,
    })

    const client = {
      delivery: {
        decisions: {
          retrieve: retrieveSpy,
          references: {
            list: listRefsSpy,
          },
        },
      },
    } as unknown as ProjectsOperatorClient

    const result = await handleDecisionsGet(client, testConfig(), {
      decision: 'dec_1',
    })
    expect(textOf(result)).toBe(
      '#0001 [accepted] Test Decision (ID: dec_1)\ngoverns doc doc_1'
    )
  })

  it('handleDecisionReferencesUpdate calls references.update', async () => {
    const mockDecision = makeDecision({ id: 'dec_1', displayId: '#0001' })
    const updateSpy = vi.fn().mockResolvedValue({
      data: {
        references: [
          {
            object: 'projects.decision-reference',
            id: 'ref_1',
            decisionId: 'dec_1',
            targetType: 'issue',
            targetId: 'iss_1',
            targetBlockId: '',
            relation: 'governs',
            pinnedRevision: null,
            provenance: 'native',
            createdAt: 1700000000,
          },
        ],
        referencedBy: [],
      },
      error: null,
    })

    const client = {
      delivery: {
        decisions: {
          retrieve: vi
            .fn()
            .mockResolvedValue({ data: mockDecision, error: null }),
          references: {
            update: updateSpy,
          },
        },
      },
    } as unknown as ProjectsOperatorClient

    const result = await handleDecisionReferencesUpdate(client, testConfig(), {
      decision: 'dec_1',
      add: [{ targetType: 'issue', targetId: 'iss_1', relation: 'governs' }],
    })
    expect(updateSpy).toHaveBeenCalledWith(
      'org_test',
      'dec_1',
      expect.objectContaining({
        add: [{ targetType: 'issue', targetId: 'iss_1', relation: 'governs' }],
      })
    )
    expect(textOf(result)).toBe('governs issue iss_1')
  })

  it('handleDecisionReferencesList by target returns applied decisions formatted list', async () => {
    const mockDecision = makeDecision({ id: 'dec_1', displayId: '#0001' })
    const forTargetSpy = vi.fn().mockResolvedValue({
      data: [
        {
          reference: {
            object: 'projects.decision-reference',
            id: 'ref_1',
            decisionId: 'dec_1',
            targetType: 'doc',
            targetId: 'doc_1',
            targetBlockId: '',
            relation: 'governs',
            pinnedRevision: null,
            provenance: 'native',
            createdAt: 1700000000,
          },
          decision: mockDecision,
        },
      ],
      error: null,
    })

    const client = {
      delivery: {
        decisions: {
          references: {
            forTarget: forTargetSpy,
          },
        },
      },
    } as unknown as ProjectsOperatorClient

    const result = await handleDecisionReferencesList(client, testConfig(), {
      targetType: 'doc',
      targetId: 'doc_1',
    })
    expect(forTargetSpy).toHaveBeenCalledWith('org_test', {
      targetType: 'doc',
      targetId: 'doc_1',
      relation: undefined,
    })
    expect(textOf(result)).toContain(
      '#0001 [accepted] Test Decision (ID: dec_1)'
    )
  })

  it('handleDecisionHistory returns formatted revisions', async () => {
    const mockDecision = makeDecision({ id: 'dec_1', displayId: '#0001' })
    const historySpy = vi.fn().mockResolvedValue({
      data: {
        revisions: [
          {
            object: 'projects.decision-revision',
            id: 'rev_1',
            decisionId: 'dec_1',
            revision: 1,
            title: 'Test',
            bodyMarkdown: 'Markdown',
            alternatives: [],
            consequencesMarkdown: '',
            note: 'Initial',
            createdByUserId: 'usr_1',
            createdByExecutionId: null,
            createdAt: 1794182400,
          },
        ],
        supersedes: [],
        supersededBy: null,
      },
      error: null,
    })

    const client = {
      delivery: {
        decisions: {
          retrieve: vi
            .fn()
            .mockResolvedValue({ data: mockDecision, error: null }),
          history: historySpy,
        },
      },
    } as unknown as ProjectsOperatorClient

    const result = await handleDecisionHistory(client, testConfig(), {
      decision: 'dec_1',
    })
    expect(textOf(result)).toBe('r1 2026-11-09 usr_1: Initial')
  })

  it('handleDecisionImpactGet returns formatted impact', async () => {
    const mockDecision = makeDecision({ id: 'dec_1', displayId: '#0001' })
    const impactSpy = vi.fn().mockResolvedValue({
      data: {
        decisionId: 'dec_1',
        docs: [],
        briefs: [],
        issues: [],
        goals: [],
        plans: [],
        phases: [],
        softwareEntities: [],
        codePaths: [],
        pullRequests: [],
        conflicts: [],
      },
      error: null,
    })

    const client = {
      delivery: {
        decisions: {
          retrieve: vi
            .fn()
            .mockResolvedValue({ data: mockDecision, error: null }),
          impact: impactSpy,
        },
      },
    } as unknown as ProjectsOperatorClient

    const result = await handleDecisionImpactGet(client, testConfig(), {
      decision: 'dec_1',
    })
    expect(textOf(result)).toBe('Nothing links to #0001 yet.')
  })

  it('handleDecisionsUpdate propagates Git read-only refusal naming the file', async () => {
    const updateSpy = vi.fn().mockResolvedValue({
      data: null,
      error: {
        code: 'projects/knowledge-git-owned',
        message:
          'This decision is owned by Git file .agents/adr/0003-ledger-immutability.md. Edit .agents/adr/0003-ledger-immutability.md in the repository instead.',
      },
    })
    const client = {
      delivery: {
        decisions: {
          update: updateSpy,
        },
      },
    } as unknown as ProjectsOperatorClient

    const result = await handleDecisionsUpdate(client, testConfig(), {
      decision: 'dec_git_1',
      title: 'Attempted MCP edit',
    })
    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain('.agents/adr/0003-ledger-immutability.md')
  })
})

describe('6. Policy as specified', () => {
  it('has correct policy configuration for all decision tools', () => {
    expect(MCP_TOOL_POLICY['decision_reference.update']).toMatchObject({
      access: 'write',
      capability: 'decision.manage',
    })
    expect(MCP_TOOL_POLICY['decision_reference.list']).toMatchObject({
      access: 'read',
      capability: 'run.read',
    })
    expect(MCP_TOOL_POLICY['decision.history']).toMatchObject({
      access: 'read',
      capability: 'run.read',
    })
    expect(MCP_TOOL_POLICY['decision_impact.get']).toMatchObject({
      access: 'read',
      capability: 'run.read',
    })
  })
})
