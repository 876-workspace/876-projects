# Vercel AI Gateway key stored in plain text in profiles.json

Issue: PROJ-1101. Base: `main`. Branch: `fix/proj-1101-vercel-ai-gateway-key-stored-i`. Pull request into: `main`.

## Issue

The DeepSeek gateway key is written as a literal value in /root/.876/profiles.json on powerhouse, outside the 0600 env file meant to hold it, and was printed into a session transcript by a grep.

## Actual behaviour (2026-12-20)
`/root/.876/profiles.json` lines ~286 and ~295 hold `"AI_GATEWAY_API_KEY": "vck_…"` for codex-deepseek-flash and codex-deepseek-pro. The key's intended home is /root/.config/876-keys/vercel-ai-gateway.env (mode 600).

## Expected behaviour
Profiles reference secrets by env file or variable name, never by value. eight76 refuses to save a profile with a literal secret.

## Acceptance criteria
- [ ] Owner rotates the key in Vercel.
- [ ] Profiles use an envFile (or name) reference; profiles.json holds no secret values on either machine.
- [ ] eight76 validates profiles and rejects literal secrets.

## Rules
- Do all of this work yourself in this Claude Duet session. Never start, delegate to or hand off to Claude Code or any other agent.
- Read the code the Issue names before changing it. Find the existing owner before adding anything.
- Pre-launch: replace and delete old code; no compatibility aliases, no version fields.
- Add or update tests for every acceptance criterion you deliver. Run the scoped tests and the typecheck of every package you touch (`pnpm --filter <pkg> exec vitest run <files>`, `pnpm --filter <pkg> typecheck`) and `pnpm check:architecture`.
- One pull request per Issue, conventional commit title in sentence case with no Issue key in the title, body: Summary, Verification (exact commands and results), Known limitations, `Delivers PROJ-1101`. Draft until your checks pass.
- Write your report to `plans/fleet-and-live-view-fixes/reports/18-vercel-ai-gateway-key-stored-in-plain-text-in-prof.md` on this plan branch: summary, changed files, checks with results, deviations, anything left undone.
- Anything you cannot finish: deliver what you can, state the rest under Known limitations and in the report, and move on.
