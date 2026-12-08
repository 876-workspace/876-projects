# AI attribution policy

Git authorship and co-authorship in this repository identify human contributors only.

AI attribution trailers, footers, and co-author lines are rejected locally by `.githooks/commit-msg` (install once per clone with `pnpm hooks:install`) and in CI by the `Commit rules` workflow.

The canonical agent rule tree is `.agents/rules/`; do not recreate a Claude rule mirror.
