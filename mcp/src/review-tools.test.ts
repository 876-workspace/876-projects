import { Client } from '@modelcontextprotocol/client'
import { InMemoryTransport } from '@modelcontextprotocol/server'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'

import { config, createClient } from './handlers.test-fixtures.js'
import { handleBriefContext } from './handlers.js'
import { setCurrentSession } from './agent-session-tools.js'
import { buildProjectsMcpServer } from './server.js'
import {
  MINIMAL_WORKER_TOOLS,
  ORCHESTRATOR_EXTRAS,
  WORKER_TOOLS,
} from './tool-profile.js'

const mockExecution = {
  id: 'exe_1',
  status: 'running' as const,
}

const REVIEW_TOOLS = [
  'execution_review_submit',
  'review_findings_list',
  'finding_update',
  'correction_create',
] as const

async function connectTestMcp(
  cfg = config,
  clientOverride = createClient().client
) {
  const server = buildProjectsMcpServer(cfg, clientOverride)
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair()
  await server.connect(serverTransport)
  const mcpClient = new Client({ name: 'test-client', version: '1.0.0' })
  await mcpClient.connect(clientTransport)
  return {
    mcpClient,
    close: async () => {
      await mcpClient.close()
      await server.close()
    },
  }
}

describe('review MCP tools (17d)', () => {
  it('Test 5: execution_review_submit returns { reviewId, findingIds, verdict } and records reviewerExecutionId from caller session', async () => {
    const { client: operatorClient } = createClient()
    const submitSpy = vi.fn().mockResolvedValue({
      data: {
        review: {
          id: 'rev_123',
          tenantId: 'ten_1',
          executionId: 'exe_target',
          sourceReportId: null,
          reviewerUserId: null,
          reviewerExecutionId: 'exe_orchestrator_1',
          verdict: 'changes_requested',
          summaryMarkdown: 'Needs validation fix.',
          reviewedRevision: 'abc1234',
          reviewedCriteria: ['ac_1'],
          verificationIds: ['chk_1'],
          briefContentHash: 'deadbeef',
          provenance: 'manual',
          sourceRef: 'review-1',
          createdAt: 1700000000,
        },
        findings: [
          {
            id: 'fnd_1',
            tenantId: 'ten_1',
            reviewId: 'rev_123',
            executionId: 'exe_target',
            briefId: 'brf_1',
            position: 0,
            title: 'Missing validation',
            descriptionMarkdown: 'Add schema parse.',
            category: 'incorrect-implementation',
            severity: 'major',
            status: 'open',
            cause: 'brief_ambiguity',
            attribution: 'confirmed',
            evidence: [{ kind: 'file', path: 'src/index.ts', startLine: 10 }],
            criterionId: null,
            provenance: 'manual',
            escaped: false,
            linkedIssueId: null,
            dismissReason: null,
            createdAt: 1700000000,
            updatedAt: 1700000000,
            remediations: [],
          },
        ],
      },
      error: null,
    })
    operatorClient.reviews.submit = submitSpy
    operatorClient.delivery.executions.retrieve = vi.fn().mockResolvedValue({
      data: { ...mockExecution, id: 'exe_orchestrator_1', status: 'running' },
      error: null,
    })

    const orchestratorConfig = {
      ...config,
      profile: 'orchestrator' as const,
      principal: {
        role: 'orchestrator' as const,
        grant: {
          executionId: 'exe_orchestrator_1',
          projectId: 'proj_1',
          runId: 'run_1',
        },
        capabilities: null,
        expiresAt: Math.floor(Date.now() / 1000) + 3600,
      },
    }

    const { mcpClient, close } = await connectTestMcp(
      orchestratorConfig,
      operatorClient
    )
    try {
      const res = await mcpClient.callTool({
        name: 'execution_review_submit',
        arguments: {
          execution: 'exe_target',
          verdict: 'changes_requested',
          summary: 'Needs validation fix.',
          reviewedRevision: 'abc1234',
          criteria: ['ac_1'],
          verificationIds: ['chk_1'],
          sourceRef: 'review-1',
          findings: [
            {
              title: 'Missing validation',
              description: 'Add schema parse.',
              category: 'incorrect-implementation',
              severity: 'major',
              cause: 'brief_ambiguity',
              attribution: 'confirmed',
              evidence: [{ kind: 'file', path: 'src/index.ts', startLine: 10 }],
            },
          ],
        },
      })

      expect(res.structuredContent).toEqual({
        reviewId: 'rev_123',
        findingIds: ['fnd_1'],
        verdict: 'changes_requested',
      })
      expect(res.isError).toBeFalsy()
      expect(submitSpy).toHaveBeenCalledWith(
        config.organizationId,
        expect.objectContaining({
          execution: 'exe_target',
          verdict: 'changes_requested',
        }),
        { actorExecutionId: 'exe_orchestrator_1' }
      )
    } finally {
      setCurrentSession(undefined)
      await close()
    }
  })

  it('Test 6: review_findings_list returns compact rows with label F01 and omits description', async () => {
    const { client: operatorClient } = createClient()
    const listSpy = vi.fn().mockResolvedValue({
      data: [
        {
          id: 'fnd_1',
          tenantId: 'ten_1',
          reviewId: 'rev_1',
          executionId: 'exe_1',
          briefId: 'brf_1',
          position: 0,
          title: 'First finding',
          descriptionMarkdown:
            'Full markdown description that must be omitted.',
          category: 'missing-test',
          severity: 'major',
          status: 'open',
          cause: 'implementation',
          attribution: 'confirmed',
          evidence: [],
          criterionId: null,
          provenance: 'manual',
          escaped: false,
          linkedIssueId: null,
          dismissReason: null,
          createdAt: 1700000000,
          updatedAt: 1700000000,
          remediations: [],
        },
        {
          id: 'fnd_2',
          tenantId: 'ten_1',
          reviewId: 'rev_1',
          executionId: 'exe_1',
          briefId: 'brf_1',
          position: 1,
          title: 'Second finding',
          descriptionMarkdown: 'Second long description.',
          category: 'maintainability',
          severity: 'suggestion',
          status: 'addressed',
          cause: 'unknown',
          attribution: 'probable',
          evidence: [],
          criterionId: null,
          provenance: 'manual',
          escaped: false,
          linkedIssueId: null,
          dismissReason: null,
          createdAt: 1700000000,
          updatedAt: 1700000000,
          remediations: [],
        },
      ],
      error: null,
    })
    operatorClient.reviews.findings.list = listSpy

    const { mcpClient, close } = await connectTestMcp(config, operatorClient)
    try {
      const res = await mcpClient.callTool({
        name: 'review_findings_list',
        arguments: { execution: 'exe_1', status: 'open' },
      })

      expect(res.structuredContent).toMatchObject({
        findings: expect.any(Array),
      })
      expect(res.isError).toBeFalsy()
      expect(listSpy).toHaveBeenCalledWith(config.organizationId, {
        execution: 'exe_1',
        status: 'open',
      })
      const structured = res.structuredContent as {
        findings: Array<Record<string, unknown>>
      }
      expect(structured.findings).toEqual([
        {
          id: 'fnd_1',
          reviewId: 'rev_1',
          executionId: 'exe_1',
          briefId: 'brf_1',
          position: 0,
          label: 'F01',
          title: 'First finding',
          severity: 'major',
          category: 'missing-test',
          cause: 'implementation',
          status: 'open',
        },
        {
          id: 'fnd_2',
          reviewId: 'rev_1',
          executionId: 'exe_1',
          briefId: 'brf_1',
          position: 1,
          label: 'F02',
          title: 'Second finding',
          severity: 'suggestion',
          category: 'maintainability',
          cause: 'unknown',
          status: 'addressed',
        },
      ])
      for (const row of structured.findings) {
        expect(row).not.toHaveProperty('description')
        expect(row).not.toHaveProperty('descriptionMarkdown')
      }
    } finally {
      await close()
    }
  })

  it('Test 7: finding_update transitions a finding and passes through service validation errors', async () => {
    const { client: operatorClient } = createClient()
    const updateSpy = vi
      .fn()
      .mockResolvedValueOnce({
        data: {
          id: 'fnd_1',
          tenantId: 'ten_1',
          reviewId: 'rev_1',
          executionId: 'exe_1',
          briefId: 'brf_1',
          position: 0,
          title: 'First finding',
          descriptionMarkdown: 'Desc',
          category: 'incorrect-implementation',
          severity: 'major',
          status: 'verified',
          cause: 'unknown',
          attribution: 'confirmed',
          evidence: [],
          criterionId: null,
          provenance: 'manual',
          escaped: false,
          linkedIssueId: null,
          dismissReason: null,
          createdAt: 1700000000,
          updatedAt: 1700000010,
          remediations: [
            {
              id: 'rem_1',
              tenantId: 'ten_1',
              findingId: 'fnd_1',
              correctionTaskId: 'tsk_corr_1',
              executionId: 'exe_fix',
              verificationId: 'chk_1',
              outcome: 'verified',
              noteMarkdown: 'Verified by unit test.',
              createdAt: 1700000010,
            },
          ],
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: null,
        error: {
          type: 'invalid_request_error',
          code: 'projects/finding-invalid-transition',
          message: 'Cannot transition finding from open to verified.',
        },
      })
      .mockResolvedValueOnce({
        data: null,
        error: {
          type: 'invalid_request_error',
          code: 'projects/finding-verification-required',
          message:
            'Verifying a finding requires a verificationId or a non-empty note.',
        },
      })
    operatorClient.reviews.findings.update = updateSpy

    const { mcpClient, close } = await connectTestMcp(config, operatorClient)
    try {
      const ok = await mcpClient.callTool({
        name: 'finding_update',
        arguments: {
          finding: 'fnd_1',
          status: 'verified',
          verificationId: 'chk_1',
          note: 'Verified by unit test.',
        },
      })
      expect(ok.isError).toBeFalsy()
      expect(
        (ok.structuredContent as { finding: { status: string } }).finding.status
      ).toBe('verified')

      const invalidTransition = await mcpClient.callTool({
        name: 'finding_update',
        arguments: {
          finding: 'fnd_1',
          status: 'verified',
          note: 'Direct jump',
        },
      })
      expect(invalidTransition.isError).toBe(true)
      expect(invalidTransition.structuredContent).toMatchObject({
        error: {
          code: 'projects/finding-invalid-transition',
        },
      })

      const missingVerification = await mcpClient.callTool({
        name: 'finding_update',
        arguments: {
          finding: 'fnd_1',
          status: 'verified',
        },
      })
      expect(missingVerification.isError).toBe(true)
      expect(missingVerification.structuredContent).toMatchObject({
        error: {
          code: 'projects/finding-verification-required',
        },
      })
    } finally {
      await close()
    }
  })

  it('correction_create creates a Correction task from open findings and returns taskId', async () => {
    setCurrentSession(undefined)
    const { client: operatorClient } = createClient()
    const createSpy = vi.fn().mockResolvedValue({
      data: {
        task: {
          object: 'projects.run-task',
          id: 'tsk_corr_99',
          tenantId: 'ten_1',
          issueId: 'iss_1',
          planId: null,
          sourceRef: 'src_1',
          origin: 'projects',
          taskClass: 'correction',
          title: 'Fix missing validation',
          description: 'Add validation and run vitest.',
          position: 0,
          assignedExecutionId: null,
          createdByUserId: null,
          createdByExecutionId: null,
          createdAt: 1700000000,
          updatedAt: 1700000000,
        },
        remediations: [
          {
            id: 'rem_1',
            tenantId: 'ten_1',
            findingId: 'fnd_1',
            correctionTaskId: 'tsk_corr_99',
            executionId: null,
            verificationId: null,
            outcome: 'attempted',
            noteMarkdown: null,
            createdAt: 1700000000,
          },
        ],
      },
      error: null,
    })
    operatorClient.reviews.corrections.create = createSpy

    const { mcpClient, close } = await connectTestMcp(
      { ...config, principal: undefined },
      operatorClient
    )
    try {
      const res = await mcpClient.callTool({
        name: 'correction_create',
        arguments: {
          findings: ['fnd_1'],
          title: 'Fix missing validation',
          description: 'Add validation and run vitest.',
        },
      })
      expect(res.isError).toBeFalsy()
      expect(createSpy).toHaveBeenCalledWith(
        config.organizationId,
        {
          findingIds: ['fnd_1'],
          title: 'Fix missing validation',
          description: 'Add validation and run vitest.',
        },
        {}
      )
      expect(res.structuredContent).toMatchObject({
        taskId: 'tsk_corr_99',
      })
    } finally {
      await close()
    }
  })

  it('Test 8: all four review MCP tools are withheld from the worker profile and rejected when called with a worker credential', async () => {
    for (const toolName of REVIEW_TOOLS) {
      expect(WORKER_TOOLS.has(toolName)).toBe(false)
      expect(MINIMAL_WORKER_TOOLS.has(toolName)).toBe(false)
      expect(ORCHESTRATOR_EXTRAS.has(toolName)).toBe(true)
    }

    const { mcpClient: workerProfileClient, close: closeWorkerProfile } =
      await connectTestMcp({ ...config, profile: 'worker' })
    try {
      const listed = await workerProfileClient.listTools()
      const listedNames = new Set(listed.tools.map((t) => t.name))
      for (const toolName of REVIEW_TOOLS) {
        expect(listedNames.has(toolName)).toBe(false)
      }
    } finally {
      await closeWorkerProfile()
    }

    const workerConfig = {
      ...config,
      profile: 'full' as const,
      principal: {
        role: 'worker' as const,
        grant: {
          executionId: 'exe_worker_1',
          projectId: 'proj_1',
          runId: 'run_1',
          issueIds: ['iss_1'],
        },
        capabilities: null,
        expiresAt: Math.floor(Date.now() / 1000) + 3600,
      },
    }

    const { mcpClient, close } = await connectTestMcp(workerConfig)
    try {
      const calls = [
        mcpClient.callTool({
          name: 'execution_review_submit',
          arguments: { execution: 'exe_other', verdict: 'accepted' },
        }),
        mcpClient.callTool({
          name: 'review_findings_list',
          arguments: { execution: 'exe_other' },
        }),
        mcpClient.callTool({
          name: 'finding_update',
          arguments: {
            finding: 'fnd_1',
            status: 'addressed',
            executionId: 'exe_worker_1',
          },
        }),
        mcpClient.callTool({
          name: 'correction_create',
          arguments: {
            findings: ['fnd_1'],
            title: 'Fix it',
            description: 'Run test',
          },
        }),
      ]
      const results = await Promise.all(calls)
      for (const result of results) {
        expect(result.isError).toBe(true)
        expect(result.structuredContent).toMatchObject({
          error: {
            code: 'auth/forbidden-capability',
          },
        })
      }
    } finally {
      await close()
    }
  })

  it('Test 11: exact-string assertions on tool descriptions and parameter descriptions', async () => {
    const { mcpClient, close } = await connectTestMcp()
    try {
      const { tools } = await mcpClient.listTools()
      const byName = new Map(tools.map((tool) => [tool.name, tool]))

      const submitTool = byName.get('execution_review_submit')!
      const listTool = byName.get('review_findings_list')!
      const updateTool = byName.get('finding_update')!
      const correctionTool = byName.get('correction_create')!

      expect(submitTool.description).toBe(
        "Record your review of a worker's Execution: one verdict and every finding in a single call. Set execution to the reviewed session id. Use it after you read the report, the diff and the checks. Retrying the same sourceRef returns the existing review. Recording a review never launches a worker. Requires projects:write."
      )
      expect(listTool.description).toBe(
        'List review findings with execution, brief, run, status, severity, category and model filters. Returns titles, severities, causes and statuses without descriptions.'
      )
      expect(updateTool.description).toBe(
        'Update one finding: mark it addressed with the Execution or Verification that corrected it, verified once you confirmed the fix, or dismissed with a reason. Verified needs a Verification record or your own note on what you ran. Requires projects:write.'
      )
      expect(correctionTool.description).toBe(
        "Create a Correction for one or more open findings of an Execution: the work a corrective attempt must do. Describe it using the sections in the Correction standard. Creating a Correction never launches a worker. To have a worker take it, put the Correction id in that worker's prompt next to the Brief id. Requires projects:write."
      )

      const submitProps = (
        submitTool.inputSchema as {
          properties: Record<
            string,
            {
              description?: string
              items?: {
                properties?: Record<string, { description?: string }>
              }
            }
          >
        }
      ).properties

      expect(submitProps.execution.description).toBe(
        'The Execution you are reviewing, not your own.'
      )
      expect(submitProps.verdict.description).toBe(
        'accepted: the work meets the Brief. changes_requested: corrections are needed. blocked: it cannot be accepted until something outside the work is resolved. inconclusive: the evidence is not enough to decide.'
      )
      expect(submitProps.summary.description).toBe(
        'What you checked and what you concluded, in a few sentences.'
      )
      expect(submitProps.reviewedRevision.description).toBe(
        'Git revision or diff reference you reviewed, when known.'
      )
      expect(submitProps.criteria.description).toBe(
        'Acceptance criteria you checked, as written in the Brief.'
      )
      expect(submitProps.verificationIds.description).toBe(
        'Verification records that support this review.'
      )
      expect(submitProps.sourceRef.description).toBe(
        'Your own stable id for this review, so a retry does not create a second one.'
      )
      expect(submitProps.findings.description).toBe(
        'One entry per distinct problem. Leave it empty when you found none.'
      )

      const findingProps = submitProps.findings.items!.properties!
      expect(findingProps.title.description).toBe('Short name for the problem.')
      expect(findingProps.description.description).toBe(
        'What you observed, what the Brief required instead, and the change needed. Name the file and lines when you know them.'
      )
      expect(findingProps.category.description).toBe(
        'incorrect-implementation, missing-requirement, missing-test, regression, security, contract-violation, scope-violation, missing-docs, wrong-assumption, environment, maintainability.'
      )
      expect(findingProps.severity.description).toBe(
        'critical, major, minor or suggestion. critical and major must be resolved or dismissed before an accepted verdict.'
      )
      expect(findingProps.cause.description).toBe(
        'implementation, brief_ambiguity, environment, preexisting, review_error or unknown. Say unknown when you cannot tell; do not blame the model by default.'
      )
      expect(findingProps.attribution.description).toBe(
        'confirmed, probable or unknown.'
      )
      expect(findingProps.evidence.description).toBe(
        'File and lines, a revision or diff, a failed verification, an acceptance criterion or a Decision. Only what you observed; leave a revision out when you do not know it.'
      )
      expect(findingProps.requirement.description).toBe(
        'The acceptance criterion or Brief sentence the work failed to meet.'
      )

      const correctionProps = (
        correctionTool.inputSchema as {
          properties: Record<string, { description?: string }>
        }
      ).properties

      expect(correctionProps.findings.description).toBe(
        'The findings this Correction addresses, by id.'
      )
      expect(correctionProps.title.description).toBe(
        'Short name for the corrective work.'
      )
      expect(correctionProps.description.description).toBe(
        'Follow the Correction standard: original requirement, actual implementation, defect, source evidence, expected behavior, required correction, verification.'
      )
    } finally {
      await close()
    }
  })

  it('brief_context forwards correction on join and context and surfaces registry errors when rejected', async () => {
    const { client: operatorClient } = createClient()
    const briefStub = { id: 'brf_1', key: 'brief-1', title: 'Brief 1' }
    const attemptSpy = vi.fn().mockResolvedValueOnce({
      data: {
        execution: { ...mockExecution, id: 'exe_joined', taskId: 'tsk_corr_1' },
        brief: briefStub,
        attempt: 2,
        created: true,
      },
      error: null,
    })
    const contextSpy = vi.fn().mockResolvedValueOnce({
      data: {
        object: 'projects.brief-context',
        brief: briefStub,
        attempts: [],
        correction: {
          taskId: 'tsk_corr_1',
          description: 'Fix the handler.',
          findings: [
            {
              id: 'fnd_1',
              label: 'F01',
              severity: 'major',
              category: 'incorrect-implementation',
              title: 'Handler bug',
              description: 'Fixes needed.',
              evidence: [],
            },
          ],
        },
        markdown:
          "# Brief\n\n## Correction\n\nThis is a correction of earlier work on this Brief. Fix only the findings below; the Brief's scope and rules are unchanged.",
      },
      error: null,
    })
    operatorClient.delivery.briefs.attempt = attemptSpy
    operatorClient.delivery.briefs.context = contextSpy

    const ok = await handleBriefContext(operatorClient, config, {
      brief: briefStub.id,
      correction: 'tsk_corr_1',
    })
    expect(ok.isError).toBeFalsy()
    expect(attemptSpy).toHaveBeenCalledWith(
      config.organizationId,
      briefStub.id,
      expect.objectContaining({ correction: 'tsk_corr_1' })
    )
    expect(contextSpy).toHaveBeenCalledWith(
      config.organizationId,
      briefStub.id,
      expect.objectContaining({
        executionId: 'exe_joined',
        correction: 'tsk_corr_1',
      })
    )
    expect(
      (
        ok.structuredContent as {
          briefContext: { correction?: { taskId: string } }
        }
      ).briefContext.correction?.taskId
    ).toBe('tsk_corr_1')

    operatorClient.delivery.briefs.attempt = vi.fn().mockResolvedValueOnce({
      data: null,
      error: {
        type: 'invalid_request_error',
        code: 'projects/invalid-request',
        message:
          "The correction task's Issue must match the Execution's Issue.",
      },
    })
    const rejected = await handleBriefContext(operatorClient, config, {
      brief: briefStub.id,
      correction: 'tsk_wrong',
    })
    expect(rejected.isError).toBe(true)
    expect(rejected.structuredContent).toMatchObject({
      error: { code: 'projects/invalid-request' },
    })
    setCurrentSession(undefined)
  })

  it('tool descriptions equal the guidance text exactly', async () => {
    const guidance = readFileSync(
      resolve(
        __dirname,
        '../../plans/preferences-and-planning-records/guidance/reviews.md'
      ),
      'utf8'
    )
    const { mcpClient, close } = await connectTestMcp()
    try {
      const listed = (await mcpClient.listTools()).tools
      for (const name of REVIEW_TOOLS) {
        const section = guidance.split(`## MCP tool: \`${name}\``)[1]
        const expected = /Description:\n\n```text\n([\s\S]*?)\n```/.exec(
          section ?? ''
        )?.[1]
        expect(expected).toBeTruthy()
        expect(listed.find((t) => t.name === name)?.description).toBe(expected)
      }
    } finally {
      await close()
    }
  })

  it('registers review_quality and review_unreviewed with the brief descriptions', async () => {
    const { mcpClient, close } = await connectTestMcp()
    try {
      const listed = (await mcpClient.listTools()).tools
      expect(listed.find((t) => t.name === 'review_quality')?.description).toBe(
        'Per model, effort and harness: reviewed work, first-pass acceptance, findings, rework, repair success and measured usage, with sample sizes. Unreviewed work is shown as unknown.'
      )
      expect(
        listed.find((t) => t.name === 'review_unreviewed')?.description
      ).toBe(
        'Finished Executions with a report and no review, so nothing is accepted by default.'
      )
    } finally {
      await close()
    }
  })

  it('registers review_patterns with the brief description', async () => {
    const { mcpClient, close } = await connectTestMcp()
    try {
      const listed = (await mcpClient.listTools()).tools
      expect(
        listed.find((t) => t.name === 'review_patterns')?.description
      ).toBe(
        'Recurring confirmed finding categories by model family, with supporting finding ids and counts.'
      )
    } finally {
      await close()
    }
  })

  it('review_machine_scan calls reviews.machineScan once and returns the counts', async () => {
    const { client: operatorClient } = createClient()
    const scanSpy = vi.fn().mockResolvedValue({
      data: { created: 2, skipped: 1, reviewId: 'rev_9' },
      error: null,
    })
    operatorClient.reviews.machineScan = scanSpy
    operatorClient.delivery.executions.retrieve = vi.fn().mockResolvedValue({
      data: { ...mockExecution, id: 'exe_orchestrator_1', status: 'running' },
      error: null,
    })
    const orchestratorConfig = {
      ...config,
      profile: 'orchestrator' as const,
      principal: {
        role: 'orchestrator' as const,
        grant: {
          executionId: 'exe_orchestrator_1',
          projectId: 'proj_1',
          runId: 'run_1',
        },
        capabilities: null,
        expiresAt: Math.floor(Date.now() / 1000) + 3600,
      },
    }
    const { mcpClient, close } = await connectTestMcp(
      orchestratorConfig,
      operatorClient
    )
    try {
      const listed = (await mcpClient.listTools()).tools
      expect(
        listed.find((t) => t.name === 'review_machine_scan')?.description
      ).toBe(
        "Check one Execution against recorded facts and add findings for what fails: failed verifications, and changed files outside the Brief's scope or inside its forbidden paths. No model is called. A failing check is a possible defect, not a confirmed one; confirm or dismiss it in your own review. Requires projects:write."
      )
      const res = await mcpClient.callTool({
        name: 'review_machine_scan',
        arguments: { execution: 'exe_target' },
      })
      expect(res.structuredContent).toEqual({
        created: 2,
        skipped: 1,
        reviewId: 'rev_9',
      })
      expect(scanSpy).toHaveBeenCalledTimes(1)
      expect(scanSpy).toHaveBeenCalledWith(config.organizationId, 'exe_target')
    } finally {
      await close()
    }
  })
  it('escaped_defect_record calls reviews.escaped.record once and surfaces the registry error', async () => {
    const { client: operatorClient } = createClient()
    const reason =
      'Name the Execution that introduced the defect; if you do not know it, say so in the Issue instead.'
    const recordSpy = vi
      .fn()
      .mockResolvedValueOnce({
        data: {
          review: { id: 'rev_9', verdict: 'changes_requested' },
          findings: [{ id: 'fnd_9' }],
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: null,
        error: {
          code: 'projects/invalid-request',
          message: reason,
          status: 400,
          reason,
        },
      })
    operatorClient.reviews.escaped = { record: recordSpy } as never
    operatorClient.delivery.executions.retrieve = vi.fn().mockResolvedValue({
      data: { ...mockExecution, id: 'exe_orchestrator_1', status: 'running' },
      error: null,
    })
    const orchestratorConfig = {
      ...config,
      profile: 'orchestrator' as const,
      principal: {
        role: 'orchestrator' as const,
        grant: {
          executionId: 'exe_orchestrator_1',
          projectId: 'proj_1',
          runId: 'run_1',
        },
        capabilities: null,
        expiresAt: Math.floor(Date.now() / 1000) + 3600,
      },
    }
    const { mcpClient, close } = await connectTestMcp(
      orchestratorConfig,
      operatorClient
    )
    try {
      const ok = await mcpClient.callTool({
        name: 'escaped_defect_record',
        arguments: {
          issue: 'iss_1',
          execution: 'exe_target',
          title: 'Wrong total',
          description: 'The total ignored discounts.',
        },
      })
      expect(ok.isError).toBeFalsy()
      expect(recordSpy).toHaveBeenCalledTimes(1)
      expect(recordSpy.mock.calls[0][1]).toEqual({
        issueId: 'iss_1',
        executionId: 'exe_target',
        title: 'Wrong total',
        description: 'The total ignored discounts.',
      })
      const failed = await mcpClient.callTool({
        name: 'escaped_defect_record',
        arguments: { issue: 'iss_1', title: 'Wrong total', description: 'x' },
      })
      expect(failed.isError).toBe(true)
      expect(JSON.stringify(failed.structuredContent)).toContain(
        'projects/invalid-request'
      )
    } finally {
      await close()
    }
  })
})
