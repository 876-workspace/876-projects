# Runbook

| Phase | Status | Worker | Notes |
| --- | --- | --- | --- |
| hz-main daemon restart | rolled back | orchestrator | bb7c8de90 heartbeat rejected (facts.runtimes); back on 8b3cb440a until deploy |
| Phase 1 | running | claude3 Sonnet medium agex_01a2940a814f | PROJ-1078; claude2 attempt never started |
| Phase 2 | running | DeepSeek flash agex_01a294091eb7 | PROJ-1079, 876 worktree /root/wt/workers-cpu-876 |
| Deploy | planned | orchestrator | Projects API from main, then 876 Workers with the provider |
| Daemons on current build | planned | orchestrator | both machines, after the API deploy |
| Measure | planned | orchestrator | idle CPU/h vs 190 s baseline |
