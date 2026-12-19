# Gateway token pass reader

## Outcome
The daemon reads the Vercel AI Gateway credits for any account instance with `usageSource: 'vercel-ai-gateway'` and stores ledger rows like the OpenRouter reader does.

## Current code
- `cli/src/daemon/usage-readers.ts`: `readOpenRouterUsage(input)` returns `LimitInput[]`; `readOptionalAccountUsage(input)` dispatches API-key readers by `harnessKey === 'openrouter'`.
- `cli/src/daemon/usage-collector.ts` around line 315: the optional-reader branch runs when `subject.t3InstanceId` or `subject.harness === 'openrouter' && subject.apiKeyEnv`. It returns `auth-required` when the key variable is empty, and `auth-required` or `rate-limited` from the HTTP status.
- `cli/src/daemon/accounts.ts`: `localInstanceEntrySchema` (strict) has `apiKeyEnv`.

## Target
1. `accounts.ts`: add `usageSource: z.enum(['vercel-ai-gateway']).optional()` to `localInstanceEntrySchema`. Carry it through to the usage subject the same way `apiKeyEnv` travels (follow `apiKeyEnv` with grep through `usage-installs.ts`, `usage-snapshot.ts` and `usage-collector.ts`).
2. `usage-readers.ts`: add `readVercelGatewayUsage(input)` with the same input shape as `readOpenRouterUsage` (`baseUrl` defaults to `https://ai-gateway.vercel.sh/v1`). Call `GET {baseUrl}/credits` with `authorization: Bearer <key>`. Parse with Zod; amounts are strings, so convert with `Number()` and skip non-finite values. Return these rows (unit `usd`, provenance `reader`, scope `account`):

| rawId | bucket | windowKind | windowMinutes | used | limit | resetsAt |
|---|---|---|---|---|---|---|
| `vercel-gateway:daily` | `vercel-gateway` | `daily` | 1440 | `token_pass.window.used` | `token_pass.window.limit` | `token_pass.window.resets_at` in seconds |
| `vercel-gateway:pass` | `vercel-gateway:pass` | `credits` | null | `granted - remaining` | `granted` | `token_pass.resets_at` in seconds |
| `vercel-gateway:balance` | `vercel-gateway:balance` | `balance` | null | `total_used` | null | null |

   `state` is `exhausted` when used ≥ limit, or `remaining` ≤ 0 for the pass row; else `available`. `usedPercent` uses `percentFromAmounts`. A missing `token_pass` returns only the balance row. Never log or return the key.
3. `readOptionalAccountUsage`: add `usageSource?: string | null`; when it is `vercel-ai-gateway` and `apiKeyEnv` is set, add `readVercelGatewayUsage` rows.
4. `usage-collector.ts`: run the optional branch for `subject.usageSource === 'vercel-ai-gateway' && subject.apiKeyEnv` too, with the same empty-key `auth-required` check, and skip the Codex app-server reader for such a subject. Return `detectedPlan: { label: 'Vercel AI Gateway token pass', source: 'vercel-gateway' }` when a pass row exists (extend the `DetectedPlan['source']` union in `plan-label.ts`).
5. Set `"usageSource": "vercel-ai-gateway", "apiKeyEnv": "AI_GATEWAY_API_KEY"` on `instances.codex-deepseek` in `/root/.876/accounts.json` on powerhouse **only after** tests pass, and make sure the daemon's environment can load the key (document how in your report; do not print it).

## Tests
- `usage-readers.test.ts`: fixture `{"balance":"0","total_used":"0.04","token_pass":{"granted":"5","remaining":"4.96","resets_at":"2027-01-19T00:00:00Z","window":{"limit":"1","used":"0.04","resets_at":"2026-12-20T00:02:00Z"}}}` → three rows with the values above; a spent window → `exhausted`; HTTP 401 → no rows; no key → no rows and no fetch.
- `usage-collector.test.ts`: a `codex` subject with the gateway source uses the gateway reader, not the app-server; missing key → `auth-required`; 401 → `auth-required`.

## Checks
`pnpm --dir cli exec vitest run src/daemon/usage-readers.test.ts src/daemon/usage-collector.test.ts` and `pnpm --dir cli exec tsc --noEmit -p .`. Then a live read: `set -a; . /root/.config/876-keys/vercel-ai-gateway.env; set +a` and run the reader once from a small tsx script; report the row values, never the key.
