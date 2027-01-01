# Runbook

- **Claude Duet** writes every phase, from `guidance/duet-tasks.md`. `duet-prompt.txt` starts it.
- **The orchestrator** reads every diff, has each pull request reviewed by a model of another provider, merges into `feature/live-view-and-console-look`, keeps that branch current with `main`, and updates 876 Projects, because Duet does not report there.
- At the end the branch goes into `main` in one pull request, is released once, and pull requests 718 and 719, which it contains, are closed with a note.

## Before the start, by the orchestrator

1. Put the findings of the outside review of pull requests 718 and 719 into `guidance/review-of-the-cards.md`.
2. Check that the release of `feature/dependable-agent-work` is in `main`. If not, Phase 1 says what it does.

## While Duet works

- Until Phase 4 is released, do not finalize a Run from the session that goes on working.
- File the findings of each phase as Issues after checking them in the code.
- Look at each screen of the Console phases beside the running Console.
