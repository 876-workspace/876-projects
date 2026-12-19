# Rex as a machine runtime, not a harness install

## Context

`installed-tools.ts:27` lists T3 as a tool keyed by harness (`{ binary: 't3', harnessKey: 't3-code' }`). Rex is not a harness; any harness can run in it.

## Decision

Rex is reported in machine facts as a runtime (`runtimes: [{ kind: 'rex', version, apiRevision, healthy }]`), detected with `rex version` and a server ping. It is not added to `installed-tools.ts`. Fleet shows it on the machine row.

## Consequences

Launch profiles choose `runtime: 'rex'`; harness inventory is unchanged.
