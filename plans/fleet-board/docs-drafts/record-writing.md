---
target: Records / Record writing checks
status: draft, unpublished
---

# Record writing checks

Issues, Goals and Briefs are checked when written, and a planning folder is checked before an import writes anything. A rejected write returns `projects/invalid-request`. Warnings come back in `writingWarnings`.

## Rejected

| Code | Meaning |
| --- | --- |
| `TITLE_LABEL_CODE` | The title is a label code, not a description of the work. |
| `DESCRIPTION_LABEL_CODE` | The description is a label code. |
| `RECORD_RUN_DETAIL` | A run note: a model or harness within a few words of an effort level (low to max), `systemd unit <name>`, or `account`, `model`, `harness` or `unit` followed by `:` or `=` and a value. |
| `DESCRIPTION_FILE_POINTER` | The description only points at a file. |

Run details belong in the Run and Brief. Briefs may carry them. `OPEN:` and "Phase N" stay allowed.

## Warned

- `TITLE_OUTCOME_CLAIM`: the title claims a result. Name the work, and put the outcome in acceptance criteria.
- `RECORD_MODEL_MENTION`: another model, harness or `.service` mention. "Codex usage readings are wrong" is accepted with a warning, because the work is about Codex.

## Planning-folder import

`eight76 plans import` and the API import run the same check before any write, and list every violation in one pass, so you fix them all at once.
