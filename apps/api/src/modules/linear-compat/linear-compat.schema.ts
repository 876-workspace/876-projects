import {
  GraphQLObjectType,
  buildSchema,
  type GraphQLFieldConfig,
  type GraphQLSchema,
} from 'graphql'

import { RESOLVERS } from './linear-compat.resolvers.js'
import { LINEAR_COMPAT_SDL } from './linear-compat.sdl.js'

let cached: GraphQLSchema | undefined

/** Builds the schema once and attaches resolvers by `Type.field`. */
export function getLinearCompatSchema(): GraphQLSchema {
  if (cached) return cached
  const schema = buildSchema(LINEAR_COMPAT_SDL)
  for (const [typeName, fields] of Object.entries(RESOLVERS)) {
    const type = schema.getType(typeName)
    if (!(type instanceof GraphQLObjectType))
      throw new Error(`Resolver for unknown type ${typeName}`)
    const defined = type.getFields()
    for (const [fieldName, resolve] of Object.entries(fields)) {
      const field = defined[fieldName] as unknown as
        | (GraphQLFieldConfig<unknown, unknown> & { resolve?: unknown })
        | undefined
      if (!field) throw new Error(`Resolver for unknown field ${typeName}.${fieldName}`)
      field.resolve = resolve as never
    }
  }
  cached = schema
  return schema
}
