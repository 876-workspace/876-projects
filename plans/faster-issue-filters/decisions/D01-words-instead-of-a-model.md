# Fixed words instead of a language model

## Context

Linear turns a sentence into filters with a language model. 876 Projects has no model call in its web app, and the owner pays for each token.

## Decision

- A parser in the SDK reads a fixed set of English words, the names of the organization's own records, and people.
- No text leaves 876 Projects.
- Text that is not understood stays as a search in the title.

## Rationale

The parser answers at once, costs nothing, gives the same result each time, and works in the command line and for agents. The words people use for Issue filters are few.

## Alternatives considered

- **A small language model.** It understands more, but adds a key, a cost, a wait of about a second, and results that differ. It can be added later behind the same function.

## Consequences

Sentences with "or", "except" or comparisons between Issues are not understood. The builder stays for them.
