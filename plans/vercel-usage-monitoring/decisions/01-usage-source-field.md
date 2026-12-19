# Usage source on the account instance

The `deepseek` account runs the `codex` harness, so the collector's harness switch would read it as ChatGPT Codex. Add an optional `usageSource: 'vercel-ai-gateway'` with `apiKeyEnv` on the local instance entry (`localInstanceEntrySchema` in `cli/src/daemon/accounts.ts`). When set, the collector uses the gateway reader instead of the harness reader.

Rejected: a new `vercel` harness. The worker still launches as Codex, and a new harness would touch launch profiles.
