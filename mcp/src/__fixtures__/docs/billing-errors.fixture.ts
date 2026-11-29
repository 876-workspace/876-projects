// Sanitized representative declarations from the shared 876 Billing registry.
// Source: packages/core/src/lib/errors/billing.ts, inspected 2026-10-22.
import { HttpStatus } from '@876/projects/shared/core/types/errors'
export const BILLING_ERRORS = {
  'accounting/already-posted': {
    message: 'This journal entry is already posted.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'accounting/already-reversed': {
    message: 'This journal entry has already been reversed.',
    httpStatus: HttpStatus.CONFLICT,
  },
  'accounting/default-account-invalid': {
    message: 'The account is not valid for this purpose.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
  'accounting/default-account-missing': {
    message: 'No account is configured for this purpose.',
    httpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
  },
} as const
