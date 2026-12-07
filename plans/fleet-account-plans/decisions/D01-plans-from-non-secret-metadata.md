# Plans come only from non-secret metadata, never token files

Status: accepted · Owner, 2026-12-07

## Decision

The daemon reads a plan from `.claude.json` `oauthAccount.organizationType` and `organizationRateLimitTier` (Claude), from `rate_limits.plan_type` in Codex session files it already reads for usage, and from the Antigravity quota reader's tier. It never opens `.credentials.json`, `auth.json` or OAuth token files, keeping the rule in `readProviderAccountMetadata`. Only a normalized label (`pro`, `max`, `ultra`, `plus`, `pro-200`, `free`…) leaves the machine.

## Consequences

A plan change shows after the harness refreshes its own metadata (next sign-in or session), not instantly. Owners can override the plan on the account.
