# Gateway documentation

Read these pages to call the six 876 MCP tools.

The pages follow the Stripe documentation standard in `plans/stripe-style-documentation/research/C-standard-for-any-model.md`: one sentence under the title, present tense, and examples taken from the gateway code or its tests. A sentence marked `TODO(verify)` is not confirmed by a test.

## Reading order

1. [How the six tools work](overview.md). What the tools are, the before and after sizes, and who may call an operation.
2. [Make the first five calls](quickstart.md). Context, describe, read, write, and session update, with requests from the tests.
3. [How operations work](operations.md). Resources, actions, schemas, batches, dry run, confirm, idempotency, and projection.
4. Reference, one page per tool:
   - [Get context](reference/projects-context.md)
   - [Read records](reference/projects-read.md)
   - [Change records](reference/projects-write.md)
   - [Look up operations](reference/projects-describe.md)
   - [Run a workflow](reference/projects-workflow.md)
   - [Track session](reference/projects-session.md)
5. [Workflows](workflows.md). All 27 workflows, one line each, plus three worked examples.
6. [Handle errors](errors.md). Every agent-facing error and refusal, and what to do.
7. [Move from a legacy tool to an operation](migration.md). All 229 legacy names, plus the `eight76` commands.
8. [Sources](sources.md). Repository files and the web pages used here.

## See also

- [Sources](sources.md)
