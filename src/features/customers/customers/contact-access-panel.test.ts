import { isValidElement, type ReactElement, type ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import type { ContactAccessDto } from '@876/projects/customers'
import {
  contactAccessState,
  formatCapabilities,
} from './contact-access-constants.js'
import { ContactAccessPanel } from './contact-access-panel.js'

type Props = Record<string, unknown>
function all(
  node: ReactNode,
  match: (e: ReactElement<Props>) => boolean,
  out: ReactElement<Props>[] = []
) {
  if (Array.isArray(node)) node.forEach((child) => all(child, match, out))
  else if (isValidElement(node)) {
    const element = node as ReactElement<Props>
    if (match(element)) out.push(element)
    all(element.props.children as ReactNode, match, out)
  }
  return out
}
const byTestId = (id: string) => (e: ReactElement<Props>) =>
  e.props['data-testid'] === id

const NOW = 1_000
const row = (over: Partial<ContactAccessDto> = {}): ContactAccessDto => ({
  object: 'projects.contact-access',
  id: 'cax_1',
  contactId: 'con_1',
  billingCustomerId: 'cus_1',
  scopeType: 'engagement',
  scopeId: 'eng_1',
  capabilities: ['view', 'approve_scope'],
  expiresAt: null,
  revokedAt: null,
  invitedByUserId: 'usr_1',
  createdAt: 1,
  updatedAt: 1,
  ...over,
})
const scopes = [
  {
    scopeType: 'engagement' as const,
    scopeId: 'eng_1',
    label: 'Engagement: Website',
  },
]
const actions = {
  onInvite: vi.fn(),
  onUpdate: vi.fn(),
  onRevoke: vi.fn(),
  onSendLink: vi.fn(),
}

function panel(
  access: ContactAccessDto[],
  over: Partial<Parameters<typeof ContactAccessPanel>[0]> = {}
) {
  return ContactAccessPanel({
    billingCustomerId: 'cus_1',
    access,
    scopes,
    contacts: [{ id: 'con_1', name: 'Ada Admin' }],
    nowSeconds: NOW,
    ...actions,
    ...over,
  })
}

describe('contact access panel', () => {
  it('derives access state and labels capabilities', () => {
    expect(contactAccessState({ revokedAt: null, expiresAt: null }, NOW)).toBe(
      'active'
    )
    expect(contactAccessState({ revokedAt: null, expiresAt: NOW }, NOW)).toBe(
      'expired'
    )
    expect(contactAccessState({ revokedAt: 5, expiresAt: null }, NOW)).toBe(
      'revoked'
    )
    expect(formatCapabilities(['view', 'approve_spend'])).toBe(
      'View, Approve spend'
    )
    expect(formatCapabilities([])).toBe('No access')
  })

  it('shows an empty state and the invite form', () => {
    const tree = panel([])
    expect(all(tree, byTestId('contact-access-empty'))).toHaveLength(1)
    expect(
      all(tree, byTestId('contact-access-invite-form'))[0]?.props.action
    ).toBe(actions.onInvite)
  })

  it('offers change, resend and revoke only for active access', () => {
    const tree = panel([
      row(),
      row({ id: 'cax_2', revokedAt: 5 }),
      row({ id: 'cax_3', expiresAt: 10 }),
    ])
    expect(
      all(tree, byTestId('contact-access-state-cax_1'))[0]?.props.children
    ).toBe('Active')
    expect(
      all(tree, byTestId('contact-access-state-cax_2'))[0]?.props.children
    ).toBe('Revoked')
    expect(
      all(tree, byTestId('contact-access-state-cax_3'))[0]?.props.children
    ).toBe('Expired')
    expect(all(tree, byTestId('contact-access-update-cax_1'))).toHaveLength(1)
    expect(all(tree, byTestId('contact-access-update-cax_2'))).toHaveLength(0)
    const hidden = all(
      tree,
      (e) => e.type === 'input' && e.props.name === 'accessId'
    ).map((input) => input.props.value)
    expect(hidden).toEqual(['cax_1', 'cax_1', 'cax_1'])
  })

  it('asks for a scope before inviting', () => {
    expect(
      all(panel([], { scopes: [] }), byTestId('contact-access-no-scopes'))
    ).toHaveLength(1)
    expect(
      all(panel([], { scopes: [] }), byTestId('contact-access-invite-form'))
    ).toHaveLength(0)
  })

  it('offers every capability as a checkbox in the invite form', () => {
    const group = all(
      panel([]),
      (e) => typeof e.type === 'function' && e.props.selected !== undefined
    )[0]!
    const rendered = (group.type as (props: Props) => ReactNode)(group.props)
    const boxes = all(
      rendered,
      (e) => e.type === 'input' && e.props.type === 'checkbox'
    )
    expect(boxes.map((box) => box.props.value)).toEqual([
      'view',
      'request',
      'comment',
      'review',
      'approve_scope',
      'approve_spend',
      'sign',
      'view_invoices',
    ])
    expect(
      boxes.filter((box) => box.props.defaultChecked).map((box) => box.props.value)
    ).toEqual(['view'])
  })
})
