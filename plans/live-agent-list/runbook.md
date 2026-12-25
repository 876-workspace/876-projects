# Runbook

| Phase | Worktree | Status |
| --- | --- | --- |
| Phase 1 | powerhouse `/root/wt/live-agent-list` | Done |
| Phase 2 | The same worktree | Done |
| Phase 3 | None | After the merge to `main` |

Workers run Claude Sonnet at high effort. The orchestrator reviews each diff, commits per phase and opens one pull request into `feature/low-friction-agent-launches`.

After the merge, close pull requests #506, #509, #510 and #513 with a link, if the owner agrees.
