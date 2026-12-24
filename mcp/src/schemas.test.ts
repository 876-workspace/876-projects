import { describe, expect, it } from 'vitest'

import {
  briefsCreateSchema,
  briefsUpdateSchema,
  issueCommentSchema,
  issueCommentsSchema,
  issueCreateSchema,
  issueEventsSchema,
  issueGetSchema,
  issuesListSchema,
  issueUpdateSchema,
  developmentPolicyUpdateSchema,
  labelCreateSchema,
  labelsListSchema,
  goalsListSchema,
  projectGetSchema,
  projectsListSchema,
  verificationCreateSchema,
  verificationUpdateSchema,
  workflowStatesListSchema,
  workItemTypesListSchema,
  workspaceGetSchema,
  issuePlansUpsertSchema,
} from './schemas.js'

describe('schemas', () => {
  describe('developmentPolicyUpdateSchema', () => {
    it('does not expose unsupported raw or full-payload capture modes', () => {
      expect(
        developmentPolicyUpdateSchema.safeParse({
          project: 'PRJ',
          transcriptCapture: 'raw-restricted',
        }).success
      ).toBe(false)
      expect(
        developmentPolicyUpdateSchema.safeParse({
          project: 'PRJ',
          traceCapture: 'full-redacted',
        }).success
      ).toBe(false)
    })

    it('bounds archive retention periods', () => {
      expect(
        developmentPolicyUpdateSchema.safeParse({
          project: 'PRJ',
          transcriptRetentionDays: 0,
        }).success
      ).toBe(false)
      expect(
        developmentPolicyUpdateSchema.safeParse({
          project: 'PRJ',
          traceRetentionDays: 3651,
        }).success
      ).toBe(false)
    })
  })

  describe('issuesListSchema', () => {
    it('rejects invalid priority values', () => {
      const invalidSingle = issuesListSchema.safeParse({ priority: 'critical' })
      expect(invalidSingle.success).toBe(false)

      const invalidArray = issuesListSchema.safeParse({
        priority: ['none', 'super-urgent'],
      })
      expect(invalidArray.success).toBe(false)
    })

    it('enforces limit bounds (1 to 100, integer)', () => {
      expect(issuesListSchema.safeParse({ limit: 1 }).success).toBe(true)
      expect(issuesListSchema.safeParse({ limit: 100 }).success).toBe(true)
      expect(issuesListSchema.safeParse({ limit: 0 }).success).toBe(false)
      expect(issuesListSchema.safeParse({ limit: 101 }).success).toBe(false)
      expect(issuesListSchema.safeParse({ limit: 25.5 }).success).toBe(false)
    })

    it('converts ISO-8601 updatedSince to Unix seconds', () => {
      const parsed = issuesListSchema.safeParse({
        updatedSince: '2026-09-07T12:00:00.000Z',
      })
      expect(parsed.success).toBe(true)
      if (parsed.success) {
        expect(parsed.data.updatedSince).toBe(1788782400)
      }
    })
  })

  describe('issueCreateSchema & issueUpdateSchema', () => {
    it('issueCreate enforces estimate bounds (0 to 100)', () => {
      expect(
        issueCreateSchema.safeParse({ title: 'Task', estimate: 0 }).success
      ).toBe(true)
      expect(
        issueCreateSchema.safeParse({ title: 'Task', estimate: 100 }).success
      ).toBe(true)
      expect(
        issueCreateSchema.safeParse({ title: 'Task', estimate: -1 }).success
      ).toBe(false)
      expect(
        issueCreateSchema.safeParse({ title: 'Task', estimate: 101 }).success
      ).toBe(false)
      expect(
        issueCreateSchema.safeParse({ title: 'Task', estimate: 5.5 }).success
      ).toBe(false)
    })

    it('issueCreate and issueUpdate accept known work kinds and reject new ones', () => {
      expect(
        issueCreateSchema.safeParse({ title: 'Task', workKind: 'cleanup' })
          .success
      ).toBe(true)
      expect(
        issueCreateSchema.safeParse({
          title: 'Task',
          workKind: 'something-new',
        }).success
      ).toBe(false)
      expect(
        issueUpdateSchema.safeParse({ issue: 'iss_1', workKind: 'security' })
          .success
      ).toBe(true)
      expect(
        issueUpdateSchema.safeParse({ issue: 'iss_1', workKind: null }).success
      ).toBe(true)
      expect(
        issueUpdateSchema.safeParse({
          issue: 'iss_1',
          workKind: 'something-new',
        }).success
      ).toBe(false)
    })
  })

  it('upserts canonical plans with Markdown, rich content, or a token', () => {
    const richdoc = { schema: '876.richdoc', version: 1, blocks: [] }
    expect(
      issuePlansUpsertSchema.safeParse({
        issue: 'iss_1',
        bodyMarkdown: 'B',
      }).success
    ).toBe(true)
    expect(
      issuePlansUpsertSchema.safeParse({
        issue: 'iss_1',
        contentFormat: 'richdoc',
        content: richdoc,
        expectedRevisionId: 'wrv_9',
      }).success
    ).toBe(true)
    expect(issuePlansUpsertSchema.safeParse({ issue: 'iss_1' }).success).toBe(
      false
    )
    expect(
      issuePlansUpsertSchema.safeParse({
        issue: 'iss_1',
        bodyMarkdown: 'B',
        content: richdoc,
      }).success
    ).toBe(false)
  })

  describe('strict validation across all input schemas', () => {
    it('rejects unrecognized properties on all tool input schemas', () => {
      const schemas = [
        { schema: workspaceGetSchema, valid: {} },
        { schema: projectsListSchema, valid: {} },
        { schema: projectGetSchema, valid: { project: 'prj_1' } },
        { schema: issueGetSchema, valid: { issue: 'iss_1' } },
        { schema: issueCommentSchema, valid: { issue: 'iss_1', body: 'text' } },
        { schema: issueCommentsSchema, valid: { issue: 'iss_1' } },
        { schema: issueEventsSchema, valid: { issue: 'iss_1' } },
        { schema: labelsListSchema, valid: {} },
        { schema: labelCreateSchema, valid: { name: 'bug' } },
        { schema: workItemTypesListSchema, valid: {} },
        { schema: workflowStatesListSchema, valid: {} },
        { schema: goalsListSchema, valid: { projectId: 'prj_1' } },
      ]

      for (const { schema, valid } of schemas) {
        expect(schema.safeParse(valid).success).toBe(true)
        expect(
          schema.safeParse({ ...valid, unexpectedField: true }).success
        ).toBe(false)
      }
    })
  })

  describe('brief objective vocabulary (PROJ-638)', () => {
    const createBase = {
      run: 'imprun_1',
      key: 'schema-brief',
      title: 'Schema brief',
      bodyMarkdown: 'Write the Prisma schema.',
    }

    it('rejects the removed goal field with no compatibility alias', () => {
      expect(
        briefsCreateSchema.safeParse({ ...createBase, goal: 'Ship it.' })
          .success
      ).toBe(false)
      expect(
        briefsUpdateSchema.safeParse({ brief: 'impbrf_1', goal: 'Ship it.' })
          .success
      ).toBe(false)
    })
  })

  describe('verificationCreateSchema and verificationUpdateSchema', () => {
    it('accepts running and could-not-run statuses plus execution evidence fields', () => {
      const created = verificationCreateSchema.safeParse({
        run: 'imprun_1',
        name: 'unit tests',
        kind: 'unit-test',
        status: 'running',
        fingerprint: 'sha256:fp_1',
        machineId: 'mch_1',
        exitCode: 0,
        startedAt: 1788400000,
        finishedAt: '2026-09-01T00:00:00Z',
        toolchain: {
          node: 'v22.14.0',
          pnpm: '10.6.0',
          tsc: null,
          platform: 'linux-x64',
        },
        outputDigest: 'sha256:out_1',
      })
      expect(created.success).toBe(true)

      const updated = verificationUpdateSchema.safeParse({
        check: 'verchk_1',
        status: 'could-not-run',
        fingerprint: null,
        machineId: null,
        exitCode: null,
        startedAt: null,
        finishedAt: null,
        toolchain: null,
        outputDigest: null,
      })
      expect(updated.success).toBe(true)

      expect(
        verificationCreateSchema.safeParse({
          run: 'imprun_1',
          name: 'late fee rule',
          kind: 'unit-test',
          subject: { type: 'statement', id: 'swstmt_1' },
        }).success
      ).toBe(true)
      expect(
        verificationCreateSchema.safeParse({
          run: 'imprun_1',
          name: 'late fee rule',
          kind: 'unit-test',
          subject: { type: 'run', id: 'imprun_1' },
        }).success
      ).toBe(false)

      expect(
        verificationCreateSchema.safeParse({
          run: 'imprun_1',
          name: 'unit tests',
          kind: 'unit-test',
          exitCode: 1.5,
        }).success
      ).toBe(false)
    })
  })
})
