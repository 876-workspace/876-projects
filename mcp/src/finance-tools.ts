import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'

import type { Config } from './config.js'
import { toolError, toolSuccess, withToolErrorBoundary } from './format.js'
import { CREATES, READS } from './record-annotations.js'

const project = z.string().trim().min(1).describe('Project ID or key.')
const budget = z.string().trim().min(1).describe('Budget ID.')
const rate = z.string().trim().min(1).describe('Rate ID.')
const user = z.string().trim().min(1).nullable().describe('User ID, or null.')
const unix = z.number().int().nonnegative().nullable()
const minor = z.number().int().nonnegative()

export const budgetSetSchema = z.strictObject({
  project,
  budget: budget.optional().describe('Budget to change. Omit to add one.'),
  scope: z
    .enum(['project', 'goal', 'user'])
    .optional()
    .describe('Required for a new budget.'),
  goal: z
    .string()
    .trim()
    .min(1)
    .nullable()
    .optional()
    .describe('Goal ID, for the goal scope.'),
  user: user.optional().describe('User ID, for the user scope.'),
  amountMinor: z
    .number()
    .int()
    .positive()
    .nullable()
    .optional()
    .describe('Money limit in minor units. Set this or hours.'),
  hours: z
    .number()
    .int()
    .positive()
    .nullable()
    .optional()
    .describe('Hour limit. Set this or amountMinor.'),
  thresholdPercent: z
    .number()
    .int()
    .min(1)
    .max(100)
    .optional()
    .describe('Percent spent that raises a warning.'),
  periodStart: unix.optional().describe('Start as Unix seconds.'),
  periodEnd: unix.optional().describe('End as Unix seconds.'),
})

export const rateSetSchema = z.strictObject({
  project,
  rate: rate.optional().describe('Rate to change. Omit to add one.'),
  scope: z
    .enum(['project', 'user', 'project-user'])
    .optional()
    .describe('Required for a new rate; it cannot change later.'),
  user: user.optional().describe('User ID, unless the scope is project.'),
  billRateMinor: minor
    .optional()
    .describe('Bill rate per hour in minor units. Required for a new rate.'),
  costRateMinor: minor
    .optional()
    .describe('Cost rate per hour in minor units. Required for a new rate.'),
  currency: z
    .string()
    .trim()
    .length(3)
    .optional()
    .describe('Three-letter ISO currency code.'),
  effectiveFrom: unix.optional().describe('Start as Unix seconds.'),
  effectiveTo: unix.optional().describe('End as Unix seconds.'),
})

const invalid = (message: string) =>
  toolError('validation/invalid-arguments', message)

export function registerFinanceTools(
  server: McpServer,
  client: ProjectsOperatorClient,
  config: Config
) {
  server.registerTool(
    'project_budget.get',
    {
      description: 'Read the budgets of a project, or one of them.',
      inputSchema: z.strictObject({ project, budget: budget.optional() }),
      annotations: READS,
    },
    withToolErrorBoundary(async (args) => {
      if (args.budget) {
        const result = await client.budgets.retrieve(
          config.organizationId,
          args.project,
          args.budget
        )
        if (result.error) return toolError(result.error)
        return toolSuccess(JSON.stringify(result.data), { budget: result.data })
      }
      const result = await client.budgets.list(
        config.organizationId,
        args.project
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(
        [
          `${result.data.data.length} budgets`,
          ...result.data.data.map((row) => JSON.stringify(row)),
        ].join('\n'),
        { budgets: result.data.data }
      )
    })
  )
  server.registerTool(
    'project_budget.set',
    {
      description: 'Add a project budget, or change one by its ID.',
      inputSchema: budgetSetSchema,
      annotations: CREATES,
    },
    withToolErrorBoundary(async (args) => {
      const { project, budget, scope, goal, user, ...limits } = args
      const input = {
        ...limits,
        ...(goal !== undefined ? { goalId: goal } : {}),
        ...(user !== undefined ? { userId: user } : {}),
      }
      if (budget && scope)
        return invalid('The scope of a budget cannot change; omit scope.')
      if (!budget && !scope) return invalid('A new budget needs a scope.')
      const result = budget
        ? await client.budgets.update(
            config.organizationId,
            project,
            budget,
            input
          )
        : await client.budgets.create(config.organizationId, project, {
            ...input,
            scope: scope!,
          })
      if (result.error) return toolError(result.error)
      return toolSuccess(`${result.data.id} saved`, { budget: result.data })
    })
  )
  server.registerTool(
    'project_rate.get',
    {
      description: 'Read the billing and cost rates of a project, or one rate.',
      inputSchema: z.strictObject({ project, rate: rate.optional() }),
      annotations: READS,
    },
    withToolErrorBoundary(async (args) => {
      if (args.rate) {
        const result = await client.rates.retrieve(
          config.organizationId,
          args.project,
          args.rate
        )
        if (result.error) return toolError(result.error)
        return toolSuccess(JSON.stringify(result.data), { rate: result.data })
      }
      const result = await client.rates.list(
        config.organizationId,
        args.project
      )
      if (result.error) return toolError(result.error)
      return toolSuccess(
        [
          `${result.data.data.length} rates`,
          ...result.data.data.map((row) => JSON.stringify(row)),
        ].join('\n'),
        { rates: result.data.data }
      )
    })
  )
  server.registerTool(
    'project_rate.set',
    {
      description: 'Add a project rate, or change one by its ID.',
      inputSchema: rateSetSchema,
      annotations: CREATES,
    },
    withToolErrorBoundary(async (args) => {
      const { project, rate, scope, user, ...values } = args
      const input = {
        ...values,
        ...(user !== undefined ? { userId: user } : {}),
      }
      if (rate) {
        if (scope)
          return invalid('The scope of a rate cannot change; omit scope.')
        const result = await client.rates.update(
          config.organizationId,
          project,
          rate,
          input
        )
        if (result.error) return toolError(result.error)
        return toolSuccess(`${result.data.id} saved`, { rate: result.data })
      }
      const { billRateMinor, costRateMinor } = values
      if (!scope || billRateMinor === undefined || costRateMinor === undefined)
        return invalid(
          'A new rate needs scope, billRateMinor and costRateMinor.'
        )
      const result = await client.rates.create(config.organizationId, project, {
        ...input,
        scope,
        billRateMinor,
        costRateMinor,
      })
      if (result.error) return toolError(result.error)
      return toolSuccess(`${result.data.id} saved`, { rate: result.data })
    })
  )
}
