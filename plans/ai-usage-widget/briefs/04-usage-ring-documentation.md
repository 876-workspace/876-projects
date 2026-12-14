# Write the usage ring documentation page

Issue: PROJ-837 · Plan: AI usage ring and sheet, Phase 4 · Worker: Gemini Hydrogen or Neon (documentation)

## Objective

Read the merged code of Phases 1 to 3, then write one page in 876 Projects docs, "AI usage ring", published with the `docs.write` workflow to project PROJ.

## Contents

- What the ring number means (the single most-used limit across connected accounts) and its colours.
- What the sheet shows per provider and account, forecasts ("runs out at"), and unavailable accounts.
- Where readings come from and how old they can be; refresh behaviour.
- Who sees it (fleet access) and how to hide it (personal setting); the optional Home widget.
- The `GET /api/usage/summary` response shape and `summarizeUsage` in the SDK.

Write in plain sentences, Stripe-docs style. No files in the repository.
