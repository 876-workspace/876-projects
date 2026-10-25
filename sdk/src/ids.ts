export type TenantId = string & { readonly __brand: 'TenantId' }
export type OrganizationId = string & { readonly __brand: 'OrganizationId' }
export type IssueId = string & { readonly __brand: 'IssueId' }
// Conversion belongs at trusted persistence/transport boundaries.
export const tenantIdFromRow = (value: string): TenantId => value as TenantId
export const organizationIdFromRequest = (value: string): OrganizationId =>
  value as OrganizationId
