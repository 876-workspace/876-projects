import Markdoc from '@markdoc/markdoc'
import { describe, expect, it } from 'vitest'
import {
  MARKDOC_ATTRIBUTE_MAX_DEPTH,
  MARKDOC_DISABLED_TAGS,
  MARKDOC_TAG_NAMES,
  extractMarkdocLintSignals,
  validateMarkdoc,
  type MarkdocValidationError,
} from './index.js'

/**
 * Verifies the Brief's teaching-error contract:
 * each error names the tag, the line, what is wrong, and the exact fix,
 * in one plain sentence.
 */
function assertTeachingError(
  error: MarkdocValidationError,
  expected: {
    line?: number
    tag?: string
    code?: MarkdocValidationError['code']
  }
) {
  if (expected.code) expect(error.code).toBe(expected.code)
  if (expected.line !== undefined) expect(error.line).toBe(expected.line)
  if (expected.tag !== undefined) expect(error.tag).toBe(expected.tag)

  // One plain sentence: no line breaks, starts with "Line <n>: ", ends with ".",
  // names the tag, and states both problem and exact fix (separated by "; ").
  expect(error.message).not.toContain('\n')
  expect(error.message).toMatch(new RegExp(`^Line ${error.line}: `))
  expect(error.message.endsWith('.')).toBe(true)
  // No multi-sentence breaks (". " followed by a capital letter).
  expect(error.message).not.toMatch(/\.\s+[A-Z]/)
  expect(error.message).toContain(error.tag)
  expect(error.message).toContain('; ')
  expect(error.fixHint.trim().length).toBeGreaterThan(5)
}

function expectValid(markdown: string) {
  const result = validateMarkdoc(markdown)
  expect(result.errors, `Expected valid Markdoc:\n${markdown}`).toEqual([])
  expect(result.valid).toBe(true)
}

function expectInvalid(
  markdown: string,
  expected: {
    code: MarkdocValidationError['code']
    tag: string
    line: number
    messageIncludes?: string
  }
) {
  const result = validateMarkdoc(markdown)
  expect(result.valid, `Expected invalid Markdoc:\n${markdown}`).toBe(false)
  const matching = result.errors.find(
    (err) => err.code === expected.code && err.tag === expected.tag
  )
  expect(
    matching,
    `Expected ${expected.code} on "${expected.tag}", got: ${JSON.stringify(result.errors)}`
  ).toBeDefined()
  assertTeachingError(matching!, {
    code: expected.code,
    tag: expected.tag,
    line: expected.line,
  })
  if (expected.messageIncludes) {
    expect(matching!.message).toContain(expected.messageIncludes)
  }
  return result.errors
}

describe('validateMarkdoc — plain Markdown and spec §4.2 examples', () => {
  it('accepts plain Markdown with GFM tables, fences, inline code, links, autolinks, placeholders, math and TS generics', () => {
    expectValid(`# Customers

Use \`Promise<Customer>\` or \`<div>example</div>\` in code spans, and Promise<Customer> or List<string> in prose.
Placeholders like <YOUR_API_KEY> and <SECRET_VALUE> and math like a < b and c > d are valid.
Autolinks like <https://docs.example.com> and <support@example.com> are valid.

| Column | Description |
| ------ | ----------- |
| id     | Customer ID |

\`\`\`html
<div class="ok"><script>alert('code sample')</script></div>
\`\`\`

\`\`\`markdoc
{% unknown-tag style="color:red" %}
\`\`\`
`)
  })

  it('accepts all 18 binding examples from research/docs-engine-spec.md §4.2', () => {
    const specExamples: Array<[string, string]> = [
      [
        '1. endpoint',
        `{% endpoint method="POST" path="/v1/customers" auth="Secret API key with customers:write" dataScope="Current organization" %}
Creates a customer profile for billing and invoicing.

{% attribute name="email" type="string" required=true in="body" %}
Customer email address, up to 512 characters.
{% /attribute %}

{% returns status=201 type="Customer" %}Returns the created Customer object.{% /returns %}
{% /endpoint %}`,
      ],
      [
        '2. method',
        `{% method name="customers.create" signature="client.customers.create(params: CreateCustomerParams): Promise<Customer>" kind="sdk" since="1.4.0" async=true %}
Creates a customer in the active workspace.

{% attribute name="params.email" type="string" required=true %}
Primary billing email for invoices and receipts.
{% /attribute %}

{% returns type="Promise<Customer>" %}Resolves to the newly created Customer object.{% /returns %}
{% /method %}`,
      ],
      [
        '3. attribute + enum-value',
        `{% attribute name="tax" type="object" nullable=true expandable=true %}
Tax configuration applied to finalized invoices.
  {% attribute name="validate_location" type="enum" required=true %}
  Validation timing for customer tax addresses.

    {% enum-value value="immediately" default=true %}Rejects invalid addresses on save.{% /enum-value %}
    {% enum-value value="deferred" %}Validates before first invoice finalization.{% /enum-value %}
  {% /attribute %}
{% /attribute %}`,
      ],
      [
        '4. returns',
        `{% returns status=200 type="List<Customer>" %}
Returns a paginated cursor list containing up to \`limit\` customer records.

{% attribute name="has_more" type="boolean" %}
True when additional customers exist after the last returned \`id\`.
{% /attribute %}
{% /returns %}`,
      ],
      [
        '5. errors + error',
        `{% errors title="Errors" searchable=true %}
{% error code="customer/email_in_use" status=409 retryable=false %}
Another customer in this organization already uses that email address. Retry with a distinct email or update the existing record.
{% /error %}
{% error code="rate_limit/exceeded" status=429 retryable=true %}
Too many requests hit the endpoint. Wait for \`Retry-After\` seconds before retrying.
{% /error %}
{% /errors %}`,
      ],
      [
        '6. code-tabs + code',
        `{% code-tabs syncKey="codeLanguage" %}
{% code language="curl" title="Create customer" kind="request" panel="aside" %}
\`\`\`bash
curl -X POST https://api.example.com/v1/customers -H "Authorization: Bearer <YOUR_API_KEY>" -d '{"email":"ada@example.com"}'
\`\`\`
{% /code %}
{% code language="ts" title="Node SDK" kind="request" panel="aside" %}
\`\`\`ts
const customer = await client.customers.create({ email: 'ada@example.com' })
\`\`\`
{% /code %}
{% /code-tabs %}`,
      ],
      [
        '7. callout',
        `{% callout type="caution" title="Deletion blast radius" %}
Deleting a customer permanently removes saved payment methods and cancels active subscriptions immediately. Void open invoices first if you need audit history.
{% /callout %}`,
      ],
      [
        '8. steps + step',
        `{% steps variant="collapsible" %}
{% step title="Create an invoice draft" scope="server" expanded=true %}
Call the invoice creation endpoint on your server before collecting payment.
{% /step %}
{% step title="Prefill customer tax ID" scope="server" expanded=false %}
Pass \`tax_id_data\` when creating the customer if regional VAT applies.
{% /step %}
{% /steps %}`,
      ],
      [
        '9. tabs + tab',
        `{% tabs syncKey="surface" %}
{% tab label="In 876 Invoice" %}
Open **Settings > Reminders** and switch on **Overdue email reminders**.
{% /tab %}
{% tab label="With the API" %}
Send \`PATCH /v1/settings/reminders\` with \`enabled: true\`.
{% /tab %}
{% /tabs %}`,
      ],
      [
        '10. entity',
        `{% entity name="Invoice" entityKey="data-model:apps/api/Invoice" kind="data-model" owner="billing-api" %}
Canonical billing obligation owned exclusively by the Billing API service.

{% source path="apps/api/prisma/schema.prisma" symbol="Invoice" role="owner" /%}
{% /entity %}`,
      ],
      [
        '11. state-machine + state + transition',
        `{% state-machine entity="Invoice" initial="draft" title="Invoice lifecycle" %}
{% state id="draft" label="Draft" %}Editable before issue.{% /state %}
{% state id="open" label="Open" computedBadge="Overdue (after due date)" %}Awaiting payment.{% /state %}
{% state id="paid" label="Paid" terminal=true %}Settled in full.{% /state %}
{% transition from="draft" to="open" event="Finalize" sideEffects="Emits invoice.finalized" /%}
{% transition from="paid" to="draft" event="Reopen" allowed=false %}Paid invoices are immutable.{% /transition %}
{% /state-machine %}`,
      ],
      [
        '12. side-effects',
        `{% side-effects title="What else happens" async=true %}
- **Writes:** Sets \`invoice.status = 'open'\` and records \`finalized_at\`.
- **Emits:** \`invoice.finalized\` to subscribed webhook endpoints.
- **Emails:** Queues the customer receipt notification via Communications.
{% /side-effects %}`,
      ],
      [
        '13. rule',
        `{% rule id="late-fee-grace" name="Overdue reminder cadence" status="specified" regions=["JM", "US"] %}
When an open invoice remains unpaid 3 days after its due date, the system sends up to three reminders spaced 7 days apart.

{% decision id="D12" plan="billing-reminders" status="accepted" /%}
{% /rule %}`,
      ],
      [
        '14. source',
        `{% source path="apps/api/src/modules/invoices/reminders.service.ts" symbol="evaluateOverdueInvoices" line=42 role="enforcer" /%}`,
      ],
      [
        '15. decision',
        `{% decision id="D04" plan="ecosystem-docs-engine" status="accepted" summary="Four documentation layers per project" /%}`,
      ],
      [
        '16. sequence + sequence-step',
        `{% sequence title="Checkout payment flow" actors=[{id:"browser",label:"Browser"},{id:"api",label:"876 API"},{id:"stripe",label:"Stripe"}] %}
{% sequence-step from="browser" to="api" label="POST /v1/checkout/sessions" sync=true /%}
{% sequence-step from="api" to="stripe" label="Create Checkout Session" sync=true /%}
{% sequence-step from="stripe" to="api" label="checkout.session.completed webhook" sync=false /%}
{% /sequence %}`,
      ],
      [
        '17. under-the-hood',
        `{% under-the-hood title="Under the hood" targetEntity="module:apps/api/invoices" %}
Invoice creation acquires a per-organization sequence lock inside PostgreSQL before issuing the invoice number.

{% source path="apps/api/src/modules/invoices/invoices.repository.ts" symbol="allocateNumber" /%}
{% decision id="D09" plan="invoicing-v1" status="accepted" /%}
{% /under-the-hood %}`,
      ],
      [
        '18. used-by + visibility',
        `{% used-by targets=["endpoint:apps/api/create-invoice", "feature:apps/web/send-invoice"] %}
- [Create an invoice](/docs/api/invoices/create) — allocates sequential invoice numbers.
{% /used-by %}

{% visibility for="agents" %}
Always pass an \`Idempotency-Key\` header when automating invoice creation.
{% /visibility %}`,
      ],
    ]

    for (const [label, sample] of specExamples) {
      const result = validateMarkdoc(sample)
      expect(result.errors, label).toEqual([])
      expect(result.valid, label).toBe(true)
    }
  })
})

describe('validateMarkdoc — per-tag valid and invalid cases (all 28 tags)', () => {
  it('1. endpoint: valid full attributes + refuses missing/invalid attrs and disallowed children', () => {
    expectValid(`{% endpoint id="create-customer" method="PATCH" path="/v1/customers/{id}" auth="Bearer token" dataScope="Org" operationId="updateCustomer" audience="internal" deprecated=true %}
Updates a customer.
{% side-effects %}
- Updates customer record.
{% /side-effects %}
{% errors %}
{% error code="customer/not_found" status=404 %}Missing customer.{% /error %}
{% /errors %}
{% under-the-hood %}
{% source path="apps/api/src/customers.ts" /%}
{% /under-the-hood %}
{% decision id="D01" /%}
{% /endpoint %}`)

    expectInvalid(
      `{% endpoint path="/v1/x" auth="Bearer" %}\nHi.\n{% /endpoint %}`,
      {
        code: 'missing-attribute',
        tag: 'endpoint',
        line: 1,
        messageIncludes: 'method="POST"',
      }
    )
    expectInvalid(
      `{% endpoint method="GET" auth="Bearer" %}\nHi.\n{% /endpoint %}`,
      {
        code: 'missing-attribute',
        tag: 'endpoint',
        line: 1,
        messageIncludes: 'path="/v1/customers"',
      }
    )
    expectInvalid(
      `{% endpoint method="GET" path="/v1/x" %}\nHi.\n{% /endpoint %}`,
      {
        code: 'missing-attribute',
        tag: 'endpoint',
        line: 1,
        messageIncludes: 'auth=',
      }
    )
    expectInvalid(
      `{% endpoint method="OPTIONS" path="/v1/x" auth="None" %}\nHi.\n{% /endpoint %}`,
      {
        code: 'invalid-attribute',
        tag: 'endpoint',
        line: 1,
        messageIncludes: '"GET", "POST", "PUT", "PATCH", "DELETE"',
      }
    )
    expectInvalid(
      `{% endpoint method="GET" path="/v1/x" auth="None" audience="secret" %}\nHi.\n{% /endpoint %}`,
      {
        code: 'invalid-attribute',
        tag: 'endpoint',
        line: 1,
        messageIncludes: '"public", "internal"',
      }
    )
    expectInvalid(
      `{% endpoint method="GET" path="/v1/x" auth="None" deprecated="yes" %}\nHi.\n{% /endpoint %}`,
      {
        code: 'invalid-attribute',
        tag: 'endpoint',
        line: 1,
      }
    )
    expectInvalid(
      `{% endpoint method="GET" path="/v1/x" auth="None" %}\n{% callout %}\nNot allowed here.\n{% /callout %}\n{% /endpoint %}`,
      {
        code: 'disallowed-child',
        tag: 'endpoint',
        line: 2,
        messageIncludes: '{% callout %}',
      }
    )
  })

  it('2. method: valid full attributes + refuses missing/invalid attrs and disallowed children', () => {
    expectValid(`{% method id="m1" name="invoices.send" signature="client.invoices.send(id: string): Promise<Invoice>" kind="function" package="@876/projects" since="2.0.0" async=true deprecated=false %}
Sends an invoice.
{% used-by %}
- Billing UI
{% /used-by %}
{% /method %}`)

    expectInvalid(`{% method signature="fn()" %}\nBody.\n{% /method %}`, {
      code: 'missing-attribute',
      tag: 'method',
      line: 1,
      messageIncludes: 'name=',
    })
    expectInvalid(`{% method name="fn" %}\nBody.\n{% /method %}`, {
      code: 'missing-attribute',
      tag: 'method',
      line: 1,
      messageIncludes: 'signature=',
    })
    expectInvalid(
      `{% method name="fn" signature="fn()" kind="graphql" %}\nBody.\n{% /method %}`,
      {
        code: 'invalid-attribute',
        tag: 'method',
        line: 1,
        messageIncludes: '"sdk", "function", "mcp", "cli"',
      }
    )
    expectInvalid(
      `{% method name="fn" signature="fn()" %}\n{% tabs %}\n{% tab label="A" %}Body.{% /tab %}\n{% /tabs %}\n{% /method %}`,
      {
        code: 'disallowed-child',
        tag: 'method',
        line: 2,
        messageIncludes: '{% tabs %}',
      }
    )
  })

  it('3. attribute & enum-value: allows nesting up to depth 8 and refuses depth 9, bad attrs, and orphan enum-value', () => {
    expectValid(`{% attribute id="attr-1" name="limit" type="number" required=false nullable=false expandable=false includable=false in="query" default=25 secondary=true secret=false pii=false deprecated=false %}
Maximum records per page.
{% code language="json" %}
\`\`\`json
{"limit": 25}
\`\`\`
{% /code %}
{% /attribute %}`)

    // Build exact depth 8 (valid) and depth 9 (refused).
    const buildNestedAttributes = (depth: number): string => {
      let open = ''
      let close = ''
      for (let i = 1; i <= depth; i += 1) {
        open += `{% attribute name="level_${i}" type="object" %}\n`
        close = `{% /attribute %}\n${close}`
      }
      return `${open}Leaf description.\n${close}`
    }

    expectValid(buildNestedAttributes(MARKDOC_ATTRIBUTE_MAX_DEPTH))
    expectInvalid(buildNestedAttributes(MARKDOC_ATTRIBUTE_MAX_DEPTH + 1), {
      code: 'max-depth-exceeded',
      tag: 'attribute',
      line: MARKDOC_ATTRIBUTE_MAX_DEPTH + 1,
      messageIncludes: 'maximum depth of 8',
    })

    expectInvalid(
      `{% attribute type="string" %}\nMissing name.\n{% /attribute %}`,
      {
        code: 'missing-attribute',
        tag: 'attribute',
        line: 1,
        messageIncludes: 'name=',
      }
    )
    expectInvalid(`{% attribute name="x" %}\nMissing type.\n{% /attribute %}`, {
      code: 'missing-attribute',
      tag: 'attribute',
      line: 1,
      messageIncludes: 'type=',
    })
    expectInvalid(
      `{% attribute name="x" type="string" in="cookie" %}\nBad in.\n{% /attribute %}`,
      {
        code: 'invalid-attribute',
        tag: 'attribute',
        line: 1,
        messageIncludes: '"path", "query", "header", "body"',
      }
    )
    expectInvalid(
      `{% attribute name="x" type="string" default=[1, 2] %}\nBad default.\n{% /attribute %}`,
      {
        code: 'invalid-attribute',
        tag: 'attribute',
        line: 1,
      }
    )
    expectInvalid(
      `{% attribute name="x" type="string" %}\n{% callout %}Bad child.{% /callout %}\n{% /attribute %}`,
      {
        code: 'disallowed-child',
        tag: 'attribute',
        line: 2,
      }
    )

    // enum-value: orphan refused, missing value refused, block child refused
    expectInvalid(`{% enum-value value="open" %}Open state.{% /enum-value %}`, {
      code: 'invalid-parent',
      tag: 'enum-value',
      line: 1,
      messageIncludes: '{% attribute %}',
    })
    expectInvalid(
      `{% attribute name="status" type="enum" %}\n{% enum-value default=true %}No value.{% /enum-value %}\n{% /attribute %}`,
      {
        code: 'missing-attribute',
        tag: 'enum-value',
        line: 2,
        messageIncludes: 'value=',
      }
    )
    expectInvalid(
      `{% attribute name="status" type="enum" %}\n{% enum-value value="open" %}\n- list not allowed\n{% /enum-value %}\n{% /attribute %}`,
      {
        code: 'disallowed-child',
        tag: 'enum-value',
        line: 3,
      }
    )

    // D3: enum-value must be a block child of attribute (blank line after prose), never inline inside a paragraph
    expectInvalid(
      `{% attribute name="kind" type="enum" required=true %}
Plan commercial model.
  {% enum-value value="consumer" %}Individual consumer subscription tier.{% /enum-value %}
  {% enum-value value="api" %}Pay-as-you-go API billing.{% /enum-value %}
{% /attribute %}`,
      {
        code: 'invalid-parent',
        tag: 'enum-value',
        line: 3,
        messageIncludes: 'blank line',
      }
    )
    expectInvalid(
      `{% attribute name="kind" type="enum" %}
Choose {% enum-value value="consumer" %}Consumer{% /enum-value %} here.
{% /attribute %}`,
      {
        code: 'invalid-parent',
        tag: 'enum-value',
        line: 2,
        messageIncludes: 'block child',
      }
    )
    expectValid(`{% attribute name="kind" type="enum" required=true %}
Plan commercial model.

  {% enum-value value="consumer" default=true %}Individual consumer subscription tier.{% /enum-value %}
  {% enum-value value="api" %}Pay-as-you-go API billing.{% /enum-value %}
{% /attribute %}`)
    expectValid(`{% attribute name="kind" type="enum" %}
Plan commercial model.
{% enum-value value="consumer" %}
Individual consumer subscription tier.
{% /enum-value %}
{% /attribute %}`)
    expectValid(`{% attribute name="kind" type="enum" %}
{% enum-value value="consumer" %}Individual consumer subscription tier.{% /enum-value %}
{% /attribute %}`)
  })

  it('4. returns: accepts numeric or string status and list/attribute/code children, refuses bad attrs/children', () => {
    expectValid(`{% returns id="ret-1" status="200" type="Customer" description="Updated customer" %}
Returns the updated customer.

- Includes active subscriptions.

{% attribute name="id" type="string" %}Identifier.{% /attribute %}
{% /returns %}`)

    expectInvalid(`{% returns status=true %}\nBad status.\n{% /returns %}`, {
      code: 'invalid-attribute',
      tag: 'returns',
      line: 1,
    })
    expectInvalid(
      `{% returns status=200 %}\n{% callout %}No callouts.{% /callout %}\n{% /returns %}`,
      {
        code: 'disallowed-child',
        tag: 'returns',
        line: 2,
      }
    )
  })

  it('5. errors & error: enforces error-only children in errors, parent requirement, and error attributes', () => {
    expectValid(`{% errors id="errs" title="API errors" searchable=true %}
{% error id="e1" code="invoice/locked" status=409 retryable=false domain="billing" state="renamed" renamedTo="invoice/finalized" %}
Locked invoices cannot be edited.

{% source path="apps/api/src/modules/invoices/service.ts" symbol="lockInvoice" /%}
{% /error %}
{% /errors %}`)

    expectInvalid(`{% errors %}\nPlain paragraph not allowed.\n{% /errors %}`, {
      code: 'disallowed-child',
      tag: 'errors',
      line: 2,
      messageIncludes: 'error',
    })
    expectInvalid(`{% error code="a/b" %}Orphan error.{% /error %}`, {
      code: 'invalid-parent',
      tag: 'error',
      line: 1,
      messageIncludes: '{% errors %}',
    })
    expectInvalid(
      `{% errors %}\n{% error status=400 %}No code.{% /error %}\n{% /errors %}`,
      {
        code: 'missing-attribute',
        tag: 'error',
        line: 2,
        messageIncludes: 'code=',
      }
    )
    expectInvalid(
      `{% errors %}\n{% error code="a/b" status="400" %}String status.{% /error %}\n{% /errors %}`,
      {
        code: 'invalid-attribute',
        tag: 'error',
        line: 2,
      }
    )
    expectInvalid(
      `{% errors %}\n{% error code="a/b" state="removed" %}Bad state.{% /error %}\n{% /errors %}`,
      {
        code: 'invalid-attribute',
        tag: 'error',
        line: 2,
        messageIncludes: '"active", "deprecated", "renamed"',
      }
    )
    expectInvalid(
      `{% errors %}\n{% error code="a/b" %}\n- list not allowed\n{% /error %}\n{% /errors %}`,
      {
        code: 'disallowed-child',
        tag: 'error',
        line: 3,
      }
    )
  })

  it('6. code-tabs & code: allows single fence or plain code text, refuses multiple fences and bad children/attrs', () => {
    expectValid(`{% code language="ts" title="Plain snippet" kind="snippet" panel="inline" variant="local-development" %}
const ready = true
{% /code %}`)

    expectInvalid(`{% code-tabs %}\nNot a code tag.\n{% /code-tabs %}`, {
      code: 'disallowed-child',
      tag: 'code-tabs',
      line: 2,
      messageIncludes: 'code',
    })
    expectInvalid(
      `{% code-tabs %}\n\`\`\`ts\nconst x = 1\n\`\`\`\n{% /code-tabs %}`,
      {
        code: 'disallowed-child',
        tag: 'code-tabs',
        line: 2,
        messageIncludes: 'code',
      }
    )
    expectInvalid(`{% code title="No lang" %}\nconst x = 1\n{% /code %}`, {
      code: 'missing-attribute',
      tag: 'code',
      line: 1,
      messageIncludes: 'language=',
    })
    expectInvalid(
      `{% code language="ts" panel="sidebar" %}\nconst x = 1\n{% /code %}`,
      {
        code: 'invalid-attribute',
        tag: 'code',
        line: 1,
        messageIncludes: '"aside", "inline"',
      }
    )
    expectInvalid(
      `{% code language="ts" kind="example" %}\nconst x = 1\n{% /code %}`,
      {
        code: 'invalid-attribute',
        tag: 'code',
        line: 1,
        messageIncludes: '"request", "response", "snippet"',
      }
    )
    expectInvalid(
      `{% code language="ts" variant="v2" %}\nconst x = 1\n{% /code %}`,
      {
        code: 'invalid-attribute',
        tag: 'code',
        line: 1,
        messageIncludes: '"default", "local-development", "legacy"',
      }
    )
    expectInvalid(
      `{% code language="ts" %}\n\`\`\`ts\nconst a = 1\n\`\`\`\n\n\`\`\`ts\nconst b = 2\n\`\`\`\n{% /code %}`,
      {
        code: 'disallowed-child',
        tag: 'code',
        line: 6,
        messageIncludes: 'at most one fenced code block',
      }
    )
    expectInvalid(
      `{% code language="ts" %}\n- bullet not allowed\n{% /code %}`,
      {
        code: 'disallowed-child',
        tag: 'code',
        line: 2,
      }
    )
  })

  it('7. callout: accepts all 7 callout types, ISO region, paragraph/list/code/link; refuses invalid attrs/children', () => {
    expectValid(`{% callout id="reg-jm" type="regional" title="Jamaica GCT" region="JM" %}
See the [tax guide](/docs/tax) for details.

- Standard rate applies to domestic invoices.

{% code language="json" %}
\`\`\`json
{"tax_region": "JM"}
\`\`\`
{% /code %}
{% /callout %}`)

    expectInvalid(
      `{% callout type="danger" %}\nInvalid type.\n{% /callout %}`,
      {
        code: 'invalid-attribute',
        tag: 'callout',
        line: 1,
        messageIncludes:
          '"note", "caution", "warning", "mistake", "tip", "preview", "regional"',
      }
    )
    expectInvalid(
      `{% callout type="regional" region="jamaica" %}\nBad region.\n{% /callout %}`,
      {
        code: 'invalid-attribute',
        tag: 'callout',
        line: 1,
        messageIncludes: 'ISO country code',
      }
    )
    expectInvalid(
      `{% callout type="regional" region="XX" %}\nUnassigned region.\n{% /callout %}`,
      {
        code: 'invalid-attribute',
        tag: 'callout',
        line: 1,
        messageIncludes: 'ISO 3166-1 alpha-2',
      }
    )
    expectInvalid(
      `{% callout type="note" %}\n{% tabs %}\n{% tab label="A" %}No tabs.{% /tab %}\n{% /tabs %}\n{% /callout %}`,
      {
        code: 'disallowed-child',
        tag: 'callout',
        line: 2,
      }
    )
  })

  it('8. steps & step: validates variant, required title, scope, parent requirement, and nested tabs/tables/callouts', () => {
    expectValid(`{% steps id="s1" variant="checklist" %}
{% step title="Verify webhook secret" scope="operator" expanded=true destructive=true %}
Confirm the signing key before rotating credentials.

{% callout type="warning" %}
Rotating keys invalidates active webhook signatures.
{% /callout %}

| Field | Value |
| ----- | ----- |
| Mode  | Live  |
{% /step %}
{% /steps %}`)

    expectInvalid(
      `{% steps variant="bullet" %}\n{% step title="A" %}Body.{% /step %}\n{% /steps %}`,
      {
        code: 'invalid-attribute',
        tag: 'steps',
        line: 1,
        messageIncludes: '"numbered", "collapsible", "checklist"',
      }
    )
    expectInvalid(`{% steps %}\nStray text.\n{% /steps %}`, {
      code: 'disallowed-child',
      tag: 'steps',
      line: 2,
    })
    expectInvalid(`{% step title="Orphan" %}\nBody.\n{% /step %}`, {
      code: 'invalid-parent',
      tag: 'step',
      line: 1,
      messageIncludes: '{% steps %}',
    })
    expectInvalid(
      `{% steps %}\n{% step scope="server" %}\nNo title.\n{% /step %}\n{% /steps %}`,
      {
        code: 'missing-attribute',
        tag: 'step',
        line: 2,
        messageIncludes: 'title=',
      }
    )
    expectInvalid(
      `{% steps %}\n{% step title="Run" scope="mobile" %}\nBad scope.\n{% /step %}\n{% /steps %}`,
      {
        code: 'invalid-attribute',
        tag: 'step',
        line: 2,
        messageIncludes: '"client", "server", "dashboard", "api", "operator"',
      }
    )
    expectInvalid(
      `{% steps %}\n{% step title="Run" %}\n{% entity name="X" entityKey="k" kind="module" %}Bad.{% /entity %}\n{% /step %}\n{% /steps %}`,
      {
        code: 'disallowed-child',
        tag: 'step',
        line: 3,
      }
    )
  })

  it('9. tabs & tab: validates tab-only children, required label, parent requirement, and allowed children', () => {
    expectValid(`{% tabs id="t1" syncKey="sdk" defaultTab="ts" %}
{% tab label="TypeScript" value="ts" %}
{% steps %}
{% step title="Install" %}Run \`pnpm add @876/projects\`.{% /step %}
{% /steps %}
{% /tab %}
{% /tabs %}`)

    expectInvalid(`{% tabs %}\nNot a tab.\n{% /tabs %}`, {
      code: 'disallowed-child',
      tag: 'tabs',
      line: 2,
    })
    expectInvalid(`{% tab label="Orphan" %}\nBody.\n{% /tab %}`, {
      code: 'invalid-parent',
      tag: 'tab',
      line: 1,
      messageIncludes: '{% tabs %}',
    })
    expectInvalid(
      `{% tabs %}\n{% tab value="ts" %}\nNo label.\n{% /tab %}\n{% /tabs %}`,
      {
        code: 'missing-attribute',
        tag: 'tab',
        line: 2,
        messageIncludes: 'label=',
      }
    )
    expectInvalid(
      `{% tabs %}\n{% tab label="A" %}\n{% rule id="r1" name="R" status="specified" %}Bad.{% /rule %}\n{% /tab %}\n{% /tabs %}`,
      {
        code: 'disallowed-child',
        tag: 'tab',
        line: 3,
      }
    )
  })

  it('10. entity: validates required name/entityKey/kind and allowed children', () => {
    expectInvalid(
      `{% entity entityKey="k" kind="service" %}\nBody.\n{% /entity %}`,
      {
        code: 'missing-attribute',
        tag: 'entity',
        line: 1,
        messageIncludes: 'name=',
      }
    )
    expectInvalid(
      `{% entity name="Billing" kind="service" %}\nBody.\n{% /entity %}`,
      {
        code: 'missing-attribute',
        tag: 'entity',
        line: 1,
        messageIncludes: 'entityKey=',
      }
    )
    expectInvalid(
      `{% entity name="Billing" entityKey="k" %}\nBody.\n{% /entity %}`,
      {
        code: 'missing-attribute',
        tag: 'entity',
        line: 1,
        messageIncludes: 'kind=',
      }
    )
    expectInvalid(
      `{% entity name="Billing" entityKey="k" kind="database" %}\nBody.\n{% /entity %}`,
      {
        code: 'invalid-attribute',
        tag: 'entity',
        line: 1,
        messageIncludes:
          '"data-model", "api-resource", "service", "module", "package", "workflow"',
      }
    )
    expectInvalid(
      `{% entity name="Billing" entityKey="k" kind="service" %}\n{% callout %}Bad.{% /callout %}\n{% /entity %}`,
      {
        code: 'disallowed-child',
        tag: 'entity',
        line: 2,
      }
    )
  })

  it('11. state-machine, state & transition: validates attributes, nesting, and state id references', () => {
    expectInvalid(
      `{% state-machine initial="draft" %}\n{% state id="draft" label="Draft" /%}\n{% /state-machine %}`,
      {
        code: 'missing-attribute',
        tag: 'state-machine',
        line: 1,
        messageIncludes: 'entity=',
      }
    )
    expectInvalid(
      `{% state-machine entity="Invoice" %}\n{% state id="draft" label="Draft" /%}\n{% /state-machine %}`,
      {
        code: 'missing-attribute',
        tag: 'state-machine',
        line: 1,
        messageIncludes: 'initial=',
      }
    )
    expectInvalid(
      `{% state-machine entity="Invoice" initial="missing" %}\n{% state id="draft" label="Draft" /%}\n{% /state-machine %}`,
      {
        code: 'invalid-reference',
        tag: 'state-machine',
        line: 1,
        messageIncludes: '"draft"',
      }
    )
    expectInvalid(
      `{% state-machine entity="Invoice" initial="draft" %}\n{% state id="draft" label="Draft" /%}\n{% transition from="draft" to="ghost" event="Send" /%}\n{% /state-machine %}`,
      {
        code: 'invalid-reference',
        tag: 'transition',
        line: 3,
        messageIncludes: '"ghost"',
      }
    )
    expectInvalid(
      `{% state-machine entity="Invoice" initial="draft" %}\n{% state id="draft" label="Draft" /%}\n{% state id="draft" label="Duplicate" /%}\n{% /state-machine %}`,
      {
        code: 'invalid-reference',
        tag: 'state',
        line: 3,
        messageIncludes: 'duplicate state id',
      }
    )
    expectInvalid(
      `{% state-machine entity="Invoice" initial="draft" %}\nStray paragraph.\n{% state id="draft" label="Draft" /%}\n{% /state-machine %}`,
      {
        code: 'disallowed-child',
        tag: 'state-machine',
        line: 2,
      }
    )
    expectInvalid(`{% state id="draft" label="Draft" /%}`, {
      code: 'invalid-parent',
      tag: 'state',
      line: 1,
      messageIncludes: '{% state-machine %}',
    })
    expectInvalid(`{% transition from="a" to="b" event="Go" /%}`, {
      code: 'invalid-parent',
      tag: 'transition',
      line: 1,
      messageIncludes: '{% state-machine %}',
    })
    expectInvalid(
      `{% state-machine entity="Invoice" initial="draft" %}\n{% state id="draft" /%}\n{% /state-machine %}`,
      {
        code: 'missing-attribute',
        tag: 'state',
        line: 2,
        messageIncludes: 'label=',
      }
    )
    expectInvalid(
      `{% state-machine entity="Invoice" initial="draft" %}\n{% state id="draft" label="Draft" /%}\n{% transition from="draft" to="draft" /%}\n{% /state-machine %}`,
      {
        code: 'missing-attribute',
        tag: 'transition',
        line: 3,
        messageIncludes: 'event=',
      }
    )
  })

  it('12. side-effects: accepts list and paragraph, refuses bad attrs and disallowed children', () => {
    expectValid(`{% side-effects %}
Writes a new audit event.
{% /side-effects %}`)

    expectInvalid(
      `{% side-effects async="yes" %}\n- Writes row.\n{% /side-effects %}`,
      {
        code: 'invalid-attribute',
        tag: 'side-effects',
        line: 1,
      }
    )
    expectInvalid(
      `{% side-effects %}\n{% callout %}Bad child.{% /callout %}\n{% /side-effects %}`,
      {
        code: 'disallowed-child',
        tag: 'side-effects',
        line: 2,
      }
    )
  })

  it('13. rule: validates id/name/status/regions and allows paragraph, table, decision, source', () => {
    expectValid(`{% rule id="r-all" name="Global limit" status="observed" regions=["all"] %}
Requests stay below 100 per minute.

| Tier | Limit |
| ---- | ----- |
| Free | 100   |

{% source path="apps/api/src/rate-limit.ts" /%}
{% /rule %}`)

    expectInvalid(
      `{% rule name="R" status="specified" %}\nBody.\n{% /rule %}`,
      {
        code: 'missing-attribute',
        tag: 'rule',
        line: 1,
        messageIncludes: 'id=',
      }
    )
    expectInvalid(`{% rule id="r1" status="specified" %}\nBody.\n{% /rule %}`, {
      code: 'missing-attribute',
      tag: 'rule',
      line: 1,
      messageIncludes: 'name=',
    })
    expectInvalid(`{% rule id="r1" name="R" %}\nBody.\n{% /rule %}`, {
      code: 'missing-attribute',
      tag: 'rule',
      line: 1,
      messageIncludes: 'status=',
    })
    expectInvalid(
      `{% rule id="r1" name="R" status="draft" %}\nBody.\n{% /rule %}`,
      {
        code: 'invalid-attribute',
        tag: 'rule',
        line: 1,
        messageIncludes: '"specified", "observed", "undefined"',
      }
    )
    expectValid(`{% rule id="r-jm" name="Jamaica GCT" status="specified" regions=["JM"] %}
Applies standard Jamaica GCT to domestic invoices.
{% /rule %}`)
    expectInvalid(
      `{% rule id="r1" name="R" status="specified" regions=["jamaica"] %}\nBody.\n{% /rule %}`,
      {
        code: 'invalid-attribute',
        tag: 'rule',
        line: 1,
      }
    )
    expectInvalid(
      `{% rule id="r1" name="R" status="specified" regions=["ZZ"] %}\nBody.\n{% /rule %}`,
      {
        code: 'invalid-attribute',
        tag: 'rule',
        line: 1,
        messageIncludes: 'ISO 3166-1 alpha-2',
      }
    )
    expectInvalid(
      `{% rule id="r1" name="R" status="specified" %}\n{% callout %}No callout.{% /callout %}\n{% /rule %}`,
      {
        code: 'disallowed-child',
        tag: 'rule',
        line: 2,
      }
    )
  })

  it('14. source: requires self-closing, workspace-relative path, positive int line, and valid role', () => {
    expectInvalid(`{% source symbol="foo" /%}`, {
      code: 'missing-attribute',
      tag: 'source',
      line: 1,
      messageIncludes: 'path=',
    })
    expectInvalid(`{% source path="/etc/passwd" /%}`, {
      code: 'invalid-attribute',
      tag: 'source',
      line: 1,
      messageIncludes: 'workspace-relative',
    })
    expectInvalid(`{% source path="../outside/file.ts" /%}`, {
      code: 'invalid-attribute',
      tag: 'source',
      line: 1,
      messageIncludes: 'workspace-relative',
    })
    expectInvalid(`{% source path="apps/api/src/a.ts" line=0 /%}`, {
      code: 'invalid-attribute',
      tag: 'source',
      line: 1,
    })
    expectInvalid(`{% source path="apps/api/src/a.ts" role="reader" /%}`, {
      code: 'invalid-attribute',
      tag: 'source',
      line: 1,
      messageIncludes: '"owner", "enforcer", "caller", "test"',
    })
    expectInvalid(
      `{% source path="apps/api/src/a.ts" %}\nBody not allowed.\n{% /source %}`,
      {
        code: 'self-closing-has-children',
        tag: 'source',
        line: 1,
      }
    )
  })

  it('15. decision: accepts self-closing or inline label, refuses missing id, invalid status, and block children', () => {
    expectValid(
      `{% decision id="D03" plan="ecosystem-docs-engine" status="proposed" %}Markdoc over MDX{% /decision %}`
    )

    expectInvalid(`{% decision plan="p" /%}`, {
      code: 'missing-attribute',
      tag: 'decision',
      line: 1,
      messageIncludes: 'id=',
    })
    expectInvalid(`{% decision id="D03" status="rejected" /%}`, {
      code: 'invalid-attribute',
      tag: 'decision',
      line: 1,
      messageIncludes: '"accepted", "superseded", "proposed"',
    })
    expectInvalid(
      `{% decision id="D03" %}\n- list not allowed\n{% /decision %}`,
      {
        code: 'disallowed-child',
        tag: 'decision',
        line: 2,
      }
    )
  })

  it('16. sequence & sequence-step: validates actors shape, actor references, and parent requirement', () => {
    expectValid(`{% sequence id="seq1" title="Sync" actors=[{id:"a",label:"A"},{id:"b",label:"B"}] caption="Simple sync" %}
{% sequence-step from="a" to="b" label="Ping" sync=true source="apps/api/src/ping.ts" %}Optional inline note.{% /sequence-step %}
{% /sequence %}`)

    expectInvalid(
      `{% sequence actors=[{id:"a",label:"A"}] %}\n{% /sequence %}`,
      {
        code: 'missing-attribute',
        tag: 'sequence',
        line: 1,
        messageIncludes: 'title=',
      }
    )
    expectInvalid(`{% sequence title="Flow" %}\n{% /sequence %}`, {
      code: 'missing-attribute',
      tag: 'sequence',
      line: 1,
      messageIncludes: 'actors=',
    })
    expectInvalid(`{% sequence title="Flow" actors=[] %}\n{% /sequence %}`, {
      code: 'invalid-attribute',
      tag: 'sequence',
      line: 1,
    })
    expectInvalid(
      `{% sequence title="Flow" actors=[{id:"a",label:"A"},{id:"a",label:"Dup"}] %}\n{% /sequence %}`,
      {
        code: 'invalid-attribute',
        tag: 'sequence',
        line: 1,
        messageIncludes: 'duplicate actor id',
      }
    )
    expectInvalid(
      `{% sequence title="Flow" actors=[{id:"a",label:"A"}] %}\n{% sequence-step from="a" to="unknown" label="Call" /%}\n{% /sequence %}`,
      {
        code: 'invalid-reference',
        tag: 'sequence-step',
        line: 2,
        messageIncludes: '"unknown"',
      }
    )
    expectInvalid(
      `{% sequence title="Flow" actors=[{id:"a",label:"A"}] %}\nStray prose.\n{% /sequence %}`,
      {
        code: 'disallowed-child',
        tag: 'sequence',
        line: 2,
      }
    )
    expectInvalid(`{% sequence-step from="a" to="b" label="Orphan" /%}`, {
      code: 'invalid-parent',
      tag: 'sequence-step',
      line: 1,
      messageIncludes: '{% sequence %}',
    })
    expectInvalid(
      `{% sequence title="Flow" actors=[{id:"a",label:"A"}] %}\n{% sequence-step from="a" to="a" /%}\n{% /sequence %}`,
      {
        code: 'missing-attribute',
        tag: 'sequence-step',
        line: 2,
        messageIncludes: 'label=',
      }
    )
  })

  it('17. under-the-hood: validates layer/defaultOpen and allowed children', () => {
    expectValid(`{% under-the-hood id="uth" title="How it works" targetEntity="module:apps/api/jobs" layer="operations" defaultOpen=true %}
- Runs every five minutes.
{% source path="apps/api/src/jobs.ts" /%}
{% /under-the-hood %}`)

    expectInvalid(
      `{% under-the-hood layer="guides" %}\nBody.\n{% /under-the-hood %}`,
      {
        code: 'invalid-attribute',
        tag: 'under-the-hood',
        line: 1,
        messageIncludes: '"internals", "operations"',
      }
    )
    expectInvalid(
      `{% under-the-hood %}\n{% callout %}Not allowed.{% /callout %}\n{% /under-the-hood %}`,
      {
        code: 'disallowed-child',
        tag: 'under-the-hood',
        line: 2,
      }
    )
  })

  it('18. used-by & visibility: validates targets/for and allowed children', () => {
    expectInvalid(
      `{% used-by targets="not-an-array" %}\nBody.\n{% /used-by %}`,
      {
        code: 'invalid-attribute',
        tag: 'used-by',
        line: 1,
      }
    )
    expectInvalid(
      `{% used-by %}\n{% callout %}Not allowed.{% /callout %}\n{% /used-by %}`,
      {
        code: 'disallowed-child',
        tag: 'used-by',
        line: 2,
      }
    )
    expectInvalid(`{% visibility %}\nMissing for.\n{% /visibility %}`, {
      code: 'missing-attribute',
      tag: 'visibility',
      line: 1,
      messageIncludes: 'for=',
    })
    expectInvalid(
      `{% visibility for="bots" %}\nInvalid for.\n{% /visibility %}`,
      {
        code: 'invalid-attribute',
        tag: 'visibility',
        line: 1,
        messageIncludes: '"all", "humans", "agents", "maintainers"',
      }
    )
    expectInvalid(
      `{% visibility for="agents" %}\n{% steps %}\n{% step title="S" %}No steps.{% /step %}\n{% /steps %}\n{% /visibility %}`,
      {
        code: 'disallowed-child',
        tag: 'visibility',
        line: 2,
      }
    )
  })

  it('19. table (built-in Markdoc table): accepts valid list tables and refuses invalid table syntax or bad attrs', () => {
    expectValid(`{% table id="status-table" %}
* Status
* Meaning
---
* 200
* Request succeeded
{% /table %}`)

    expectInvalid(`{% table %}\nJust a paragraph, not a list.\n{% /table %}`, {
      code: 'syntax-error',
      tag: 'table',
      line: 1,
    })
    expectInvalid(
      `{% table style="width:100%" %}\n* A\n---\n* 1\n{% /table %}`,
      {
        code: 'forbidden-attribute',
        tag: 'table',
        line: 1,
      }
    )
  })
})

describe('validateMarkdoc — security, forbidden attributes, raw HTML, expressions, and syntax', () => {
  it('refuses unknown tags and disabled built-in tags (if, else, partial, slot) with allowed tag list', () => {
    expectInvalid(`Intro line.\n\n{% widget name="foo" %}Hi{% /widget %}`, {
      code: 'unknown-tag',
      tag: 'widget',
      line: 3,
      messageIncludes: MARKDOC_TAG_NAMES[0],
    })

    for (const disabled of MARKDOC_DISABLED_TAGS) {
      const sample =
        disabled === 'partial'
          ? `{% partial file="other.md" /%}`
          : disabled === 'else'
            ? `{% else %}branch{% /else %}`
            : `{% ${disabled} true %}body{% /${disabled} %}`
      expectInvalid(sample, {
        code: 'disabled-tag',
        tag: disabled,
        line: 1,
        messageIncludes: 'disabled',
      })
    }
  })

  it('refuses style, on*, class, and unknown attributes on tags and Markdown annotations', () => {
    expectInvalid(
      `{% callout type="note" style="color:red" %}\nHi.\n{% /callout %}`,
      {
        code: 'forbidden-attribute',
        tag: 'callout',
        line: 1,
        messageIncludes: 'style',
      }
    )
    expectInvalid(
      `{% callout type="note" onclick="alert(1)" %}\nHi.\n{% /callout %}`,
      {
        code: 'forbidden-attribute',
        tag: 'callout',
        line: 1,
        messageIncludes: 'onclick',
      }
    )
    expectInvalid(
      `{% callout type="note" onMouseOver="x()" %}\nHi.\n{% /callout %}`,
      {
        code: 'forbidden-attribute',
        tag: 'callout',
        line: 1,
        messageIncludes: 'onMouseOver',
      }
    )
    expectInvalid(
      `{% callout type="note" .custom-class %}\nHi.\n{% /callout %}`,
      {
        code: 'forbidden-attribute',
        tag: 'callout',
        line: 1,
        messageIncludes: 'class',
      }
    )
    expectInvalid(
      `{% callout type="note" bogus="123" %}\nHi.\n{% /callout %}`,
      {
        code: 'unknown-attribute',
        tag: 'callout',
        line: 1,
        messageIncludes: 'bogus',
      }
    )
    expectInvalid(`# Heading {% style="color:red" %}`, {
      code: 'forbidden-attribute',
      tag: 'heading',
      line: 1,
      messageIncludes: 'style',
    })
    expectInvalid(`Paragraph {% onclick="alert(1)" %}`, {
      code: 'forbidden-attribute',
      tag: 'paragraph',
      line: 1,
      messageIncludes: 'onclick',
    })
    expectInvalid('```ts {% style="color:red" %}\nconst x = 1\n```', {
      code: 'forbidden-attribute',
      tag: 'fence',
      line: 1,
      messageIncludes: 'style',
    })
    expectInvalid('Hello {% foo=1 %}', {
      code: 'unknown-attribute',
      tag: 'paragraph',
      line: 1,
      messageIncludes:
        'attribute "foo" on "paragraph" is not supported; remove "foo" (only id is allowed in an annotation).',
    })
    expectInvalid('```ts {% foo=1 %}\nconst x = 1\n```', {
      code: 'unknown-attribute',
      tag: 'fence',
      line: 1,
      messageIncludes:
        'attribute "foo" on "fence" is not supported; remove "foo" (only id is allowed in an annotation).',
    })
    expectInvalid('# H {% data-x="y" %}', {
      code: 'unknown-attribute',
      tag: 'heading',
      line: 1,
      messageIncludes:
        'attribute "data-x" on "heading" is not supported; remove "data-x" (only id is allowed in an annotation).',
    })
    expectInvalid('- item {% foo=1 %}', {
      code: 'unknown-attribute',
      tag: 'item',
      line: 1,
      messageIncludes: 'only id is allowed in an annotation',
    })
    const mixedAnnErrors = validateMarkdoc(
      'Hello {% style="color:red" foo=1 %}'
    ).errors
    expect(mixedAnnErrors.map((e) => e.code)).toEqual([
      'forbidden-attribute',
      'unknown-attribute',
    ])
    expectValid('Hello {% #anchor %}')
    expectValid('# Heading {% #sec-1 %}')
    expectValid('```ts {% #code-1 %}\nconst x = 1\n```')
    expectInvalid(`{% code language="ts" %}\n{% unknown-tag /%}\n{% /code %}`, {
      code: 'unknown-tag',
      tag: 'unknown-tag',
      line: 2,
    })
  })

  it('refuses forbidden URL schemes (javascript:, data:, vbscript:) on links and images while permitting safe URLs', () => {
    expectInvalid('[a](javascript:alert(1))', {
      code: 'forbidden-url',
      tag: 'link',
      line: 1,
      messageIncludes:
        'link "javascript:alert(1)" uses a forbidden URL scheme; use an https:, http:, mailto: or relative URL.',
    })
    expectInvalid('[a](data:text/html,hello)', {
      code: 'forbidden-url',
      tag: 'link',
      line: 1,
      messageIncludes: 'uses a forbidden URL scheme',
    })
    expectInvalid('![img](data:image/png;base64,AAAA)', {
      code: 'forbidden-url',
      tag: 'image',
      line: 1,
      messageIncludes: 'uses a forbidden URL scheme',
    })
    expectInvalid('[a](vbscript:msgbox(1))', {
      code: 'forbidden-url',
      tag: 'link',
      line: 1,
      messageIncludes: 'uses a forbidden URL scheme',
    })
    expectInvalid('![img](javascript:alert(1))', {
      code: 'forbidden-url',
      tag: 'image',
      line: 1,
      messageIncludes: 'uses a forbidden URL scheme',
    })
    expectInvalid('[**click**](javascript:alert(1))', {
      code: 'forbidden-url',
      tag: 'link',
      line: 1,
      messageIncludes: 'uses a forbidden URL scheme',
    })
    expectInvalid('[a](java&#x09;script:alert(1))', {
      code: 'forbidden-url',
      tag: 'link',
      line: 1,
      messageIncludes: 'uses a forbidden URL scheme',
    })

    // Direct AST link/image nodes with forbidden URL schemes are also refused.
    const linkAst = new Markdoc.Ast.Node('document', {}, [
      new Markdoc.Ast.Node('paragraph', {}, [
        new Markdoc.Ast.Node('link', { href: 'javascript:alert(1)' }, [
          new Markdoc.Ast.Node('text', { content: 'a' }),
        ]),
      ]),
    ])
    const linkRes = validateMarkdoc(linkAst)
    expect(linkRes.valid).toBe(false)
    expect(linkRes.errors[0]).toMatchObject({
      code: 'forbidden-url',
      tag: 'link',
      line: 1,
    })

    const imageAst = new Markdoc.Ast.Node('document', {}, [
      new Markdoc.Ast.Node('paragraph', {}, [
        new Markdoc.Ast.Node('image', { src: 'vbscript:msgbox(1)', alt: 'x' }),
      ]),
    ])
    const imageRes = validateMarkdoc(imageAst)
    expect(imageRes.valid).toBe(false)
    expect(imageRes.errors[0]).toMatchObject({
      code: 'forbidden-url',
      tag: 'image',
      line: 1,
    })

    // Safe schemes, relative URLs, and code examples remain valid.
    expectValid(
      [
        '[HTTPS](https://docs.example.com)',
        '[HTTP](http://localhost:3008)',
        '[Mail](mailto:support@example.com)',
        '[Relative](/docs/start)',
        '[Anchor](#overview)',
        '![Diagram](/images/flow.png)',
        'Use `[a](javascript:alert(1))` as a counterexample.',
      ].join('\n\n')
    )
  })

  it('refuses raw HTML tags and comments with exact 1-based line numbers while allowing HTML inside fences, inline code, and {% code %}', () => {
    expectInvalid(`<div>hello</div>`, {
      code: 'raw-html',
      tag: '<div>',
      line: 1,
    })
    expectInvalid(`Line 1\n\nHello <script>alert(1)</script> world.`, {
      code: 'raw-html',
      tag: '<script>',
      line: 3,
    })
    expectInvalid(`Inline <img src=x onerror=alert(1)> image.`, {
      code: 'raw-html',
      tag: '<img>',
      line: 1,
    })
    expectInvalid(`Break <br/> here.`, {
      code: 'raw-html',
      tag: '<br>',
      line: 1,
    })
    expectInvalid(`<!-- hidden comment -->`, {
      code: 'raw-html',
      tag: '<!-- -->',
      line: 1,
    })
    expectInvalid(`Orphan closing </div> tag.`, {
      code: 'raw-html',
      tag: '</div>',
      line: 1,
    })
    expectInvalid(`Uppercase <DIV>block</DIV>.`, {
      code: 'raw-html',
      tag: '<DIV>',
      line: 1,
    })
    // Multi-line paragraph inside a callout must report the exact 1-based line (line 3).
    expectInvalid(
      `{% callout type="note" %}\nLine 2 ok\n<span>Line 3 raw html</span>\n{% /callout %}`,
      {
        code: 'raw-html',
        tag: '<span>',
        line: 3,
      }
    )

    // Raw HTML inside {% code %} (fenced or plain code text) is allowed.
    expectValid(`{% code language="html" %}
<div class="card">Rendered as code text</div>
{% /code %}`)
  })

  it('refuses Markdoc variables and functions in attributes and text', () => {
    expectInvalid(`{% callout title=$secret.key %}\nHi.\n{% /callout %}`, {
      code: 'expression-not-allowed',
      tag: 'callout',
      line: 1,
      messageIncludes: '$secret.key',
    })
    expectInvalid(`{% callout title=equals(1, 1) %}\nHi.\n{% /callout %}`, {
      code: 'expression-not-allowed',
      tag: 'callout',
      line: 1,
      messageIncludes: 'equals()',
    })
    expectInvalid(`Hello {% $user.email %} world.`, {
      code: 'expression-not-allowed',
      tag: 'text',
      line: 1,
      messageIncludes: '$user.email',
    })
    expectInvalid(`Hello {% debug(1) %} world.`, {
      code: 'expression-not-allowed',
      tag: 'text',
      line: 1,
      messageIncludes: 'debug()',
    })
  })

  it('refuses unclosed tags, unmatched closing tags, malformed syntax, and duplicate attributes', () => {
    expectInvalid(`{% callout type="note" %}\nNever closed.`, {
      code: 'syntax-error',
      tag: 'callout',
      line: 1,
      messageIncludes: '{% /callout %}',
    })
    expectInvalid(`Stray closer.\n{% /callout %}`, {
      code: 'syntax-error',
      tag: 'callout',
      line: 2,
      messageIncludes: 'no matching opening tag',
    })
    expectInvalid(
      `{% callout type="note" type="tip" %}\nDuplicate.\n{% /callout %}`,
      {
        code: 'duplicate-attribute',
        tag: 'callout',
        line: 1,
        messageIncludes: 'type',
      }
    )
    expectInvalid(`{% callout type= %}\nBroken.\n{% /callout %}`, {
      code: 'syntax-error',
      tag: 'markdoc',
      line: 1,
    })
  })
})

describe('extractMarkdocLintSignals', () => {
  it('separates reader prose, strict callout/steps prose, DW-08 exempt tags, secret attributes, and step/code counts', () => {
    const signals = extractMarkdocLintSignals(`Reader prose about invoices.

{% source path="apps/api/src/invoices.ts" symbol="createInvoice" /%}

{% under-the-hood %}
Implemented in apps/api/src/invoices.ts via createInvoice().
{% /under-the-hood %}

{% callout type="caution" title="Check banner.tsx" %}
Calls apps/api/src/billing.ts directly.
{% /callout %}

{% steps %}
{% step title="Step one" %}
Edit apps/api/src/config.ts first.
{% code language="ts" %}
\`\`\`ts
import { ok } from 'apps/api/src/ignored.ts'
\`\`\`
{% /code %}
{% /step %}
{% step title="Step two" %}
Verify the invoice status.
{% /step %}
{% /steps %}

{% attribute name="API_SECRET" type="string" secret=true default="raw-secret-123" %}
Token used for outbound signing.
{% /attribute %}`)

    expect(signals.readerProse).toContain('Reader prose about invoices.')
    expect(signals.readerProse).not.toContain('apps/api/src/invoices.ts')
    expect(signals.readerProse).not.toContain('createInvoice()')
    expect(signals.readerProse).not.toContain('apps/api/src/ignored.ts')

    expect(signals.strictProse).toHaveLength(2)
    expect(signals.strictProse[0]).toMatchObject({
      tag: 'callout',
    })
    expect(signals.strictProse[0]!.text).toContain('apps/api/src/billing.ts')
    expect(signals.strictProse[1]).toMatchObject({
      tag: 'steps',
    })
    expect(signals.strictProse[1]!.text).toContain('apps/api/src/config.ts')
    expect(signals.strictProse[1]!.text).not.toContain(
      'apps/api/src/ignored.ts'
    )

    expect(signals.stepTagCount).toBe(2)
    expect(signals.hasTaggedCodeTag).toBe(true)
    expect(signals.secretAttributeValues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          tag: 'attribute',
          attribute: 'default',
          value: 'raw-secret-123',
          isSecretAttrDefault: true,
        }),
      ])
    )
  })
})
