# Boundary platform evaluation: macOS and Windows (§10.1)

The Linux gated workspace is proven (see `README.md`). This note records
what macOS and Windows need before either can host an L3 boundary. It is
analysis, not certification: no macOS or Windows host was available in
this environment, so nothing here is executed.

## macOS

Options, in preference order:

1. **FSKit passthrough filesystem** (macOS 15+, first-party). A broker-
   owned FSKit volume fronts the repo; admission flips a write gate in
   the FSKit callbacks. No kernel extension, App Store compatible API
   surface. Must prove: write-denied errors surface correctly to shells,
   IDEs, and git; flip latency under the hold-and-heal window; behavior
   when the broker dies (volume must fail closed, not hang the harness).
2. **macFUSE passthrough** (third-party kext/system extension). Same
   shape as FSKit but with a kernel-component install and user approval.
   Fallback if FSKit semantics prove insufficient.
3. **Read-only bind + copy-on-release**: no real gate (a copy is not a
   boundary). Not acceptable for L3.

Open questions: FSKit write-denial error codes per consumer; Finder and
Xcode behavior on denied writes; whole-disk vs instead per-repo volumes.

## Windows

Options, in preference order:

1. **WinFsp passthrough filesystem** (third-party driver, widely used).
   Broker-owned WinFsp volume with an admission write gate. Must prove:
   EACCES-equivalent denials to shells, IDEs, and git; flip latency;
   fail-closed on broker death; installer story (driver install needs
   elevation).
2. **Container boundary** (WSL2 / Docker with a Linux gated workspace
   inside). Reuses the proven Linux mechanism; the boundary is the
   container, and Windows-native harnesses outside it are out of scope.
   Honest L3 only for work that happens inside the container.
3. **ACL flipping** (deny-write ACEs while unadmitted). Same-privilege
   software can reverse its own ACLs, so this is tamper-evident at best,
   not an L3 boundary. Rejected for L3; acceptable only as L2 defense in
   depth with reconciliation.

Open questions: WinFsp denial behavior in VS Code and Cursor; Defender
interactions; per-user vs per-machine driver install.

## What "done" looks like per platform

- A `GatedWorkspace`-equivalent module with the same interface
  (`prepare`/`setAdmitted`/`cleanup`/`probe*`) and a real in-suite
  mechanism test on that platform's CI runner.
- A privilege/install story that refuses with an explicit reason when
  the driver/namespace is missing (blocked_external), never a silent
  unguarded run.
- Conformance: denied writes for shell, file API, and git paths; flip
  latency within budget; broker-death fail-closed.
