# Phase 11: Handoff and deploy (orchestrator)

## Steps

1. Review every phase report and the branch diff. Run the full checks the repository's CI runs for the changed packages. Commit reviewed work in logical commits (no AI attribution lines; the repository's hook rejects them).
2. Show the owner the local build at the acceptance cases (screenshots from Phase 10, or a live session). Record his verdict.
3. **No pull request until every phase is done** (owner's rule). Then open one PR for the branch, with the plan's PR template headings.
4. **Deploy once, at the end, straight to production** (owner's rule), after local verification:
   - apply migrations, if Phase 5 wrote one;
   - deploy API then web, following `.agents/skills/deployment/SKILL.md` and the Netlify facts (web build needs about 6 GB heap and nothing else heavy running);
   - curl `/health`;
   - run the guidance seed and release the changed guides to stable.
5. Run Phase 9 (PROJ adoption) after the deploy.
6. Final report: what changed per decision; checks; screenshots; what agents now receive; known limits; the follow-ups in plan §11.
