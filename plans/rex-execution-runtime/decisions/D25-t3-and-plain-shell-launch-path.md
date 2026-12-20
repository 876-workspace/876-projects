---
kind: open-question
---
# OPEN: T3 and plain-shell launch path after the launcher is removed

Issue: PROJ-1071.

## Question
When PROJ-1003 removes the process launcher, do T3 workers and `--runtime none` (plain shell) keep a small launch path of their own, or are both retired so Rex is the only runtime?

## Options
| Option | Keeps | Cost |
| --- | --- | --- |
| A. Keep a small path | T3 launches through T3's own agent tools using the shared `launch/` modules (Brief 06); `--runtime none` spawns one process with the memory cap and no engine supervision | A second, thin path to test; the Rex failure hint can keep pointing to `--runtime none` |
| B. Retire both | Rex only | T3 users must run Rex (Decision D14 already says T3 users run the same recipe through T3); machines without Rex cannot launch; the `REX_UNAVAILABLE_HINT` and `none` option are deleted |

## Recommended default
A for T3 (D14 keeps T3 a supported surface), B for `--runtime none`: drop the plain-shell option and change the Rex failure hint to say how to install or start Rex. Work that does not depend on this answer continues.
