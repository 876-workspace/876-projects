# Administrator keys

## Context

OpenAI and Anthropic give costs only to administrator keys. Such a key can also change members and keys.

## Decision

- The key follows the rule for all keys: a private file on one machine, never sent to the server.
- `accounts connect` says what the key can do before it asks, and names the narrowest kind the provider offers. For Anthropic Enterprise it is a key with the scope `read:analytics`.
- The reader calls only the cost addresses. A test checks the list of addresses it can call.
- The key is never in the environment of a worker or of another tool.
- Without such a key, the account works with estimates. Nothing asks for the key again.

## Rationale

Exact spend is useful but not worth a risk that the person did not choose.

## Alternatives considered

- **Refuse these keys.** Organizations with a real bill would have only estimates.

## Consequences

The guide advises against using a machine that other people can use.
