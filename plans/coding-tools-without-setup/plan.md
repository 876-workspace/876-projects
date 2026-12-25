# Coding tools ready without setup

Project: PROJ
Issue: PROJ-1242
Goal: Coding tools ready without setup

## Summary

The owner installed Grok on two machines, signed in, and still could not launch it: the AI catalog lists no models for it, so `eight76` refused. The owner's rule, 24 December 2026: nobody registers a tool. If it is installed and signed in, "launch Grok on high" works, and so does the next tool.

Most of the path already works. `resolveLaunchTarget` launches a named tool with no saved install, `runPreflight` only warns about a model it does not know, and detected accounts are saved by themselves. One check in front of them refuses first.

| Refusal or gap today | Where | After |
| --- | --- | --- |
| Model not in the catalog | `resolveRecipeModel`, `resolveLaunchModel` | The tool's own model list decides; an unknown model starts with a warning |
| `Grok Build` or `Claude Code` as a name | `launchHarnessId` | Any catalog name works, in any case |
| No model given | A route or model is needed | The tool uses its own default |
| Worker starts without the 876 tools | `ensureInstallMcpTools` covers Claude and Codex | Every tool whose profile describes its MCP file |
| A launch profile with a literal secret | `readLegacyLaunchProfile` | Launches with a warning; the value was never used |
| Grok's limit is invisible | No detection or reader | Read from Grok's agent process |

## Phases

| Phase | Name | Issues | Brief |
| --- | --- | --- | --- |
| 1 | Launch of any installed coding tool | PROJ-1242, PROJ-1076, PROJ-1106, PROJ-1125 | briefs/01-launch-of-any-installed-coding-tool.md |
| 2 | SuperGrok usage reader | PROJ-1243 | briefs/02-supergrok-usage-reader.md |
| 3 | Guide to launching tools and reading usage | PROJ-1180 | briefs/03-guide-to-launching-tools-and-reading-usage.md |

Phases run in order on one branch, `feature/coding-tools-without-setup`. Phases 1 and 2 are code. Phase 3 is written after the deploy.

## Decisions

- [Authority on which models a tool has](decisions/D01-model-authority.md)
- [Source of the Grok limit](decisions/D02-grok-usage-source.md)

## Risks

- **A mistyped model starts a worker.** The tool refuses it within seconds, the run ends as an invalid model, and the message lists the tool's models.
- **`_x.ai/billing` is an extension method that xAI does not document.** When it is missing or changes shape, the read fails like any other reader and the last reading stays, marked old.

## Verification

- Each phase runs the test files its Brief names and the typechecks of what it touches.
- After the release, on both machines: Grok starts through `eight76 delegate` with no setup command, and its stored reading matches Grok's `/usage` screen.
