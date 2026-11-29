import { requireAppAccess } from '@/lib/auth/require-projects-context'
import { resolveHostedPageProps } from '@/app-host/hosted-page-props'
import type { HostedPageProps } from '@/app-host/extension-types'
import { ContactAccessPanel } from '@/features/customers/customers/contact-access-panel'
import { formatContactName } from '@/features/customers/customers/constants'
import {
  inviteContactAccess,
  revokeContactAccess,
  sendContactLink,
  updateContactAccess,
} from '@/features/customers/data/actions'
import { runPageAction } from '@/features/customers/data/finish'
import {
  loadContactAccess,
  loadProjectCustomers,
} from '@/features/customers/data/loaders'
import { LoadError } from '@/features/customers/data/notice'
import { firstParam } from '@/features/customers/data/period'

function projectContactAccessHref(projectId: string) {
  return `/projects/${encodeURIComponent(projectId)}/x/client-portal`
}

export async function ProjectContactAccessData({
  projectId,
  canEdit,
  searchParams,
}: {
  projectId: string
  canEdit: boolean
  searchParams: Promise<HostedPageProps['searchParams']>
}) {
  const props = await resolveHostedPageProps(searchParams)
  const [customers, access] = await Promise.all([
    loadProjectCustomers(props, projectId),
    loadContactAccess(props, { scopeType: 'project', scopeId: projectId }),
  ])
  if (customers.status === 'error')
    return <LoadError message={customers.message} />

  const primary =
    customers.data.find((link) => link.isPrimary) ?? customers.data[0]
  if (access.status === 'error') return <LoadError message={access.message} />
  if (!primary)
    return (
      <p className="text-muted-foreground text-sm">
        Link this project to a customer before giving client contacts access.
      </p>
    )

  const { billingCustomerId, customer } = primary
  const actionIds = {
    organizationId: props.organizationId,
    userId: props.userId,
    actorMembershipId: props.actorMembershipId,
  }
  const returnHref = projectContactAccessHref(projectId)

  async function invite(formData: FormData) {
    'use server'
    await requireAppAccess({
      module: 'client-portal',
      permission: 'projects.edit',
    })
    return runPageAction(actionIds, returnHref, (ctx) =>
      inviteContactAccess(ctx, {
        contactId: String(formData.get('contactId') ?? ''),
        billingCustomerId,
        scopeType: 'project',
        scopeId: projectId,
        capabilities: formData.getAll('capabilities').map(String),
      })
    )
  }

  async function update(formData: FormData) {
    'use server'
    await requireAppAccess({
      module: 'client-portal',
      permission: 'projects.edit',
    })
    return runPageAction(actionIds, returnHref, (ctx) =>
      updateContactAccess(ctx, String(formData.get('accessId') ?? ''), {
        capabilities: formData.getAll('capabilities').map(String),
      })
    )
  }

  async function revoke(formData: FormData) {
    'use server'
    await requireAppAccess({
      module: 'client-portal',
      permission: 'projects.edit',
    })
    return runPageAction(actionIds, returnHref, (ctx) =>
      revokeContactAccess(ctx, String(formData.get('accessId') ?? ''))
    )
  }

  async function sendLink(formData: FormData) {
    'use server'
    await requireAppAccess({
      module: 'client-portal',
      permission: 'projects.edit',
    })
    return runPageAction(actionIds, returnHref, (ctx) =>
      sendContactLink(ctx, String(formData.get('accessId') ?? ''))
    )
  }

  const contact = customer?.primaryContact
  const error = firstParam(props.searchParams, 'error')

  return (
    <>
      {error ? <LoadError message={error} /> : null}
      <ContactAccessPanel
        billingCustomerId={billingCustomerId}
        access={access.data}
        scopes={[
          { scopeType: 'project', scopeId: projectId, label: 'This project' },
        ]}
        contacts={
          contact ? [{ id: contact.id, name: formatContactName(contact) }] : []
        }
        nowSeconds={Math.floor(Date.now() / 1000)}
        canEdit={canEdit}
        onInvite={invite}
        onUpdate={update}
        onRevoke={revoke}
        onSendLink={sendLink}
      />
    </>
  )
}
