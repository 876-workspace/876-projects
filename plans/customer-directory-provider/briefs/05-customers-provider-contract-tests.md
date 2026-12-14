# Write the shared customers provider contract tests

Issue: PROJ-821 · Plan: Customer directory independent of Billing, Phase 5 · Worker: Codex Sol medium

## Objective

One exported conformance suite that any customers provider runs, used by the local implementation here and the 876 adapter in the private repository.

## Target

`sdk/src/testing/customers-provider-contract.ts` exporting `customersProviderContract(name, makeProvider: () => Promise<{ provider: CustomersProvider; organizationId: string; otherOrganizationId: string; cleanup(): Promise<void> }>)` using vitest `describe`/`it`. Cases: create and retrieve; list paginates with `limit` and `startingAfter`; `ids` filter returns only those; search by name; update changes only given fields; archive hides from default list; contacts create, list, single primary; tenant isolation (other organization cannot retrieve); missing optional operations match `capabilities`. Export it from the SDK's testing entry.

Run it in `apps/api/src/providers/customers/__tests__/contract.test.ts` against local. The 876 run is wired in Phase 4.
