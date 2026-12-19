# Worker output stays on the machine and is read from Rex

## Context

Quota and auth failures are recognised from the harness's own output (`parseHarnessEnd`, startup tails, the Runtime Observer taps). Today they read `runLogPath(id)`, which the launcher writes.

## Decision

Recommended default, confirmed in Phase 1: the forwarder reads block output on the machine (`rex block stream` or `rex capture`) and runs the existing classifiers on it. Output is never sent to Projects; only the classification (for example "quota exhausted on claude3") is. If Phase 1 shows streaming is unreliable, the recipe tees output to a local file instead and the forwarder reads that.
