/**
 * Chart of accounts.
 *
 * Chart accounts are the general-ledger accounts of a workspace — assets,
 * liabilities, equity, income and expenses — arranged in a tree. The Billing
 * API serves them at `/api/v1/accounting/accounts` (tenant tier). System
 * accounts are seeded by provisioning; workspace-created accounts are
 * user-managed. Chart accounts carry no monetary fields: balances and amounts
 * live on journal lines and the balance surface.
 */

import type { List } from './common.js'

/**
 * The financial-statement classification of a chart account.
 */
export type ChartAccountClassification =
  | 'ASSET'
  | 'LIABILITY'
  | 'EQUITY'
  | 'INCOME'
  | 'EXPENSE'

/**
 * The detailed account type within a classification.
 */
export type ChartAccountType =
  | 'BANK'
  | 'CASH'
  | 'ACCOUNTS_RECEIVABLE'
  | 'OTHER_CURRENT_ASSET'
  | 'INVENTORY_ASSET'
  | 'FIXED_ASSET'
  | 'OTHER_ASSET'
  | 'ACCOUNTS_PAYABLE'
  | 'CREDIT_CARD'
  | 'OTHER_CURRENT_LIABILITY'
  | 'LONG_TERM_LIABILITY'
  | 'OTHER_LIABILITY'
  | 'EQUITY'
  | 'INCOME'
  | 'OTHER_INCOME'
  | 'COST_OF_GOODS_SOLD'
  | 'EXPENSE'
  | 'OTHER_EXPENSE'

/**
 * Whether journal lines may post directly to the account.
 */
export type ChartAccountPostingPolicy = 'POSTABLE' | 'NON_POSTABLE' | 'LOCKED'

/**
 * The lifecycle status of a chart account.
 */
export type ChartAccountStatus = 'ACTIVE' | 'INACTIVE'

/**
 * The normal balance side of a chart account.
 */
export type ChartAccountNormalBalance = 'DEBIT' | 'CREDIT'

/**
 * This object represents a chart account in a finance workspace.
 *
 * Mirrors the server's `chartAccountSchema`.
 */
export interface ChartAccount {
  /**
   * String representing the object's type. Objects of the same type share the same value.
   */
  object: 'chart-account'

  /**
   * Unique identifier for the object.
   */
  id: string

  /**
   * The owning Billing tenant.
   */
  tenantId: string

  /**
   * Account code. Null when the workspace does not use codes.
   */
  code: string | null

  /**
   * The account's display name.
   */
  name: string

  /**
   * Free-text description. Null when none was given.
   */
  description: string | null

  /**
   * The financial-statement classification.
   */
  classification: ChartAccountClassification

  /**
   * The detailed account type.
   */
  type: ChartAccountType

  /**
   * Machine-readable detail type slug. Null when none was given.
   */
  detailType: string | null

  /**
   * The parent account in the tree. Null for root accounts.
   */
  parentId: string | null

  /**
   * Whether the account carries a contra (offsetting) balance.
   */
  isContra: boolean

  /**
   * The system role when this is a default/provisioned account. Null otherwise.
   */
  systemRole: string | null

  /**
   * Whether the account was seeded by provisioning.
   */
  isSystemAccount: boolean

  /**
   * Whether the account was created by a workspace member.
   */
  isUserCreated: boolean

  /**
   * Whether the account is active or inactive.
   */
  status: ChartAccountStatus

  /**
   * Whether journal lines may post directly to the account.
   */
  postingPolicy: ChartAccountPostingPolicy

  /**
   * Three-letter ISO currency code. Null when the account is multi-currency.
   */
  currency: string | null

  /**
   * Whether the account appears on the workspace dashboard.
   */
  showOnDashboard: boolean

  /**
   * Whether the account is offered in the Invoice expense picker.
   */
  exposeToInvoiceExpenses: boolean

  /**
   * Whether the account is offered in expense claims.
   */
  exposeToExpenseClaims: boolean

  /**
   * Optimistic-concurrency version. Pass back on update.
   */
  version: number

  /**
   * The member who created the account. Null when unknown.
   */
  createdBy: string | null

  /**
   * Time at which the object was created. Measured in seconds since the Unix epoch.
   */
  createdAt: number

  /**
   * Time at which the object was last updated. Measured in seconds since the Unix epoch.
   */
  updatedAt: number

  /**
   * The normal balance side of the account.
   */
  normalBalance: ChartAccountNormalBalance

  /**
   * Non-blocking notices about the account (e.g. hierarchy warnings).
   */
  warnings: string[]
}

/**
 * A deleted chart-account tombstone.
 */
export interface ChartAccountDeleted {
  /**
   * String representing the object's type. Objects of the same type share the same value.
   */
  object: 'chart-account'

  /**
   * Unique identifier for the object.
   */
  id: string

  /**
   * Always true for a deleted object.
   */
  deleted: true
}

/**
 * A page of chart accounts.
 */
export type ChartAccountList = List<ChartAccount>

/**
 * Parameters for listing chart accounts in the active Billing workspace.
 *
 * Mirrors the server's `chartAccountListQuerySchema` for
 * `GET /api/v1/accounting/accounts`.
 */
export interface ChartAccountListParams {
  /**
   * Filter by financial-statement classification.
   */
  classification?: ChartAccountClassification

  /**
   * Filter by detailed account type.
   */
  type?: ChartAccountType

  /**
   * Filter by detail-type slug.
   */
  detailType?: string

  /**
   * Filter by lifecycle status.
   */
  status?: ChartAccountStatus

  /**
   * Filter to children of one parent account.
   */
  parentId?: string

  /**
   * Filter by posting policy.
   */
  postingPolicy?: ChartAccountPostingPolicy

  /**
   * Filter to system or user-created accounts.
   */
  isSystemAccount?: boolean

  /**
   * Filter by three-letter ISO currency code.
   */
  currency?: string

  /**
   * Filter to accounts offered in the Invoice expense picker.
   */
  exposeToInvoiceExpenses?: boolean

  /**
   * Full-text query over code and name.
   */
  q?: string

  /**
   * Cursor for forward pagination (a chart-account ID).
   */
  startingAfter?: string

  /**
   * Cursor for backward pagination (a chart-account ID).
   */
  endingBefore?: string

  /**
   * Page size, 1–100. Defaults to 100 server-side.
   */
  limit?: number
}

/**
 * Writable chart-account fields, shared by create and update.
 */
export interface ChartAccountFields {
  /**
   * Account code.
   */
  code?: string | null

  /**
   * The account's display name.
   */
  name: string

  /**
   * Free-text description.
   */
  description?: string | null

  /**
   * The financial-statement classification.
   */
  classification: ChartAccountClassification

  /**
   * The detailed account type.
   */
  type: ChartAccountType

  /**
   * Machine-readable detail type slug.
   */
  detailType?: string | null

  /**
   * The parent account in the tree.
   */
  parentId?: string | null

  /**
   * Whether the account carries a contra (offsetting) balance.
   */
  isContra?: boolean

  /**
   * The system role for a default/provisioned account.
   */
  systemRole?: string | null

  /**
   * Whether the account is seeded by provisioning.
   */
  isSystemAccount?: boolean

  /**
   * Whether the account is created by a workspace member.
   */
  isUserCreated?: boolean

  /**
   * Whether journal lines may post directly to the account.
   */
  postingPolicy?: ChartAccountPostingPolicy

  /**
   * Three-letter ISO currency code.
   */
  currency?: string | null

  /**
   * Whether the account appears on the workspace dashboard.
   */
  showOnDashboard?: boolean

  /**
   * Whether the account is offered in the Invoice expense picker.
   */
  exposeToInvoiceExpenses?: boolean

  /**
   * Whether the account is offered in expense claims.
   */
  exposeToExpenseClaims?: boolean
}

/**
 * Parameters for creating a chart account.
 *
 * Mirrors the server's `chartAccountCreateBodySchema` for
 * `POST /api/v1/accounting/accounts`.
 */
export type ChartAccountCreateParams = ChartAccountFields

/**
 * Parameters for updating a chart account.
 *
 * Mirrors the server's `chartAccountUpdateBodySchema` for
 * `PATCH /api/v1/accounting/accounts/:chartAccountId`. The `version` is the
 * optimistic-concurrency token read back from the resource.
 */
export type ChartAccountUpdateParams = Partial<ChartAccountFields> & {
  /**
   * Optimistic-concurrency version from the last read.
   */
  version: number
}
