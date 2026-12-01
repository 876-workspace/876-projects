import { describe, expect, it } from 'vitest'
import {
  startSchema,
  updateSchema,
  endSchema,
  listSchema,
} from './agent-session.schemas.js'
describe('agent session input leniency', () => {
  it('accepts a bounded first-prompt display title', () => {
    expect(updateSchema.parse({ title: '  First prompt  ' })).toEqual({
      title: 'First prompt',
    })
    expect(updateSchema.safeParse({ title: 'x'.repeat(201) }).success).toBe(
      false
    )
    expect(updateSchema.safeParse({ title: ' ' }).success).toBe(false)
  })
  it('accepts tasks with statuses on start', () => {
    expect(
      startSchema.parse({
        title: 'Work',
        tasks: [{ title: 'A', status: 'DONE' }],
      }).tasks
    ).toEqual([{ title: 'A', status: 'done' }])
    expect(
      startSchema.safeParse({ title: 'Work', tasks: [{ title: 'A' }] }).success
    ).toBe(false)
  })
  it('accepts aliases, a single plan step and uppercase stage', () => {
    expect(
      startSchema.parse({
        title: 'Work',
        plan: 'Step',
        stage: 'PLANNING',
        parent: { session_id: 'parent' },
        native_ref: 'codex:sess-1#agent-1',
        brief_id: 'brief-1',
        project_key: 'PRJ',
        project_id: 'project',
        issue_key: 'PRJ-1',
        goal_id: 'goal',
        identity: { reasoning_effort: 'high', harness_version: '1' },
      })
    ).toMatchObject({
      plan: ['Step'],
      stage: 'planning',
      parent: { sessionId: 'parent' },
      nativeRef: 'codex:sess-1#agent-1',
      briefId: 'brief-1',
      projectKey: 'PRJ',
      projectId: 'project',
      issueKey: 'PRJ-1',
      goalId: 'goal',
      identity: { reasoningEffort: 'high', harnessVersion: '1' },
    })
  })
  it('accepts nativeRef parent and rejects malformed nativeRef', () => {
    expect(
      startSchema.parse({
        title: 'Worker',
        parent: { native_ref: 'claude-code:abc-123' },
      })
    ).toMatchObject({
      parent: { nativeRef: 'claude-code:abc-123' },
    })
    expect(
      startSchema.safeParse({
        title: 'Worker',
        nativeRef: 'not-a-valid-ref',
      }).success
    ).toBe(false)
  })
  it('accepts case insensitive update enums and identity aliases', () => {
    expect(
      updateSchema.parse({
        stage: 'VERIFYING',
        tasks: [{ title: 'Test', status: 'IN_PROGRESS' }],
        identity: { reasoning_effort: 'low' },
      })
    ).toMatchObject({
      stage: 'verifying',
      tasks: [{ title: 'Test', status: 'in_progress' }],
      identity: { reasoningEffort: 'low' },
    })
    expect(
      updateSchema.parse({
        issue_key: 'PROJ-243',
        project_key: 'PROJ',
        goal_id: 'goal_1',
        join: true,
      })
    ).toEqual({
      issueKey: 'PROJ-243',
      projectKey: 'PROJ',
      goalId: 'goal_1',
      join: true,
    })
  })
  it('accepts end paths as a string and deduplicates arrays', () => {
    expect(
      endSchema.parse({
        outcome: 'COMPLETED',
        summary: 'Done',
        changed_paths: 'a.ts',
      }).changedPaths
    ).toEqual(['a.ts'])
    expect(
      endSchema.parse({
        outcome: 'failed',
        summary: '',
        changedPaths: ['a', 'a', 'b'],
      }).changedPaths
    ).toEqual(['a', 'b'])
  })
  it('accepts numeric list limits and aliases', () => {
    expect(
      listSchema.parse({
        limit: '12',
        state: 'ALL',
        root_id: 'root',
        project_id: 'project',
      })
    ).toEqual({ limit: 12, state: 'all', rootId: 'root', projectId: 'project' })
  })
  it.each([
    [
      startSchema,
      { title: 'Work', stage: 'bad' },
      'stage',
      ['planning', 'implementing'],
    ],
    [
      updateSchema,
      { stage: 'bad' },
      'stage',
      [
        'planning',
        'implementing',
        'verifying',
        'reviewing',
        'blocked',
        'waiting',
      ],
    ],
    [
      updateSchema,
      { tasks: [{ title: 'Work', status: 'bad' }] },
      'status',
      ['pending', 'in_progress', 'done', 'skipped'],
    ],
    [
      endSchema,
      { outcome: 'bad', summary: '' },
      'outcome',
      ['completed', 'failed', 'cancelled', 'handed_off'],
    ],
    [listSchema, { state: 'bad' }, 'state', ['live', 'ended', 'all']],
  ] as const)(
    'names invalid enum fields and accepted values',
    (schema, input, field, values) => {
      const result = schema.safeParse(input)
      expect(result.success).toBe(false)
      const message = result.error!.issues[0]!.message
      expect(message).toContain(field)
      for (const value of values) expect(message).toContain(value)
      expect(message).not.toContain('\n')
    }
  )
  it('enforces array and path bounds', () => {
    for (const changedPaths of [Array(501).fill('a'), ['a'.repeat(501)]])
      expect(
        endSchema.safeParse({ outcome: 'completed', summary: '', changedPaths })
          .success
      ).toBe(false)
    expect(
      startSchema.safeParse({ title: 'Work', plan: Array(51).fill('a') })
        .success
    ).toBe(false)
    expect(updateSchema.safeParse({ tasks: 'Work' }).success).toBe(false)
  })
})
describe('end reason input', () => {
  it('accepts a worker category and detail', () => {
    expect(
      endSchema.parse({
        outcome: 'failed',
        summary: 'x',
        endReason: 'usage-limit',
        endDetail: 'Limit',
      })
    ).toMatchObject({ endReason: 'usage-limit', endDetail: 'Limit' })
  })
  it('does not let a worker claim the server-only auto-ended reason', () => {
    expect(
      endSchema.safeParse({
        outcome: 'cancelled',
        summary: 'x',
        endReason: 'auto-ended',
      }).success
    ).toBe(false)
  })
})
