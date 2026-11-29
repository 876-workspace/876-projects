import type { ErrorDef } from '../../types/errors.js'
import { HttpStatus } from '../../types/errors.js'

/**
 * Billing-owned public errors that cross package/app boundaries.
 *
 * Keep provider transport details out of these definitions. Provider adapters
 * normalize vendor responses into these stable application contracts.
 */
export const BILLING_ERRORS = {
  'billing/customer-link-conflict': {
    message:
      'This customer is already linked or cannot be linked to this identity.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'chart-accounts/code-conflict': {
    message: 'An account with this code already exists.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'chart-accounts/currency-mismatch': {
    message: 'The account currency does not match this operation.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'chart-accounts/hierarchy-cycle': {
    message: 'An account cannot be its own ancestor.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'chart-accounts/hierarchy-too-deep': {
    message: 'An account hierarchy may not exceed five levels.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'chart-accounts/in-use': {
    message: 'This account is in use and must be deactivated instead.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'chart-accounts/inactive': {
    message: 'This account is inactive.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'chart-accounts/invalid-parent': {
    message: 'The selected parent is not valid for this account.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'chart-accounts/invalid-type': {
    message: 'The account type is not valid for this classification.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'chart-accounts/name-conflict': {
    message: 'An account with this name already exists at this level.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'chart-accounts/not-found': {
    message: 'The chart account was not found.',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  'chart-accounts/not-postable': {
    message: 'This account cannot receive postings.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'chart-accounts/system-account-protected': {
    message: 'This system account field or lifecycle action is protected.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'chart-accounts/system-role-conflict': {
    message: 'This system role is already assigned to another account.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'chart-accounts/version-conflict': {
    message: 'This account was changed by another editor. Refresh and retry.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'billing/accounting-connection-inactive': {
    message: 'The accounting provider connection is not active.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'billing/accounting-dependency-pending': {
    message: 'An accounting provider dependency has not synchronized yet.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'billing/accounting-projection-invalid': {
    message:
      'The Billing resource cannot be projected to the accounting provider.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'billing/accounting-provider-adoption-not-found': {
    message: 'The accounting provider adoption was not found.',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  'billing/accounting-provider-connection-not-found': {
    message: 'The accounting provider connection was not found.',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  'billing/accounting-provider-local-resource-not-found': {
    message: 'The selected Billing resource was not found.',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  'billing/accounting-provider-not-configured': {
    message: 'The accounting provider integration is not configured.',
    httpStatus: HttpStatus.SERVICE_UNAVAILABLE,
  },
  'billing/accounting-provider-not-found': {
    message: 'The accounting provider was not found.',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  'billing/accounting-provider-resource-already-adopted': {
    message:
      'This provider resource is already mapped to another Billing resource.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'billing/accounting-provider-unsupported': {
    message: 'This accounting provider is not available yet.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'billing/currency-mismatch': {
    message: 'The selected commercial resource uses a different currency.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'billing/custom-field-data-type-immutable': {
    message: 'A custom field data type cannot change after it is created.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'billing/custom-field-default-invalid': {
    message: 'The default value does not match the custom field data type.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'billing/custom-field-key-conflict': {
    message: 'A custom field with this key already exists for this resource.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'billing/custom-field-limit-reached': {
    message: 'This resource already has the maximum number of custom fields.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'billing/custom-field-not-found': {
    message: 'The custom field was not found.',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  'billing/custom-field-options-invalid': {
    message:
      'Select fields need unique options, and other field types cannot have options.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'billing/custom-field-reorder-mismatch': {
    message:
      'The reorder list must contain every custom field of the resource.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'billing/custom-field-resource-unsupported': {
    message: 'Custom fields are not supported for this resource.',
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  'billing/custom-field-unknown-key': {
    message: 'The custom field key is not defined for this resource.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'billing/custom-field-value-invalid': {
    message: 'The custom field value does not match the field data type.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'billing/custom-field-value-required': {
    message: 'A required custom field has no value.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'billing/document-customer-not-found': {
    message: 'Customer not found.',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  'billing/document-render-failed': {
    message: 'The document could not be rendered. Try again shortly.',
    httpStatus: HttpStatus.BAD_GATEWAY,
  },
  'billing/document-share-link-not-found': {
    message: 'This document link is unavailable.',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  'billing/document-share-link-expiry-invalid': {
    message: 'Choose an expiry within 180 days.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'billing/document-share-link-rate-limited': {
    message: 'Too many document link requests. Try again shortly.',
    httpStatus: HttpStatus.TOO_MANY_REQUESTS,
  },
  'billing/document-snapshot-not-found': {
    message: 'Document snapshot not found.',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  'billing/document-template-layout-unsupported': {
    message: 'The selected layout does not support this document type.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'billing/document-template-limit-reached': {
    message: 'This document type already has the maximum number of templates.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'billing/document-template-file-invalid': {
    message:
      'The selected template file is not ready or does not meet the document requirements.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'billing/document-template-not-found': {
    message: 'Document template not found.',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  'billing/document-template-type-mismatch': {
    message: 'The selected template is for a different document type.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'billing/document-template-default-inactive': {
    message: 'The default template cannot be made inactive.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'billing/document-template-inactive': {
    message:
      'This template is inactive and cannot be selected for new documents.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'billing/document-template-version-not-found': {
    message: 'Document template version not found.',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  'billing/documents-unavailable': {
    message: 'Document downloads are not available right now.',
    httpStatus: HttpStatus.SERVICE_UNAVAILABLE,
  },
  'billing/email-body-empty': {
    message: 'Write a message before sending this email.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'billing/email-delivery-failed': {
    message: 'The email could not be delivered to the email provider.',
    httpStatus: HttpStatus.BAD_GATEWAY,
  },
  'billing/email-attachment-too-large': {
    message: 'The PDF is too large for this email connection.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'billing/email-attachment-invalid': {
    message: 'The PDF attachment is invalid. Generate the document again.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'billing/email-delivery-status-unknown': {
    message:
      'The email may already have been sent; check the delivery before sending again.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'billing/email-not-configured': {
    message: 'Transactional email is not configured for this Billing service.',
    httpStatus: HttpStatus.SERVICE_UNAVAILABLE,
  },
  'billing/email-recipient-required': {
    message: 'Add a customer email address before sending this document.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'billing/email-sender-required': {
    message: 'Configure an active default sender before sending email.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'billing/email-template-unavailable': {
    message: 'No active email template is available for this document.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'billing/email-unavailable': {
    message: 'Transactional email is temporarily unavailable.',
    httpStatus: HttpStatus.SERVICE_UNAVAILABLE,
  },
  'billing/idempotency-conflict': {
    message: 'The idempotency key was already used for another command.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'billing/idempotency-key-required': {
    message: 'A valid Idempotency-Key header is required.',
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  'billing/job-execution-disabled': {
    message: 'Billing job execution is disabled.',
    httpStatus: HttpStatus.SERVICE_UNAVAILABLE,
  },
  'billing/job-handler-failed': {
    message: 'The Billing job failed unexpectedly.',
    httpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
  },
  'billing/job-invalid-payload': {
    message: 'The Billing job payload is invalid.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'billing/job-not-claimable': {
    message: 'The Billing job cannot be claimed in its current state.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'billing/job-not-found': {
    message: 'The Billing job was not found.',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  'billing/job-superseded': {
    message: 'The Billing job has been superseded.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'billing/scheduled-email-disabled': {
    message: 'Scheduled invoice email is disabled.',
    httpStatus: HttpStatus.SERVICE_UNAVAILABLE,
  },
  'billing/reconciliation-repair-disabled': {
    message: 'Billing reconciliation repair is disabled.',
    httpStatus: HttpStatus.SERVICE_UNAVAILABLE,
  },
  'billing/invoice-not-found': {
    message: 'The invoice was not found.',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  'billing/invoice-not-sendable': {
    message: 'The invoice cannot be sent in its current state.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'billing/job-tenant-mismatch': {
    message: 'The Billing job does not belong to the supplied workspace.',
    httpStatus: HttpStatus.FORBIDDEN,
  },
  'billing/invalid-worker-key': {
    message: 'The worker credential is invalid.',
    httpStatus: HttpStatus.UNAUTHORIZED,
  },
  'billing/worker-disabled': {
    message: 'Worker access is disabled.',
    httpStatus: HttpStatus.SERVICE_UNAVAILABLE,
  },
  'billing/item-insufficient-stock': {
    message: 'The requested item quantity is greater than the stock available.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'billing/item-media-invalid-file': {
    message: 'The selected Storage file cannot be attached to this item.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'billing/item-stock-not-tracked': {
    message: 'Stock tracking is not enabled for this item.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'billing/inventory-conflict': {
    message: 'Stock changed. Refresh the stock level and try again.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'billing/insufficient-stock': {
    message: 'There is not enough stock for this operation.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'billing/sku-taken': {
    message: 'Another item or variant already uses this SKU.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'billing/reservation-invalid-state': {
    message: 'This stock reservation cannot be updated in its current state.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'billing/stock-reservation-not-found': {
    message: 'The stock reservation was not found.',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  'billing/stock-level-not-found': {
    message: 'The stock level was not found.',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  'billing/item-stock-variant-required': {
    message: 'Adjust stock on a specific variant for this item.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'billing/item-variant-not-found': {
    message: 'The selected item variant was not found.',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  'billing/item-variant-required': {
    message: 'Select a variant before using this item.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'billing/item-variants-conversion-blocked': {
    message:
      'An item already used on quotes or invoices cannot be converted to variants in this release.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'billing/item-variants-disabled': {
    message: 'Product variants are not enabled for this workspace.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'billing/item-variants-in-use': {
    message: 'Product variants cannot be disabled while variant items exist.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'billing/oauth-invalid-state': {
    message:
      'The accounting provider authorization state is invalid or expired.',
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  'billing/price-list-invalid': {
    message: 'The selected price list is incomplete or invalid.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'billing/price-list-not-found': {
    message: 'The selected price list was not found.',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  'billing/price-not-found': {
    message: 'The selected price was not found.',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  'billing/price-quantity-unavailable': {
    message: 'The selected price does not cover the requested quantity.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'billing/invalid-billing-basis': {
    message: 'The billing basis and rate source combination is invalid.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'billing/payment-term-default-protected': {
    message:
      'The default payment term cannot be deactivated or deleted. Choose another default first.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'billing/payment-term-due-days-invalid': {
    message: 'Due days can only be set on a Net payment term.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'billing/payment-term-in-use': {
    message:
      'This payment term is in use and must be deactivated instead of deleted.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'billing/payment-term-inactive': {
    message: 'An inactive payment term cannot be the default.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'billing/payment-term-name-conflict': {
    message: 'A payment term with this name already exists.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'billing/payment-term-not-found': {
    message: 'The payment term was not found.',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  'billing/payment-term-system-protected': {
    message:
      'A system payment term cannot be deleted and its due-date rule cannot change.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'billing/project-not-found': {
    message: 'The billing project was not found.',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  'billing/rate-overlap': {
    message: 'The project rate overlaps an existing effective window.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'billing/time-allocation-exceeds-duration': {
    message: 'The allocated time exceeds the finished time entry duration.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'billing/time-already-billed': {
    message: 'The time entry already has an invoice allocation.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'billing/time-not-approved': {
    message: 'The time entry is not approved for invoicing.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'billing/time-unpriced': {
    message: 'One or more time entries have no applicable billing rate.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'billing/client-approval-not-found': {
    message: 'The client approval was not found.',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  'billing/client-approval-state-conflict': {
    message: 'The client approval cannot transition from its current status.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'billing/client-approval-time-ineligible': {
    message: 'The time entry cannot be added to a client approval.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'billing/client-approval-time-locked': {
    message: 'The time entry already belongs to an open client approval.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'billing/client-approval-reason-required': {
    message: 'A rejection reason is required to reject a client approval.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'billing/client-approval-invalid-contact': {
    message: 'The deciding contact does not belong to this customer.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'billing/provider-authentication-failed': {
    message: 'The accounting provider rejected the authorization request.',
    httpStatus: HttpStatus.BAD_GATEWAY,
  },
  'billing/provider-authorization-required': {
    message: 'The accounting provider authorization must be renewed.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'billing/provider-invalid-domain': {
    message: 'The accounting provider data center is not supported.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'billing/provider-invalid-request': {
    message: 'The accounting provider rejected the request.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'billing/provider-invalid-response': {
    message: 'The accounting provider returned an unexpected response.',
    httpStatus: HttpStatus.BAD_GATEWAY,
  },
  'billing/provider-offline-authorization-required': {
    message:
      'The accounting provider did not grant offline access. Reconnect and approve consent.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'billing/provider-organization-not-found': {
    message:
      'The configured accounting provider organization is not available.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'billing/provider-rate-limited': {
    message: 'The accounting provider rate limited the request.',
    httpStatus: HttpStatus.TOO_MANY_REQUESTS,
  },
  'billing/provider-resource-not-found': {
    message: 'The mapped accounting provider resource was not found.',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  'billing/provider-unavailable': {
    message: 'The accounting provider is temporarily unavailable.',
    httpStatus: HttpStatus.SERVICE_UNAVAILABLE,
  },
  'billing/items-missing-sku': {
    message: 'Every item needs a SKU before duplicate names can be enabled.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'billing/item-sku-required': {
    message: 'A SKU is required when duplicate item names are allowed.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'billing/item-sku-in-use': {
    message: 'An item with this SKU already exists.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'billing/item-name-in-use': {
    message: 'An active item with this name already exists.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'billing/salesperson-field-disabled': {
    message: 'The salesperson field is disabled.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'billing/adjustment-field-disabled': {
    message: 'The adjustment field is disabled.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'billing/shipping-charge-field-disabled': {
    message: 'The shipping charge field is disabled.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'billing/discount-mode-restriction': {
    message: 'This discount is disabled by the selected discount mode.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'billing/quote-invalid-state': {
    message: 'This quote cannot be changed from its current status.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'billing/document-number-in-use': {
    message: 'This document number is already in use.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'billing/recurring-invoice-currency-disabled': {
    message: 'Enable the recurring invoice currency before using it.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'billing/recurring-invoice-customer-not-found': {
    message: 'The selected customer was not found.',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  'billing/recurring-invoice-delete-not-allowed': {
    message:
      'A Recurring Invoice that has generated invoices cannot be deleted. Stop it instead.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'billing/recurring-invoice-invalid-lines': {
    message: 'The Recurring Invoice lines are invalid.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'billing/recurring-invoice-invalid-state': {
    message:
      'This Recurring Invoice cannot be changed from its current status.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'billing/recurring-invoice-not-found': {
    message: 'Recurring Invoice not found.',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  'billing/sales-order-already-invoiced': {
    message: 'This Sales Order already has an active invoice.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'billing/sales-order-currency-disabled': {
    message: 'Enable the Sales Order currency before using it.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'billing/sales-order-customer-not-found': {
    message: 'The selected customer was not found.',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  'billing/sales-order-invalid-lines': {
    message: 'The Sales Order lines are invalid.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'billing/sales-order-invalid-state': {
    message: 'This Sales Order cannot be changed from its current status.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'billing/sales-order-not-found': {
    message: 'The Sales Order was not found.',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  'accounting/unbalanced-entry': {
    message: 'Debits must equal credits in both the entry and base currencies.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'accounting/insufficient-lines': {
    message: 'A journal entry requires at least two lines.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'accounting/invalid-amount': {
    message: 'Every journal line amount must be greater than zero.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'accounting/period-locked': {
    message: 'The accounting period covering this date is closed.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'accounting/already-posted': {
    message: 'This journal entry is already posted.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'accounting/already-reversed': {
    message: 'This journal entry has already been reversed.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'accounting/source-already-posted': {
    message: 'This source was already posted with different lines.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'accounting/invalid-currency': {
    message: 'The entry currency is not enabled for this workspace.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'accounting/invalid-exchange-rate': {
    message: 'The exchange rate must be greater than zero.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'accounting/entry-not-found': {
    message: 'The journal entry was not found.',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  'accounting/posted-immutable': {
    message: 'A posted journal entry cannot be changed. Reverse it instead.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'accounting/period-overlap': {
    message: 'The accounting period overlaps an existing period.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'accounting/period-not-found': {
    message: 'The accounting period was not found.',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  'accounting/default-account-missing': {
    message: 'No account is configured for this purpose.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'accounting/default-account-invalid': {
    message: 'The account is not valid for this purpose.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'accounting/settings-invalid': {
    message: 'The accounting settings are invalid.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'billing/workspace-not-found': {
    message: 'The Billing workspace was not found.',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  'billing/writer-inactive': {
    message: 'The Billing API is not the active writer.',
    httpStatus: HttpStatus.SERVICE_UNAVAILABLE,
  },
  'reports/invalid-query': {
    message: 'The report query is invalid.',
    httpStatus: HttpStatus.BAD_REQUEST,
  },
  'reports/report-not-found': {
    message: 'The requested report was not found.',
    httpStatus: HttpStatus.NOT_FOUND,
  },
  'reports/report-unavailable': {
    message: 'The requested report is not available for this workspace.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'reports/export-too-large': {
    message:
      'The report export exceeds the 10,000 row limit. Narrow the period or filters.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
} as const satisfies Record<string, ErrorDef>

export type BillingErrorCode = keyof typeof BILLING_ERRORS
