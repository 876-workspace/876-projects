# S0: AI-sized views of the monorepo

**Worker:** Argon high, then the orchestrator for anything that creates repositories. Monorepo. D16 Stage 0.

## Do

1. `scripts/sparse/<product>.txt` for Invoice, Console and Projects Cloud: the `git sparse-checkout set` path list (the
   app, its packages from the Phase 17 report, root config files, `.agents/`). `docs/development/sparse-checkout.md`
   (short) shows `git clone --filter=blob:none --sparse` plus `git sparse-checkout set $(cat scripts/sparse/invoice.txt)`.
2. `scripts/mirrors.mjs`: for each product, the splitsh-lite command (`splitsh-lite --prefix=apps/invoice
   --prefix=packages/invoice … --target=refs/heads/mirror/invoice`) and the push to a read-only mirror repository
   `876-workspace/876-<product>-mirror`. Creating the mirror repositories and running the push is the orchestrator's
   step with the user's approval (outward-facing).
3. Per-product `AGENTS.md` in `apps/<product>/` routing to the rules that product needs (text written by the
   orchestrator in `guidance/later.md` § S0 before launch).

## Checks

A sparse clone of Invoice builds Invoice; the mirror branch contains only the listed prefixes.
