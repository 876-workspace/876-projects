import type { McpServer } from '@modelcontextprotocol/server'
import { customFieldSchema } from '@876/projects/contracts'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import { z } from 'zod'

import type { Config } from './config.js'
import { toolError, toolSuccess, withToolErrorBoundary } from './format.js'

const key = z.string().regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/)
const fieldType = z.enum([
  'text',
  'textarea',
  'number',
  'decimal',
  'boolean',
  'date',
  'select',
  'multi-select',
  'user',
  'url',
])
const options = z
  .array(
    z.strictObject({
      key,
      label: z.string().trim().min(1).max(100),
    })
  )
  .refine(
    (values) =>
      new Set(values.map((option) => option.key)).size === values.length,
    'Option keys must be unique.'
  )
const common = {
  label: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .describe('The name people see on the field.'),
  fieldType: fieldType.describe('The kind of value the field holds.'),
  options: options
    .optional()
    .describe('The choices of a select or multi-select field.'),
  required: z
    .boolean()
    .optional()
    .describe('Whether an Issue must have a value for the field.'),
  description: z
    .string()
    .trim()
    .nullable()
    .optional()
    .describe('Help text shown with the field; null clears it.'),
  position: z
    .number()
    .int()
    .optional()
    .describe('Where the field sorts among the other fields.'),
  typeIds: z
    .array(z.string().trim().min(1))
    .optional()
    .describe('Work item type IDs the field applies to; omit for every type.'),
}
const fieldId = z.string().trim().min(1).describe('The Issue custom field ID.')
const createKey = key.describe(
  'A lowercase key with hyphens, unique in the workspace.'
)
const create = z.strictObject({ key: createKey, ...common }).superRefine((input, ctx) => {
  const select =
    input.fieldType === 'select' || input.fieldType === 'multi-select'
  if (select ? !input.options?.length : input.options !== undefined)
    ctx.addIssue({
      code: 'custom',
      path: ['options'],
      message: select
        ? 'Provide at least one option for a select field.'
        : 'Only select fields accept options.',
    })
})
const update = z
  .strictObject({
    ...z.strictObject(common).partial().shape,
    fieldId,
  })
  .refine(
    ({ fieldId: _id, ...values }) =>
      Object.values(values).some((value) => value !== undefined),
    'Provide at least one field definition change.'
  )
const remove = z.strictObject({ fieldId })
const fieldOutput = z.object({ customField: customFieldSchema })
const deletedOutput = z.object({
  archived: z.object({
    object: z.string(),
    id: z.string(),
    deleted: z.literal(true),
  }),
})
const inspection = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
}
const mutation = {
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: false,
  openWorldHint: false,
}
const invalid = (error: z.ZodError) =>
  toolError({
    code: 'validation/invalid-arguments',
    message: error.issues.map((issue) => issue.message).join(', '),
  })

export function registerCustomFieldTools(
  server: McpServer,
  client: ProjectsOperatorClient,
  config: Config
) {
  const orgId = config.organizationId
  server.registerTool(
    'custom_field.list',
    {
      description:
        'List workspace Issue custom field definitions and IDs. To set values on an Issue, use issue.update with customFields containing fieldId and value.',
      inputSchema: z.strictObject({}),
      outputSchema: z.object({ customFields: z.array(customFieldSchema) }),
      annotations: inspection,
    },
    withToolErrorBoundary(async () => {
      const result = await client.customFields.list(orgId)
      if (result.error !== null) return toolError(result.error)
      const fields = result.data.data.filter(
        (field) => field.archivedAt === null
      )
      return toolSuccess(
        fields
          .map((field) => `${field.id} ${field.key} (${field.fieldType})`)
          .join('\n') || 'No custom fields configured.',
        { customFields: fields }
      )
    })
  )

  server.registerTool(
    'custom_field.create',
    {
      description:
        'Create a workspace Issue custom field definition. Select fields require options; use typeIds to restrict the field to those work item types.',
      inputSchema: create,
      outputSchema: fieldOutput,
      annotations: { ...mutation, destructiveHint: false },
    },
    withToolErrorBoundary(async (args) => {
      const parsed = create.safeParse(args)
      if (!parsed.success) return invalid(parsed.error)
      const result = await client.customFields.create(orgId, parsed.data)
      if (result.error !== null) return toolError(result.error)
      return toolSuccess(
        `Created custom field ${result.data.key} (${result.data.id}).`,
        { customField: result.data }
      )
    })
  )

  server.registerTool(
    'custom_field.update',
    {
      description:
        'Edit a workspace Issue custom field definition by ID. This does not set values on Issues.',
      inputSchema: update,
      outputSchema: fieldOutput,
      annotations: mutation,
    },
    withToolErrorBoundary(async (args) => {
      const parsed = update.safeParse(args)
      if (!parsed.success) return invalid(parsed.error)
      const { fieldId: id, ...input } = parsed.data
      const result = await client.customFields.update(orgId, id, input)
      if (result.error !== null) return toolError(result.error)
      return toolSuccess(
        `Updated custom field ${result.data.key} (${result.data.id}).`,
        { customField: result.data }
      )
    })
  )

  server.registerTool(
    'custom_field.delete',
    {
      description:
        'Archive a workspace Issue custom field by ID. Requires explicit confirmation.',
      inputSchema: remove,
      outputSchema: deletedOutput,
      annotations: mutation,
    },
    withToolErrorBoundary(async (args) => {
      const parsed = remove.safeParse(args)
      if (!parsed.success) return invalid(parsed.error)
      const result = await client.customFields.delete(
        orgId,
        parsed.data.fieldId
      )
      if (result.error !== null) return toolError(result.error)
      return toolSuccess(`Archived custom field ${result.data.id}.`, {
        archived: result.data,
      })
    })
  )
}
