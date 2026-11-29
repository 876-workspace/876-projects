import { expect, it } from 'vitest'
import { z } from 'zod'
import { issueTargetDefinition, normalizeIssueTarget } from './issue-targets.js'
import {
  issueGetSchema,
  issuePlansGetSchema,
  runTasksListSchema,
  issueUpdateSchema,
} from './schemas.js'

it.each([
  ['issue.get', issueGetSchema],
  ['issue_plan.get', issuePlansGetSchema],
  ['run_task.list', runTasksListSchema],
])('accepts canonical ref and compatibility aliases for %s', (name, schema) => {
  const definition = issueTargetDefinition(name, {
    inputSchema: schema,
  }).definition
  if (
    !definition ||
    typeof definition !== 'object' ||
    !('inputSchema' in definition) ||
    !(definition.inputSchema instanceof z.ZodObject)
  )
    throw new Error('Expected input schema')
  for (const key of ['ref', 'issue', 'issueId']) {
    const parsed = definition.inputSchema.parse({ [key]: 'TRI-2' })
    expect(normalizeIssueTarget(parsed, 'issue')).toMatchObject({
      issue: 'TRI-2',
    })
  }
  expect(
    definition.inputSchema.safeParse({ ref: 'TRI-2', issue: 'TRI-8' }).success
  ).toBe(false)
})

it('preserves original cross-field validation and optional Run targeting', () => {
  const definition = issueTargetDefinition('run_task.list', {
    inputSchema: runTasksListSchema,
  }).definition
  const update = issueTargetDefinition('issue.update', {
    inputSchema: issueUpdateSchema,
  }).definition
  if (
    !definition ||
    typeof definition !== 'object' ||
    !('inputSchema' in definition) ||
    !(definition.inputSchema instanceof z.ZodObject) ||
    !update ||
    typeof update !== 'object' ||
    !('inputSchema' in update) ||
    !(update.inputSchema instanceof z.ZodObject)
  )
    throw new Error('Expected input schemas')
  expect(definition.inputSchema.safeParse({ run: 'imprun_1' }).success).toBe(
    true
  )
  expect(
    definition.inputSchema.safeParse({ ref: 'TRI-2', run: 'imprun_1' }).success
  ).toBe(false)
  expect(definition.inputSchema.safeParse({}).success).toBe(false)
  expect(
    update.inputSchema.safeParse({ ref: 'TRI-2', priority: 'invalid' }).success
  ).toBe(false)
})
