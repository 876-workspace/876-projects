# The daemon owns a worker until it ends

Status: agreed

## Context

A launch from the command line ends at once, so nothing renews the access of its worker or stops it at its longest runtime.

## Decision

The daemon of the machine where the worker runs renews its access, enforces its longest runtime and carries out a cancel, for every launch, whatever started it. What it needs survives a restart of the daemon. Without `--max-runtime` a worker has no time limit.

## Consequences

There is one path for launches. The older one goes when nothing uses it.
