# Comparison with real tools before a release

Issues: PROJ-1821. Report: `reports/07-comparison-with-real-tools-before-a-release.md`.

## Objective

A difference between a tool and 876 is found by a machine, before each release, and not by the owner.

## Scope

- `cli/src/check-live-view.ts`, only where the scripted run needs it. Phase 7a built the command and the regular run.
- `scripts/release`, and `.agents/skills` or the page that holds the release steps

## Target design

1. **Scripted run** `node scripts/release/live-view-run.mjs --machine <label>` against a test organization, with its own folder and its own service:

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
2. **Release.** The release steps of Projects call the scripted run before the deploy and `check live-view` on both machines after it. Code 1 stops the release. "Not run" for a tool needs a word of the owner.
3. Each fault found later in the live view becomes a step of the scripted run. Write this in the release page and in `.agents/rules` beside the testing rule.

## Tests to write

The scripted run is a test itself. Test its clean-up after a failed step, and that it refuses the live organization.

## Constraints

- Nothing in the live organization is created or changed by the scripted run.
- The run ends what it started, also after a failure.

## Acceptance criteria

- [ ] On `main` before this plan the scripted run fails at the launch step. The report shows the output.
- [ ] On this branch every step passes on hz-main and powerhouse, or the tool is named as not run.

## Verification

The tests of `cli`, both scripted runs with their output in the report, and the typecheck of `cli`.
