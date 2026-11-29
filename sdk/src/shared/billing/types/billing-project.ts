export type BillingProjectStatus = 'active' | 'completed' | 'cancelled'
export type BillingBasis = 'non-billable' | 'fixed' | 'hourly' | 'daily'
export type BillingRateSource = 'project' | 'task' | 'staff'
export type BillingRateKind = 'bill' | 'cost'
export type BillingRateUnit = 'hour' | 'day'
export type TimeBillingStatus = 'unbilled' | 'partially-billed' | 'billed' | 'written-off'
export type CustomerApprovalStatus = 'not-required' | 'pending' | 'approved' | 'rejected'
export type InvoiceGrouping = 'project' | 'task' | 'staff' | 'day' | 'detailed'

export interface BillingProject {
  object: 'billing-project'
  id: string
  customerId: string
  name: string
  description: string | null
  status: BillingProjectStatus
  billingBasis: BillingBasis
  rateSource: BillingRateSource | null
  currency: string
  fixedFeeMinor: string | null
  hoursPerDayMinutes: number
  projectsProjectId: string | null
  requiresCustomerApproval: boolean
  budgetMinutes: number | null
  budgetAmountMinor: string | null
  startDate: number | null
  endDate: number | null
  createdAt: number
  updatedAt: number
}

export interface BillingProjectCreateParams {
  customerId: string
  name: string
  description?: string | null
  status?: BillingProjectStatus
  billingBasis: BillingBasis
  rateSource?: BillingRateSource | null
  currency: string
  fixedFeeMinor?: string | number | null
  hoursPerDayMinutes?: number
  projectsProjectId?: string | null
  requiresCustomerApproval?: boolean
  budgetMinutes?: number | null
  budgetAmountMinor?: string | number | null
  startDate?: number | null
  endDate?: number | null
}

export type BillingProjectUpdateParams = Partial<BillingProjectCreateParams>

export interface BillingProjectTask {
  object: 'billing-project-task'
  id: string
  projectId: string
  name: string
  description: string | null
  estimatedMinutes: number | null
  active: boolean
  createdAt: number
  updatedAt: number
}

export interface BillingProjectTaskCreateParams {
  name: string
  description?: string | null
  estimatedMinutes?: number | null
  active?: boolean
}

export type BillingProjectTaskUpdateParams = Partial<BillingProjectTaskCreateParams>

export interface BillingProjectMember {
  object: 'billing-project-member'
  id: string
  projectId: string
  userId: string
  role: string | null
  active: boolean
  createdAt: number
  updatedAt: number
}

export interface BillingProjectMemberCreateParams {
  userId: string
  role?: string | null
  active?: boolean
}

export type BillingProjectMemberUpdateParams = Partial<Omit<BillingProjectMemberCreateParams, 'userId'>>

export interface BillingProjectRate {
  object: 'billing-project-rate'
  id: string
  projectId: string
  kind: BillingRateKind
  unit: BillingRateUnit
  taskId: string | null
  memberUserId: string | null
  amountMinor: string
  effectiveFrom: number
  effectiveTo: number | null
  createdAt: number
  updatedAt: number
}

export interface BillingProjectRateCreateParams {
  kind: BillingRateKind
  unit: BillingRateUnit
  taskId?: string | null
  memberUserId?: string | null
  amountMinor: string | number
  effectiveFrom: number
  effectiveTo?: number | null
}

export type BillingProjectRateUpdateParams = Partial<BillingProjectRateCreateParams>

export interface BillingTimeBilling {
  object: 'billing-time-billing'
  id: string
  timeEntryId: string
  projectId: string
  taskId: string | null
  workerId: string
  workDate: number
  minutes: number
  billable: boolean
  status: TimeBillingStatus
  customerApprovalStatus: CustomerApprovalStatus
  allocatedMinutes: number
  createdAt: number
  updatedAt: number
}

export interface BillingTimeBillingUpsertParams {
  timeEntryId: string
  projectId: string
  taskId?: string | null
  workerId: string
  workDate: number
  minutes: number
  billable: boolean
  customerApprovalStatus?: CustomerApprovalStatus
}

export interface BillingTimeBillingListParams {
  projectId?: string
  customerId?: string
  status?: TimeBillingStatus
  workerId?: string
  periodStart?: number
  periodEnd?: number
}

export interface UnbilledSummaryParams {
  projectId?: string
  customerId?: string
  workerId?: string
  periodStart?: number
  periodEnd?: number
}

export interface BillingTimeUnbilledSummary {
  object: 'billing-time-unbilled-summary'
  projectId: string
  customerId: string
  currency: string
  unbilledMinutes: number
  unbilledHours: number
  unbilledAmountMinor: string
  unpricedCount: number
}

export interface InvoiceFromTimeParams {
  periodStart: number
  periodEnd: number
  grouping: InvoiceGrouping
  timeBillingIds: string[]
  includeExpenses?: false
  approvedTimeEntryIds?: string[]
  idempotencyKey: string
}

export interface InvoiceFromTimeResult {
  object: 'invoice'
  id: string
  replayed: boolean
}

export interface BillingProjectProfitability {
  object: 'billing-project-profitability'
  projectId: string
  currency: string
  revenueMinor: string
  labourCostMinor: string
  unbilledWipMinor: string
  grossProfitMinor: string
}

export interface BillingTimeWriteOffResult {
  object: 'billing-time-write-off'
  count: number
}

export interface DeletedBillingProjectResource {
  object: string
  id: string
  deleted: true
}

export type BillingProjectList = import('./common.js').List<BillingProject>
export type BillingProjectTaskList = import('./common.js').List<BillingProjectTask>
export type BillingProjectMemberList = import('./common.js').List<BillingProjectMember>
export type BillingProjectRateList = import('./common.js').List<BillingProjectRate>
export type BillingTimeBillingList = import('./common.js').List<BillingTimeBilling>
export type BillingTimeUnbilledSummaryList = import('./common.js').List<BillingTimeUnbilledSummary>
