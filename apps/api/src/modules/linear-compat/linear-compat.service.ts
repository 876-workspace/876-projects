import {
  GraphQLError,
  execute,
  parse,
  specifiedRules,
  validate,
  FieldsOnCorrectTypeRule,
  KnownArgumentNamesRule,
  type ExecutionResult,
} from 'graphql'

import { createContext, type CredentialIdentity } from './linear-compat.context.js'
import {
  MAX_QUERY_COST,
  MAX_QUERY_DEPTH,
  REQUEST_TIMEOUT_MS,
  limitError,
  measureOperation,
  selectOperation,
  unsupportedFieldsRule,
} from './linear-compat.limits.js'
import { getLinearCompatSchema } from './linear-compat.schema.js'
import type { LinearCompatRequest } from './linear-compat.schemas.js'

const RULES = [
  ...specifiedRules.filter(
    (rule) => rule !== FieldsOnCorrectTypeRule && rule !== KnownArgumentNamesRule
  ),
  unsupportedFieldsRule,
]

function failure(error: GraphQLError): ExecutionResult {
  return { errors: [error] }
}

/**
 * Parses, validates, bounds (depth, cost, time) and executes one request for
 * the credential's tenant. Always resolves with a GraphQL result.
 */
export async function executeLinearCompat(
  request: LinearCompatRequest,
  identity: CredentialIdentity,
  timeoutMs: number = REQUEST_TIMEOUT_MS
): Promise<ExecutionResult> {
  const schema = getLinearCompatSchema()
  let document
  try {
    document = parse(request.query)
  } catch (error) {
    return failure(
      new GraphQLError((error as Error).message, {
        extensions: { code: 'GRAPHQL_PARSE_FAILED' },
      })
    )
  }
  const errors = validate(schema, document, RULES)
  if (errors.length > 0)
    return {
      errors: errors.map((error) =>
        error.extensions.code
          ? error
          : new GraphQLError(error.message, {
              nodes: error.nodes,
              extensions: { code: 'GRAPHQL_VALIDATION_FAILED' },
            })
      ),
    }
  const operation = selectOperation(document, request.operationName)
  if (!operation)
    return failure(
      new GraphQLError('A single operation must be selected with operationName.', {
        extensions: { code: 'BAD_USER_INPUT' },
      })
    )
  if (operation.operation === 'subscription')
    return failure(
      new GraphQLError('Unsupported: subscriptions.', {
        extensions: { code: 'UNSUPPORTED', path: [] },
      })
    )
  const metrics = measureOperation(
    schema,
    document,
    operation,
    request.variables ?? {}
  )
  if (metrics.depth > MAX_QUERY_DEPTH)
    return failure(
      limitError(
        'DEPTH_LIMIT_EXCEEDED',
        `Query depth ${metrics.depth} exceeds the limit of ${MAX_QUERY_DEPTH}.`
      )
    )
  if (metrics.cost > MAX_QUERY_COST)
    return failure(
      limitError(
        'COST_LIMIT_EXCEEDED',
        `Query cost ${metrics.cost} exceeds the limit of ${MAX_QUERY_COST}.`
      )
    )

  let timer: NodeJS.Timeout | undefined
  const timeout = new Promise<ExecutionResult>((resolve) => {
    timer = setTimeout(
      () =>
        resolve(
          failure(
            new GraphQLError('The request exceeded the time limit.', {
              extensions: { code: 'TIMEOUT' },
            })
          )
        ),
      timeoutMs
    )
  })
  try {
    return await Promise.race([
      Promise.resolve(
        execute({
          schema,
          document,
          operationName: request.operationName,
          variableValues: request.variables ?? {},
          contextValue: createContext(identity),
        })
      ),
      timeout,
    ])
  } finally {
    if (timer) clearTimeout(timer)
  }
}
