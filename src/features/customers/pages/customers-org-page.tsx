import { recordDisplayName } from '@/lib/records/display-name'
import type { ReactNode } from 'react'
import type { HostedPageProps } from '@/app-host/extension-types'
import { resolveListView } from '@/lib/personalization/list-view'
import { ApprovalsCentreView } from '../customers/approvals-centre-view.js'
import { AgreementsRegisterView } from '../customers/agreements-register-view.js'
import { ClientChangelogView } from '../customers/client-changelog-view.js'
import { CloseEngagementPanel } from '../customers/close-engagement-panel.js'
import { HandoverChecklistView } from '../customers/handover-checklist-view.js'
import { CustomersSubnav } from '../customers/shared.js'
import { WarrantyRenewalsView } from '../customers/warranty-renewals-view.js'
import { DeliverablesBoard } from '../customers/deliverables-board.js'
import { DocumentRegisterView } from '../customers/document-register-view.js'
import {
  documentAudienceSchema,
  documentStatusSchema,
  documentSubjectTypeSchema,
} from '@876/projects/customers'
import type { DeliverableEvidenceContentType } from '@876/projects/customers'
import { ChangeOrderEditorView } from '../customers/change-order-editor-view.js'
import {
  APPROVAL_DECISIONS,
  APPROVAL_KINDS,
  APPROVAL_SUBJECT_TYPES,
  CLIENT_REQUEST_CLASSIFICATIONS,
  CLIENT_REQUEST_DISPOSITIONS,
  CUSTOMER_STATUS_VIEWS,
  ENGAGEMENT_STATUS_VIEWS,
  ENGAGEMENT_STATUSES,
  ENGAGEMENT_TYPES,
  RENEWAL_KINDS,
  formatContactName,
} from '../customers/constants.js'
import { ContactAccessPanel } from '../customers/contact-access-panel.js'
import { CustomerDetailView } from '../customers/customer-detail-view.js'
import { CustomersListView } from '../customers/customers-list-view.js'
import { EngagementDetailView } from '../customers/engagement-detail-view.js'
import { EngagementsListView } from '../customers/engagements-list-view.js'
import {
  CustomersModuleDisabled,
  isCustomersModuleEnabled,
  isModuleDisabledCode,
} from '../customers/module-gate.js'
import { RequestDetailView } from '../customers/request-detail-view.js'
import { RequestsInboxView } from '../customers/requests-inbox-view.js'
import {
  createAgreement,
  createDeliverable,
  createDocumentEntry,
  updateDocumentEntry,
  deleteDocumentEntry,
  createChangeOrder,
  createChangeOrderQuote,
  createDirectClientRequest,
  createEngagement,
  createScopeBaseline,
  acceptDeliverable,
  decideApproval,
  executeAgreement,
  decideClientRequestDisposition,
  intakeCrmClientRequest,
  inviteContactAccess,
  linkChangeOrderIssues,
  linkEngagementProject,
  linkProjectCustomer,
  promoteChangeOrderToBaseline,
  requestApproval,
  revokeContactAccess,
  runChangeOrderEstimate,
  sendContactLink,
  runClientRequestTriage,
  transitionChangeOrder,
  transitionAgreement,
  transitionDeliverable,
  transitionEngagement,
  unlinkEngagementProject,
  unlinkProjectCustomer,
  updateChangeOrder,
  updateClientRequest,
  updateContactAccess,
  updateEngagement,
  updateProjectCustomerLink,
} from '../data/actions.js'
import { type ActionIds, runPageAction } from '../data/finish.js'
import { resolveActionClient } from '../data/action-client.js'
import { customerErrorMessage } from '../data/loaders.js'
import {
  approvalsCentreHref,
  agreementsRegisterHref,
  documentRegisterHref,
  changeOrderDetailHref,
  customerDetailHref,
  engagementDetailHref,
  engagementsListHref,
  requestDetailHref,
  requestsInboxHref,
} from '../data/hrefs.js'
import {
  closeEngagementAction,
  createHandoverItemAction,
  decideHandoverApprovalAction,
  deleteHandoverItemAction,
  initializeHandoverChecklistAction,
  requestHandoverApprovalAction,
  updateHandoverItemAction,
} from '../data/actions.js'
import {
  loadEngagementChangelog,
  loadEngagementCloseReadiness,
  loadEngagementRenewals,
  loadHandoverChecklist,
  loadRenewals,
} from '../data/loaders.js'
import {
  checkIssuesDelegation,
  type CustomersLoaded,
  loadApprovals,
  loadAgreements,
  loadEngagementDeliverables,
  loadDocumentEntries,
  loadChangeOrderDetail,
  loadChangeOrderEstimateContext,
  loadContactAccess,
  loadCustomerDetail,
  loadCustomers,
  loadEngagementBaselines,
  loadEngagementChangeOrders,
  loadEngagementDetail,
  loadEngagementRequests,
  loadEngagements,
  loadProjectOptions,
  loadRequestDetail,
  loadRequestTriageContext,
  loadRequests,
} from '../data/loaders.js'
import { LoadError } from '../data/notice.js'
import { firstParam } from '../data/period.js'

export type CustomersOrgPageProps = HostedPageProps & {
  enabledModules?: readonly string[]
}

function idsFrom(props: HostedPageProps): ActionIds {
  return {
    organizationId: props.organizationId,
    userId: props.userId,
    actorMembershipId: props.actorMembershipId,
  }
}

function formText(formData: FormData, key: string): string | undefined {
  const value = formData.get(key)
  return typeof value === 'string' ? value : undefined
}

function formChecked(formData: FormData, key: string): boolean {
  const value = formData.get(key)
  return value === 'on' || value === 'true'
}

function parseEnum<const T extends readonly string[]>(
  values: T,
  raw: string | undefined
): T[number] | undefined {
  if (!raw) return undefined
  return (values as readonly string[]).includes(raw)
    ? (raw as T[number])
    : undefined
}

function readCreateEngagementForm(
  formData: FormData,
  billingCustomerId: string
) {
  return {
    billingCustomerId,
    name: String(formData.get('name') ?? ''),
    type: formText(formData, 'type'),
    status: formText(formData, 'status'),
    ownerUserId: formText(formData, 'ownerUserId'),
    primaryContactId: formText(formData, 'primaryContactId'),
    projectId: formText(formData, 'projectId'),
    projectRole: formText(formData, 'projectRole'),
    billingBasis: formText(formData, 'billingBasis'),
    currency: formText(formData, 'currency'),
    startsAt: formText(formData, 'startsAt'),
    targetEndAt: formText(formData, 'targetEndAt'),
    warrantyEndsAt: formText(formData, 'warrantyEndsAt'),
    coverageNotes: formText(formData, 'coverageNotes'),
  }
}

function renderShell(props: HostedPageProps, body: ReactNode): ReactNode {
  const error = firstParam(props.searchParams, 'error')
  return (
    <div className="space-y-6 p-6">
      {error ? <LoadError message={error} /> : null}
      {body}
    </div>
  )
}

function renderFailure<T>(
  props: HostedPageProps,
  loaded: Extract<CustomersLoaded<T>, { status: 'error' }>
): ReactNode {
  if (isModuleDisabledCode(loaded.code)) {
    return (
      <div className="p-6">
        <CustomersModuleDisabled message={loaded.message} />
      </div>
    )
  }
  return renderShell(props, <LoadError message={loaded.message} />)
}

export default async function CustomersOrgPage(
  props: CustomersOrgPageProps
): Promise<ReactNode> {
  if (!isCustomersModuleEnabled(props.enabledModules)) {
    return (
      <div className="p-6">
        <CustomersModuleDisabled />
      </div>
    )
  }

  const { path } = props

  if (path.length === 0) {
    return customersListPage(props)
  }

  if (path[0] === 'engagements') {
    if (path.length === 1) {
      return engagementsListPage(props)
    }
    if (path.length === 2 && path[1]) {
      return engagementDetailPage(props, path[1])
    }
  } else if (path[0] === 'requests') {
    if (path.length === 1) {
      return requestsInboxPage(props)
    }
    if (path.length === 2 && path[1]) {
      return requestDetailPage(props, path[1])
    }
  } else if (path[0] === 'change-orders') {
    if (path.length === 2 && path[1]) {
      return changeOrderDetailPage(props, path[1])
    }
  } else if (path[0] === 'approvals') {
    if (path.length === 1) {
      return approvalsCentrePage(props)
    }
  } else if (path[0] === 'agreements') {
    if (path.length === 1) {
      const result = await loadAgreements(props)
      if (result.status === 'error') {
        if (result.code === 'projects/forbidden')
          return renderShell(props, <LoadError message={result.message} />)
        return renderFailure(props, result)
      }
      const actionIds = idsFrom(props)
      async function createAgreementAction(formData: FormData) {
        'use server'
        return runPageAction(actionIds, agreementsRegisterHref(), (ctx) =>
          createAgreement(ctx, {
            billingCustomerId: String(formData.get('billingCustomerId') ?? ''),
            engagementId: String(formData.get('engagementId') ?? ''),
            type: String(formData.get('type') ?? ''),
            title: String(formData.get('title') ?? ''),
          })
        )
      }
      async function transitionAgreementAction(formData: FormData) {
        'use server'
        const status = parseEnum(
          [
            'draft',
            'internal_review',
            'sent',
            'superseded',
            'expired',
            'terminated',
          ] as const,
          formText(formData, 'status')
        )
        return runPageAction(actionIds, agreementsRegisterHref(), (ctx) =>
          status
            ? transitionAgreement(ctx, String(formData.get('id') ?? ''), status)
            : Promise.resolve({ ok: false, message: 'Select a status.' })
        )
      }
      async function startAgreementUpload(
        id: string,
        fileName: string,
        sizeBytes: number
      ) {
        'use server'
        try {
          const client = (
            await resolveActionClient(
              actionIds.organizationId,
              actionIds.userId
            )
          )?.client
          if (!client) return { error: 'Changes are not available.' } as const
          const result = await client.agreements.upload(
            actionIds.organizationId,
            id,
            { fileName, contentType: 'application/pdf', sizeBytes }
          )
          return result.error
            ? ({ error: customerErrorMessage(result.error) } as const)
            : ({ session: result.data } as const)
        } catch (error) {
          return { error: customerErrorMessage(error) } as const
        }
      }
      async function executeAgreementAction(id: string, sessionId: string) {
        'use server'
        return runPageAction(actionIds, agreementsRegisterHref(), (ctx) =>
          executeAgreement(ctx, id, sessionId)
        )
      }
      return renderShell(
        props,
        <AgreementsRegisterView
          agreements={result.data}
          onCreate={createAgreementAction}
          onTransition={transitionAgreementAction}
          onStartUpload={startAgreementUpload}
          onExecute={executeAgreementAction}
        />
      )
    }
  } else if (path[0] === 'documents' && path.length === 1) {
    const parsedType = documentSubjectTypeSchema.safeParse(
      firstParam(props.searchParams, 'subjectType') ?? 'customer'
    )
    const subjectType = parsedType.success ? parsedType.data : 'customer'
    const subjectId = firstParam(props.searchParams, 'subjectId')?.trim() ?? ''
    const result = subjectId
      ? await loadDocumentEntries(props, { subjectType, subjectId })
      : { status: 'ok' as const, data: [] }
    if (result.status === 'error') return renderFailure(props, result)
    const actionIds = idsFrom(props)
    const returnHref = `${documentRegisterHref()}?${new URLSearchParams({ subjectType, subjectId })}`
    async function createDocumentAction(formData: FormData) {
      'use server'
      const audience = documentAudienceSchema.safeParse(
        formData.get('audience')
      )
      return runPageAction(actionIds, returnHref, (ctx) =>
        createDocumentEntry(ctx, {
          subjectType,
          subjectId,
          title: String(formData.get('title') ?? ''),
          docType: String(formData.get('docType') ?? ''),
          vaultPointer: String(formData.get('vaultPointer') ?? '') || null,
          storageFileId: String(formData.get('storageFileId') ?? '') || null,
          projectsDocId: String(formData.get('projectsDocId') ?? '') || null,
          required: formChecked(formData, 'required'),
          ...(audience.success ? { audience: audience.data } : {}),
        })
      )
    }
    async function updateDocumentAction(formData: FormData) {
      'use server'
      const status = documentStatusSchema.safeParse(formData.get('status'))
      return runPageAction(actionIds, returnHref, (ctx) =>
        status.success
          ? updateDocumentEntry(ctx, String(formData.get('id') ?? ''), {
              status: status.data,
              required: formChecked(formData, 'required'),
            })
          : Promise.resolve({ ok: false, message: 'Select a status.' })
      )
    }
    async function deleteDocumentAction(formData: FormData) {
      'use server'
      return runPageAction(actionIds, returnHref, (ctx) =>
        deleteDocumentEntry(ctx, String(formData.get('id') ?? ''))
      )
    }
    return renderShell(
      props,
      <DocumentRegisterView
        entries={result.data}
        subjectType={subjectType}
        subjectId={subjectId}
        onCreate={createDocumentAction}
        onUpdate={updateDocumentAction}
        onDelete={deleteDocumentAction}
      />
    )
  } else if (path[0] === 'renewals' && path.length === 1) {
    return renewalsPage(props)
  } else if (path.length === 1 && path[0]) {
    return customerDetailPage(props, path[0])
  }

  return renderShell(
    props,
    <LoadError message="The requested Customers page was not found." />
  )
}

async function customersListPage(props: HostedPageProps): Promise<ReactNode> {
  const q = firstParam(props.searchParams, 'q')?.trim() || undefined
  const rawStatus = firstParam(props.searchParams, 'status')
    ?.trim()
    .toLowerCase()
  const statusView = await resolveListView(
    'customers.status',
    rawStatus,
    CUSTOMER_STATUS_VIEWS,
    'active'
  )
  const apiStatus =
    statusView.value === 'active'
      ? 'ACTIVE'
      : statusView.value === 'archived'
        ? 'ARCHIVED'
        : undefined

  const loaded = await loadCustomers(props, {
    ...(q ? { q } : {}),
    ...(apiStatus ? { status: apiStatus } : {}),
  })

  if (
    loaded.status === 'error' &&
    (loaded.code === 'projects/customers-billing-not-configured' ||
      loaded.code === 'projects/billing-unavailable')
  ) {
    const unavailable = loaded.code === 'projects/billing-unavailable'
    const retry = new URLSearchParams()
    if (q) retry.set('q', q)
    if (rawStatus) retry.set('status', rawStatus)
    return renderShell(props, (
      <section aria-labelledby="customers-title">
        <h1 className="text-title mb-4" id="customers-title">Customers</h1>
        <div role="status" className="space-y-2 rounded border p-6">
          <p className="font-medium">{unavailable
            ? 'Billing is temporarily unavailable'
            : 'The Billing customer directory is not configured'}</p>
          <p className="text-fg-muted">{unavailable
            ? 'Customer records could not be loaded. No customer records have been changed.'
            : 'Ask your workspace administrator to connect a Billing provider before using this directory.'}</p>
          {unavailable ? (
            <a className="underline" href={`/x/customers${retry.size ? `?${retry}` : ''}`}>Retry loading customers</a>
          ) : null}
        </div>
      </section>
    ))
  }

  if (loaded.status === 'error') {
    return renderFailure(props, loaded)
  }

  return renderShell(
    props,
    <CustomersListView
      customers={loaded.data}
      query={q}
      statusValue={statusView.value}
      explicitStatus={rawStatus}
      statusPreference={statusView.preference}
    />
  )
}

async function customerDetailPage(
  props: HostedPageProps,
  customerId: string
): Promise<ReactNode> {
  const [customerRes, projectOptions, accessRes] = await Promise.all([
    loadCustomerDetail(props, customerId),
    loadProjectOptions(props),
    loadContactAccess(props, { billingCustomerId: customerId }),
  ])

  if (customerRes.status === 'error') {
    return renderFailure(props, customerRes)
  }

  const actionIds = idsFrom(props)
  const returnHref = customerDetailHref(customerId)

  async function linkProject(formData: FormData) {
    'use server'
    return runPageAction(actionIds, returnHref, (ctx) =>
      linkProjectCustomer(ctx, {
        projectId: String(formData.get('projectId') ?? ''),
        billingCustomerId: customerId,
        role: formText(formData, 'role'),
        isPrimary: formChecked(formData, 'isPrimary'),
      })
    )
  }

  async function updateLink(formData: FormData) {
    'use server'
    return runPageAction(actionIds, returnHref, (ctx) =>
      updateProjectCustomerLink(ctx, {
        projectId: String(formData.get('projectId') ?? ''),
        linkId: String(formData.get('linkId') ?? ''),
        role: formText(formData, 'role'),
        isPrimary: formChecked(formData, 'isPrimary'),
      })
    )
  }

  async function unlinkProject(formData: FormData) {
    'use server'
    return runPageAction(actionIds, returnHref, (ctx) =>
      unlinkProjectCustomer(ctx, {
        projectId: String(formData.get('projectId') ?? ''),
        linkId: String(formData.get('linkId') ?? ''),
      })
    )
  }

  async function create(formData: FormData) {
    'use server'
    return runPageAction(actionIds, returnHref, (ctx) =>
      createEngagement(ctx, readCreateEngagementForm(formData, customerId))
    )
  }

  async function inviteContact(formData: FormData) {
    'use server'
    const [scopeType, ...rest] = String(formData.get('scope') ?? '').split(':')
    return runPageAction(actionIds, returnHref, (ctx) =>
      inviteContactAccess(ctx, {
        contactId: String(formData.get('contactId') ?? ''),
        billingCustomerId: customerId,
        scopeType,
        scopeId: rest.join(':'),
        capabilities: formData.getAll('capabilities').map(String),
      })
    )
  }

  async function updateContact(formData: FormData) {
    'use server'
    return runPageAction(actionIds, returnHref, (ctx) =>
      updateContactAccess(ctx, String(formData.get('accessId') ?? ''), {
        capabilities: formData.getAll('capabilities').map(String),
      })
    )
  }

  async function revokeContact(formData: FormData) {
    'use server'
    return runPageAction(actionIds, returnHref, (ctx) =>
      revokeContactAccess(ctx, String(formData.get('accessId') ?? ''))
    )
  }

  async function sendContactAccessLink(formData: FormData) {
    'use server'
    return runPageAction(actionIds, returnHref, (ctx) =>
      sendContactLink(ctx, String(formData.get('accessId') ?? ''))
    )
  }

  const customer = customerRes.data
  const contactAccessPanel =
    accessRes.status === 'ok' ? (
      <ContactAccessPanel
        billingCustomerId={customerId}
        access={accessRes.data}
        scopes={[
          ...customer.engagements.map((engagement) => ({
            scopeType: 'engagement' as const,
            scopeId: engagement.id,
            label: `Engagement: ${engagement.name}`,
          })),
          ...customer.projectLinks.map((link) => ({
            scopeType: 'project' as const,
            scopeId: link.projectId,
            label: `Project: ${recordDisplayName(link.project?.name, 'Unavailable', link.projectId)}`,
          })),
        ]}
        contacts={
          customer.primaryContact
            ? [
                {
                  id: customer.primaryContact.id,
                  name: formatContactName(customer.primaryContact),
                },
              ]
            : []
        }
        nowSeconds={Math.floor(Date.now() / 1000)}
        onInvite={inviteContact}
        onUpdate={updateContact}
        onRevoke={revokeContact}
        onSendLink={sendContactAccessLink}
      />
    ) : (
      <LoadError message={accessRes.message} />
    )

  return renderShell(
    props,
    <CustomerDetailView
      customer={customer}
      projects={projectOptions}
      defaultOwnerUserId={props.userId}
      onLinkProject={linkProject}
      onUpdateLink={updateLink}
      onUnlinkProject={unlinkProject}
      onCreateEngagement={create}
      contactAccessPanel={contactAccessPanel}
    />
  )
}

async function engagementsListPage(props: HostedPageProps): Promise<ReactNode> {
  const q = firstParam(props.searchParams, 'q')?.trim() || undefined
  const rawStatus = firstParam(props.searchParams, 'status')?.trim()
  const statusView = await resolveListView(
    'engagements.status',
    rawStatus,
    ENGAGEMENT_STATUS_VIEWS,
    'active'
  )
  const status =
    statusView.value === 'all'
      ? undefined
      : parseEnum(ENGAGEMENT_STATUSES, statusView.value)
  const type = parseEnum(
    ENGAGEMENT_TYPES,
    firstParam(props.searchParams, 'type')?.trim()
  )
  const billingCustomerId =
    firstParam(props.searchParams, 'billingCustomerId')?.trim() || undefined

  const [engagementsRes, customersRes, projectOptions] = await Promise.all([
    loadEngagements(props, {
      ...(q ? { q } : {}),
      ...(status ? { status } : {}),
      ...(type ? { type } : {}),
      ...(billingCustomerId ? { billingCustomerId } : {}),
    }),
    loadCustomers(props, { limit: 100 }),
    loadProjectOptions(props),
  ])

  if (engagementsRes.status === 'error') {
    return renderFailure(props, engagementsRes)
  }
  if (
    customersRes.status === 'error' &&
    isModuleDisabledCode(customersRes.code)
  ) {
    return renderFailure(props, customersRes)
  }

  const actionIds = idsFrom(props)
  const returnHref = engagementsListHref()

  async function create(formData: FormData) {
    'use server'
    return runPageAction(actionIds, returnHref, (ctx) =>
      createEngagement(
        ctx,
        readCreateEngagementForm(
          formData,
          String(formData.get('billingCustomerId') ?? '')
        )
      )
    )
  }

  return renderShell(
    props,
    <EngagementsListView
      engagements={engagementsRes.data}
      customers={customersRes.status === 'ok' ? customersRes.data : []}
      projects={projectOptions}
      defaultOwnerUserId={props.userId}
      statusValue={statusView.value}
      explicitStatus={rawStatus}
      statusPreference={statusView.preference}
      filters={{ q, type, billingCustomerId }}
      onCreateEngagement={create}
    />
  )
}

async function renewalsPage(props: HostedPageProps): Promise<ReactNode> {
  const kind = parseEnum(RENEWAL_KINDS, firstParam(props.searchParams, 'kind'))
  const rawWithinDays = firstParam(props.searchParams, 'withinDays')?.trim()
  const parsedDays = rawWithinDays ? Number(rawWithinDays) : NaN
  const withinDays =
    Number.isInteger(parsedDays) && parsedDays >= 1 && parsedDays <= 365
      ? parsedDays
      : 30
  const rawIncludeExpired = firstParam(
    props.searchParams,
    'includeExpired'
  )?.trim()
  const includeExpired =
    rawIncludeExpired !== undefined
      ? rawIncludeExpired === 'true' ||
        rawIncludeExpired === 'on' ||
        rawIncludeExpired === '1'
      : rawWithinDays !== undefined
        ? false
        : true

  const loaded = await loadRenewals(props, {
    ...(kind ? { kind } : {}),
    withinDays,
    includeExpired,
  })
  if (loaded.status !== 'ok') {
    if (isModuleDisabledCode(loaded.code)) {
      return renderFailure(props, loaded)
    }
    return renderShell(
      props,
      <>
        <CustomersSubnav active="renewals" />
        <LoadError message={loaded.message} />
      </>
    )
  }

  return renderShell(
    props,
    <WarrantyRenewalsView
      renewals={loaded.data}
      variant="org"
      filters={{ kind, withinDays, includeExpired }}
    />
  )
}

async function engagementDetailPage(
  props: HostedPageProps,
  engagementId: string
): Promise<ReactNode> {
  const [
    engagementRes,
    projectOptions,
    baselinesRes,
    changeOrdersRes,
    requestsRes,
    approvalsRes,
    deliverablesRes,
    closeReadinessRes,
    handoverRes,
    engagementRenewalsRes,
    changelogRes,
  ] = await Promise.all([
    loadEngagementDetail(props, engagementId),
    loadProjectOptions(props),
    loadEngagementBaselines(props, engagementId),
    loadEngagementChangeOrders(props, engagementId),
    loadEngagementRequests(props, engagementId),
    loadApprovals(props, { engagementId }),
    loadEngagementDeliverables(props, engagementId),
    loadEngagementCloseReadiness(props, engagementId),
    loadHandoverChecklist(props, engagementId),
    loadEngagementRenewals(props, engagementId),
    loadEngagementChangelog(props, engagementId),
  ])

  if (engagementRes.status === 'error') {
    return renderFailure(props, engagementRes)
  }
  if (
    deliverablesRes.status === 'error' &&
    deliverablesRes.code === 'projects/module-disabled'
  ) {
    return renderFailure(props, deliverablesRes)
  }
  if (
    baselinesRes.status === 'error' &&
    isModuleDisabledCode(baselinesRes.code)
  ) {
    return renderFailure(props, baselinesRes)
  }
  if (
    changeOrdersRes.status === 'error' &&
    isModuleDisabledCode(changeOrdersRes.code)
  ) {
    return renderFailure(props, changeOrdersRes)
  }
  if (
    requestsRes.status === 'error' &&
    isModuleDisabledCode(requestsRes.code)
  ) {
    return renderFailure(props, requestsRes)
  }
  if (
    approvalsRes.status === 'error' &&
    isModuleDisabledCode(approvalsRes.code)
  ) {
    return renderFailure(props, approvalsRes)
  }

  const actionIds = idsFrom(props)
  const returnHref = engagementDetailHref(engagementId)

  async function createDeliverableAction(formData: FormData) {
    'use server'
    return runPageAction(actionIds, returnHref, (ctx) =>
      createDeliverable(ctx, engagementId, {
        projectId: String(formData.get('projectId') ?? ''),
        name: String(formData.get('name') ?? ''),
        description: String(formData.get('description') ?? ''),
        goalId: String(formData.get('goalId') ?? ''),
        releaseId: String(formData.get('releaseId') ?? ''),
      })
    )
  }

  async function transition(formData: FormData) {
    'use server'
    return runPageAction(actionIds, returnHref, (ctx) =>
      transitionEngagement(ctx, engagementId, {
        status: String(formData.get('status') ?? ''),
        billingBasis: formText(formData, 'billingBasis'),
        currency: formText(formData, 'currency'),
        billingProjectId: formText(formData, 'billingProjectId'),
      })
    )
  }

  async function update(formData: FormData) {
    'use server'
    return runPageAction(actionIds, returnHref, (ctx) =>
      updateEngagement(ctx, engagementId, {
        name: formText(formData, 'name'),
        type: formText(formData, 'type'),
        ownerUserId: formText(formData, 'ownerUserId'),
        primaryContactId: formText(formData, 'primaryContactId'),
        billingProjectId: formText(formData, 'billingProjectId'),
        startsAt: formText(formData, 'startsAt'),
        targetEndAt: formText(formData, 'targetEndAt'),
        completedAt: formText(formData, 'completedAt'),
        warrantyEndsAt: formText(formData, 'warrantyEndsAt'),
        coverageNotes: formText(formData, 'coverageNotes'),
      })
    )
  }

  async function linkProject(formData: FormData) {
    'use server'
    return runPageAction(actionIds, returnHref, (ctx) =>
      linkEngagementProject(ctx, engagementId, {
        projectId: String(formData.get('projectId') ?? ''),
        role: formText(formData, 'role'),
      })
    )
  }

  async function unlinkProject(formData: FormData) {
    'use server'
    return runPageAction(actionIds, returnHref, (ctx) =>
      unlinkEngagementProject(
        ctx,
        engagementId,
        String(formData.get('projectId') ?? '')
      )
    )
  }

  async function createBaselineAction(formData: FormData) {
    'use server'
    return runPageAction(actionIds, returnHref, (ctx) =>
      createScopeBaseline(ctx, engagementId, {
        requirementIssueIds: formText(formData, 'requirementIssueIds'),
        deliverables: formText(formData, 'deliverables'),
        exclusions: formText(formData, 'exclusions'),
        assumptions: formText(formData, 'assumptions'),
        quoteId: formText(formData, 'quoteId'),
      })
    )
  }

  async function transitionDeliverableAction(formData: FormData) {
    'use server'
    const status = parseEnum(
      ['planned', 'in_progress', 'ready_for_review', 'rejected'] as const,
      formText(formData, 'status')
    )
    return runPageAction(actionIds, returnHref, (ctx) =>
      status
        ? transitionDeliverable(ctx, String(formData.get('id') ?? ''), status)
        : Promise.resolve({ ok: false, message: 'Select a status.' })
    )
  }

  async function startEvidenceUpload(
    id: string,
    fileName: string,
    contentType: DeliverableEvidenceContentType,
    sizeBytes: number
  ) {
    'use server'
    try {
      const client = (
        await resolveActionClient(actionIds.organizationId, actionIds.userId)
      )?.client
      if (!client) return { error: 'Changes are not available.' } as const
      const result = await client.deliverables.evidenceUpload(
        actionIds.organizationId,
        id,
        { fileName, contentType, sizeBytes }
      )
      return result.error
        ? ({ error: customerErrorMessage(result.error) } as const)
        : ({ session: result.data } as const)
    } catch (error) {
      return { error: customerErrorMessage(error) } as const
    }
  }

  async function completeEvidenceUpload(id: string, sessionId: string) {
    'use server'
    try {
      const client = (
        await resolveActionClient(actionIds.organizationId, actionIds.userId)
      )?.client
      if (!client) return { error: 'Changes are not available.' } as const
      const result = await client.deliverables.completeEvidence(
        actionIds.organizationId,
        id,
        { sessionId }
      )
      return result.error
        ? ({ error: customerErrorMessage(result.error) } as const)
        : ({ fileId: result.data.id } as const)
    } catch (error) {
      return { error: customerErrorMessage(error) } as const
    }
  }

  async function acceptDeliverableAction(
    id: string,
    subjectHash: string,
    fileId: string
  ) {
    'use server'
    return runPageAction(actionIds, returnHref, (ctx) =>
      acceptDeliverable(ctx, id, subjectHash, fileId)
    )
  }

  async function requestBaselineApprovalAction(formData: FormData) {
    'use server'
    return runPageAction(actionIds, returnHref, (ctx) =>
      requestApproval(ctx, {
        subjectType: String(formData.get('subjectType') ?? 'scope_baseline'),
        subjectId: String(formData.get('subjectId') ?? ''),
        kind: String(formData.get('kind') ?? 'client'),
        approverContactId: formText(formData, 'approverContactId'),
        subjectHash: formText(formData, 'subjectHash'),
      })
    )
  }

  async function createChangeOrderAction(formData: FormData) {
    'use server'
    return runPageAction(actionIds, returnHref, (ctx) =>
      createChangeOrder(ctx, engagementId, {
        fromBaselineId: String(formData.get('fromBaselineId') ?? ''),
        title: String(formData.get('title') ?? ''),
        issueIds: formText(formData, 'issueIds'),
        clientRequestIds: formText(formData, 'clientRequestIds'),
      })
    )
  }

  if (
    closeReadinessRes.status === 'error' &&
    isModuleDisabledCode(closeReadinessRes.code)
  ) {
    return renderFailure(props, closeReadinessRes)
  }
  if (
    handoverRes.status === 'error' &&
    isModuleDisabledCode(handoverRes.code)
  ) {
    return renderFailure(props, handoverRes)
  }
  if (
    engagementRenewalsRes.status === 'error' &&
    isModuleDisabledCode(engagementRenewalsRes.code)
  ) {
    return renderFailure(props, engagementRenewalsRes)
  }
  if (
    changelogRes.status === 'error' &&
    isModuleDisabledCode(changelogRes.code)
  ) {
    return renderFailure(props, changelogRes)
  }

  async function initializeHandoverAction(formData: FormData) {
    'use server'
    return runPageAction(actionIds, returnHref, (ctx) =>
      initializeHandoverChecklistAction(
        ctx,
        formText(formData, 'engagementId') ?? engagementId
      )
    )
  }

  async function createHandoverAction(formData: FormData) {
    'use server'
    return runPageAction(actionIds, returnHref, (ctx) =>
      createHandoverItemAction(ctx, engagementId, {
        category: String(formData.get('category') ?? ''),
        title: String(formData.get('title') ?? ''),
        vaultPointer: formText(formData, 'vaultPointer'),
        documentationUrl: formText(formData, 'documentationUrl'),
        projectsDocId: formText(formData, 'projectsDocId'),
        storageFileId: formText(formData, 'storageFileId'),
        notes: formText(formData, 'notes'),
        required: formChecked(formData, 'required'),
      })
    )
  }

  async function updateHandoverAction(formData: FormData) {
    'use server'
    const itemId = String(formData.get('itemId') ?? '')
    const rawStatus = formData.get('status')
    return runPageAction(actionIds, returnHref, (ctx) =>
      updateHandoverItemAction(ctx, itemId, {
        status: typeof rawStatus === 'string' ? rawStatus : undefined,
        vaultPointer: formData.has('vaultPointer')
          ? String(formData.get('vaultPointer') ?? '')
          : undefined,
        documentationUrl: formData.has('documentationUrl')
          ? String(formData.get('documentationUrl') ?? '')
          : undefined,
        required: formChecked(formData, 'required'),
        notes: formData.has('notes')
          ? String(formData.get('notes') ?? '')
          : undefined,
      })
    )
  }

  async function deleteHandoverAction(formData: FormData) {
    'use server'
    return runPageAction(actionIds, returnHref, (ctx) =>
      deleteHandoverItemAction(ctx, String(formData.get('itemId') ?? ''))
    )
  }

  async function requestHandoverApproval(formData: FormData) {
    'use server'
    return runPageAction(actionIds, returnHref, (ctx) =>
      requestHandoverApprovalAction(ctx, {
        engagementId: formText(formData, 'engagementId') ?? engagementId,
        handoverHash: String(formData.get('handoverHash') ?? ''),
        kind: formText(formData, 'kind'),
        approverContactId: formText(formData, 'approverContactId'),
      })
    )
  }

  async function decideHandoverApproval(formData: FormData) {
    'use server'
    return runPageAction(actionIds, returnHref, (ctx) =>
      decideHandoverApprovalAction(
        ctx,
        String(formData.get('approvalId') ?? ''),
        {
          decision: String(formData.get('decision') ?? ''),
          method: String(formData.get('method') ?? ''),
          evidenceFileId: formText(formData, 'evidenceFileId'),
          exceptions: formText(formData, 'exceptions'),
        }
      )
    )
  }

  async function closeEngagement(formData: FormData) {
    'use server'
    return runPageAction(actionIds, returnHref, (ctx) =>
      closeEngagementAction(
        ctx,
        formText(formData, 'engagementId') ?? engagementId
      )
    )
  }

  return renderShell(
    props,
    <>
      <EngagementDetailView
        engagement={engagementRes.data}
        projects={projectOptions}
        baselines={baselinesRes.status === 'ok' ? baselinesRes.data : []}
        changeOrders={
          changeOrdersRes.status === 'ok' ? changeOrdersRes.data : []
        }
        requests={requestsRes.status === 'ok' ? requestsRes.data : []}
        approvals={approvalsRes.status === 'ok' ? approvalsRes.data : []}
        deliverablesContent={
          deliverablesRes.status === 'ok' ? (
            <DeliverablesBoard
              deliverables={deliverablesRes.data}
              projects={engagementRes.data.projects}
              onCreate={createDeliverableAction}
              onTransition={transitionDeliverableAction}
              onStartEvidence={startEvidenceUpload}
              onCompleteEvidence={completeEvidenceUpload}
              onAccept={acceptDeliverableAction}
            />
          ) : (
            <LoadError message={deliverablesRes.message} />
          )
        }
        onTransition={transition}
        onUpdate={update}
        onLinkProject={linkProject}
        onUnlinkProject={unlinkProject}
        onCreateBaseline={createBaselineAction}
        onRequestBaselineApproval={requestBaselineApprovalAction}
        onCreateChangeOrder={createChangeOrderAction}
      />
      <div className="mt-6 space-y-6">
        {closeReadinessRes.status === 'ok' ? (
          <CloseEngagementPanel
            engagement={engagementRes.data}
            closeReadiness={closeReadinessRes.data}
            onTransition={transition}
            onCloseEngagement={closeEngagement}
          />
        ) : (
          <LoadError message={closeReadinessRes.message} />
        )}
        {handoverRes.status === 'ok' ? (
          <HandoverChecklistView
            checklist={handoverRes.data}
            onInitialize={initializeHandoverAction}
            onCreateItem={createHandoverAction}
            onUpdateItem={updateHandoverAction}
            onDeleteItem={deleteHandoverAction}
            onRequestApproval={requestHandoverApproval}
            onDecideApproval={decideHandoverApproval}
          />
        ) : (
          <LoadError message={handoverRes.message} />
        )}
        {engagementRenewalsRes.status === 'ok' ? (
          <WarrantyRenewalsView
            renewals={engagementRenewalsRes.data}
            engagement={engagementRes.data}
            variant="engagement"
          />
        ) : (
          <LoadError message={engagementRenewalsRes.message} />
        )}
        {changelogRes.status === 'ok' ? (
          <ClientChangelogView changelog={changelogRes.data} />
        ) : (
          <LoadError message={changelogRes.message} />
        )}
      </div>
    </>
  )
}

async function requestsInboxPage(props: HostedPageProps): Promise<ReactNode> {
  const disposition = parseEnum(
    CLIENT_REQUEST_DISPOSITIONS,
    firstParam(props.searchParams, 'disposition')
  )
  const classification = parseEnum(
    CLIENT_REQUEST_CLASSIFICATIONS,
    firstParam(props.searchParams, 'classification')
  )
  const engagementId =
    firstParam(props.searchParams, 'engagementId')?.trim() || undefined
  const billingCustomerId =
    firstParam(props.searchParams, 'billingCustomerId')?.trim() || undefined

  const [requestsRes, customersRes, engagementsRes, projectOptions] =
    await Promise.all([
      loadRequests(props, {
        ...(disposition ? { disposition } : {}),
        ...(classification ? { classification } : {}),
        ...(engagementId ? { engagementId } : {}),
        ...(billingCustomerId ? { billingCustomerId } : {}),
      }),
      loadCustomers(props),
      loadEngagements(props),
      loadProjectOptions(props),
    ])

  if (requestsRes.status === 'error') {
    return renderFailure(props, requestsRes)
  }
  if (
    customersRes.status === 'error' &&
    isModuleDisabledCode(customersRes.code)
  ) {
    return renderFailure(props, customersRes)
  }
  if (
    engagementsRes.status === 'error' &&
    isModuleDisabledCode(engagementsRes.code)
  ) {
    return renderFailure(props, engagementsRes)
  }

  const actionIds = idsFrom(props)
  const returnHref = requestsInboxHref()

  async function createDirectAction(formData: FormData) {
    'use server'
    return runPageAction(actionIds, returnHref, (ctx) =>
      createDirectClientRequest(ctx, {
        billingCustomerId: String(formData.get('billingCustomerId') ?? ''),
        subject: String(formData.get('subject') ?? ''),
        body: String(formData.get('body') ?? ''),
        requesterContactId: formText(formData, 'requesterContactId'),
        engagementId: formText(formData, 'engagementId'),
        projectId: formText(formData, 'projectId'),
        classification: formText(formData, 'classification'),
      })
    )
  }

  async function intakeCrmAction(formData: FormData) {
    'use server'
    return runPageAction(actionIds, returnHref, (ctx) =>
      intakeCrmClientRequest(ctx, {
        crmRequestId: String(formData.get('crmRequestId') ?? ''),
        billingCustomerId: formText(formData, 'billingCustomerId'),
        engagementId: formText(formData, 'engagementId'),
        projectId: formText(formData, 'projectId'),
        classification: formText(formData, 'classification'),
      })
    )
  }

  return renderShell(
    props,
    <RequestsInboxView
      requests={requestsRes.data}
      customers={customersRes.status === 'ok' ? customersRes.data : []}
      engagements={engagementsRes.status === 'ok' ? engagementsRes.data : []}
      projects={projectOptions}
      filters={{
        ...(disposition ? { disposition } : {}),
        ...(classification ? { classification } : {}),
        ...(engagementId ? { engagementId } : {}),
        ...(billingCustomerId ? { billingCustomerId } : {}),
      }}
      onCreateDirectRequest={createDirectAction}
      onIntakeCrmRequest={intakeCrmAction}
    />
  )
}

async function requestDetailPage(
  props: HostedPageProps,
  requestId: string
): Promise<ReactNode> {
  const [requestRes, triageRes, engagementsRes, projectOptions] =
    await Promise.all([
      loadRequestDetail(props, requestId),
      loadRequestTriageContext(props, requestId),
      loadEngagements(props),
      loadProjectOptions(props),
    ])

  if (requestRes.status === 'error') {
    return renderFailure(props, requestRes)
  }
  const request = requestRes.data
  if (triageRes.status === 'error' && isModuleDisabledCode(triageRes.code)) {
    return renderFailure(props, triageRes)
  }
  if (
    engagementsRes.status === 'error' &&
    isModuleDisabledCode(engagementsRes.code)
  ) {
    return renderFailure(props, engagementsRes)
  }

  let engagementBaselines = [] as Extract<
    Awaited<ReturnType<typeof loadEngagementBaselines>>,
    { status: 'ok' }
  >['data']
  if (request.engagementId) {
    const baselinesRes = await loadEngagementBaselines(
      props,
      request.engagementId
    )
    if (
      baselinesRes.status === 'error' &&
      isModuleDisabledCode(baselinesRes.code)
    ) {
      return renderFailure(props, baselinesRes)
    }
    if (baselinesRes.status === 'ok') {
      engagementBaselines = baselinesRes.data
    }
  }

  const actionIds = idsFrom(props)
  const returnHref = requestDetailHref(requestId)

  async function updateRequestAction(formData: FormData) {
    'use server'
    return runPageAction(actionIds, returnHref, (ctx) =>
      updateClientRequest(ctx, requestId, {
        subject: formText(formData, 'subject'),
        body: formText(formData, 'body'),
        requesterContactId: formText(formData, 'requesterContactId'),
        engagementId: formText(formData, 'engagementId'),
        projectId: formText(formData, 'projectId'),
        classification: formText(formData, 'classification'),
      })
    )
  }

  async function runTriageAction(_formData: FormData) {
    'use server'
    return runPageAction(actionIds, returnHref, (ctx) =>
      runClientRequestTriage(ctx, requestId)
    )
  }

  async function decideDispositionAction(formData: FormData) {
    'use server'
    return runPageAction(actionIds, returnHref, (ctx) =>
      decideClientRequestDisposition(ctx, requestId, {
        disposition: String(formData.get('disposition') ?? ''),
        duplicateOfId: formText(formData, 'duplicateOfId'),
        changeOrderId: formText(formData, 'changeOrderId'),
        engagementId: formText(formData, 'engagementId'),
      })
    )
  }

  async function createChangeOrderFromRequestAction(formData: FormData) {
    'use server'
    const targetEngagementId = String(
      formData.get('engagementId') ?? request.engagementId ?? ''
    )
    return runPageAction(actionIds, returnHref, (ctx) =>
      createChangeOrder(ctx, targetEngagementId, {
        fromBaselineId: String(formData.get('fromBaselineId') ?? ''),
        title: String(formData.get('title') ?? ''),
        clientRequestIds: formText(formData, 'clientRequestIds') ?? requestId,
      })
    )
  }

  return renderShell(
    props,
    <RequestDetailView
      request={request}
      triageContext={triageRes.status === 'ok' ? triageRes.data : null}
      engagements={engagementsRes.status === 'ok' ? engagementsRes.data : []}
      projects={projectOptions}
      engagementBaselines={engagementBaselines}
      onUpdateRequest={updateRequestAction}
      onRunTriage={runTriageAction}
      onDecideDisposition={decideDispositionAction}
      onCreateChangeOrder={createChangeOrderFromRequestAction}
    />
  )
}

async function changeOrderDetailPage(
  props: HostedPageProps,
  changeOrderId: string
): Promise<ReactNode> {
  const [coRes, estimateRes, approvalsRes] = await Promise.all([
    loadChangeOrderDetail(props, changeOrderId),
    loadChangeOrderEstimateContext(props, changeOrderId),
    loadApprovals(props, {
      subjectType: 'change_order',
      subjectId: changeOrderId,
    }),
  ])

  if (coRes.status === 'error') {
    return renderFailure(props, coRes)
  }
  if (
    estimateRes.status === 'error' &&
    isModuleDisabledCode(estimateRes.code)
  ) {
    return renderFailure(props, estimateRes)
  }
  if (
    approvalsRes.status === 'error' &&
    isModuleDisabledCode(approvalsRes.code)
  ) {
    return renderFailure(props, approvalsRes)
  }

  const [engagementRes, baselinesRes, delegationRes] = await Promise.all([
    loadEngagementDetail(props, coRes.data.engagementId),
    loadEngagementBaselines(props, coRes.data.engagementId),
    checkIssuesDelegation(props, coRes.data.issueIds),
  ])

  if (
    engagementRes.status === 'error' &&
    isModuleDisabledCode(engagementRes.code)
  ) {
    return renderFailure(props, engagementRes)
  }
  if (
    baselinesRes.status === 'error' &&
    isModuleDisabledCode(baselinesRes.code)
  ) {
    return renderFailure(props, baselinesRes)
  }
  if (
    delegationRes.status === 'error' &&
    isModuleDisabledCode(delegationRes.code)
  ) {
    return renderFailure(props, delegationRes)
  }

  const actionIds = idsFrom(props)
  const returnHref = changeOrderDetailHref(changeOrderId)

  async function updateChangeOrderAction(formData: FormData) {
    'use server'
    return runPageAction(actionIds, returnHref, (ctx) =>
      updateChangeOrder(ctx, changeOrderId, {
        title: formText(formData, 'title'),
        effortLow: formText(formData, 'effortLow'),
        effortHigh: formText(formData, 'effortHigh'),
        scheduleImpact: formText(formData, 'scheduleImpact'),
        quoteId: formText(formData, 'quoteId'),
        scopeChanges: formText(formData, 'scopeChanges'),
        risks: formText(formData, 'risks'),
        dependenciesOnClient: formText(formData, 'dependenciesOnClient'),
        openQuestions: formText(formData, 'openQuestions'),
      })
    )
  }

  async function runEstimateAction(_formData: FormData) {
    'use server'
    return runPageAction(actionIds, returnHref, (ctx) =>
      runChangeOrderEstimate(ctx, changeOrderId)
    )
  }

  async function transitionChangeOrderAction(formData: FormData) {
    'use server'
    return runPageAction(actionIds, returnHref, (ctx) =>
      transitionChangeOrder(
        ctx,
        changeOrderId,
        String(formData.get('status') ?? '')
      )
    )
  }

  async function linkIssuesAction(formData: FormData) {
    'use server'
    return runPageAction(actionIds, returnHref, (ctx) =>
      linkChangeOrderIssues(ctx, changeOrderId, {
        issueIds: String(formData.get('issueIds') ?? ''),
        mode: formText(formData, 'mode'),
      })
    )
  }

  async function createQuoteAction(formData: FormData) {
    'use server'
    return runPageAction(actionIds, returnHref, (ctx) =>
      createChangeOrderQuote(ctx, changeOrderId, {
        description: formText(formData, 'description'),
        quantity: formText(formData, 'quantity'),
        unitAmount: formText(formData, 'unitAmount'),
        currency: formText(formData, 'currency'),
        priceId: formText(formData, 'priceId'),
        itemId: formText(formData, 'itemId'),
        notes: formText(formData, 'notes'),
        terms: formText(formData, 'terms'),
        replace: formChecked(formData, 'replace'),
      })
    )
  }

  async function requestApprovalAction(formData: FormData) {
    'use server'
    return runPageAction(actionIds, returnHref, (ctx) =>
      requestApproval(ctx, {
        subjectType: String(formData.get('subjectType') ?? 'change_order'),
        subjectId: String(formData.get('subjectId') ?? changeOrderId),
        kind: String(formData.get('kind') ?? 'internal'),
        approverContactId: formText(formData, 'approverContactId'),
        subjectHash: formText(formData, 'subjectHash'),
      })
    )
  }

  async function promoteToBaselineAction(formData: FormData) {
    'use server'
    return runPageAction(actionIds, returnHref, (ctx) =>
      promoteChangeOrderToBaseline(ctx, changeOrderId, {
        requirementIssueIds: formText(formData, 'requirementIssueIds'),
        removeIssueIds: formText(formData, 'removeIssueIds'),
        linkChangeOrderApproval: formChecked(
          formData,
          'linkChangeOrderApproval'
        ),
      })
    )
  }

  return renderShell(
    props,
    <ChangeOrderEditorView
      changeOrder={coRes.data}
      engagement={engagementRes.status === 'ok' ? engagementRes.data : null}
      baselines={baselinesRes.status === 'ok' ? baselinesRes.data : []}
      estimatorContext={estimateRes.status === 'ok' ? estimateRes.data : null}
      delegation={delegationRes.status === 'ok' ? delegationRes.data : null}
      approvals={approvalsRes.status === 'ok' ? approvalsRes.data : []}
      onUpdateChangeOrder={updateChangeOrderAction}
      onRunEstimate={runEstimateAction}
      onTransitionChangeOrder={transitionChangeOrderAction}
      onLinkIssues={linkIssuesAction}
      onCreateQuote={createQuoteAction}
      onRequestApproval={requestApprovalAction}
      onPromoteToBaseline={promoteToBaselineAction}
    />
  )
}

async function approvalsCentrePage(props: HostedPageProps): Promise<ReactNode> {
  const decision = parseEnum(
    APPROVAL_DECISIONS,
    firstParam(props.searchParams, 'decision')
  )
  const subjectType = parseEnum(
    APPROVAL_SUBJECT_TYPES,
    firstParam(props.searchParams, 'subjectType')
  )
  const kind = parseEnum(APPROVAL_KINDS, firstParam(props.searchParams, 'kind'))
  const engagementId =
    firstParam(props.searchParams, 'engagementId')?.trim() || undefined

  const [approvalsRes, engagementsRes] = await Promise.all([
    loadApprovals(props, {
      ...(decision ? { decision } : {}),
      ...(subjectType ? { subjectType } : {}),
      ...(kind ? { kind } : {}),
      ...(engagementId ? { engagementId } : {}),
    }),
    loadEngagements(props),
  ])

  if (approvalsRes.status === 'error') {
    return renderFailure(props, approvalsRes)
  }
  if (
    engagementsRes.status === 'error' &&
    isModuleDisabledCode(engagementsRes.code)
  ) {
    return renderFailure(props, engagementsRes)
  }

  const actionIds = idsFrom(props)
  const returnHref = approvalsCentreHref()

  async function createApprovalAction(formData: FormData) {
    'use server'
    return runPageAction(actionIds, returnHref, (ctx) =>
      requestApproval(ctx, {
        subjectType: String(formData.get('subjectType') ?? ''),
        subjectId: String(formData.get('subjectId') ?? ''),
        kind: String(formData.get('kind') ?? ''),
        approverContactId: formText(formData, 'approverContactId'),
      })
    )
  }

  async function decideApprovalAction(formData: FormData) {
    'use server'
    return runPageAction(actionIds, returnHref, (ctx) =>
      decideApproval(ctx, String(formData.get('approvalId') ?? ''), {
        decision: String(formData.get('decision') ?? ''),
        method: String(formData.get('method') ?? ''),
        exceptions: formText(formData, 'exceptions'),
        evidenceFileId: formText(formData, 'evidenceFileId'),
        approverContactId: formText(formData, 'approverContactId'),
      })
    )
  }

  return renderShell(
    props,
    <ApprovalsCentreView
      approvals={approvalsRes.data}
      engagements={engagementsRes.status === 'ok' ? engagementsRes.data : []}
      filters={{
        ...(decision ? { decision } : {}),
        ...(subjectType ? { subjectType } : {}),
        ...(kind ? { kind } : {}),
        ...(engagementId ? { engagementId } : {}),
      }}
      onCreateApproval={createApprovalAction}
      onDecideApproval={decideApprovalAction}
    />
  )
}
