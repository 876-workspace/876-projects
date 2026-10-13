# Projects terminology (vocabulary v4)

This document is generated. Do not hand-edit term definitions; edit
`packages/projects/src/vocabulary.ts` and regenerate with:

```bash
pnpm tsx scripts/generate-projects-vocabulary.ts > docs/projects/modern-work-vocabulary/terminology.md
```

| Product term | Definition                                                            |
| ------------ | --------------------------------------------------------------------- |
| Project      | A durable workspace for an independently managed body of work.        |
| Goal         | A substantial body of work broken down into related Issues.           |
| Milestone    | A result the project is pursuing. Groups Issues by purpose, not time. |
| Issue        | The durable, schedulable unit of work.                                |
| Plan         | The durable plan for how an Issue's work should be done.              |
| Cycle        | A recurring scheduling window. Answers when work is intended.         |
| Run          | One implementation attempt for an Issue.                              |
| Step         | A bounded stage of a Run.                                             |
| Execution    | One agent's participation in one Run.                                 |
| Brief        | A bounded instruction assigned to an Execution.                       |
| Report       | A durable account of what an Execution did. Partial or final.         |
| Verification | Structured evidence that expected checks passed or failed.            |
| Session      | The runtime connection of an agent. Advanced terminology.             |

Planning term is Milestone, not Outcome. There are no compatibility
aliases, flags, or hints; historical text stays verbatim.
