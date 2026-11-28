import type {
  ContactAccessDto,
  ContactCapability,
} from '@876/projects/customers'

export const CAPABILITY_OPTIONS: readonly {
  key: ContactCapability
  label: string
  help: string
}[] = [
  {
    key: 'view',
    label: 'View',
    help: 'See the engagement, scope, deliverables and documents',
  },
  {
    key: 'request',
    label: 'Submit requests',
    help: 'Send requests and see their own',
  },
  { key: 'comment', label: 'Comment', help: 'Comment on shared project work' },
  {
    key: 'review',
    label: 'Review deliverables',
    help: 'Accept or reject deliverables',
  },
  {
    key: 'approve_scope',
    label: 'Approve scope',
    help: 'Approve scope baselines and change orders',
  },
  {
    key: 'approve_spend',
    label: 'Approve spend',
    help: 'Approve change orders that carry a price',
  },
  { key: 'sign', label: 'Sign', help: 'Sign agreements' },
  {
    key: 'view_invoices',
    label: 'View invoices',
    help: 'See invoices for their company',
  },
]

export function formatCapability(key: string): string {
  return CAPABILITY_OPTIONS.find((option) => option.key === key)?.label ?? key
}

export function formatCapabilities(keys: readonly string[]): string {
  return keys.length ? keys.map(formatCapability).join(', ') : 'No access'
}

export type ContactAccessState = 'active' | 'expired' | 'revoked'

export function contactAccessState(
  access: Pick<ContactAccessDto, 'revokedAt' | 'expiresAt'>,
  nowSeconds: number
): ContactAccessState {
  if (access.revokedAt !== null) return 'revoked'
  if (access.expiresAt !== null && access.expiresAt <= nowSeconds)
    return 'expired'
  return 'active'
}
