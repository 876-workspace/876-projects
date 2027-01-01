# Reports carry facts and not conclusions

## Context

Whether an account can work now depends on all its limits, the time and the model. Several places work it out today.

## Decision

A report says what the provider said and when. One function in the SDK, `accountState`, answers the questions from it: can it work, which limit blocks it, what is left, and is the reading old.

These answers are different and are never merged:

| Question | Report | Shown |
| --- | --- | --- |
| Nothing used | `used: "0"` | 0% |
| Not known | `used: null` | "Not reported" |
| No limit | `limit: "unlimited"` | "Unlimited" |
| Not part of the plan | No such limit in the report or the plan | Nothing |
| Part of the plan, not in the report | The plan lists it | "Not reported" |
| Read failed | `result: "failed"` | The reason, with the last good reading and its age |
| Reading is old | Read time | The value with its age |
| Reset time has passed | `resetsAt` before now | "Needs a new reading", and never a full limit |
| Used up | `state: "exhausted"` | "Used up", with the reset |

## Rationale

Facts stay true. A conclusion ages.

## Alternatives considered

- **Send the conclusion as well.** Both can disagree after a minute.

## Consequences

Agents read the conclusion from the API or `eight76 usage --json`, where it is calculated at that moment.
