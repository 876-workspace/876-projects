# Rules for every phase

- **Branches:** in the 876 repository, Phase 1 starts from `feature/redirected-sign-in` as `feature/redirected-sign-in-1`, and each later 876 phase starts from the previous one's branch, with its PR into that branch. Phase 3 is in 876-projects: branch `feature/redirected-sign-in` from its `main`, PR into `main`.
- **Commits:** Conventional Commits, one logical change each. Plan and report files go in their own `docs(plans)` commit. No AI trailers, footers or "Generated with" lines, in commits or PR bodies.
- **PR body:** Summary, Verification (Check and Result table), Notes, and the Issue key CORE-183.
- **Report:** `reports/NN-<brief slug>.md` with Summary, Changes, Verification, Deviations, Known limitations. Then set the phase's runbook row to "PR open" with the link.
- **Pre-launch:** replace and delete. No aliases, adapters, redirects, deprecated names, compatibility re-exports or version fields. Applied migrations are never edited; add a new one.
- **Code:** pnpm only. Search for the existing owner before adding a helper. Move files with `git mv`.
- **Behaviour:** Core's sign-in rules, sessions and security tests keep their meaning. If a security test fails, the change broke something: fix the change, not the test.
- **UI:** reuse `@876/auth/ui` and `@876/ui`. No redesign. Copy is short, plain and in sentence case.
- **Secrets:** never log or return codes, verifiers, tokens or keys.
- **Checks:** the phase's tests plus `typecheck` and `lint` for each package you changed. Fix every failing test you meet. Never deploy, migrate, merge, or edit an env file other than `.env.example`.
- When the code differs from a Brief, the code wins: adapt and note it in the report.
