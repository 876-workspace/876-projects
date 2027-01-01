# Keys stay on the person's machine

## Context

Three of the new readers need a key. An organization uses the accounts of several people.

## Decision

- The key is stored in `~/.876/secrets/<account>.env`, readable by its owner only (mode 0600), and is used by the daemon on that machine.
- The server gets the readings and never the key, a part of it or its hash.
- The account belongs to the person who connects it, and is private until they share it.
- Disconnecting deletes the file.

## Rationale

The server does not need the key, and what it does not have cannot leak from it.

## Alternatives considered

- **Store keys in Projects and read from the server.** It would work without a machine, but makes Projects a store of other companies' keys.

## Consequences

An account has new readings only while one of the person's machines runs.
