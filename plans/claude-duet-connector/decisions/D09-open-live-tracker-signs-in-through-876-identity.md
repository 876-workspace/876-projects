# OPEN: Live tracker signs in through 876 identity

Kind: open-question
Issue: PROJ-781

## Question

Does the live tracker (https://projects.62-238-47-40.sslip.io) sign people in through 876 identity, or
through local sign-in? D02 assumes 876 identity is the OAuth server.

## Recommended default

Assume 876 identity (hosted dev runs with `IDENTITY_PROVIDER=876`, per `scripts/dev-projects.mjs` in the
monorepo). Confirm before Phase 1 by checking the deployed environment's `IDENTITY_PROVIDER` and where
its sign-in page redirects.

## Blocks

Phase 1 and everything that depends on it. Phases 5 to 7 can go ahead.
