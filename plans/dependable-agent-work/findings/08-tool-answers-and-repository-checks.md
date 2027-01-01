# Findings

- `mcp/src/gateway/session.ts`, `session.test.ts`, `describe.test.ts`: not formatted by Prettier on HEAD (ran it). No check stopped it. Sure.
- `mcp/src/gateway/sizes.test.ts:245` and `:264`: the context answer is still over its limit, held by `it.fails` (PROJ-1358). Ran it. Sure.
