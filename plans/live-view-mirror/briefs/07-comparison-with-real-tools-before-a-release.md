# Comparison with real tools before a release

Issues: PROJ-1821. Report: `reports/07-comparison-with-real-tools-before-a-release.md`.

## Objective

A difference between a tool and 876 is found by a machine, before a release and every ten minutes after it, and not by the owner.

## Scope

- `cli/src/check-live-view.ts` (new), `cli/src/cli.ts` (group `check`), `cli/src/help.ts`
- `cli/src/daemon/mirror`, for the regular run
- `scripts/release`, and `.agents/skills` or the page that holds the release steps

## Target design

1. **`eight76 check live-view [--json] [--session <id>]`** reads each running session of this machine in two ways: the tool's record through its `ToolSource`, and the live record from the API as a viewer gets it. It does not use the memory of the service. It prints one line for each difference:

   ```text
   agex_…  Claude Code  to-dos   tool 24 (2 in progress)   876 3   since 23:38
   ```

   Compared: to-dos (key, title, status, order), activity younger than three minutes, model, folder, running or ended, sub-agents, and whether the Issue on the card is open. Code 0 without a difference, 1 with one, 2 when it could not compare. A difference is checked again after 15 seconds before it counts.
2. **Regular run.** The service does the same every ten minutes. A difference that stands in two runs goes to the log and to the inbox of the owner, as in Phase 6, with the kind `agent.out-of-date` and the lines above.
3. **Scripted run** `node scripts/release/live-view-run.mjs --machine <label>` against a test organization, with its own folder and its own service:

   | Step | Then compare |
   | --- | --- |
   | Start a session of each installed tool that writes three to-dos | Lists equal |
   | Change one, rename one, set two to in progress | Equal |
   | The orchestrator without an Issue launches a worker on an Issue without a Run, then changes its list | Equal, and its Issue did not change |
   | Move it with `projects_session` to an Issue of another Project | Equal |
   | Restart the service, with a change while it is down | Equal within a minute |
   | Block the API for ten minutes (two with `--short`), with a change | Out of date meanwhile, equal within a minute after |
   | Kill the service for good | The hooks go on, or the mark comes within three minutes |
   | End a sub-agent while the API is blocked | Ended within a minute after |
   | Close the Run of a working session | Still running |

   It asks each tool for one short task and the smallest model, and says before it starts what it will use. `--tools` chooses. A tool without usage counts as "not run" and is named.
4. **Release.** The release steps of Projects call the scripted run before the deploy and `check live-view` on both machines after it. Code 1 stops the release. "Not run" for a tool needs a word of the owner.
5. Each fault found later in the live view becomes a step of the scripted run. Write this in the release page and in `.agents/rules` beside the testing rule.

6. **Usage.** Compare requests and processor time of the Projects API for each open session and hour, a day before and a day after, from Cloudflare's `workersInvocationsAdaptive`. By D07 a rise stops the release.

## Tests to write

The comparison itself, on two made-up states for each kind of difference, and its three exit codes. The scripted run is the test of the rest.

## Constraints

- Nothing in the live organization is created or changed by the scripted run.
- The run ends what it started, also after a failure.

## Acceptance criteria

- [ ] On `main` before this plan the scripted run fails at the launch step. The report shows the output.
- [ ] On this branch every step passes on hz-main and powerhouse, or the tool is named as not run.

## Verification

The tests of `cli`, both scripted runs with their output in the report, and the typecheck of `cli`.
