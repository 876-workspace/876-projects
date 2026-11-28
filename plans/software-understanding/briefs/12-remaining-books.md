# Phase 12: Every Invoice module has a book and release evidence

## Goal
The owner can open any Invoice module and answer: what it does, what it refuses to do, what is proven, what is not.

## Work
1. One module at a time, in order of money risk: payments and credit notes; taxes and currency; recurring invoices and reminders; customers and items; expenses, mileage and time; templates, email and documents; reports; settings, roles, imports and integrations.
2. The same method as Phase 7, with the owner's question cap.
3. Release criteria are statements of kind `criterion`: financial correctness, tenant isolation, sign-in, permissions, settings, documents, data integrity, main workflows, operations (backup, restore, monitoring), owner review. Each names its evidence. The page shows met, not met or unknown, and never a percentage.
4. Failure statements for payment timeouts, PDF failure, email failure, Core unavailable and interrupted jobs, linked to a runbook page or an Issue.
5. Check stale open INV Issues against merged work and correct their status (93 done, 122 to do on 2026-11-24).

6. Boundary rules that accepted decisions state (service ownership, no cross-service database access, SDK boundaries) become dependency checks. Extend `eslint.app-structure.mjs` and `scripts/check-sdk-boundaries.mjs`; use dependency-cruiser only for what they cannot express.

## Done when
Every high or critical rule is agreed and proven or has an Issue; every criterion shows evidence or says what is missing.

## Report
`reports/12-remaining-books-report.md`
