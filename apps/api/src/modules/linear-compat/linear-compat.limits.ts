import {
  GraphQLError,
  Kind,
  getNamedType,
  isCompositeType,
  type ASTVisitor,
  type DocumentNode,
  type FragmentDefinitionNode,
  type GraphQLSchema,
  type OperationDefinitionNode,
  type SelectionSetNode,
  type ValidationContext,
  type GraphQLCompositeType,
  type ValueNode,
} from 'graphql'

import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from './linear-compat.pagination.js'

export const MAX_QUERY_DEPTH = 8
/** Cost: every field costs 1 per parent object; a connection multiplies its subtree by its page size. */
export const MAX_QUERY_COST = 10_000
export const REQUEST_TIMEOUT_MS = 15_000

/**
 * Reports a field or argument outside the v1 subset as UNSUPPORTED with the
 * response path, replacing graphql-js's generic validation failure for it.
 */
export function unsupportedFieldsRule(context: ValidationContext): ASTVisitor {
  const keys: string[] = []
  return {
    Field: {
      enter(node) {
        const key = node.alias?.value ?? node.name.value
        keys.push(key)
        const parent = context.getParentType()
        if (!parent || node.name.value.startsWith('__')) return
        const fields =
          'getFields' in parent
            ? (parent.getFields() as Record<string, unknown>)
            : {}
        if (!(node.name.value in fields)) {
          context.reportError(
            new GraphQLError(
              `Unsupported: field "${node.name.value}" is not available on ${parent.name} in the 876 Linear-compatible API.`,
              {
                nodes: [node],
                extensions: { code: 'UNSUPPORTED', path: [...keys] },
              }
            )
          )
          return
        }
        const definition = context.getFieldDef()
        for (const arg of node.arguments ?? []) {
          if (!definition?.args.some((a) => a.name === arg.name.value))
            context.reportError(
              new GraphQLError(
                `Unsupported: argument "${arg.name.value}" on ${parent.name}.${node.name.value}.`,
                {
                  nodes: [arg],
                  extensions: { code: 'UNSUPPORTED', path: [...keys] },
                }
              )
            )
        }
      },
      leave() {
        keys.pop()
      },
    },
  }
}

function intFrom(
  value: ValueNode | undefined,
  variables: Readonly<Record<string, unknown>>
): number | null {
  if (!value) return null
  if (value.kind === Kind.INT) return Number(value.value)
  if (value.kind === Kind.VARIABLE) {
    const raw = variables[value.name.value]
    return typeof raw === 'number' ? raw : null
  }
  return null
}

export type QueryMetrics = { depth: number; cost: number }

/** Computes depth and cost of one operation, expanding fragments. Introspection fields are not counted deeper than one level. */
export function measureOperation(
  schema: GraphQLSchema,
  document: DocumentNode,
  operation: OperationDefinitionNode,
  variables: Readonly<Record<string, unknown>>
): QueryMetrics {
  const fragments = new Map<string, FragmentDefinitionNode>()
  for (const definition of document.definitions)
    if (definition.kind === Kind.FRAGMENT_DEFINITION)
      fragments.set(definition.name.value, definition)
  const root =
    operation.operation === 'mutation'
      ? schema.getMutationType()
      : schema.getQueryType()
  let maxDepth = 0

  function walk(
    set: SelectionSetNode,
    parent: GraphQLCompositeType,
    depth: number,
    multiplier: number
  ): number {
    let cost = 0
    for (const selection of set.selections) {
      if (selection.kind === Kind.FIELD) {
        maxDepth = Math.max(maxDepth, depth)
        cost += multiplier
        const name = selection.name.value
        if (name.startsWith('__') || !selection.selectionSet) continue
        const field =
          'getFields' in parent ? parent.getFields()[name] : undefined
        if (!field) continue
        const named = getNamedType(field.type)
        if (!isCompositeType(named)) continue
        const isConnection = named.name.endsWith('Connection')
        const args = new Map(
          (selection.arguments ?? []).map((a) => [a.name.value, a.value])
        )
        const page = isConnection
          ? Math.min(
              intFrom(args.get('first'), variables) ??
                intFrom(args.get('last'), variables) ??
                DEFAULT_PAGE_SIZE,
              MAX_PAGE_SIZE
            )
          : 1
        cost += walk(selection.selectionSet, named, depth + 1, multiplier * page)
      } else if (selection.kind === Kind.INLINE_FRAGMENT) {
        const type = selection.typeCondition
          ? schema.getType(selection.typeCondition.name.value)
          : parent
        if (type && isCompositeType(type))
          cost += walk(selection.selectionSet, type, depth, multiplier)
      } else {
        const fragment = fragments.get(selection.name.value)
        const type = fragment
          ? schema.getType(fragment.typeCondition.name.value)
          : undefined
        if (fragment && type && isCompositeType(type))
          cost += walk(fragment.selectionSet, type, depth, multiplier)
      }
    }
    return cost
  }

  if (!root) return { depth: 0, cost: 0 }
  const cost = walk(operation.selectionSet, root, 1, 1)
  return { depth: maxDepth, cost }
}

export function selectOperation(
  document: DocumentNode,
  operationName: string | undefined
): OperationDefinitionNode | null {
  const operations = document.definitions.filter(
    (d): d is OperationDefinitionNode => d.kind === Kind.OPERATION_DEFINITION
  )
  if (operationName)
    return operations.find((o) => o.name?.value === operationName) ?? null
  return operations.length === 1 ? (operations[0] ?? null) : null
}

export function limitError(
  code: 'DEPTH_LIMIT_EXCEEDED' | 'COST_LIMIT_EXCEEDED',
  message: string
): GraphQLError {
  return new GraphQLError(message, { extensions: { code } })
}
