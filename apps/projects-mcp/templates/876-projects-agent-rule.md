# 876 Projects MCP

This repository uses 876 Projects as its source of truth for planning and
implementation tracking. Install the canonical portable rule into the agent
instructions for your harness:

`https://github.com/876-workspace/876/blob/main/docs/projects/agent-rules/876-projects-mcp.md`

Keep the source path above as the only normative copy. Do not paraphrase it
into a second, drifting rule. The key distinction is: a Project Phase is an
outcome-oriented planning stage; a Cycle is a time box; an Issue is schedulable
work; a Run is one Issue implementation attempt; and an Implementation Step is
a run-local execution stage, never a Project Phase.

## Harness integration

- **Codex**: add the canonical rule to the repository `AGENTS.md` or to the
  Codex instruction file configured for this repository. Keep repository-wide
  instructions in `AGENTS.md`.
- **Claude Code**: add a short `CLAUDE.md` pointer to the canonical rule or
  include it as a Claude rule. Avoid copying a separate normative version.
- **Cursor**: add a pointer in `.cursor/rules/` with repository-wide
  application, or use `AGENTS.md` when the installed Cursor version consumes
  it.
- **GitHub Copilot**: add a pointer or short summary to
  `.github/copilot-instructions.md`; use the canonical rule for full semantics.

The repository may keep harness-specific discovery pointers, but changes to
876 Projects semantics belong in the canonical file. Where a harness cannot
load the canonical file directly, copy its current contents and review for
drift when the source changes.
