# Worktrees are opt-in

## Decision

Recipes run in the directory the orchestrator names (default: the main checkout). A worktree is created only with `--worktree`, when phases may overlap. The recipe never creates one on its own.
