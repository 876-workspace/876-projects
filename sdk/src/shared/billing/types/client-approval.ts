export type ClientApprovalStatus = 'draft' | 'submitted' | 'approved' | 'rejected'

export interface ClientApprovalItem {
  object: 'billing-client-approval-item'
  id: string
  timeBillingId: string
  projectId: string
  taskId: string | null
  workDate: number
  minutes: number
  createdAt: number
}

export interface ClientApproval {
  object: 'billing-client-approval'
  id: string
  customerId: string
  name: string
  projectIds: string[]
  dueDate: number | null
  description: string | null
  shareNotes: boolean
  status: ClientApprovalStatus
  rejectionReason: string | null
  decidedAt: number | null
  decidedByContact: string | null
  items: ClientApprovalItem[]
  timeBillingIds: string[]
  totalMinutes: number
  createdAt: number
  updatedAt: number
}

export interface ClientApprovalCreateParams {
  customerId: string
  name: string
  projectIds: string[]
  timeBillingIds: string[]
  dueDate?: number | null
  description?: string | null
  shareNotes?: boolean
}

export interface ClientApprovalUpdateParams {
  name?: string
  projectIds?: string[]
  timeBillingIds?: string[]
  dueDate?: number | null
  description?: string | null
  shareNotes?: boolean
}

export interface ClientApprovalDecideParams {
  decidedByContact?: string | null
  rejectionReason?: string | null
}

export interface ClientApprovalListParams {
  customerId?: string
  status?: ClientApprovalStatus
  projectId?: string
}

export interface DeletedClientApproval {
  object: string
  id: string
  deleted: true
}

export type ClientApprovalList = import('./common.js').List<ClientApproval>
