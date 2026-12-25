import { recordDisplayName } from '@/lib/records/display-name'
import type { ReactNode } from 'react'
import { notFound } from 'next/navigation'
import type { HostedPageProps } from '@/app-host/extension-types'
import { ClientChangelogView } from '../customers/client-changelog-view.js'
import { CloseEngagementPanel } from '../customers/close-engagement-panel.js'
import { HandoverChecklistView } from '../customers/handover-checklist-view.js'
import { WarrantyRenewalsView } from '../customers/warranty-renewals-view.js'
import { DeliverablesBoard } from '../customers/deliverables-board.js'
import type { DeliverableEvidenceContentType } from '@876/projects/customers'
import { ChangeOrderEditorView } from '../customers/change-order-editor-view.js'
import { formatContactName } from '../customers/constants.js'
import { ContactAccessPanel } from '../customers/contact-access-panel.js'
import { CustomerDetailView } from '../customers/customer-detail-view.js'
import { EngagementDetailView } from '../customers/engagement-detail-view.js'
import {
  CustomersModuleDisabled,
  isCustomersModuleEnabled,
  isModuleDisabledCode,
} from '../customers/module-gate.js'
import { RequestDetailView } from '../customers/request-detail-view.js'
import {
  createDeliverable,
  createChangeOrder,
  createChangeOrderQuote,
  createEngagement,
  createScopeBaseline,
  acceptDeliverable,
  decideClientRequestDisposition,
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
import {
  isMissingRecord,
  loadCustomerRecord,
  loadEngagementRecord,
} from '../data/record-loaders.js'
import { customerErrorMessage } from '../data/loaders.js'
import {
  changeOrderDetailHref,
  customerDetailHref,
  engagementDetailHref,
  requestDetailHref,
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
} from '../data/loaders.js'
import {
  checkIssuesDelegation,
  type CustomersLoaded,
  loadApprovals,
  loadEngagementDeliverables,
  loadChangeOrderDetail,
  loadChangeOrderEstimateContext,
  loadContactAccess,
  loadEngagementBaselines,
  loadEngagementChangeOrders,
  loadEngagementDetail,
  loadEngagementRequests,
  loadEngagements,
  loadProjectOptions,
  loadRequestDetail,
  loadRequestTriageContext,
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

  // The lists of this section have routes of their own.
  const [section, id] = props.path
  if (props.path.length === 1 && section)
    return customerDetailPage(props, section)
  if (props.path.length === 2 && id) {
    if (section === 'engagements') return engagementDetailPage(props, id)
    if (section === 'requests') return requestDetailPage(props, id)
    if (section === 'change-orders') return changeOrderDetailPage(props, id)
  }

  return renderShell(
    props,
    <LoadError message="The requested Customers page was not found." />
  )
}

async function customerDetailPage(
  props: HostedPageProps,
  customerId: string
): Promise<ReactNode> {
  const [customerRes, projectOptions, accessRes] = await Promise.all([
    loadCustomerRecord(customerId),
    loadProjectOptions(props),
    loadContactAccess(props, { billingCustomerId: customerId }),
  ])

  if (customerRes.status === 'error') {
    if (isMissingRecord(customerRes.code)) notFound()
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
    loadEngagementRecord(engagementId),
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
    if (isMissingRecord(engagementRes.code)) notFound()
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
