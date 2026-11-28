# Runbook: live view clarity

| Step | Issue | Worker | Status |
|---|---|---|---|
| 1 Access requests expire | PROJ-193 | agy1-neon, agex_01a2232a742d | queued |
| 2 Short live card | PROJ-196 | claude2-opus-medium | waits for step 1 review |
| 3 Review, merge, redeploy | - | orchestrator | pending |
| 4 RC presence, to-do sync, queued identity | PROJ-194, 195, 197 | later | not started |
| 5 Docs | - | Gemini | not started |

Branch: fix/proj-193-expire-access-requests (worktree /root/wt/proj193). One worker at a time.
