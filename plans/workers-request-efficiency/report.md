# Report: shared caching for session and platform lookups on Workers

Issue: PROJ-953. Covers `brief.md` and `brief-kv-cache.md`. Nothing is committed, pushed or deployed.

## Shared cache on Workers KV (`brief-kv-cache.md`)

The Cache API does nothing on `*.workers.dev`, so the three helpers now use the KV namespace bound as `SHARED_CACHE` (id `4ada6009e7e941ad85804ee6741cc007`). Each helper keeps the same public functions.

- **Binding.** Read through a guarded dynamic `import('cloudflare:workers')`, used only when `navigator.userAgent === 'Cloudflare-Workers'`. Outside Workers, or without the binding, only memory is used. The import carries `webpackIgnore`, `turbopackIgnore` and `@vite-ignore` comments so Next and Vite leave it alone.
- **Values and TTL.** JSON, with `expirationTtl = max(60, ceil(ttlSeconds))`. A TTL under 60 s stays in this isolate's memory only. Memory sits in front of KV on every read.
- **Keys.** `<namespace>:<sha256(key)>`, never the raw token.
- **Failures.** A KV error reads as a miss and never fails a request. The write is handed to `waitUntil`, or runs as a caught promise when there is no request context. No promise is shared across requests.
- **Bindings.** Added `kv_namespaces` to `apps/api/wrangler.jsonc` and `wrangler.jsonc` (web).
- **Service tokens.** `identity/service-token.ts` already reused a minted token until 60 s before expiry through `createSharedCache`. It now shares through KV, under a key derived from the hash of the app key. Tokens are never logged. Their reuse TTL is about 240 s, so they reach KV.

Files, `/root/projects/876-projects`:
- `apps/api/src/http/shared-cache.ts`, `shared-cache.test.ts`
- `src/lib/auth/shared-session-cache.ts`, `shared-session-cache.test.ts`
- `apps/api/wrangler.jsonc`, `wrangler.jsonc`
- `vitest.config.ts` (alias) and `src/test/cloudflare-workers.ts` (stub, so Vite can resolve the Workers-only module in jsdom tests)

Files, `/root/projects/876`:
- `packages/projects-provider-876/src/providers/core/shared-cache.ts`, `shared-cache.test.ts`
- `.../identity/service-token.ts`, `service-token.test.ts`
- `src/cloudflare-workers.d.ts` (ambient types), `tsconfig.build.json` (lists it)

Tests: each helper has a mock-binding test for hit, miss, TTL floor at 60 s, failure as a miss, `waitUntil` use, no secret in the key, and fallback outside Workers and without the binding. The provider test also covers `delete`, and the service-token test covers cross-isolate reuse.

## Results

| Command | Result |
|---|---|
| `apps/api`: `shared-cache.test.ts` | 9 passed |
| `apps/api`: `host-services.test.ts` | 13 passed |
| web: `shared-session-cache.test.ts`, `browser-session.test.ts` | 8 passed |
| provider: `src/providers/identity` and `src/providers/core` | 53 passed (7 files) |
| `cli`: `poll-backoff`, `command-channel`, `delegate-admission` tests | 19 passed |
| `tsc --noEmit`, `apps/api` and web | no errors in touched files |
| `tsc --noEmit`, provider | no errors in touched files |

The provider `tsc` still reports an old `(0, options.fetch ?? fetch)` error in `shared-cache.ts` (line 188). Other files report many Zod type errors that I didn't touch. Web `tsc` was only filtered for touched files, not read in full.

## Other requirements from `brief.md`

I did not re-implement these. I only re-ran their tests from the changed-file list, and I did not review their diffs.

1. **Cross-isolate cache:** the three helpers above. The provider cache is used by `session-access.ts`, `session-verifier.ts`, `core/service-auth/verifier.ts` and `service-token.ts`. The API host-services cache is `apps/api/src/http/shared-cache.ts`, used by the platform and workspace services. The web session lookup is `browser-session.ts`.
2. **No shared in-flight promises:** `core/service-auth/authenticate.ts` and `work/876.ts` are modified in the provider package. Not reviewed here.
3. **Daemon polling:** `cli/src/daemon/poll-backoff.ts`, `command-channel.ts`, `delegate-admission.ts` and `index.ts`. The tests pass.
4. **Billing load:** `apps/billing-api/src/db/client.ts`, `worker.ts`, `document-assets.ts` and `client-lazy.test.ts`. Not run or reviewed here, and the warm `/health` target of under 200 ms is not measured.

## Left

- **Web session TTL.** `SHARED_SESSION_TTL_MS` is 30 s, below KV's 60 s minimum. The web session answer therefore stays in per-isolate memory and never reaches KV. Raising it to 60 s makes sign-out take up to 60 s to apply, and that is the owner's call.
- **Web build.** I did not run the Next/OpenNext build (low memory on the host). Check that the dynamic `cloudflare:workers` import survives it.
- **Deploy.** After the next deploy, confirm KV hits with real traffic (Core and API request counts per hour against the table in `brief.md`).
- **Cleanup.** Remove `worker.out` and `worker-kv.out` from the plan folder.
