import { createCustomersRouter, type CustomersRouterDependencies } from './customers.routes.js'
import type { CustomersRouterMount } from './kernel/host.js'

export { createAgreementsService, type AgreementsService } from './agreements.service.js'
export { mountAgreementRoutes } from './agreements.routes.js'
export { createDeliverablesService, type DeliverablesService } from './deliverables.service.js'
export {
  hasUnacceptedDeliverables,
  listUnacceptedDeliverables,
  type ListUnacceptedDeliverablesClient,
  type UnacceptedDeliverableSummary,
} from './deliverables.repository.js'
export { mountDeliverableRoutes } from './deliverables.routes.js'
export { serializeAgreement } from './agreements.serializers.js'
export * from './agreements.schemas.js'

export {
  canonicalJson,
  hashAgreementSubject,
  hashChangeOrderSubject,
  hashDeliverableSubject,
  hashHandoverSubject,
  hashScopeBaselineSnapshot,
  hashScopeBaselineSubject,
  sha256BytesHex,
  sha256Hex,
  type AgreementSubjectInput,
  type ChangeOrderSubjectInput,
  type DeliverableSubjectInput,
  type HandoverChecklistItemSubjectInput,
  type HandoverSubjectInput,
  type ScopeBaselineDeliverableSnapshot,
  type ScopeBaselineRequirementSnapshot,
  type ScopeBaselineSnapshot,
  type ScopeBaselineSubjectInput,
} from './kernel/hash.js'

export {
  createBillingProject,
  createBillingQuote,
  listBillingCustomers,
  listBillingQuotes,
  lookupBillingCustomersMap,
  listBillingInvoices,
  retrieveBillingContact,
  retrieveBillingCustomer,
  retrieveBillingProject,
  retrieveBillingQuote,
  sendBillingQuote,
  verifyBillingContactIfInspectable,
  type CustomersBilling,
  type CustomersBillingClient,
  type CustomersBillingCreateOptions,
  type CustomersBillingCustomer,
  type CustomersBillingCustomerContact,
  type CustomersBillingCustomerList,
  type CustomersBillingCustomerListParams,
  type CustomersBillingCustomersOperations,
  type CustomersBillingError,
  type CustomersBillingInvoice,
  type CustomersBillingInvoiceList,
  type CustomersBillingInvoiceStatus,
  type CustomersBillingInvoicesOperations,
  type CustomersBillingProject,
  type CustomersBillingProjectCreateParams,
  type CustomersBillingProjectsOperations,
  type CustomersBillingQuote,
  type CustomersBillingQuoteCreateParams,
  type CustomersBillingQuoteLineCreateParams,
  type CustomersBillingQuoteList,
  type CustomersBillingQuoteListParams,
  type CustomersBillingQuoteStatus,
  type CustomersBillingQuotesOperations,
  type CustomersBillingResult,
} from './billing.js'

export {
  isCrmCustomerNotFoundError,
  isCrmRequestNotFoundError,
  listCrmRequestNotes,
  resolveCrmBillingCustomerId,
  retrieveCrmRequest,
  type CustomersCrm,
  type CustomersCrmCustomer,
  type CustomersCrmError,
  type CustomersCrmNote,
  type CustomersCrmNoteList,
  type CustomersCrmRequest,
  type CustomersCrmRequestNoteListOptions,
  type CustomersCrmRequestRetrieveOptions,
  type CustomersCrmResult,
} from './crm.js'

export {
  resolveDocsPage,
  resolveGoal,
  resolveGoalsMap,
  resolveIssue,
  resolveIssuesByIds,
  resolveIssuesWithAcceptance,
  resolveProject,
  resolveProjectsMap,
  resolveRelease,
  resolveReleasesMap,
  resolveReleaseIssues,
  resolveTenant,
  type HostDocsPage,
  type HostGoal,
  type HostIssue,
  type HostIssueAcceptanceCriterion,
  type HostIssuesPrisma,
  type HostIssueWithAcceptance,
  type HostProject,
  type HostReadsPrisma,
  type HostRelease,
  type HostTenant,
} from './host-reads.js'

export {
  buildCustomerAppFileCaller,
  completeCustomerUploadSession,
  createCustomerFileReadUrl,
  createCustomerResourceLink,
  createCustomerUploadSession,
  CUSTOMER_UPLOAD_ROUTE_KEYS,
  CUSTOMER_UPLOAD_ROUTE_POLICIES,
  CUSTOMER_UPLOAD_ROUTES,
  getCustomerUploadRoutePolicy,
  isAppArbitratedUploadRoute,
  isCustomerUploadRouteKey,
  listCustomerResourceLinks,
  PROJECTS_CUSTOMERS_SOURCE_APP_ID,
  retrieveCustomerStorageFile,
  selectCustomerDocumentUploadRoute,
  selectCustomerUploadRoute,
  validateCustomerFileReadCaller,
  type CustomerDocumentAudience,
  type CustomersStorage,
  type CustomersStorageProvider,
  type CustomersStorageAudience,
  type CustomersStorageCategory,
  type CustomersStorageError,
  type CustomersStorageFile,
  type CustomersStorageFileCallerAssertion,
  type CustomersStorageOwnerType,
  type CustomersStorageReadUrl,
  type CustomersStorageResourceLink,
  type CustomersStorageResourceLinkCreateParams,
  type CustomersStorageResourceLinkListParams,
  type CustomersStorageResult,
  type CustomersStorageUploadCreateParams,
  type CustomersStorageUploadSession,
  type CustomerUploadPurpose,
  type CustomerUploadRouteKey,
  type CustomerUploadRoutePolicy,
} from './storage.js'

export {
  BILLING_BASES,
  CUSTOMER_PROJECT_ROLES,
  ENGAGEMENT_PROJECT_ROLES,
  ENGAGEMENT_STATUSES,
  ENGAGEMENT_TYPES,
  type BillingBasis,
  type CreateEngagementInput,
  type CustomerProjectRole,
  type EngagementProjectRole,
  type EngagementStatus,
  type EngagementType,
  type LinkEngagementProjectInput,
  type LinkProjectCustomerInput,
  type ListCustomerLinksQuery,
  type ListCustomersQuery,
  type ListEngagementsQuery,
  type TransitionEngagementInput,
  type UpdateEngagementInput,
  type UpdateProjectCustomerLinkInput,
} from './customers.schemas.js'

export type {
  BillingContactRefDto,
  CloseReadinessBlockingCode,
  CloseReadinessBlockingReasonDto,
  CloseReadinessDeliverableDto,
  CloseReadinessHandoverItemDto,
  CloseReadinessPendingRequestDto,
  CustomerBillingRefDto,
  CustomerDetailDto,
  CustomerProjectLinkDto,
  CustomerProjectSummary,
  CustomerSummaryDto,
  EngagementCloseReadinessDto,
  EngagementDto,
  EngagementProjectDto,
} from './customers.serializers.js'

export {
  BILLABLE_ENGAGEMENT_STATUSES,
  createCustomersService,
  ENGAGEMENT_TRANSITIONS,
  INITIAL_ENGAGEMENT_STATUSES,
  type CustomersService,
  type CustomersServiceDeps,
  type CustomersTransitionGates,
  type UnlinkResult,
} from './customers.service.js'

export {
  ensureRequirementWorkItemType,
  ensureRequirementWorkItemTypeForOrganization,
  REQUIREMENT_WORK_ITEM_TYPE_DEFAULTS,
  type CustomersBootstrapResult,
  type RequirementWorkItemTypeRecord,
} from './requirement-seed.js'


export {
  CLIENT_REQUEST_CLASSIFICATIONS,
  CLIENT_REQUEST_DISPOSITIONS,
  createClientRequestSchema,
  DECIDED_CLIENT_REQUEST_DISPOSITIONS,
  decideClientRequestDispositionSchema,
  intakeCrmRequestSchema,
  listClientRequestsQuerySchema,
  updateClientRequestSchema,
  type ClientRequestClassification,
  type ClientRequestDisposition,
  type CreateClientRequestInput,
  type DecidedClientRequestDisposition,
  type DecideClientRequestDispositionInput,
  type IntakeCrmRequestInput,
  type ListClientRequestsQueryInput,
  type ParsedCreateClientRequestInput,
  type ParsedDecideClientRequestDispositionInput,
  type ParsedIntakeCrmRequestInput,
  type ParsedListClientRequestsQuery,
  type ParsedUpdateClientRequestInput,
  type UpdateClientRequestInput,
} from './requests.schemas.js'

export {
  serializeClientRequest,
  type ClientRequestDetailDto,
  type ClientRequestDto,
  type ClientRequestIntakeResult,
  type SerializeClientRequestExtras,
} from './requests.serializers.js'

export {
  hasPendingClientRequests,
  type HasPendingClientRequestsClient,
} from './requests.repository.js'

export {
  createClientRequestsService,
  type ClientRequestsService,
  type ClientRequestsServiceDeps,
} from './requests.service.js'

export { mountClientRequestRoutes } from './requests.routes.js'

export {
  APPROVED_CHANGE_ORDER_STATUSES,
  billingQuoteLineInputSchema,
  CHANGE_ORDER_STATUSES,
  changeOrderEffortEstimateSchema,
  changeOrderImpactInputSchema,
  changeOrderImpactSchema,
  changeOrderScopeChangeItemSchema,
  createChangeOrderQuoteSchema,
  createChangeOrderSchema,
  createScopeBaselineSchema,
  delegationCheckSchema,
  EDITABLE_CHANGE_ORDER_STATUSES,
  EMPTY_CHANGE_ORDER_IMPACT,
  linkChangeOrderIssuesSchema,
  listChangeOrdersQuerySchema,
  listScopeBaselinesQuerySchema,
  promoteChangeOrderToBaselineSchema,
  SCOPE_CHANGE_KINDS,
  scopeBaselineDeliverableSnapshotSchema,
  scopeBaselinePriceReferenceSchema,
  scopeBaselineRequirementSnapshotSchema,
  scopeBaselineSnapshotSchema,
  transitionChangeOrderSchema,
  updateChangeOrderSchema,
  updateScopeBaselineSchema,
  type BillingQuoteLineInput,
  type ChangeOrderImpact,
  type ChangeOrderImpactInput,
  type ChangeOrderStatus,
  type CreateChangeOrderInput,
  type CreateChangeOrderQuoteInput,
  type CreateScopeBaselineInput,
  type DelegationCheckInput,
  type LinkChangeOrderIssuesInput,
  type ListChangeOrdersQuery,
  type ListScopeBaselinesQuery,
  type PromoteChangeOrderToBaselineInput,
  type ScopeChangeKind,
  type TransitionChangeOrderInput,
  type UpdateChangeOrderInput,
  type UpdateScopeBaselineInput,
} from './baselines.schemas.js'

export {
  parseChangeOrderImpact,
  parseScopeBaselineSnapshot,
  serializeChangeOrder,
  serializeScopeBaseline,
  type ChangeOrderDto,
  type ScopeBaselineDto,
} from './baselines.serializers.js'

export {
  findUnapprovedChangeOrdersForIssues,
  getLatestApprovedBaseline,
  hasApprovedScopeBaseline,
  type BaselinesApprovalCheckPrisma,
  type BaselinesIssueCheckPrisma,
  type BaselinesRepositoryPrisma,
  type ChangeOrderWithRelations,
  type UnapprovedChangeOrderIssueRecord,
} from './baselines.repository.js'

export {
  assertIssuesAuthorizedForDelegation,
  CHANGE_ORDER_TRANSITIONS,
  checkIssuesDelegationAuthorization,
  createBaselinesService,
  CustomersDomainError,
  type BaselinesService,
  type BaselinesServiceDeps,
  type BaselinesServicePrisma,
  type CreateChangeOrderQuoteResult,
  type DelegationAuthorizationResult,
  type DelegationBlockerDto,
  type PromoteChangeOrderResult,
} from './baselines.service.js'

export {
  createBaselinesController,
  createBaselinesRouter,
  mountBaselineAndChangeOrderRoutes,
} from './baselines.routes.js'

export {
  APPROVAL_DECISIONS,
  APPROVAL_KINDS,
  APPROVAL_METHODS,
  APPROVAL_SUBJECT_TYPES,
  APPROVAL_TERMINAL_DECISIONS,
  approvalDecisionSchema,
  approvalKindSchema,
  approvalMethodSchema,
  approvalSubjectTypeSchema,
  approvalTerminalDecisionSchema,
  createApprovalSchema,
  decideApprovalSchema,
  listApprovalsQuerySchema,
  PHASE03_APPROVAL_SUBJECT_TYPES,
  type ApprovalDecision,
  type ApprovalKind,
  type ApprovalMethod,
  type ApprovalSubjectType,
  type ApprovalTerminalDecision,
  type CreateApprovalInput,
  type DecideApprovalInput,
  type ListApprovalsQuery,
  type Phase03ApprovalSubjectType,
} from './approvals.schemas.js'

export {
  serializeApproval,
  type ApprovalDto,
} from './approvals.serializers.js'

export {
  createApprovalsService,
  type ApprovalActor,
  type ApprovalsService,
  type ApprovalsServiceDeps,
} from './approvals.service.js'

export {
  createApprovalsController,
  mountApprovalRoutes,
  type ApprovalsController,
} from './approvals.routes.js'

export {
  computeGuidanceChecksum,
  CUSTOMERS_AI_GUIDANCE,
  ESTIMATOR_GUIDANCE_CHECKSUM,
  ESTIMATOR_GUIDANCE_METADATA,
  ESTIMATOR_GUIDANCE_PROMPT,
  ESTIMATOR_GUIDANCE_SOURCE_PATH,
  getCustomersAiGuidance,
  TRIAGE_GUIDANCE_CHECKSUM,
  TRIAGE_GUIDANCE_METADATA,
  TRIAGE_GUIDANCE_PROMPT,
  TRIAGE_GUIDANCE_SOURCE_PATH,
  type CustomersAiGuidanceKey,
  type CustomersAiGuidanceMetadata,
  type GuidanceChecksum,
} from './ai-guidance.js'

export {
  AI_TRIAGE_CONFIDENCES,
  aiChangeOrderImpactDraftSchema,
  aiEffortEstimateSchema,
  aiScopeChangeItemSchema,
  aiTriageAssessmentSchema,
  runEstimateSchema,
  runTriageSchema,
  triageAcceptedDeliverableSchema,
  triageAgreementSummaryItemSchema,
  triageAgreementSummarySchema,
  triageDeliverablesSummarySchema,
  triageDeliverableStatusEntrySchema,
  triageMatchedRequirementSchema,
  triageWarrantyWindowSchema,
  type AiChangeOrderImpactDraft,
  type AiEffortEstimate,
  type AiScopeChangeItem,
  type AiTriageAssessment,
  type AiTriageConfidence,
  type RunEstimateInput,
  type RunTriageInput,
  type TriageAcceptedDeliverable,
  type TriageAgreementSummary,
  type TriageAgreementSummaryItem,
  type TriageDeliverablesSummary,
  type TriageDeliverableStatusEntry,
  type TriageMatchedRequirement,
  type TriageWarrantyWindow,
} from './triage.schemas.js'

export {
  createTriageService,
  type CustomersAiRunner,
  type EstimatorContext,
  type EstimatorContextResult,
  type EstimatorLinkedIssueItem,
  type EstimatorLinkedRequestItem,
  type EstimatorOpenChangeOrderItem,
  type RunChangeOrderEstimateResult,
  type RunTriageAssessmentResult,
  type TriageBaselineContext,
  type TriageContext,
  type TriageContextResult,
  type TriageCrmThreadStatus,
  type TriageRequestNoteItem,
  type TriageRequestTextSource,
  type TriageService,
  type TriageServiceDeps,
} from './triage.service.js'

export {
  createTriageController,
  createTriageRouter,
  mountTriageRoutes,
  type TriageController,
} from './triage.routes.js'

export {
  CONTACT_CAPABILITIES,
  CONTACT_SCOPE_TYPES,
  approvalCapabilities,
  inviteContactAccessSchema,
  updateContactAccessSchema,
  type ContactCapability,
  type ContactScopeType,
  type InviteContactAccessInput,
  type UpdateContactAccessInput,
} from './contact-access.schemas.js'
export { serializeContactAccess, type ContactAccessDto } from './contact-access.serializers.js'
export {
  hasCapabilities,
  isLiveAccess,
  listAccessibleEngagements,
  listLiveAccess,
  resolveEngagementAccess,
  resolveProjectAccess,
  type EngagementAccess,
} from './contact-access.guard.js'
export { createContactAccessService, type ContactAccessService } from './contact-access.service.js'
export { mountContactAccessRoutes } from './contact-access.routes.js'
export {
  createContactSessionService,
  hashContactToken,
  LOGIN_LINK_MAX_PER_WINDOW,
  LOGIN_LINK_TTL_SECONDS,
  SESSION_TTL_SECONDS,
  type ContactSessionService,
  type CustomersContactMailer,
} from './contact-session.service.js'
export {
  createContactPortalService,
  type ContactContext,
  type ContactPortalService,
} from './contact-portal.service.js'
export { createContactProjectAccessResolver } from './contact-project-access.js'
export {
  CONTACT_SESSION_HEADER,
  createCustomersPortalApiRouter,
  mountContactPortalRoutes,
  type CustomersPortalDependencies,
} from './contact-portal.routes.js'

export { createDocumentRegisterService, type DocumentRegisterService } from './document-register.service.js'
export { mountDocumentRegisterRoutes } from './document-register.routes.js'
export { createDocumentEntrySchema, updateDocumentEntrySchema, listDocumentEntriesSchema } from './document-register.schemas.js'

export {
  HANDOVER_CHECKLIST_CATEGORIES,
  HANDOVER_CHECKLIST_STATUSES,
  HANDOVER_STANDARD_SEED_CATEGORIES,
  LONG_NO_SPACE_TOKEN_REGEX,
  SECRET_HEADER_OR_ASSIGNMENT_REGEX,
  VAULT_POINTER_REGEX,
  containsSecretShape,
  createHandoverItemInputSchema,
  createHandoverItemSchema,
  handoverChecklistCategorySchema,
  handoverChecklistStatusSchema,
  initializeHandoverChecklistSchema,
  isValidVaultPointer,
  updateHandoverItemInputSchema,
  updateHandoverItemSchema,
  validateHandoverItemSecurity,
  type CreateHandoverItemInput,
  type HandoverChecklistCategory,
  type HandoverChecklistStatus,
  type HandoverSecuritySubject,
  type HandoverSecurityValidationResult,
  type InitializeHandoverChecklistInput,
  type UpdateHandoverItemInput,
} from './handover.schemas.js'
export {
  serializeHandoverChecklist,
  serializeHandoverChecklistItem,
  summarizeHandoverItems,
  type DeleteHandoverItemResult,
  type HandoverChecklistDto,
  type HandoverChecklistItemDto,
  type HandoverChecklistSummaryDto,
} from './handover.serializers.js'
export {
  hasIncompleteRequiredHandoverItems,
  listIncompleteRequiredHandoverItems,
  type HandoverGateCountClient,
  type HandoverGateListClient,
  type IncompleteHandoverItemSummary,
} from './handover.repository.js'
export {
  createHandoverService,
  type HandoverActor,
  type HandoverService,
  type HandoverServiceDeps,
  type HandoverServicePrisma,
} from './handover.service.js'
export {
  createHandoverController,
  mountHandoverRoutes,
  type HandoverController,
} from './handover.routes.js'

export {
  RENEWAL_REMINDER_KINDS,
  WARRANTY_ELIGIBLE_ENGAGEMENT_STATUSES,
  listRenewalsQuerySchema,
  renewalReminderDraftSchema,
  renewalReminderKindSchema,
  type ListRenewalsQuery,
  type ListRenewalsQueryInput,
  type RenewalReminderDraftDto,
  type RenewalReminderKind,
  type WarrantyEligibleEngagementStatus,
} from './renewals.schemas.js'
export {
  createRenewalsService,
  type ListRenewalsResult,
  type RenewalsPrisma,
  type RenewalsService,
  type RenewalsServiceDeps,
} from './renewals.service.js'
export { mountRenewalsRoutes } from './renewals.routes.js'

export {
  clientChangelogEntrySchema,
  clientChangelogGoalSchema,
  clientChangelogIssueSchema,
  clientChangelogReleaseSchema,
  engagementChangelogSchema,
  getEngagementChangelogQuerySchema,
  type ClientChangelogEntryDto,
  type ClientChangelogGoalDto,
  type ClientChangelogIssueDto,
  type ClientChangelogReleaseDto,
  type EngagementChangelogDto,
  type GetEngagementChangelogQuery,
  type GetEngagementChangelogQueryInput,
} from './changelog.schemas.js'
export {
  createChangelogService,
  type ChangelogPrisma,
  type ChangelogService,
  type ChangelogServiceDeps,
} from './changelog.service.js'
export { mountChangelogRoutes } from './changelog.routes.js'


export function createCustomersApiRouter(deps: CustomersRouterDependencies): CustomersRouterMount {
  return { module: 'customers', create: (helpers) => createCustomersRouter(helpers, deps) }
}
