# Guidance for this run

Every agent-facing or rule text this run installs. Workers copy these texts exactly. A gap is marked
`TODO(guidance)` in code and listed in the report; the orchestrator writes the text.

| File                                 | Installed as                                                                                                           | Phase        |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- | ------------ |
| [rule-versions.md](rule-versions.md) | `.agents/rules/unversioned-defaults.md` → renamed `.agents/rules/versions.md` in both repositories; index rows updated | 03a, 04      |
| [rule-releases.md](rule-releases.md) | `.agents/rules/releases.md` in both repositories; row in `.agents/rules/code/index.md`                                 | 09           |
| [release-notes.md](release-notes.md) | Seeded guidance artifact `projects/release-notes` (kind `rule`, workIntents `release`)                                 | 10           |
| [mcp-tools.md](mcp-tools.md)         | MCP tool and parameter descriptions, error messages                                                                    | 03a, 06c, 10 |
| [cli-text.md](cli-text.md)           | CLI help, output lines, generated-file header, lock file format                                                        | 07, 15       |
| [ui-copy.md](ui-copy.md)             | Releases pages, unit page, Shared rules page                                                                           | 08, 14       |
