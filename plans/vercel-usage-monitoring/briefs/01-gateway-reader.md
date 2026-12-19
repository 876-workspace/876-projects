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
| `vercel-gateway:window` | `vercel-gateway` | see below | see below | `token_pass.window.used` | `token_pass.window.limit` | `token_pass.window.resets_at` in seconds |
| `vercel-gateway:pass` | `vercel-gateway:pass` | `credits` | null | `granted - remaining` | `granted` | `token_pass.resets_at` in seconds |
| `vercel-gateway:balance` | `vercel-gateway:balance` | `balance` | null | `total_used` | null | null |

   Window kind and minutes come from the response, never a fixed day: if `token_pass.window` has a `duration`/`period` field, use it; otherwise infer from `resets_at`: a reset within 5 hours of now → `five_hour`, 300; within 24 hours → `daily`, 1440; else `unknown`, null. Record the inference in a code comment. The pass row is `monthly`, 43200 when `token_pass.resets_at` is within 32 days, else `credits`, null. Pass any unknown `token_pass` fields through Zod `looseObject` so a new shape does not fail the read.
   `state` is `exhausted` when used ≥ limit, or `remaining` ≤ 0 for the pass row; else `available`. `usedPercent` uses `percentFromAmounts`. A missing `token_pass` returns only the balance row. Never log or return the key.
3. `readOptionalAccountUsage`: add `usageSource?: string | null`; when it is `vercel-ai-gateway` and `apiKeyEnv` is set, add `readVercelGatewayUsage` rows.
4. `usage-collector.ts`: run the optional branch for `subject.usageSource === 'vercel-ai-gateway' && subject.apiKeyEnv` too, with the same empty-key `auth-required` check, and skip the Codex app-server reader for such a subject. Return `detectedPlan` with source `vercel-gateway` when a pass row exists: label `Token Pass Plus` when granted ≥ 200 and there is no short window, `Token Pass` when there is a five-hour window, else `Token Pass (legacy)` (extend the `DetectedPlan['source']` union in `plan-label.ts`).
5. Set `"usageSource": "vercel-ai-gateway", "apiKeyEnv": "AI_GATEWAY_API_KEY"` on `instances.codex-deepseek` in `/root/.876/accounts.json` on powerhouse **only after** tests pass, and make sure the daemon's environment can load the key (document how in your report; do not print it).

## Tests
- `usage-readers.test.ts`: fixture `{"balance":"0","total_used":"0.04","token_pass":{"granted":"5","remaining":"4.96","resets_at":"2027-01-19T00:00:00Z","window":{"limit":"1","used":"0.04","resets_at":"2026-12-20T00:02:00Z"}}}` → three rows with the values above; a spent window → `exhausted`; HTTP 401 → no rows; no key → no rows and no fetch.
- A fixture whose window resets in 3 hours → `five_hour`, 300.
- Gateway refusals: a worker exit or reader response with HTTP 429 from the gateway marks the window row exhausted until `resets_at`; 403 marks the pass row exhausted. Make sure `parseHarnessEnd` in `quota-parsers.ts` classifies a Codex exit carrying a gateway 429/403 quota message as `quota` for this account, not auth; add a test with a realistic message.
- `usage-collector.test.ts`: a `codex` subject with the gateway source uses the gateway reader, not the app-server; missing key → `auth-required`; 401 → `auth-required`.

## Checks
`pnpm --dir cli exec vitest run src/daemon/usage-readers.test.ts src/daemon/usage-collector.test.ts` and `pnpm --dir cli exec tsc --noEmit -p .`. Then a live read: `set -a; . /root/.config/876-keys/vercel-ai-gateway.env; set +a` and run the reader once from a small tsx script; report the row values, never the key.

## Amendment (owner screenshots, 2026-12-19)
- Token Pass is one shared allowance that models draw on at different rates. On the $5 tier: GLM 5.3 $100 (20×), DeepSeek V4.1 Flash $50 (10×), Kimi 3.1 $25 (5×), Ergo 1.0 $25 (5×), GLM 5.3 Flash $25 (5×). If the credits response (or a documented per-model endpoint you find in the response shape) gives per-model usage, emit one row per model with `scope: model_family` and `scopeModel` set to the gateway model id; otherwise keep the shared rows and put the multiplier table in a constant used only for display labels, sourced from this Brief with a comment.
- The current key is not on a Token Pass subscription: its $5 is a credit grant ending 2027-01-19. Label detection: `Token Pass` / `Token Pass Plus` only when the response says so (a tier/plan field) or the window shape matches; otherwise `AI Gateway credit grant`.
- A Vercel team paused for hosting fair-use limits (deployments, bandwidth) does not affect Token Pass or AI Gateway credits (owner, 2026-12-19). Do not read or report the team pause; only gateway responses decide gateway state.
