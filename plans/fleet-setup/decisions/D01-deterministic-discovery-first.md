# Deterministic discovery first, agents fill gaps through the same records

## Context

The owner asked whether the agent should run operating system commands and format the results, or whether
876 should know the shape. Today the daemon already collects fixed machine facts with Node's `os` module
(`machineFacts` in `cli/src/daemon/machine.ts`), which works on Linux, macOS and Windows without shell commands.

## Decision

eight76 collects everything it can deterministically and publishes it in fixed schemas: machine facts,
harness installations, account installs. Its setup report lists each gap with a reason and a fix. The agent
fills a gap only through the same schemas (`eight76 machine report --stdin`, the harness installation write
tool), and every record carries its source: `daemon`, `setup` or `agent`.

## Rationale

Fixed shapes make reporting reliable; the agent covers what the collector cannot see, such as a harness
installed in an unusual place.

## Alternatives considered

- The agent runs platform commands and formats results: different output on every run and machine.

## Consequences

Each record's source shows whether a person or agent must re-check it.
