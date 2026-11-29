import type { ContactAccess } from '../../db/generated/prisma/client.js'
import { fromDbUnixSeconds, nullableFromDbUnixSeconds } from './kernel/timestamps.js'
import type { ContactCapability, ContactScopeType } from './contact-access.schemas.js'

export type ContactAccessDto = {
  object: 'projects.contact-access'
  id: string
  contactId: string
  billingCustomerId: string
  scopeType: ContactScopeType
  scopeId: string
  capabilities: ContactCapability[]
  expiresAt: number | null
  revokedAt: number | null
  invitedByUserId: string
  createdAt: number
  updatedAt: number
}

export function serializeContactAccess(row: ContactAccess): ContactAccessDto {
  return {
    object: 'projects.contact-access',
    id: row.id,
    contactId: row.contactId,
    billingCustomerId: row.billingCustomerId,
    scopeType: row.scopeType as ContactScopeType,
    scopeId: row.scopeId,
    capabilities: row.capabilities as ContactCapability[],
    expiresAt: nullableFromDbUnixSeconds(row.expiresAt),
    revokedAt: nullableFromDbUnixSeconds(row.revokedAt),
    invitedByUserId: row.invitedByUserId,
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  }
}
