# True names, roles and attempts of workers

## Objective

Every reader gets the right name, role, model and attempt number of a worker from the API, so that no screen has to guess.

## Scope

- `cli/src`: `delegate` and the launch recipe
- `apps/api/src/modules/delivery`: launch, Brief creation, `brief-attempts.ts`
- `apps/api/src/modules/agent-sessions`: mapper, `runAttempts`
- `sdk/src/agent-work-name.ts`
- `src/features/agents/presence/attempt-groups.ts`, once the API is right

## Current code

- A launch with a task text in Markdown is named after its raw start: "# Home reads only the first level of the live records ## Objective The agents".
- `delegate` without `--type` stores the role `implementer`, also for a review. Most reviews of one orchestrator were stored so.
- `runAttempts` numbers every worker on an Issue as an attempt at it. A running review showed 13 earlier agents that had other work. `linkRelaunches` in the web app now checks that the work is the same.
- All 21 Grok workers seen had `model: null`, although the launch names the model.
- Workers are told to run `docs.check`, and the API answers "project is outside the authorized scope".

## Target design

1. Name: the first heading without Markdown, else the first sentence, at most 80 characters, cut at a word. The same function for the CLI and the API. Existing records keep their stored name and are shown through the function.
2. Role: without a type, the kind of the Brief decides. Without a Brief, a task that starts with Review, Research or Verify gets that type, and the launch says so in its answer. `--type` always wins.
3. Attempts: numbered per Brief, else per task, never per Issue. Then remove the check in `attempt-groups.ts` that the API makes needless.
4. Model: what the launch chose is stored at the launch, for every tool. What the tool reports later replaces it.
5. A worker's credential may run `docs.check` for the project of its Brief, and nothing wider.

## Tests to write

- The name of five real kinds of text: heading, sentence, list, code block, empty.
- A review without a type is a reviewer; `--type implementer` stays.
- Two Briefs on one Issue are attempt 1 each, and a relaunch of one is attempt 2.
- A Grok launch has its model before the tool reports.
- `docs.check` works for the own project and is refused for another one.

## Checks

The typecheck of each changed package, ESLint on the changed files, and the tests named here. Write real numbers in the report, also of failures.
