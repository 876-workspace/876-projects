# Authority on which models a tool has

## Context

A launch is checked against the AI catalog, which lags behind new tools, models and custom providers.

## Decision

The installed tool is the authority. The catalog supplies aliases, names, effort levels and prices. It never refuses a launch. A model neither the catalog nor the tool lists is passed to the tool unchanged, with a warning.

## Rationale

The owner asked that no tool or model has to be registered first. The tool knows what the signed-in account may use; the catalog cannot.

## Alternatives considered

- **Add Grok to the catalog only.** Fixes one tool; the next one fails the same way.
- **Refuse unless a flag is passed.** Still friction, and agents would pass it every time.

## Consequences

Policy rules still apply: a denied model or tool is refused.
