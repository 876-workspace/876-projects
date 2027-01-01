# Four permission levels

## Context

In November 2026 another product was found to read Claude and Codex account files and to send hashes of account ids by default. People who use several accounts still want to see which is which. Today there are two switches on each machine, `readSignInFiles` and `showAccountNames`, and nobody sees what they do.

## Decision

| Level | Name | Collects |
| --- | --- | --- |
| 0 | Off | Nothing |
| 1 | Usage | Limits, resets, balances and the name of the plan. The account has only the name the person gave it |
| 2 | Identity | Also email, organization and when the sign-in ends |
| 3 | Discovery | Also looks for tools by itself, and keeps which folder used which account |

- A machine has a level. An account can have a lower one.
- `eight76 setup` asks once and shows what it found before anything is sent. Without an answer the level is 0. Machines that report usage today become level 1.
- The machine enforces the level before it reads. The server also refuses fields above it.
- Lowering works from anywhere and deletes what is no longer allowed. Raising works on the machine, or in the app by the owner of that machine.
- The two old switches are removed. Both on becomes level 3, `readSignInFiles` alone becomes level 1 with that permission kept.

## Rationale

Three steps can be explained in a sentence each. Six separate permissions could not.

## Alternatives considered

- **One switch.** People who want limits without names would get nothing.

## Consequences

Someone who wants everything chooses level 3 once for each machine.
