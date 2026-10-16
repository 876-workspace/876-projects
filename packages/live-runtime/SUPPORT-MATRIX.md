# 876 Live Admission — support matrix

> Generated from capability-registry records by `876 matrix --markdown`.
> Do not hand-edit: regenerate after certification runs.

| Harness | Versions | Level | Status | Guard | Fail-closed | Subagents | Hosted | Admin | Todo | Mirror | Suite |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| claude-code | unclaimed | L1 | certified | hook-command | yes | unknown | unknown | managed | TodoWrite | hook | 1.0.0 |
| codex | unclaimed | L1 | certified | hook-command | yes | unknown | unknown | managed | update_plan | hook | 1.0.0 |
| muse-code | unclaimed | L1 | certified | hook-command | yes | unknown | unknown | managed | write_todos | hook | 1.0.0 |
| gemini-cli | unclaimed | L1 | certified | hook-command | yes | unknown | unknown | managed | write_todos | hook | 1.0.0 |
| cursor | unclaimed | L1 | certified | hook-command | yes | unknown | unknown | managed | none | none | 1.0.0 |
| copilot-cli | unclaimed | L1 | certified | hook-command | yes | unknown | unknown | policy-file | TodoWrite | hook | 1.0.0 |
| opencode | any | L1 | uncertified | none | n/a | unknown | unknown | none | todo tools | plugin-event | n/a |
| cline | any | L1 | uncertified | none | n/a | unknown | unknown | none | Focus Chain file | file-watch | n/a |
| windsurf | any | L1 | uncertified | none | n/a | unknown | unknown | none | unknown | none | n/a |
| kiro | any | L1 | uncertified | none | n/a | unknown | unknown | none | unknown | none | n/a |
| droid | any | L1 | uncertified | none | n/a | unknown | unknown | none | unknown | none | n/a |
| augment | any | L1 | uncertified | none | n/a | unknown | unknown | none | unknown | none | n/a |
| amp | any | L1 | uncertified | none | n/a | unknown | unknown | none | unknown | none | n/a |
| aider | any | L1 | uncertified | none | n/a | unknown | unknown | none | unknown | none | n/a |
| continue | any | L1 | uncertified | none | n/a | unknown | unknown | none | unknown | none | n/a |

- **opencode**: no command-hook transport; plugin events only.
- **cline**: script hooks cannot fail closed; no proven session identity.
- **windsurf**: shell-hook blocking reported but payload schema unverified (secondary sources only).
- **kiro**: trigger blocking reported but payload schema unverified (secondary sources only).
- **droid**: hook events reported but fail semantics unverified (secondary sources only).
- **augment**: hook events reported but fail semantics unverified (secondary sources only).
- **amp**: Bun plugin hooks reported but blocking semantics unverified (secondary sources only).
- **aider**: no hook interface identified; launcher supervision only.
- **continue**: no hook documentation found; launcher supervision only.
