---
size: small
---

# Phase 7: Docs check, records and handoff (orchestrator)

Needs Phase 6 gate met.

1. **Docs check.** Run the `docs.check` workflow on the run's changed paths (`git diff --name-only main...feature/mcp-tool-surface`). Resolve each requirement with `docs.write` or a specific no-impact reason. Run it again until clean.
2. **Records.**
   - Every child has a final Execution Report. Submit the orchestration report (`execution.report` workflow) on the main session.
   - Update the goal plan with the outcome and the Phase 6 numbers.
   - Mark the Decisions accepted.
   - Run `eight76 plans import plans/mcp-tool-surface --project PROJ --issue <issue key>` so the folder in 876 matches the repo.
   - Close the Issue (`projects_write resource issue action update`, status done) once the PR is open.
3. **PR.** One PR, `feature/mcp-tool-surface` → `main`, titled `feat(mcp): six tools over an operation registry`. The body has the plan's §1.2 table, the Phase 6 before/after table, the breaking changes (every legacy tool name gone, `PROJECTS_MCP_PROFILE` gone, operator commands moved to `eight76`), and links to the reports. No AI attribution lines (repo hook).
4. **Deploy (not in this run).** API-side text (notices, Brief context text, guidance seeds) reaches production only with the next API deploy, which is the final deploy (memory: deploy everything at the very end). Until then, live notices and the live guidance artifacts still name legacy tools.
   - Tell the user.
   - Offer two options: publish the updated guidance seeds now through Console → Server Guidance (a production write, so **ask first**), or wait for the final deploy.
   - The local MCP install already serves the new instructions, role defaults (bundled fallback) and tools.
5. **Tell the user**: the before/after numbers, what moved to the CLI, the deploy status, and any TODO(guidance) left open.
