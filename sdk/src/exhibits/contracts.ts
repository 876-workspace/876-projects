import type { z } from 'zod'

export interface ExhibitDefinition {
  id: string
  version: number
  carrier: 'exhibit'
  category: string
  summary: string
  whenToUse: string
  whenNotToUse: string
  schema: z.ZodType
  examples: unknown[]
  upcast: (data: unknown, version: number) => unknown
  toText: (data: unknown) => string
  toMarkdown: (data: unknown) => string
  toStaticHtml: (data: unknown) => string
}

export interface BlockDefinition {
  id: string
  version: number
  carrier: 'block'
  category: string
  summary: string
  whenToUse: string
  whenNotToUse: string
  schema: z.ZodType
  examples: unknown[]
}

export function defineExhibit<T>(
  definition: Omit<
    ExhibitDefinition,
    'schema' | 'toText' | 'toMarkdown' | 'toStaticHtml'
  > & {
    schema: z.ZodType<T>
    toText: (data: T) => string
    toMarkdown: (data: T) => string
    toStaticHtml: (data: T) => string
  }
): ExhibitDefinition {
  return {
    ...definition,
    toText: (data) => definition.toText(definition.schema.parse(data)),
    toMarkdown: (data) => definition.toMarkdown(definition.schema.parse(data)),
    toStaticHtml: (data) =>
      definition.toStaticHtml(definition.schema.parse(data)),
  }
}
