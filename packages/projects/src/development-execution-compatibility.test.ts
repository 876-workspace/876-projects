import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import {
  activeDeliveryWorkSchema,
  executionReportSchema,
  compactRunContextSchema,
  compactRunContextOutputSchema,
  issuePlanSchema,
  runContextSchema,
  runSchema,
  runStepSchema,
  trackingPolicySnapshotSchema,
} from './contracts'

describe('development execution compatibility', () => {
  it('advertises normalized compact context as an MCP output JSON Schema', () => {
    const schema = z.toJSONSchema(compactRunContextOutputSchema, {
      io: 'output',
    })
    expect(schema.required).toContain('steps')
    expect(schema.required).not.toContain('milestones')
    expect(schema.required).toContain('lifecycle')
    expect(schema.required).toContain('trackingHealth')
    expect(schema.properties).toHaveProperty('milestone')
    expect(schema.properties).not.toHaveProperty('projectMilestone')
    expect(schema.properties).not.toHaveProperty('milestones')
  })
  it('requires steps and rejects the legacy milestones alias without stripping it', () => {
    const minimalStep = {
      id: 'impstp_1',
      key: 'contracts',
      title: 'Contracts',
      status: 'running',
      objectiveMarkdown: 'Update the compact context contract.',
      position: 0,
    }
    const input = {
      object: 'projects.compact-run-context',
      issue: {
        id: 'iss_1',
        identifier: 'PROJ-1',
        title: 'Compact context',
        status: 'in-progress',
        assigneeUserId: null,
      },
      run: {
        id: 'imprun_1',
        number: 1,
        title: 'Run #1',
        status: 'implementing',
        strategy: 'direct',
        harnessSessionId: null,
        executionPattern: 'direct',
        baseRevision: null,
        workingBranch: null,
        planPageId: null,
        planRevisionId: null,
      },
      plan: null,
      steps: [minimalStep],
      taskCounts: {
        total: 0,
        pending: 0,
        inProgress: 0,
        blocked: 0,
        completed: 0,
        canceled: 0,
        skipped: 0,
      },
      executions: [],
      developmentLinks: [],
      verification: {
        openChecks: [],
        openCriteria: [],
        failedChecks: [],
        pendingChecks: [],
      },
      lifecycle: { canTerminate: false, hardBlockers: [] },
      trackingHealth: {
        status: 'attention-required',
        requirements: [],
        summary: {
          satisfied: 0,
          notRequired: 0,
          pending: 0,
          missing: 0,
          failed: 0,
          unavailable: 0,
        },
      },
    }

    const context = compactRunContextSchema.parse(input)
    expect(context.steps).toEqual([minimalStep])
    expect(context).not.toHaveProperty('milestones')
    expect(context.milestone).toBeNull()
    // The legacy alias is rejected, not stripped; steps is required.
    expect(
      compactRunContextSchema.safeParse({ ...input, milestones: [minimalStep] })
        .success
    ).toBe(false)
    expect(
      compactRunContextSchema.safeParse({
        ...input,
        projectMilestone: {
          id: 'ms_1',
          key: 'old-context-field',
          name: 'Old context field',
        },
      }).success
    ).toBe(false)
    expect(
      compactRunContextSchema.safeParse({ ...input, steps: undefined }).success
    ).toBe(false)
    expect(
      compactRunContextSchema.safeParse({
        ...input,
        verification: { ...input.verification, canComplete: false },
      }).success
    ).toBe(false)
    expect(
      compactRunContextSchema.safeParse({
        ...input,
        verification: { ...input.verification, blockers: [] },
      }).success
    ).toBe(false)
  })

  it('rejects removed completion fields from full Run context', () => {
    const verification = runContextSchema.shape.verification
    const current = {
      openChecks: [],
      openCriteria: [],
      failedChecks: [],
      pendingChecks: [],
    }

    expect(verification.safeParse(current).success).toBe(true)
    expect(
      verification.safeParse({ ...current, canComplete: false }).success
    ).toBe(false)
    expect(verification.safeParse({ ...current, blockers: [] }).success).toBe(
      false
    )
  })

  it('accepts minimal Delivery runs and defaults additive development fields', () => {
    const run = runSchema.parse({
      object: 'projects.run',
      id: 'imprun_1',
      tenantId: 'ten_1',
      issueId: 'iss_1',
      projectId: 'prj_1',
      number: 1,
      title: 'Legacy run',
      status: 'implementing',
      strategy: 'direct',
      baseBranch: 'main',
      workingBranch: null,
      targets: [],
      startedAt: 100,
      completedAt: null,
      createdByUserId: null,
      sourceRef: null,
      createdAt: 100,
      updatedAt: 100,
    })

    expect(run).toMatchObject({
      id: 'imprun_1',
      planPageId: null,
      planRevisionId: null,
      harnessSessionId: null,
      executionPattern: null,
      baseRevision: null,
      result: null,
      completionSummary: null,
    })
  })

  it('accepts minimal steps and reports without new result or artifact metadata', () => {
    const step = runStepSchema.parse({
      object: 'projects.run-step',
      id: 'impstp_1',
      tenantId: 'ten_1',
      runId: 'imprun_1',
      key: 'implementation',
      title: 'Implementation',
      descriptionMarkdown: '',
      status: 'planned',
      position: 0,
      createdAt: 100,
      updatedAt: 100,
    })
    const report = executionReportSchema.parse({
      object: 'projects.execution-report',
      id: 'agexrpt_1',
      tenantId: 'ten_1',
      executionId: 'agex_1',
      sequence: 1,
      kind: 'implementation',
      status: 'final',
      result: 'completed',
      title: 'Completed',
      summary: 'Done',
      bodyMarkdown: 'Done.',
      sourceRef: null,
      supersedesReportId: null,
      submittedAt: 100,
      finalizedAt: 100,
      createdAt: 100,
      updatedAt: 100,
    })

    expect(step).toMatchObject({
      kind: null,
      objectiveMarkdown: null,
      completionCriteria: null,
      sourceRef: null,
      startedAt: null,
      finishedAt: null,
    })
    expect(report).toMatchObject({ artifactType: null, artifactMetadata: null })
  })

  it('defaults development-only active fields for minimal work read models', () => {
    const work = activeDeliveryWorkSchema.parse({
      object: 'projects.active-delivery-work',
      issue: {
        id: 'iss_1',
        identifier: 'PROJ-1',
        title: 'Legacy issue',
        status: 'in-progress',
        assigneeUserId: null,
      },
      project: { id: 'prj_1', key: 'PROJ', name: 'Projects' },
      run: null,
      currentStep: null,
      orchestrator: null,
      activeExecutions: [],
      branch: null,
      latestActivity: { type: null, at: 100 },
      blocked: false,
    })

    expect(work).toMatchObject({
      taskCounts: {
        total: 0,
        pending: 0,
        inProgress: 0,
        blocked: 0,
        completed: 0,
        canceled: 0,
        skipped: 0,
      },
      harnessSession: null,
      developmentLinks: [],
      milestone: null,
      cycle: null,
      verification: { passed: 0, failed: 0, pending: 0, skipped: 0 },
    })
  })

  it('accepts bounded Milestone and Cycle context on active work', () => {
    const work = activeDeliveryWorkSchema.parse({
      object: 'projects.active-delivery-work',
      issue: {
        id: 'iss_1',
        identifier: 'PROJ-1',
        title: 'Assigned issue',
        status: 'in-progress',
        assigneeUserId: null,
      },
      project: { id: 'prj_1', key: 'PROJ', name: 'Projects' },
      milestone: {
        id: 'mil_1',
        key: 'milestone-workspace',
        name: 'Milestone Workspace',
        status: 'active',
      },
      cycle: {
        id: 'cyc_1',
        number: 42,
        name: 'October Delivery',
        startsAt: 100,
        endsAt: 200,
      },
      run: null,
      currentStep: null,
      orchestrator: null,
      activeExecutions: [],
      branch: null,
      latestActivity: { type: null, at: 100 },
      blocked: false,
    })

    expect(work.milestone).toEqual({
      id: 'mil_1',
      key: 'milestone-workspace',
      name: 'Milestone Workspace',
      status: 'active',
    })
    expect(work.cycle).toEqual({
      id: 'cyc_1',
      number: 42,
      name: 'October Delivery',
      startsAt: 100,
      endsAt: 200,
    })
  })

  it('accepts issue plan responses from the run-scoped compatibility resource', () => {
    const plan = issuePlanSchema.parse({
      object: 'projects.plan',
      id: 'wpg_1',
      tenantId: 'ten_1',
      projectId: 'prj_1',
      title: 'Plan',
      bodyMarkdown: '# Plan',
      revisionCount: 1,
      createdAt: 100,
      updatedAt: 100,
    })

    expect(plan).toMatchObject({
      issueId: null,
      runId: null,
      revisionId: null,
      status: 'active',
      sourceRef: null,
      createdByUserId: null,
      createdByExecutionId: null,
      summary: null,
    })
  })

  it('accepts tracking snapshots from servers without Docs enforcement fields', () => {
    const legacy = trackingPolicySnapshotSchema.parse({
      version: 2,
      trackingMode: 'strict',
      planPolicy: 'required',
      reportPolicy: 'all-executions',
      verificationPolicy: 'required',
      docsImpactPolicy: 'required',
      reconciliationPolicy: 'required',
      developmentLinkPolicy: 'when-known',
    })

    expect(legacy.docsEnforcementPolicy).toBeUndefined()
    expect(legacy.docsTier1Gate).toBeUndefined()

    const current = trackingPolicySnapshotSchema.parse({
      version: 2,
      trackingMode: 'strict',
      planPolicy: 'required',
      reportPolicy: 'all-executions',
      verificationPolicy: 'required',
      docsImpactPolicy: 'required',
      docsEnforcementPolicy: 'required-for-health',
      docsTier1Gate: true,
      reconciliationPolicy: 'required',
      developmentLinkPolicy: 'when-known',
    })

    expect(current.docsEnforcementPolicy).toBe('required-for-health')
    expect(current.docsTier1Gate).toBe(true)
  })
})
