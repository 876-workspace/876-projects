# Each provider validates its own configuration

Status: accepted (proposed by the orchestrator; owner approved planning 2026-12-15)

## Decision

Configuration checks move into the descriptor that needs them:

| Variables | Owner after this plan |
| --- | --- |
| `LOCAL_AUTH_SECRET`, `LOCAL_SERVICE_KEY` | built-in `local` identity and storage descriptors |
| `LOCAL_STORAGE_DIR`, `LOCAL_STORAGE_URL` | built-in `local` storage descriptor |
| `S3_*` | built-in `s3` storage descriptor |
| `AUTH_PROVIDER`, `OIDC_*`, `PROJECTS_PUBLIC_URL` | built-in `local` identity descriptor (calls `validateAuthentication`) |
| `API_URL`, `API_876_SECRET_KEY`, `OAUTH_*`, `SESSION_COOKIE_SECRET`, `BILLING_API_URL`, `WORK_API_URL`, `STORAGE_API_URL`, `TIME_API_URL` | the private package's descriptors (Phase 2) |

The host collects every selected descriptor's problems and throws one `ProviderConfigurationError` with all of them.

## Consequences

`validateProviderConfiguration` keeps only selection parsing and aggregation. The rule "`AUTH_PROVIDER=oidc` requires `IDENTITY_PROVIDER=local`" stays inside the local identity descriptor.
