import { describe, expect, it, vi } from 'vitest'
import type { Decision } from '@876/projects/contracts'
import type { ProjectsOperatorClient } from '@876/projects/operator'

import type { Config } from './config.js'
import { formatDecision } from './format.js'
import {
  handleDecisionReferencesList,
  handleDecisionsCreate,
  handleDecisionsGet,
  handleDecisionsUpdate,
} from './handlers.js'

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
  it('formats the same project number without a Plan', () => {
    const decision = makeDecision({
      displayId: '#0008',
      planId: null,
      planKey: null,
    })
    const text = formatDecision(decision)
    expect(text).toBe('#0008 [accepted] Test Decision (ID: dec_1)')
  })
})

describe('project number lookup', () => {
  it.each([{ decision: 'PROJ#0010' }, { decision: '0010', project: 'PROJ' }])(
    'retrieves a Decision by a project number with %o',
    async (args) => {
      const record = makeDecision({ number: 10, displayId: '#0010' })
      const byProjectNumber = vi
        .fn()
        .mockResolvedValue({ data: record, error: null })
      const list = vi
        .fn()
        .mockResolvedValue({
          data: { references: [], referencedBy: [] },
          error: null,
        })
      const client = {
        delivery: { decisions: { byProjectNumber, references: { list } } },
      } as unknown as ProjectsOperatorClient
      const result = await handleDecisionsGet(client, testConfig(), args)
      expect(byProjectNumber).toHaveBeenCalledWith('org_test', 'PROJ', '0010')
      expect(textOf(result)).toContain('#0010 [accepted] Test Decision')
    }
  )

  it('amends and supersedes a Decision addressed by project number', async () => {
    const original = makeDecision({
      id: 'dec_10',
      number: 10,
      displayId: '#0010',
      projectId: 'prj_1',
    })
    const replacement = makeDecision({
      id: 'dec_11',
      number: 11,
      displayId: '#0011',
      projectId: 'prj_1',
    })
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
    expect(byProjectNumber).toHaveBeenNthCalledWith(
      1,
      'org_test',
      'PROJ',
      '0010'
    )
    expect(byProjectNumber).toHaveBeenNthCalledWith(
      2,
      'org_test',
      'prj_1',
      '0011'
    )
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

describe('7. Additional handler tests for decision tools', () => {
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
