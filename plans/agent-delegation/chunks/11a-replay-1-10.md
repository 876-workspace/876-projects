# Chunk 11a — Fake harness kit and replay rows 1–10

Parent brief: `briefs/11-incident-replay-suite.md` — implement **§A and rows 1–10 of §B**.
Depends on: Phases 01–10 committed.

Files you own: `cli/src/daemon/__fixtures__/**`, `cli/src/daemon/__tests__/**`, the API/MCP test files rows 1–10 name. Fix product code only for defects a test exposes, minimally, each listed separately in the report.

Done when: rows 1–10 pass or each failing row has its defect and the exact remaining work.
Tests to run: the replay suite and the package suites it touches, one at a time.
Report: `reports/11a-replay-1-10-report.md`
