# Projects terminology (vocabulary v5)

This document is generated. Do not hand-edit term definitions; edit
`sdk/src/vocabulary.ts` and regenerate with:

```bash
pnpm tsx scripts/generate-projects-vocabulary.ts > docs/projects/modern-work-vocabulary/terminology.md
```

| Product term  | Definition                                                                                             |
| ------------- | ------------------------------------------------------------------------------------------------------ |
| Project       | A durable workspace for an independently managed body of work.                                         |
| Goal          | A result the project is pursuing. Groups Issues by purpose, not time.                                  |
| Issue         | The durable, schedulable unit of work.                                                                 |
| Plan          | The durable plan for how an Issue's work should be done.                                               |
| Cycle         | A recurring scheduling window. Answers when work is intended.                                          |
| Run           | One implementation attempt for an Issue.                                                               |
| Step          | A bounded stage of a Run.                                                                              |
| Execution     | One agent's participation in one Run.                                                                  |
| Brief         | A bounded, reusable assignment. Each Execution assigned to it is one attempt; retries reuse the Brief. |
| Report        | A durable account of what an Execution did. Partial or final.                                          |
| Verification  | Structured evidence that expected checks passed or failed.                                             |
| Session       | The runtime connection of an agent. Advanced terminology.                                              |
| Exhibit       | A typed element of a Plan, such as a chart or flow, that 876 renders from data.                        |
| Visual Plan   | A Plan that contains Exhibits.                                                                         |
| Plan feedback | A person's response to a Plan, tied to the revision it was given on.                                   |

Goals use the Goal entity; Goal is not a work-item type. There are no compatibility
aliases, flags, or hints; historical text stays verbatim.
