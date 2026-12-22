# Agent and fleet defect repairs

Project: PROJ
Issue: PROJ-1166
Goal: agent-and-fleet-defect-repairs

## Summary

Agents get wrong or missing answers from the context call, Run finalize, the live view and the fleet board. Ten finished fixes also wait in open pull requests that no longer merge cleanly, and three worker checkouts hold uncommitted changes. This plan repairs the defects and lands the waiting fixes through one integration branch, `fix/agent-and-fleet-repairs`.

## Phases

| Phase | Brief | Issues | Starts |
| --- | --- | --- | --- |
| 1 Pending fix pull requests | 01 | PROJ-1081, 1084, 1085, 1086, 1097, 1104, 1112, 1114, 1119, 1120 | Now |
| 2 Context and record reads | 02 | PROJ-1153, 1154, 1156, 1164, 1165 | Now |
| 3 Run finalize and plan import | 03 | PROJ-1155, 1157, 1158, 1159, 1160, 1161, 1168, 1169 | Now |
| 4 Session liveness and Run steps | 04 | PROJ-1162, 1110, 1084 | After phase 1 |
| 5 Fleet views, command help and usage sync | 05 | PROJ-1163, 1111, 1105, 1152 | After phase 1 |
| 6 CLI tests and remaining failures | 06 | PROJ-1121 | After phases 1 to 5 and 10 |
| 7 Documentation | 07 | PROJ-1166 | After phase 6 |
| 8 MCP item references and failing tests | 08 | PROJ-1170, 1171, 1121 | Now |
| 9 Uncommitted API changes | 09 | PROJ-1167 | Now |
| 10 API and SDK tests outside delivery | 10 | PROJ-1135, 1151 | Now |

## Decisions

- D01: a held phase has its own step status.
- D02: a merged pull request closes a Brief only with evidence.
- D03: a session at work stays alive through its tool calls.

## Risks

- Phases 1, 4 and 5 change the same session and fleet files, so 4 and 5 wait for 1.
- Phases 8, 9 and 10 run beside phases 1 and 3. Their Briefs name the files those phases own.
- Merging does not change the live service. Deployment is a separate step after the final review.

## Verification

Scoped tests per phase. One full typecheck and the changed packages' test suites run on the integration branch before the pull request to `main`.
