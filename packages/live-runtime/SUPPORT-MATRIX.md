# 876 Live Admission — support matrix

> Generated from capability-registry records by `876 matrix --markdown`.
> Do not hand-edit: regenerate after certification runs.

| Harness | Versions | Level | Status | Guard | Fail-closed | Subagents | Hosted | Admin | Todo | Mirror | Suite |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| claude-code | unclaimed | L1 | simulator-passed | hook-command | yes | unknown | unknown | managed | TodoWrite | hook | 1.0.0 |
| codex | unclaimed | L1 | simulator-passed | hook-command | yes | unknown | unknown | managed | update_plan | hook | 1.0.0 |
| muse-code | unclaimed | L1 | simulator-passed | hook-command | yes | unknown | unknown | managed | write_todos | hook | 1.0.0 |
| gemini-cli | unclaimed | L1 | simulator-passed | hook-command | yes | unknown | unknown | managed | write_todos | hook | 1.0.0 |
| cursor | unclaimed | L1 | simulator-passed | hook-command | yes | unknown | unknown | managed | none | none | 1.0.0 |
| copilot-cli | unclaimed | L1 | simulator-passed | hook-command | yes | unknown | unknown | policy-file | TodoWrite | hook | 1.0.0 |
| opencode | any | L0 | uncertified | none | n/a | unknown | unknown | none | todo tools | plugin-event | n/a |
| cline | any | L0 | uncertified | none | n/a | unknown | unknown | none | Focus Chain file | file-watch | n/a |
| windsurf | any | L0 | uncertified | none | n/a | unknown | unknown | none | unknown | none | n/a |
| kiro | any | L0 | uncertified | none | n/a | unknown | unknown | none | unknown | none | n/a |
| droid | any | L0 | uncertified | none | n/a | unknown | unknown | none | unknown | none | n/a |
| augment | any | L0 | uncertified | none | n/a | unknown | unknown | none | unknown | none | n/a |
| amp | any | L0 | uncertified | none | n/a | unknown | unknown | none | unknown | none | n/a |
| aider | any | L0 | uncertified | none | n/a | unknown | unknown | none | unknown | none | n/a |
| continue | any | L0 | uncertified | none | n/a | unknown | unknown | none | unknown | none | n/a |

- **claude-code unclaimed**: simulator passed; real harness execution remains unverified.
- **codex unclaimed**: simulator passed; real harness execution remains unverified.
- **muse-code unclaimed**: simulator passed; real harness execution remains unverified.
- **gemini-cli unclaimed**: simulator passed; real harness execution remains unverified.
- **cursor unclaimed**: simulator passed; real harness execution remains unverified.
- **copilot-cli unclaimed**: simulator passed; real harness execution remains unverified.
- **opencode any**: no command-hook transport; plugin events only.
- **cline any**: script hooks cannot fail closed; no proven session identity.
- **windsurf any**: shell-hook blocking reported but payload schema unverified (secondary sources only).
- **kiro any**: trigger blocking reported but payload schema unverified (secondary sources only).
- **droid any**: hook events reported but fail semantics unverified (secondary sources only).
- **augment any**: hook events reported but fail semantics unverified (secondary sources only).
- **amp any**: Bun plugin hooks reported but blocking semantics unverified (secondary sources only).
- **aider any**: no hook interface identified; launcher supervision only.
- **continue any**: no hook documentation found; launcher supervision only.
