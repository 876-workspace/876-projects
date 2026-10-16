# 876 Live Admission — support matrix

> Generated from capability-registry records by `876 matrix --markdown`.
> Do not hand-edit: regenerate after certification runs.

| Harness     | Versions  | Level | Status      | Guard        | Fail-closed | Subagents | Hosted  | Admin       | Todo             | Mirror       | Suite |
| ----------- | --------- | ----- | ----------- | ------------ | ----------- | --------- | ------- | ----------- | ---------------- | ------------ | ----- |
| claude-code | unclaimed | L1    | certified   | hook-command | yes         | unknown   | unknown | managed     | TodoWrite        | hook         | 1.0.0 |
| codex       | unclaimed | L1    | certified   | hook-command | yes         | unknown   | unknown | managed     | update_plan      | hook         | 1.0.0 |
| muse-code   | unclaimed | L1    | certified   | hook-command | yes         | unknown   | unknown | managed     | write_todos      | hook         | 1.0.0 |
| gemini-cli  | unclaimed | L1    | certified   | hook-command | yes         | unknown   | unknown | managed     | write_todos      | hook         | 1.0.0 |
| cursor      | unclaimed | L1    | certified   | hook-command | yes         | unknown   | unknown | managed     | none             | none         | 1.0.0 |
| copilot-cli | unclaimed | L1    | certified   | hook-command | yes         | unknown   | unknown | policy-file | TodoWrite        | hook         | 1.0.0 |
| opencode    | any       | L1    | uncertified | none         | n/a         | unknown   | unknown | none        | todo tools       | plugin-event | n/a   |
| cline       | any       | L1    | uncertified | none         | n/a         | unknown   | unknown | none        | Focus Chain file | file-watch   | n/a   |

- **opencode**: no command-hook transport; plugin events only.
- **cline**: script hooks cannot fail closed; no proven session identity.
