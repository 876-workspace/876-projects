# Run finalize for a repository Projects has not registered

Project: PROJ
Issue: PROJ-328

## Summary

`eight76 run finalize --run imprun_01a243c9b03f745ea61c21b5c77e76bc --pr https://github.com/876-workspace/876/pull/1107 --plan plans/organization-industry-provisioning` reported `links: failed, The repository could not be found` for a merged pull request. The PR state stayed unknown, so the Run was never completed and no receipt was written. The fix records the merge from the orchestrator's GitHub evidence when the repository is not registered in Projects, and still completes the Run.

## Phases

### Phase 1
Find which call in the links step returns `projects/repository-not-found`, and make finalize tolerate an unregistered repository when merge evidence is present (Brief 01).

## Verification

Scoped tests for the server finalize service and the CLI, typechecks, then a dry run against the Run above.