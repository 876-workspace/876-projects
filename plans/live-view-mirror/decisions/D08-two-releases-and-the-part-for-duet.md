# Two releases and the part for Duet

Status: agreed

## Context

The owner wants the wrong details out of the live view now, and has cloud capacity in Claude Duet from 2027-01-03 00:55 UTC. The rule is one release for a plan. Duet works from Git only and reaches no machine, no agent tool and no record in 876 Projects.

## Decision

The owner approved two releases on 2027-01-02.

| Part | Phases | Built by |
| --- | --- | --- |
| First release | 2, 3, 6, 7a | Workers on the fleet |
| Second release | 4, 5, 7, 8 | Duet |

The lead reviews and merges both parts, tries the second with the real tools, publishes the guide and makes both releases. Pull requests of Duet are merged into the integration branch only after the first release left it.

## Alternatives considered

One release at the end would leave wrong cards until Duet is done. Giving Duet Phase 3 would leave the centre of the plan without a real Claude Code session to try it on.

## Consequences

Between the two releases:

- The hooks go on sending lists. The server ignores them for a session whose list comes from the tool (D03).
- Lists of Codex, Grok, opencode and Antigravity can still be late. Phase 6 marks them.
- The calls that Phase 4 removes stay. The first release still has to pass the limit of D07.
