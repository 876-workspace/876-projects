import type { RequestOptions, Result } from '../../types.js'
import { z } from 'zod'
import {
  buildActorHeaders,
  createListEnvelopeSchema,
  customersModuleRoot,
  type ActorRequestOptions,
  type CustomersListEnvelope,
} from './customers-schemas.js'
import { request } from '../../request.js'
import type { Runtime as ProjectsRuntime } from '../../runtime.js'

export const CONTACT_CAPABILITIES = [
  'view',
  'request',
  'comment',
  'review',
  'approve_scope',
  'approve_spend',
  'sign',
  'view_invoices',
] as const
export const CONTACT_SCOPE_TYPES = ['engagement', 'project'] as const

export type ContactCapability = (typeof CONTACT_CAPABILITIES)[number]
export type ContactScopeType = (typeof CONTACT_SCOPE_TYPES)[number]

export const contactAccessSchema = z.object({
  object: z.literal('projects.contact-access'),
  id: z.string(),
  contactId: z.string(),
  billingCustomerId: z.string(),
  scopeType: z.enum(CONTACT_SCOPE_TYPES),
  scopeId: z.string(),
  capabilities: z.array(z.enum(CONTACT_CAPABILITIES)),
  expiresAt: z.number().nullable(),
  revokedAt: z.number().nullable(),
  invitedByUserId: z.string(),
  createdAt: z.number(),
  updatedAt: z.number(),
})
export type ContactAccessDto = z.infer<typeof contactAccessSchema>

const inviteResultSchema = z.object({
  access: contactAccessSchema,
  linkSent: z.boolean(),
})
export type InviteContactAccessResult = z.infer<typeof inviteResultSchema>

const linkSchema = z.object({ expiresAt: z.number() })

export type ListContactAccessInput = {
  billingCustomerId?: string
  contactId?: string
  scopeType?: ContactScopeType
  scopeId?: string
  includeRevoked?: boolean
}
export type InviteContactAccessInput = {
  contactId: string
  billingCustomerId: string
  scopeType: ContactScopeType
  scopeId: string
  capabilities: readonly ContactCapability[]
  expiresAt?: number | null
}
export type UpdateContactAccessInput = {
  capabilities?: readonly ContactCapability[]
  expiresAt?: number | null
}

const root = (org: string) => `${customersModuleRoot(org)}/contact-access`
const item = (org: string, id: string) => `${root(org)}/${encodeURIComponent(id)}`
const listSchema = createListEnvelopeSchema(contactAccessSchema)

/** Internal ContactAccess management (`client.extensions.contactAccess`). */
export function createContactAccessResource(runtime: ProjectsRuntime) {
  return {
    list(
      org: string,
      query: ListContactAccessInput = {},
      options: RequestOptions = {}
    ): Promise<Result<CustomersListEnvelope<ContactAccessDto>>> {
      return request(
        runtime,
        {
          method: 'GET',
          path: root(org),
          query: {
            ...query,
            includeRevoked:
              query.includeRevoked === undefined
                ? undefined
                : String(query.includeRevoked),
          },
          signal: options.signal,
        },
        listSchema
      )
    },
    invite(
      org: string,
      input: InviteContactAccessInput,
      options: ActorRequestOptions & RequestOptions = {}
    ): Promise<Result<InviteContactAccessResult>> {
      return request(
        runtime,
        { method: 'POST', path: root(org), body: input, headers: buildActorHeaders(options), signal: options.signal },
        inviteResultSchema
      )
    },
    update(
      org: string,
      id: string,
      input: UpdateContactAccessInput,
      options: ActorRequestOptions & RequestOptions = {}
    ): Promise<Result<ContactAccessDto>> {
      return request(
        runtime,
        { method: 'PATCH', path: item(org, id), body: input, headers: buildActorHeaders(options), signal: options.signal },
        contactAccessSchema
      )
    },
    revoke(
      org: string,
      id: string,
      options: ActorRequestOptions & RequestOptions = {}
    ): Promise<Result<ContactAccessDto>> {
      return request(
        runtime,
        { method: 'POST', path: `${item(org, id)}/revoke`, body: {}, headers: buildActorHeaders(options), signal: options.signal },
        contactAccessSchema
      )
    },
    sendLink(
      org: string,
      id: string,
      options: ActorRequestOptions & RequestOptions = {}
    ): Promise<Result<{ expiresAt: number }>> {
      return request(
        runtime,
        { method: 'POST', path: `${item(org, id)}/send-link`, body: {}, headers: buildActorHeaders(options), signal: options.signal },
        linkSchema
      )
    },
  }
}
