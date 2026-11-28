# Billing and Invoice fixes: orchestrator review, part 1 (behaviour code read in full; schema, docs, checker and test files still to read)

Must fix
1. `document-email.service.ts`: `typeof documentEmailSources.quoteTransaction === 'function' ? ... : work(undefined)` is a test-only path that skips the transaction. Fix the mocks.
2. Same file: the Serializable check commits before the email is sent or the quote transitions, so a change in between is still possible. Recheck the fingerprint in the transaction that marks the quote sent, or prove it already happens there; the report must not call it closed otherwise.
3. `approvalsService.list`: one full document load per distinct document, up to 100 per page, only for a badge that is needed for the newest request. Bound it.
4. Prove fingerprint parity: for each document type, the hash from `findDocumentSnapshot` at submit equals the hash from each caller's gate snapshot (finalize, quote transition, quote email, credit note issue, expense post) on unchanged data, with decimals and timestamps in their runtime types. `finalizeInvoice` uses `params.paymentTermId`, which differs when the caller overrides it.
5. `recordCurrencySkips`: skip reasons are returned only the first time, so a second manual run shows none and counts none. Return current skips to the manual caller; keep the event once.
6. `updateRequestTx` throws a plain Error, which becomes a 500.

Owner decisions, not worker fixes (report section 5): post-tax document discount, price-list rounding, sales receipt credited amount, invoice delete not recomputing expense billing status (defect: file as INV).

7. Full Billing typecheck on hz-main: 10 errors. Item `credit-notes/create.ts`: `exchangeRateOverride` is not a create parameter, so the approval fingerprint always used null; use the rate that is stored. Reproduce scoped checks with a tsconfig that includes these files:
   - scripts/compare_contract_structure.ts(338,12): error TS5097: An import path can only end with a '.ts' extension when 'allowImportingTsExtensions' is enabled.
   - scripts/compare_contract_structure.ts(339,12): error TS5097: An import path can only end with a '.ts' extension when 'allowImportingTsExtensions' is enabled.
   - src/modules/catalog/schemas/currency.ts(20,41): error TS2314: Generic type 'DocFieldOptions' requires 1 type argument(s).
   - src/modules/customers/customers-export.ts(3,8): error TS2724: '"@876/billing"' has no exported member named 'CustomerExportQuery'. Did you mean 'CustomerExportQuerySchema'?
   - src/modules/document-templates/document-templates.schemas.ts(170,56): error TS2345: Argument of type '{ description: string; example: "invoice"; }' is not assignable to parameter of type 'BaseDocFieldOptions<ZodEnum<{ expense: "ex
   - src/modules/document-templates/document-templates.schemas.ts(195,55): error TS2345: Argument of type '{ description: string; example: "standard"; }' is not assignable to parameter of type 'BaseDocFieldOptions<ZodEnum<{ standard: "
   - src/modules/documents/repositories/credit-notes/create.ts(128,34): error TS2339: Property 'exchangeRateOverride' does not exist on type '{ customerId: string; currency: string; lines: { description: string; quantity: string; unitA
   - src/modules/documents/repositories/credit-notes/void.test.ts(271,21): error TS2339: Property 'status' does not exist on type 'ServiceErr | ServiceOk<{ id: string; }>'.
   - src/modules/documents/schemas/sales-order.ts(128,57): error TS2345: Argument of type '{ description: string; example: "EXCLUSIVE"; secondary: true; }' is not assignable to parameter of type 'BaseDocFieldOptions<ZodOptional<ZodEnum
   - src/modules/documents/schemas/sales-receipt.ts(155,57): error TS2345: Argument of type '{ description: string; example: "EXCLUSIVE"; secondary: true; }' is not assignable to parameter of type 'BaseDocFieldOptions<ZodOptional<ZodEn
