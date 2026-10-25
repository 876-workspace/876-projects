/** Projects-owned storage boundary. Preserve the hosted provider's existing wire values. */
import { z } from 'zod'
import type { Result } from '../types.js'

export const filesRetrieveCallerProjectionSchema = z.object({
  sourceAppId: z.string(),
  actorUserId: z.union([z.undefined(), z.string()]).optional(),
  actorOrgId: z.union([z.undefined(), z.string()]).optional(),
})

export const filesRetrieveDataProjectionSchema = z.object({
  object: z.literal('file'),
  id: z.string(),
  owner_type: z.union([
    z.literal('organization'),
    z.literal('user'),
    z.literal('platform'),
  ]),
  owner_id: z.string(),
  source_app_id: z.string(),
  purpose: z.string(),
  category: z.union([
    z.literal('library'),
    z.literal('attachment'),
    z.literal('system'),
  ]),
  audience: z.union([
    z.literal('organization'),
    z.literal('public'),
    z.literal('app'),
    z.literal('private'),
  ]),
  status: z.union([
    z.literal('failed'),
    z.literal('deleted'),
    z.literal('pending'),
    z.literal('uploaded'),
    z.literal('ready'),
  ]),
  original_name: z.string(),
  content_type: z.string(),
  size_bytes: z.number(),
  version_id: z.string(),
  url: z.union([z.null(), z.string()]),
  created_at: z.number(),
  updated_at: z.number(),
})

export const filesRetrieveArgsSchema = z.tuple([
  z.string(),
  filesRetrieveCallerProjectionSchema,
])

export const filesRetrieveDataSchema = filesRetrieveDataProjectionSchema

export const filesCreateReadUrlParamsProjectionSchema = z.object({
  expires_in: z.union([z.undefined(), z.number()]).optional(),
})

export const filesCreateReadUrlDataProjectionSchema = z.object({
  object: z.literal('read_url'),
  url: z.string(),
  expires_at: z.union([z.null(), z.number()]),
})

export const filesCreateReadUrlArgsSchema = z.tuple([
  z.string(),
  filesRetrieveCallerProjectionSchema,
  z.preprocess(
    (value) => (value === null ? undefined : value),
    filesCreateReadUrlParamsProjectionSchema.optional()
  ),
])

export const filesCreateReadUrlDataSchema =
  filesCreateReadUrlDataProjectionSchema

export const filesDeleteDataProjectionSchema = z.object({
  object: z.literal('file'),
  id: z.string(),
  deleted: z.literal(true),
})

export const filesDeleteArgsSchema = z.tuple([
  z.string(),
  filesRetrieveCallerProjectionSchema,
])

export const filesDeleteDataSchema = filesDeleteDataProjectionSchema

export const uploadsCreateParamsProjectionSchema = z.object({
  route_key: z.string(),
  owner_type: z.union([
    z.literal('organization'),
    z.literal('user'),
    z.literal('platform'),
  ]),
  owner_id: z.string(),
  actor_user_id: z.string(),
  source_app_id: z.string(),
  file_name: z.string(),
  content_type: z.string(),
  size_bytes: z.number(),
})

export const uploadsCreateData0HeadersProjectionSchema = z.object({
  'Content-Type': z.string(),
  'Content-Length': z.string(),
})

export const uploadsCreateData0ProjectionSchema = z.object({
  object: z.literal('upload_session'),
  id: z.string(),
  file_id: z.string(),
  upload_url: z.string(),
  method: z.literal('PUT'),
  expires_at: z.number(),
  upload_body: z.literal('raw'),
  headers: uploadsCreateData0HeadersProjectionSchema,
})

export const recordProjectionSchema = z.record(z.string(), z.never())

export const uploadsCreateData1ProjectionSchema = z.object({
  object: z.literal('upload_session'),
  id: z.string(),
  file_id: z.string(),
  upload_url: z.string(),
  method: z.literal('PUT'),
  expires_at: z.number(),
  upload_body: z.literal('multipart'),
  headers: recordProjectionSchema,
})

export const uploadsCreateArgsSchema = z.tuple([
  uploadsCreateParamsProjectionSchema,
])

export const uploadsCreateDataSchema = z.union([
  uploadsCreateData0ProjectionSchema,
  uploadsCreateData1ProjectionSchema,
])

export const uploadsCompleteArgsSchema = z.tuple([z.string()])

export const uploadsCompleteDataSchema = filesRetrieveDataProjectionSchema

export const resourceLinksListParamsProjectionSchema = z.object({
  app_id: z.string(),
  resource_type: z.string(),
  resource_id: z.string(),
  relation: z.union([z.undefined(), z.string()]).optional(),
})

export const resourceLinksListDataDataItemProjectionSchema = z.object({
  object: z.literal('resource_link'),
  id: z.string(),
  file_id: z.string(),
  app_id: z.string(),
  resource_type: z.string(),
  resource_id: z.string(),
  relation: z.string(),
  created_by: z.string(),
  created_at: z.number(),
})

export const resourceLinksListDataProjectionSchema = z.object({
  object: z.literal('list'),
  data: z.array(resourceLinksListDataDataItemProjectionSchema),
})

export const resourceLinksListArgsSchema = z.tuple([
  resourceLinksListParamsProjectionSchema,
  filesRetrieveCallerProjectionSchema,
])

export const resourceLinksListDataSchema = resourceLinksListDataProjectionSchema

export const resourceLinksCreateParamsProjectionSchema = z.object({
  file_id: z.string(),
  app_id: z.string(),
  resource_type: z.string(),
  resource_id: z.string(),
  relation: z.string(),
  owner_type: z.union([
    z.literal('organization'),
    z.literal('user'),
    z.literal('platform'),
  ]),
  owner_id: z.string(),
  actor_user_id: z.string(),
})

export const resourceLinksCreateArgsSchema = z.tuple([
  resourceLinksCreateParamsProjectionSchema,
  filesRetrieveCallerProjectionSchema,
])

export const resourceLinksCreateDataSchema =
  resourceLinksListDataDataItemProjectionSchema

export const resourceLinksDeleteDataProjectionSchema = z.object({
  object: z.literal('resource_link'),
  id: z.string(),
  deleted: z.literal(true),
})

export const resourceLinksDeleteArgsSchema = z.tuple([
  z.string(),
  filesRetrieveCallerProjectionSchema,
])

export const resourceLinksDeleteDataSchema =
  resourceLinksDeleteDataProjectionSchema

export type StorageOperations = {
  files: {
    retrieve: (
      ...args: z.output<typeof filesRetrieveArgsSchema>
    ) => Promise<Result<z.output<typeof filesRetrieveDataSchema>>>
    createReadUrl: (
      ...args: z.output<typeof filesCreateReadUrlArgsSchema>
    ) => Promise<Result<z.output<typeof filesCreateReadUrlDataSchema>>>
    delete: (
      ...args: z.output<typeof filesDeleteArgsSchema>
    ) => Promise<Result<z.output<typeof filesDeleteDataSchema>>>
  }
  uploads: {
    create: (
      ...args: z.output<typeof uploadsCreateArgsSchema>
    ) => Promise<Result<z.output<typeof uploadsCreateDataSchema>>>
    complete: (
      ...args: z.output<typeof uploadsCompleteArgsSchema>
    ) => Promise<Result<z.output<typeof uploadsCompleteDataSchema>>>
  }
  resourceLinks: {
    list: (
      ...args: z.output<typeof resourceLinksListArgsSchema>
    ) => Promise<Result<z.output<typeof resourceLinksListDataSchema>>>
    create: (
      ...args: z.output<typeof resourceLinksCreateArgsSchema>
    ) => Promise<Result<z.output<typeof resourceLinksCreateDataSchema>>>
    delete: (
      ...args: z.output<typeof resourceLinksDeleteArgsSchema>
    ) => Promise<Result<z.output<typeof resourceLinksDeleteDataSchema>>>
  }
}
