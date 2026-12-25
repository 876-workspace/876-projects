# Close delivered work

## Objective

One call closes everything that a merged pull request delivered: its Issues with a comment, the Run, and the Goal when nothing in it is open.

## Scope

- New: `mcp/src/deliver-tools.ts`, the operation `work.deliver` in the catalog, `tool-policy.ts`, `schemas.ts`
- `apps/api/src/modules/delivery/delivery.run-finalize.ts` (`finalizeRun`, line 108), `delivery.run-closeout.ts` (`classifyIssueKeys`, `closeDeliveredIssues`)
- `sdk/src/types.ts` (`runFinalizeInputSchema`, line 7636)

Read D05 first. Phase 11 of `plans/low-friction-agent-launches` changes finalize: its line `Issues:` and the way it finds a Run. Start after it is merged, and use its functions. If it is not merged, stop and say so.

`mcp/src/operations/catalog.ts` is generated. Change its source as the note at its top says; if that source is not in the repository, change the file by hand and name it in the report.

## Requirements

### 1. Workflow

`projects_workflow` with `name: "work.deliver"`:

```ts
z.strictObject({
  /** Address of the merged pull request. */
  pullRequest: z.string().min(1).max(2000),
  /** Only when it cannot be found from the delivered Issues. */
  run: z.string().optional(),
  /** Added to the comment on each closed Issue. */
  note: z.string().max(1000).optional(),
  dryRun: z.boolean().optional(),
})
```

It needs `confirm: true`, except for `dryRun`. Rights: those of `run.complete`, for every project it touches. Workers may not use it.

### 2. Steps

1. **Merge.** Read the pull request through the connected GitHub app, as finalize does. Without one, use `gh` where the MCP server runs, with `readPullRequestMerge` from `cli/src/run-finalize-merge.ts`. Move that function to a place that both can import. When neither confirms the merge, stop: `Not merged: <state>` or `The merge could not be confirmed: connect GitHub or run eight76 run finalize --pr <address>`.
2. **Issues.** `classifyIssueKeys` on the title and body. It decides what closes and what stays open.
3. **Run.** The given one, or the Run of the delivered Issues. With several, list them and stop.
4. **Close.** Call `finalizeRun` with the confirmed merge. It closes Issues and Goals and completes the Run. Do not write a second closing.
5. **Comment.** On each Issue that this call closed: `Delivered in <address>.` and the note. An Issue that was already done gets no comment.

### 3. Answer

```text
Delivered by #612: closed PROJ-12, PROJ-13. Run completed. Goal "Faster lists" completed.
Still open: PROJ-14 (named as follow-up).
On this machine: eight76 run finalize --run imprun_… removes the worktree.
```

The data: `{ closed, alreadyDone, leftOpen: [{ key, reason }], run, goal, notDone: [{ step, reason }] }`. The last text line only when the Run has a worktree on record.

- When a step fails after some Issues were closed, the answer says which, and the same call can be sent again. It goes on where it stopped and adds no second comment.
- `dryRun` gives the same answer with "Would close", and writes nothing.

## Cases

| Pull request | Result |
| --- | --- |
| Merged, two delivered Issues, one Run | Both closed with a comment, Run completed |
| Merged, sent twice | The second answer: all already done, no new comment |
| Open, or closed without a merge | Refused, nothing changed |
| Merge cannot be confirmed | Refused, with the command |
| An Issue in a project that the caller may not change | It stays open and is listed without its title; the others close |
| No Run | Issues close; `run: null` |
| Two Runs | Refused; lists both |
| The Goal still has open Issues | The Goal stays open; their number is given |
| The Run has a required check that is missing | Issues close; the Run stays open, with the reason in `notDone` |

## Constraints

- Change only what this Brief names. Do not reformat or move other code.
- Do not commit, push, stash, switch branches or start other agents. The orchestrator commits after a review.
- No compatibility paths and no version fields.
- Follow `.agents/rules/testing.md`. Never weaken a test to make it pass.
- If a line named here has moved, search for the function name. If the function is gone, stop and write that in the report.
- No claim of an agent replaces the confirmation of the merge.
- Files, worktrees and branches are not touched.

## Out of scope

Deploys, releases and plan import.

## Verification

- Database tests for each row, with a false GitHub answer.
- Rights: a worker, a reader, an orchestrator bound to one project.
- Existing finalize and closeout tests stay green without changes.
- Typecheck of the API, `sdk`, `cli` and `mcp`.

## Deliverables

The code, the tests, a changeset, and `plans/leaner-agent-calls/reports/10-close-delivered-work.md` with the number of calls before and after.
