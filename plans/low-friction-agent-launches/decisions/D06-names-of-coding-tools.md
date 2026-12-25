# Names of coding tools

## Context

Launchers use short names (`claude`, `grok`) and the catalog uses others (`claude-code`, `grok-build`). Both are stored. The code that recognises a tool from its process knows six tools, in several copies of one list.

## Decision

The catalog key is the only stored name. One function in the SDK turns any known name, binary or client name into that key, and the API applies it on every write. The list of tools comes from `HARNESS_LAUNCH_PROFILES` and the catalog, never from a second list. A tool nobody knows keeps the name it gave, instead of becoming empty.

## Rationale

The API sees every writer, including older command line builds.

## Alternatives considered

- **Correct each writer only.** The next writer brings the fault back.

## Consequences

A migration rewrites stored names. Session references such as `agy:<id>` keep their format.
