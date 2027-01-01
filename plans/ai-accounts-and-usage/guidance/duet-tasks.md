# Tasks for Claude Duet

One chat starts these as separate tasks, four at a time. Each has its own branch and its own pull request. Read this list again whenever a task ends: the orchestrator may add rows.

| Order | Phase | Starts after | Branch | Pull request into |
| --- | --- | --- | --- | --- |
| 1 | 1 Accounts after a change of sign-in | Now | `feature/ai-accounts-01-change-of-sign-in` | `main` |
| 2 | 2 Token Pass, tools and unknown accounts | Now | `feature/ai-accounts-02-sheet-repairs` | `main` |
| 3 | 3 Report contract | Now | `feature/ai-accounts-03-report-contract` | integration |
| 4 | 8 Provider registry and plan catalog | Now | `feature/ai-accounts-08-provider-registry` | integration |
| 5 | 4 Storage and heartbeat | 3 | `feature/ai-accounts-04-storage` | integration |
| 6 | 9 Permission levels | 1, 8 | `feature/ai-accounts-09-permission-levels` | integration |
| 7 | 5 Provider readers | 1, 4 | `feature/ai-accounts-05-readers` | integration |
| 8 | 6 Screens, launches and agents | 2, 5 | `feature/ai-accounts-06-screens` | integration |
| 9 | 10 Account identity and sign-in history | 5, 9 | `feature/ai-accounts-10-identity` | integration |
| 10 | 11 Connected and manual accounts | 5, 8, 9 | `feature/ai-accounts-11-connect` | integration |
| 11 | 24 Health and control of the readers | 5, 8 | `feature/ai-accounts-24-health` | integration |
| 12 | 16 Spend in the report and in storage | 6 | `feature/ai-accounts-16-spend` | integration |
| 13 | 7 Command output | 6 | `feature/ai-accounts-07-command-output` | integration |
| 14 | 13 OpenCode Go and MiniMax | 11 | `feature/ai-accounts-13-opencode-minimax` | integration |
| 15 | 20 Usage ring and sheet | 6, 10, 16 | `feature/ai-accounts-20-ring-and-sheet` | integration |
| 16 | 12 Automatic detection | 10, 11 | `feature/ai-accounts-12-detection` | integration |
| 17 | 14 GLM, Kimi, Copilot, Command Code | 11 | `feature/ai-accounts-14-glm-kimi-copilot` | integration |
| 18 | 17 Provider spend readers | 11, 16 | `feature/ai-accounts-17-spend-readers` | integration |
| 19 | 19 Spend limit | 16 | `feature/ai-accounts-19-spend-limit` | integration |
| 20 | 21 AI accounts page | 10, 11, 20 | `feature/ai-accounts-21-page` | integration |
| 21 | 15 Balances of more providers | 11 | `feature/ai-accounts-15-more-balances` | integration |
| 22 | 22 Notices | 10, 19, 20 | `feature/ai-accounts-22-notices` | integration |
| 23 | 18 Azure and Google Cloud credit | 11, 16 | `feature/ai-accounts-18-cloud-credit` | integration |
| 24 | 23 Worth of a subscription | 21 | `feature/ai-accounts-23-worth` | integration |

- "integration" is `feature/ai-accounts-and-usage`. Make each branch from its newest state. For Phases 1 and 2 make it from the newest `origin/main`, take only the plan folder from the integration branch to read it, and do not commit that folder: put the report and findings in the pull request's description.
- "Starts after" means that the pull request of that phase is marked ready. If it is not merged yet, make your branch from that branch, or merge those branches into yours, and name them at the top of your pull request. Never squash or rebase these branches.
- The order is also the order of worth. A finished phase is worth more than two half-finished ones.

## What several tasks touch

- `delivery.prisma`: Phases 4, 9, 10, 16, 18, 19, 22 and 24 each add their own migration with a later timestamp. Nobody edits the migration of another phase.
- `cli/src/daemon/accounts.ts`: Phase 1 changes which identity wins. Phase 9 puts the question "may I" before the reads. Phase 10 moves identity into its own folder. Phases 11 and 12 use that folder and change nothing in it.
- `sdk/src/ai-report/contract.ts`: Phase 3 makes it, Phase 16 adds `spend`, Phase 18 adds credit lots.
- `cli/src/daemon/ai-readers/registry.ts`: Phases 13, 14, 15, 17 and 18 each add lines. Keep both sides in a conflict.
- `sdk/src/usage-summary.ts`: Phase 2 repairs it, Phase 6 moves it to the contract, Phase 20 changes what it chooses.
- `src/features/usage`: Phases 2, 6 and 20, in this order.
- `src/features/fleet/usage-page.tsx`: Phase 21 replaces it. Phases 6, 10 and 11 make only small changes there.
