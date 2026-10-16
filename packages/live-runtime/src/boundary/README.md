# L3 boundary spikes (§10.1–§10.2)

Two harness-independent enforcement layers, spiked 2026-10-16. Neither is
certified yet; both are honest about what is proven and what is not.

## Gated workspace (Linux) — mechanism proven

`gated-workspace.ts`: the repo is bind-mounted into a private mount
namespace and flipped read-only/read-write as admission changes. Writes
fail with EROFS while unadmitted regardless of tool, shell, or IDE path.

Proven:

- Real `mount -o remount,{ro,rw},bind` flip in a private mount namespace
  (`unshare --mount --propagation private`), asserted in-suite by
  `gated-workspace.test.ts` ("proves the ro/rw flip on a real mount"):
  writes denied read-only, released read-write, `GATE-OK`.
- Serialized flips (last wins), redundant-flip skip, explicit refusal on
  non-Linux and without mount namespaces.

Not yet:

- `876 run --gated` launcher integration (re-exec under `unshare`,
  prepare read-only, spawn harness as a child, broker-driven flips).
- Privilege story per install (root / `--map-root-user` / container).
- macOS (FSKit/macFUSE) and Windows (WinFsp) evaluation.
- Broker admission→flip wiring and flip telemetry.

## ACP mediation — mediation core proven, transport pending

`acp-proxy.ts`: the 876 proxy acts as the ACP client, spawns an
ACP-speaking agent over JSON-RPC/stdio, and admission-checks
`session/request_permission`, `fs/write_text_file`, and `terminal/create`
before answering. Denials and admission-check failures return JSON-RPC
errors (fail closed); reads and unrelated traffic pass through.

Proven (against a fake ACP agent over in-memory frames):

- Deny routing with reason codes, fail-closed on admission errors,
  id-required mediated calls, passthrough integrity, mediation ledger.

Not yet:

- End-to-end with a real ACP harness binary (none available in this
  environment). The conformance case is specified, not executed.
- Hold-and-heal on denied calls (check → hold → release on repair).
- stdio child-process transport wrapper around `route()`.

## Claim discipline

Neither spike raises any harness above its certified level. The gated
workspace is the L3 path for Linux; ACP mediation is a fallback that can
reach L2/L3 per agent once a real harness proves the transport.
