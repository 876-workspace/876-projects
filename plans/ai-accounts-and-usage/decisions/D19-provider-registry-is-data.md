# The provider registry is data

## Context

Facts about a provider are spread over `AI_PROVIDERS`, `SEED_PROVIDERS`, `SEED_PLANS`, `defaultProviderForHarness`, `HARNESS_PRODUCT`, `PLAN_KEY_BY_PROVIDER_LABEL` and the readers. Token Pass needed changes in most of them.

## Decision

- One registry in the SDK, `sdk/src/ai-providers/`, with one file per seller of access. It holds the key, name, other names, logo key, what it sells, how each thing can be read with its class and the date of the check, pages for keys, prices and terms, and what a person must be told before connecting.
- Plans and prices stay in the AI catalog (`SEED_PLANS`, `AiPlan`). The registry points to them by `providerKey`. There is no second plan list.
- Code that needs a provider asks the registry. The lists above are built from it or removed.
- A provider that is missing is stored as a record of the organization with a name and initials.

## Rationale

A new provider with a simple balance address is then one file and one recorded answer.

## Alternatives considered

- **Use the catalog of Console.** Projects runs on its own and is open source, so it cannot depend on it.
- **Load a list from the internet at run time.** A change there could turn on a reader that nobody checked.

## Consequences

A new provider still needs a release of the tools. Turning one off does not.
