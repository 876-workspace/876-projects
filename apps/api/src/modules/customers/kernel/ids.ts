import { randomUUID } from 'node:crypto'

/**
 * Persisted ID prefixes for `@876/projects-customers` entities, plus the
 * Community `workItemType` (`wit_`) prefix used when seeding `requirement`.
 */
export const ENTITY_PREFIXES = {
  agreement: 'agr_',
  approval: 'apr_',
  changeOrder: 'cho_',
  clientRequest: 'crq_',
  contactAccess: 'cax_',
  contactLoginToken: 'clt_',
  contactSession: 'cse_',
  customerProjectLink: 'cpl_',
  deliverable: 'dlv_',
  documentRegisterEntry: 'dre_',
  engagement: 'eng_',
  handoverChecklistItem: 'hcl_',
  scopeBaseline: 'sbl_',
  workItemType: 'wit_',
} as const

export type EntityType = keyof typeof ENTITY_PREFIXES

export function generateId(entityType: EntityType): string {
  return `${ENTITY_PREFIXES[entityType]}${randomUUID().replaceAll('-', '')}`
}
