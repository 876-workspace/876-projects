import type { ReactNode } from 'react'
import { PageHeader, PageTitle } from '@/design-system/layout/page'
import type { HostedPageProps } from '@/app-host/extension-types'
import {
  CustomersModuleDisabled,
  isCustomersModuleEnabled,
  isModuleDisabledCode,
} from '../customers/module-gate.js'
import { ProjectClientTab } from '../customers/project-client-tab.js'
import {
  linkEngagementProject,
  linkProjectCustomer,
  unlinkEngagementProject,
  unlinkProjectCustomer,
  updateProjectCustomerLink,
} from '../data/actions.js'
import { type ActionIds, runPageAction } from '../data/finish.js'
import { projectClientHref } from '../data/hrefs.js'
import {
  loadCustomers,
  loadEngagements,
  loadProjectCustomers,
} from '../data/loaders.js'
import { LoadError } from '../data/notice.js'
import { firstParam } from '../data/period.js'

export type CustomersProjectPageProps = HostedPageProps & {
  enabledModules?: readonly string[]
}

function formText(formData: FormData, key: string): string | undefined {
  const value = formData.get(key)
  return typeof value === 'string' ? value : undefined
}

function formChecked(formData: FormData, key: string): boolean {
  const value = formData.get(key)
  return value === 'on' || value === 'true'
}

function renderFailure(message: string, code?: string): ReactNode {
  if (isModuleDisabledCode(code)) {
    return (
      <div className="p-6">
        <CustomersModuleDisabled message={message} />
      </div>
    )
  }
  return (
    <div className="p-6">
      <LoadError message={message} />
    </div>
  )
}

export default async function CustomersProjectPage(
  props: CustomersProjectPageProps
): Promise<ReactNode> {
  if (!isCustomersModuleEnabled(props.enabledModules)) {
    return (
      <div className="p-6">
        <CustomersModuleDisabled />
      </div>
    )
  }

  const { projectId, searchParams } = props
  if (!projectId) {
    return renderFailure('No project was specified.')
  }

  const [linksRes, projectEngagementsRes, allCustomersRes, allEngagementsRes] =
    await Promise.all([
      loadProjectCustomers(props, projectId),
      loadEngagements(props, { projectId }),
      loadCustomers(props, { limit: 100 }),
      loadEngagements(props, { limit: 100 }),
    ])

  if (linksRes.status === 'error') {
    return renderFailure(linksRes.message, linksRes.code)
  }

  if (projectEngagementsRes.status === 'error') {
    return renderFailure(
      projectEngagementsRes.message,
      projectEngagementsRes.code
    )
  }

  if (
    allCustomersRes.status === 'error' &&
    isModuleDisabledCode(allCustomersRes.code)
  ) {
    return renderFailure(allCustomersRes.message, allCustomersRes.code)
  }

  if (
    allEngagementsRes.status === 'error' &&
    isModuleDisabledCode(allEngagementsRes.code)
  ) {
    return renderFailure(allEngagementsRes.message, allEngagementsRes.code)
  }

  const error = firstParam(searchParams, 'error')
  const actionIds: ActionIds = {
    organizationId: props.organizationId,
    userId: props.userId,
    actorMembershipId: props.actorMembershipId,
  }
  const returnHref = projectClientHref(projectId)

  async function linkCustomer(formData: FormData) {
    'use server'
    return runPageAction(actionIds, returnHref, (ctx) =>
      linkProjectCustomer(ctx, {
        projectId: String(projectId),
        billingCustomerId: String(formData.get('billingCustomerId') ?? ''),
        role: formText(formData, 'role'),
        isPrimary: formChecked(formData, 'isPrimary'),
      })
    )
  }

  async function updateCustomerLink(formData: FormData) {
    'use server'
    return runPageAction(actionIds, returnHref, (ctx) =>
      updateProjectCustomerLink(ctx, {
        projectId: String(projectId),
        linkId: String(formData.get('linkId') ?? ''),
        role: formText(formData, 'role'),
        isPrimary: formChecked(formData, 'isPrimary'),
      })
    )
  }

  async function unlinkCustomerLink(formData: FormData) {
    'use server'
    return runPageAction(actionIds, returnHref, (ctx) =>
      unlinkProjectCustomer(ctx, {
        projectId: String(projectId),
        linkId: String(formData.get('linkId') ?? ''),
      })
    )
  }

  async function linkEngagement(formData: FormData) {
    'use server'
    return runPageAction(actionIds, returnHref, (ctx) =>
      linkEngagementProject(ctx, String(formData.get('engagementId') ?? ''), {
        projectId: String(projectId),
        role: formText(formData, 'role'),
      })
    )
  }

  async function unlinkEngagement(formData: FormData) {
    'use server'
    return runPageAction(actionIds, returnHref, (ctx) =>
      unlinkEngagementProject(
        ctx,
        String(formData.get('engagementId') ?? ''),
        String(projectId)
      )
    )
  }

  return (
    <div className="space-y-6 p-6">
      <PageHeader className="border-b pb-3">
        <PageTitle>Client & Engagements</PageTitle>
      </PageHeader>

      {error ? <LoadError message={error} /> : null}

      <ProjectClientTab
        projectId={projectId}
        links={linksRes.data}
        engagements={projectEngagementsRes.data}
        availableCustomers={
          allCustomersRes.status === 'ok' ? allCustomersRes.data : []
        }
        availableEngagements={
          allEngagementsRes.status === 'ok' ? allEngagementsRes.data : []
        }
        onLinkCustomer={linkCustomer}
        onUpdateCustomerLink={updateCustomerLink}
        onUnlinkCustomerLink={unlinkCustomerLink}
        onLinkEngagement={linkEngagement}
        onUnlinkEngagement={unlinkEngagement}
      />
    </div>
  )
}
