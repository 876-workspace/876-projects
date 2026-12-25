# Runs left open after their Issues close

Issues: PROJ-1353, PROJ-1354 · Goal: Agent and fleet defect repairs

## Summary

On 25 December 2026, 111 Runs were open on Issues that are Done. Nothing closes a Run when its Issue closes, and once its root session has ended no other session may complete it. A second defect stops Codex installs that use an API key from launching.

## Approach

| Phase | Name | Brief |
| --- | --- | --- |
| Phase 1 | Runs that close with their Issues | `briefs/01-runs-that-close-with-their-issues.md` |
| Phase 2 | Sign-in check for installs with an API key | `briefs/02-sign-in-check-with-an-api-key.md` |

The phases share no files and can run together. Both go into `feature/low-friction-agent-launches`.

## Verification

After the release, run the one-time command with a dry run, read its list, then run it for real.
