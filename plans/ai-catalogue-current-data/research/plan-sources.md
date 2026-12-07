# Plan sources

Evidence for shared AI subscription plans in `sdk/src/ai-catalog/seed/plans.ts` (Decision D01). Each section records the vendor URLs opened directly, the date read, and exact quoted price, limit, API credit, privacy, and included-model text.

---

## Anthropic

### Claude Pro (`claude-pro`)

- **URLs read:**
  - `https://claude.com/pricing`
  - `https://support.claude.com/en/articles/8325606-what-is-the-pro-plan`
  - `https://support.claude.com/en/articles/11647753-how-do-usage-and-length-limits-work`
- **Date read:** 2026-12-07
- **Quoted price text:**
  - `claude.com/pricing`:
    > "Pro" / "For everyday work"
    > "$17" / "Per month with annual subscription discount ($200 billed up front). $20 if billed monthly."
    > "Billing cycle | Monthly and annual"
  - `support.claude.com/en/articles/8325606-what-is-the-pro-plan`:
    > "The Pro plan is available for $20 per month (US), with pricing in your local currency where supported."
- **Quoted limit text:**
  - `claude.com/pricing`:
    > "More usage than Free, every 5 hours and every week *"
    > "* Usage limits apply. How fast you reach a limit depends on the model you use, how long your chats are, and how large your files are."
    > "Limit every 5 hours | 1x"
    > "Limit every week | 1x"
    > "Pro gives you at least 5x more usage per 5-hour session than Free."
    > "New Monthly API credits † | No"
  - `support.claude.com/en/articles/8325606-what-is-the-pro-plan`:
    > "Pro plans have a five-hour limit and a weekly usage limit that applies across all models. Weekly limits reset at a fixed time each week that is assigned to your account."
- **Quoted included-model & privacy text:**
  - `claude.com/pricing`:
    > "Fable, paid with usage credits" / "Fable | Usage credits"
    > "Opus | Yes"
    > "Sonnet | Yes"
    > "Haiku | Yes"
    > "Context window | Up to 1M varies by model"
    > "Model training | Opt-out"

### Claude Max (`claude-max`, formerly `claude-max-5x`)

- **URLs read:**
  - `https://claude.com/pricing`
  - `https://support.claude.com/en/articles/11049741-what-is-the-max-plan`
  - `https://support.claude.com/en/articles/17154008-monthly-api-credits-for-max-ultra-and-team-plans`
- **Date read:** 2026-12-07
- **Quoted price text:**
  - `claude.com/pricing`:
    > "Max" / "For all-day work"
    > "$100" / "Per month"
    > "Billing cycle | Monthly"
  - `support.claude.com/en/articles/11049741-what-is-the-max-plan`:
    > "The Max plan is available for $100 per month."
    > "The Max plan is currently available as a monthly subscription only."
- **Quoted limit & API credit text:**
  - `claude.com/pricing`:
    > "5x Pro usage every 5 hours and every week*"
    > "Fable included, up to half your weekly limit"
    > "$100 a month in API credits to build on the Claude Platform †"
    > "Limit every 5 hours | 5x"
    > "Limit every week | 5x"
    > "New Monthly API credits † | $100/month"
  - `support.claude.com/en/articles/11049741-what-is-the-max-plan`:
    > "Max plans have a five-hour limit, a weekly usage limit that applies across all models, and a separate weekly limit for Fable. The weekly limit resets at a fixed time each week that is assigned to your account."
  - `support.claude.com/en/articles/17154008-monthly-api-credits-for-max-ultra-and-team-plans`:
    > "Max | $100"
    > "New subscribers can claim once they've been on an eligible plan for seven days."
    > "Unused credits expire at the end of each billing cycle."
- **Quoted included-model & privacy text:**
  - `claude.com/pricing`:
    > "Fable | 50% of weekly limits*"
    > "Opus | Yes"
    > "Sonnet | Yes"
    > "Haiku | Yes"
    > "Model training | Opt-out"

### Claude Ultra (`claude-ultra`, formerly `claude-max-20x`)

- **URLs read:**
  - `https://claude.com/pricing`
  - `https://support.claude.com/en/articles/17728952-what-is-the-ultra-plan`
  - `https://support.claude.com/en/articles/17154008-monthly-api-credits-for-max-ultra-and-team-plans`
- **Date read:** 2026-12-07
- **Quoted price text:**
  - `claude.com/pricing`:
    > "Ultra" / "For your longest tasks"
    > "$200" / "Per month"
    > "Billing cycle | Monthly"
  - `support.claude.com/en/articles/17728952-what-is-the-ultra-plan`:
    > "The Max 20x plan is now called the Ultra plan. Existing Max 20x subscribers move to Ultra automatically, with no price change."
    > "The Ultra plan is available for $200 per month."
    > "The Ultra plan is currently available as a monthly subscription only."
- **Quoted limit & API credit text:**
  - `claude.com/pricing`:
    > "No 5-hour limit ‡"
    > "10x Pro usage every week*"
    > "$200 a month in API credits, up from $100 on Max †"
    > "‡ No 5-hour limit for verified accounts."
    > "Limit every 5 hours | No 5-hour limit ‡"
    > "Limit every week | 10x"
    > "New Monthly API credits † | $200/month"
  - `support.claude.com/en/articles/17728952-what-is-the-ultra-plan`:
    > "The Ultra plan includes 10 times the Pro plan's usage every week."
    > "Verified Ultra accounts don't have a five-hour limit. If your account isn't verified yet, a temporary limit applies. We remove it automatically once your account is verified, so there's nothing you need to do."
    > "Ultra plans have a weekly usage limit that applies across all models, and a separate weekly limit for Fable."
  - `support.claude.com/en/articles/17154008-monthly-api-credits-for-max-ultra-and-team-plans`:
    > "Ultra | $200"
- **Quoted included-model & privacy text:**
  - `claude.com/pricing`:
    > "Fable | 50% of weekly limits*"
    > "Opus | Yes"
    > "Sonnet | Yes"
    > "Haiku | Yes"
    > "Model training | Opt-out"

### Claude Team Standard (`claude-team-standard`)

- **URLs read:**
  - `https://claude.com/pricing`
  - `https://support.claude.com/en/articles/9266767-what-is-the-team-plan`
  - `https://support.claude.com/en/articles/12004354-purchase-and-manage-seats-on-team-plans`
  - `https://support.claude.com/en/articles/17154008-monthly-api-credits-for-max-ultra-and-team-plans`
- **Date read:** 2026-12-07
- **Quoted price text:**
  - `claude.com/pricing`:
    > "Team" / "For teams of 2 to 150"
    > "Standard seat" / "All Claude features, plus more usage than Pro*"
    > "$20" / "Per seat / month if billed annually. $25 if billed monthly."
    > "Billing cycle | Monthly and annual"
  - `support.claude.com/en/articles/9266767-what-is-the-team-plan`:
    > "Team plans require a minimum of two members."
    > "Standard seats: $25 per member per month, billed monthly; $20 per member per month, billed annually"
    > "Team plans support up to 150 seats."
- **Quoted limit & API credit text:**
  - `support.claude.com/en/articles/9266767-what-is-the-team-plan`:
    > "Standard seats: Team plan Standard seats include 1.25x the Pro plan's per-session usage allowance and have a weekly usage limit that applies across all models."
    > "Usage limits on Team plans are per-member, rather than applied to the team as a whole."
  - `support.claude.com/en/articles/17154008-monthly-api-credits-for-max-ultra-and-team-plans`:
    > "Team (Standard seats) | $20 per seat*"
    > "*On Team plans, credits for all seats are pooled into one monthly balance, capped at $500."
- **Quoted included-model & privacy text:**
  - `claude.com/pricing`:
    > "Fable | 50% of weekly limits* on premium seats"
    > "Opus | Yes"
    > "Sonnet | Yes"
    > "Haiku | Yes"
    > "No model training on your content by default" / "Model training | None by default"

### Claude Team Premium (`claude-team-premium`)

- **URLs read:**
  - `https://claude.com/pricing`
  - `https://support.claude.com/en/articles/9266767-what-is-the-team-plan`
  - `https://support.claude.com/en/articles/12004354-purchase-and-manage-seats-on-team-plans`
  - `https://support.claude.com/en/articles/17154008-monthly-api-credits-for-max-ultra-and-team-plans`
- **Date read:** 2026-12-07
- **Quoted price text:**
  - `claude.com/pricing`:
    > "Team" / "For teams of 2 to 150"
    > "Premium seat" / "5x more usage than standard seats*"
    > "$100" / "Per seat / month if billed annually. $125 if billed monthly."
    > "Billing cycle | Monthly and annual"
  - `support.claude.com/en/articles/9266767-what-is-the-team-plan`:
    > "Premium seats: $125 per member per month, billed monthly; $100 per member per month, billed annually"
- **Quoted limit & API credit text:**
  - `claude.com/pricing`:
    > "5x more usage than standard seats*"
    > "Up to $500 per month in pooled API credits †"
  - `support.claude.com/en/articles/9266767-what-is-the-team-plan`:
    > "Premium seats: Team plan Premium seats include 6.25x the Pro plan's per-session usage allowance and have a weekly usage limit that applies across all models."
  - `support.claude.com/en/articles/17154008-monthly-api-credits-for-max-ultra-and-team-plans`:
    > "Team (Premium seats) | $100 per seat*"
    > "*On Team plans, credits for all seats are pooled into one monthly balance, capped at $500."
- **Quoted included-model & privacy text:**
  - `claude.com/pricing`:
    > "Fable | 50% of weekly limits* on premium seats"
    > "Opus | Yes"
    > "Sonnet | Yes"
    > "Haiku | Yes"
    > "No model training on your content by default" / "Model training | None by default"

---

## OpenAI

Note: On `https://chatgpt.com/pricing/`, price figures are injected client-side via regional placeholders (`{prices.chatgpt.*}`). Every USD price below was directly confirmed on OpenAI's official pricing/documentation pages (`https://learn.chatgpt.com/docs/pricing`, `https://help.openai.com/en/articles/9793128-about-chatgpt-pro-tiers`, `https://help.openai.com/en/articles/6950777-what-is-chatgpt-plus`, `https://help.openai.com/en/articles/8792828-chatgpt-business-overview`, `https://openai.com/index/introducing-chatgpt-go/`, and `https://developers.openai.com/api/docs/guides/chatgpt-api-credits`).

### ChatGPT Go (`chatgpt-go`)

- **URLs read:**
  - `https://chatgpt.com/pricing/`
  - `https://chatgpt.com/plans/go/`
  - `https://learn.chatgpt.com/docs/pricing`
  - `https://help.openai.com/en/articles/11989085-what-is-chatgpt-go`
  - `https://help.openai.com/en/articles/20001354-gpt-6-and-other-models-in-chatgpt`
  - `https://openai.com/index/introducing-chatgpt-go/`
- **Date read:** 2026-12-07
- **Quoted price text:**
  - `learn.chatgpt.com/docs/pricing`:
    > `name="Go"` / `price="$8"` / `interval="/month"`
  - `openai.com/index/introducing-chatgpt-go/`:
    > "In the US, Go is available for $8 per month."
    > "ChatGPT Go at $8 USD/month*" ("*US price displayed. Go pricing is localized in some markets.")
  - `help.openai.com/en/articles/11989085-what-is-chatgpt-go`:
    > "Subscriptions are billed automatically monthly, and can be canceled anytime."
    > "Currently, we do not support annual billing or the option to pay for multiple months in advance for ChatGPT Go, Plus, or Pro subscriptions."
- **Quoted limit text:**
  - `chatgpt.com/pricing/`:
    > "Everything in Free and: More messages with tools; More uploads; More image creation; More voice chats; Longer memory; This plan may include ads. Unlimited text chats subject to abuse guardrails."
    > "Everyday text chats | Unlimited*" ("*Usage must be reasonable and comply with our policies.")
    > "Codex | Limited"
    > "Monthly API credits | No"
  - `help.openai.com/en/articles/11989085-what-is-chatgpt-go`:
    > "Free and Go users both have unlimited everyday text chats. ChatGPT Go includes higher limits for eligible features such as image generation, file uploads, and data analysis. Usage remains subject to abuse-prevention safeguards."
- **Quoted included-model & privacy text:**
  - `chatgpt.com/pricing/`:
    > "GPT-6.1 Sol | No", "GPT-6 Astra | No", "GPT-6 Sol | No", "GPT-6 Luna | Yes", "GPT-5.6 Sol | No", "GPT-5.6 Sol Pro | No", "GPT-5.6 Terra | Limited access in Work and Codex on desktop", "GPT-5.6 Luna | No", "GPT-5 Thinking Mini | Yes", "Legacy models | No"
    > "GPT Instant total context window | 54K"
    > "GPT Reasoning total context window | 256K"
    > "Content is used to train our models | Opt-out available"
  - `help.openai.com/en/articles/20001354-gpt-6-and-other-models-in-chatgpt`:
    > "Free and Go users receive GPT-5.6 Luna and do not have access to GPT-5.6 Sol."
    > "If you are on a Go plan, select Think for harder questions. Think uses GPT-5.6 Luna, not GPT-5.6 Sol."
  - `help.openai.com/en/articles/11989085-what-is-chatgpt-go`:
    > "OpenAI may use conversations to improve model performance and safety. You can opt out of having your data used for training at any time."

### ChatGPT Plus (`chatgpt-plus`)

- **URLs read:**
  - `https://chatgpt.com/pricing/`
  - `https://chatgpt.com/plans/plus/`
  - `https://learn.chatgpt.com/docs/pricing`
  - `https://help.openai.com/en/articles/6950777-what-is-chatgpt-plus`
  - `https://help.openai.com/en/articles/20001354-gpt-6-and-other-models-in-chatgpt`
  - `https://help.openai.com/en/articles/20001625-understanding-chatgpt-and-codex-usage-limits`
  - `https://help.openai.com/en/articles/5722486-how-your-data-is-used-to-improve-model-performance`
- **Date read:** 2026-12-07
- **Quoted price text:**
  - `learn.chatgpt.com/docs/pricing`:
    > `name="Plus"` / `price="$20"` / `interval="/month"`
  - `help.openai.com/en/articles/6950777-what-is-chatgpt-plus`:
    > "Price: $20/month (billed monthly)."
    > "Currently, we do not support annual billing or the option to pay for multiple months in advance for ChatGPT Plus subscriptions."
- **Quoted limit text:**
  - `chatgpt.com/pricing/`:
    > "Everything in Go and: Advanced reasoning models with GPT-6.2; Dots, your proactive assistant; Expanded messages and uploads; More complex and accurate image creation; Expanded deep research; Expanded memory and context; Projects, scheduled tasks, and custom GPTs; Expanded Codex usage; Early access to new features; Limits apply."
    > "Everyday text chats | Unlimited*"
    > "Codex | Yes"
    > "Monthly API credits | No"
  - `learn.chatgpt.com/docs/pricing`:
    > "The estimates below show local messages per five-hour period for Plus and Standard Business... GPT-6.2 Astra: 6-50; GPT-6.2 Sol: 17-180; GPT-6 Astra: 5-45; GPT-6.1 Sol: 15-160; GPT-6.1 Terra: 35-285; GPT-6 Sol: 15-150; GPT-6 Luna: 350-3,000. Local messages and cloud chats share your plan's usage allowance. Weekly limits may also apply."
  - `help.openai.com/en/articles/20001625-understanding-chatgpt-and-codex-usage-limits`:
    > "Starting in December, Plus, Pro, and Business plans' usage allowance will be shared across ChatGPT and Codex as we bring the agentic capabilities of Work into the main ChatGPT experience."
- **Quoted included-model & privacy text:**
  - `chatgpt.com/pricing/`:
    > "GPT-6.1 Sol | Yes", "GPT-6 Astra | Yes", "GPT-6 Sol | Yes", "GPT-6 Luna | Yes", "GPT-5.6 Sol | Yes", "GPT-5.6 Sol Pro | No", "GPT-5.6 Terra | Yes", "GPT-5.6 Luna | Yes", "GPT-5 Thinking Mini | Expanded", "Legacy models | Yes"
    > "Response times | Fast"
    > "GPT Instant total context window | 54K"
    > "GPT Reasoning total context window | 256K"
    > "Content is used to train our models | Opt-out available"
  - `help.openai.com/en/articles/20001354-gpt-6-and-other-models-in-chatgpt`:
    > "Plus | Medium and High: Included | Extra High: Not included | Pro: Not included"
    > "Plus plans include GPT-6 Astra in ChatGPT Work and Codex."
  - `help.openai.com/en/articles/6950777-what-is-chatgpt-plus`:
    > "OpenAI may use conversations to improve model performance and safety. You can opt out of having your data used for training at any time."

### ChatGPT Pro 100 (`chatgpt-pro-100`)

- **URLs read:**
  - `https://help.openai.com/en/articles/9793128-about-chatgpt-pro-tiers`
  - `https://chatgpt.com/pricing/`
  - `https://learn.chatgpt.com/docs/pricing`
  - `https://developers.openai.com/api/docs/guides/chatgpt-api-credits`
  - `https://help.openai.com/en/articles/20001354-gpt-6-and-other-models-in-chatgpt`
  - `https://help.openai.com/en/articles/5722486-how-your-data-is-used-to-improve-model-performance`
- **Date read:** 2026-12-07
- **Quoted price text:**
  - `help.openai.com/en/articles/9793128-about-chatgpt-pro-tiers`:
    > "Pro 100 | $100 | Not included"
    > "Pro is billed monthly. Annual billing and payment for multiple months in advance are not available."
- **Quoted limit & API credit text:**
  - `help.openai.com/en/articles/9793128-about-chatgpt-pro-tiers`:
    > "Pro 200 includes more usage than Pro 100. Pro 500 offers the highest included usage of the three plans."
    > "Pro 100 and Pro 500 now include twice their previous Work and Codex allowance."
    > "Pro 100 and Pro 500 keep their current weekly GPT-6 Pro message limits in Chat."
    > "Buying credits does not unlock Ultrafast on Pro 100 or give Pro 200 access to Ultrafast on additional models."
  - `learn.chatgpt.com/docs/pricing`:
    > "Pro plans currently have no five-hour limit."
  - `help.openai.com/en/articles/20001354-gpt-6-and-other-models-in-chatgpt`:
    > "On Pro $100, both models [GPT-6 Pro and GPT-5.6 Sol Pro] draw from one weekly allowance. Switching between them does not provide more messages once that shared allowance is exhausted."
  - `developers.openai.com/api/docs/guides/chatgpt-api-credits`:
    > "Pro ($100 tier) | $100"
    > "Unused credits expire at the end of the billing cycle and don't roll over."
    > "Have an active, paid ChatGPT Pro or Business subscription that is at least seven days old."
- **Quoted included-model & privacy text:**
  - `chatgpt.com/pricing/`:
    > "GPT-6.1 Sol | Expanded", "GPT-6 Astra | Expanded", "GPT-6 Sol | Expanded", "GPT-6 Luna | Expanded", "GPT-5.6 Sol | Unlimited*", "GPT-5.6 Sol Pro | Yes", "GPT-5.6 Terra | Unlimited*", "GPT-5.6 Luna | Unlimited*", "GPT-5 Thinking Mini | Unlimited*", "Legacy models | Yes"
    > "GPT Instant total context window | 128K", "GPT Reasoning total context window | 400K"
    > "Content is used to train our models | Opt-out available"
  - `help.openai.com/en/articles/5722486-how-your-data-is-used-to-improve-model-performance`:
    > "When you use our services for individuals (Free, Plus, Pro), we may use your content to train our models... To opt out, turn off Improve the model for everyone under Settings > Data controls in ChatGPT"

### ChatGPT Pro 200 (`chatgpt-pro-200`, formerly `chatgpt-pro`)

- **URLs read:**
  - `https://help.openai.com/en/articles/9793128-about-chatgpt-pro-tiers`
  - `https://chatgpt.com/pricing/`
  - `https://learn.chatgpt.com/docs/pricing`
  - `https://developers.openai.com/api/docs/guides/chatgpt-api-credits`
  - `https://help.openai.com/en/articles/20001354-gpt-6-and-other-models-in-chatgpt`
  - `https://help.openai.com/en/articles/5722486-how-your-data-is-used-to-improve-model-performance`
- **Date read:** 2026-12-07
- **Quoted price text:**
  - `help.openai.com/en/articles/9793128-about-chatgpt-pro-tiers`:
    > "Pro 200 | $200 | GPT-6.2 Sol in Codex only"
    > "The monthly price remains $200."
    > "Pro is billed monthly. Annual billing and payment for multiple months in advance are not available."
- **Quoted limit & API credit text:**
  - `help.openai.com/en/articles/9793128-about-chatgpt-pro-tiers`:
    > "Pro 200 is available again for new subscriptions and includes Ultrafast only for GPT-6.2 Sol in Work and Codex."
    > "Pro 200 includes more usage than Pro 100. Pro 500 offers the highest included usage of the three plans."
    > "All Pro 200 subscriptions now include the same Work and Codex allowance."
    > "On Pro 200, Ultrafast is available only for GPT-6.2 Sol in Codex, using your existing plan limits."
  - `learn.chatgpt.com/docs/pricing`:
    > "Pro plans currently have no five-hour limit."
  - `help.openai.com/en/articles/20001354-gpt-6-and-other-models-in-chatgpt`:
    > "On Pro $200, when you reach your GPT-6 Pro weekly limit, ChatGPT automatically switches to GPT-5.6 Thinking at Medium. To use GPT-5.6 Sol Pro, select GPT-5.6 Sol in the model menu, then choose Pro. This remains available only while your GPT-5.6 Sol Pro daily allowance and combined daily allowance have usage remaining."
  - `developers.openai.com/api/docs/guides/chatgpt-api-credits`:
    > "Pro ($200 tier) | $200"
- **Quoted included-model & privacy text:**
  - Same model family table and individual privacy terms as `chatgpt-pro-100` (`chatgpt.com/pricing/` and `help.openai.com/en/articles/5722486`), plus Ultrafast mode for `GPT-6.2 Sol` in Work/Codex.
  - Note: No vendor page states a "10x Plus" numeric multiplier for Pro 200, so no multiplier is recorded.

### ChatGPT Pro 500 (`chatgpt-pro-500`)

- **URLs read:**
  - `https://help.openai.com/en/articles/9793128-about-chatgpt-pro-tiers`
  - `https://chatgpt.com/pricing/`
  - `https://learn.chatgpt.com/docs/pricing`
  - `https://developers.openai.com/api/docs/guides/chatgpt-api-credits`
  - `https://help.openai.com/en/articles/20001354-gpt-6-and-other-models-in-chatgpt`
  - `https://help.openai.com/en/articles/5722486-how-your-data-is-used-to-improve-model-performance`
- **Date read:** 2026-12-07
- **Quoted price text:**
  - `help.openai.com/en/articles/9793128-about-chatgpt-pro-tiers`:
    > "ChatGPT Pro now offers Pro 500, a new $500/month plan that includes GPT-6 Astra Ultrafast and GPT-6.1 Sol Ultrafast."
    > "Pro 500 | $500 | Included"
    > "Pro is billed monthly. Annual billing and payment for multiple months in advance are not available."
- **Quoted limit & API credit text:**
  - `help.openai.com/en/articles/9793128-about-chatgpt-pro-tiers`:
    > "Pro 500 offers the highest included usage of the three plans."
    > "Pro 100 and Pro 500 now include twice their previous Work and Codex allowance."
    > "Pro 100 and Pro 500 keep their current weekly GPT-6 Pro message limits in Chat."
    > "Pro 500 also includes Ultrafast. You can select it in the model picker. For GPT-6 Astra and GPT-6.1 Sol, it uses your plan's included usage first at 8x the Standard rate for the selected model, then draws from your credit balance at 6x the Standard credit rate after that allowance is used."
  - `learn.chatgpt.com/docs/pricing`:
    > "Pro plans currently have no five-hour limit."
  - `developers.openai.com/api/docs/guides/chatgpt-api-credits`:
    > "Pro ($500 tier) | $500"
- **Quoted included-model & privacy text:**
  - Same model family table and individual privacy terms as `chatgpt-pro-100` (`chatgpt.com/pricing/` and `help.openai.com/en/articles/5722486`), plus full Ultrafast mode including `GPT-6 Astra Ultrafast`, `GPT-6.1 Sol Ultrafast`, and `GPT-6.2 Astra` / `GPT-6.2 Sol` Ultrafast (`learn.chatgpt.com/docs/pricing`).

### ChatGPT Business Standard (`chatgpt-business-standard`)

- **URLs read:**
  - `https://help.openai.com/en/articles/8792828-chatgpt-business-overview`
  - `https://chatgpt.com/pricing/`
  - `https://chatgpt.com/business/`
  - `https://learn.chatgpt.com/docs/pricing`
  - `https://developers.openai.com/api/docs/guides/chatgpt-api-credits`
  - `https://help.openai.com/en/articles/20001354-gpt-6-and-other-models-in-chatgpt`
  - `https://help.openai.com/en/articles/5722486-how-your-data-is-used-to-improve-model-performance`
- **Date read:** 2026-12-07
- **Quoted price text:**
  - `help.openai.com/en/articles/8792828-chatgpt-business-overview`:
    > "Standard seat | Monthly plan: $25 per user per month; Annual plan: $20 per user per month, billed annually | ChatGPT, ChatGPT Work, and Codex"
    > "You can start a new ChatGPT Business workspace with 1 paid Standard or Premium seat."
    > "ChatGPT Team was renamed to ChatGPT Business on August 29, 2025."
  - `chatgpt.com/pricing/`:
    > "Each Business workspace supports 1–200 seats."
- **Quoted limit & API credit text:**
  - `learn.chatgpt.com/docs/pricing`:
    > "The estimates below show local messages per five-hour period for Plus and Standard Business... GPT-6.2 Astra: 6-50; GPT-6.2 Sol: 17-180; GPT-6 Astra: 5-45; GPT-6.1 Sol: 15-160; GPT-6.1 Terra: 35-285; GPT-6 Sol: 15-150; GPT-6 Luna: 350-3,000. Local messages and cloud chats share your plan's usage allowance. Weekly limits may also apply."
  - `help.openai.com/en/articles/20001354-gpt-6-and-other-models-in-chatgpt`:
    > "Business Standard and Premium also share their included allowance across the two models [GPT-6 Pro and GPT-5.6 Sol Pro]; switching models does not reset or increase that included allowance."
  - `developers.openai.com/api/docs/guides/chatgpt-api-credits`:
    > "Business Standard | $20 per paid Standard seat"
    > "Business API Credits are pooled and capped at $500 per workspace per month. Business workspaces that pay annually upfront receive the full year's grant in one issuance, and the grant expires at the end of the annual billing cycle."
- **Quoted included-model & privacy text:**
  - `help.openai.com/en/articles/20001354-gpt-6-and-other-models-in-chatgpt`:
    > "Business | Medium and High: Included | Extra High: Included | Pro: Included"
    > "GPT-6 Pro, powered by GPT-6 Astra, is available in ChatGPT for Pro $100, Pro $200, Business, and Enterprise plans."
    > "Work in ChatGPT: Sol, Terra, and Luna for Plus, Pro, Business, and Enterprise"
    > "Codex: Sol, Terra, and Luna for Plus, Pro, Business, and Enterprise"
  - `help.openai.com/en/articles/8792828-chatgpt-business-overview`:
    > "OpenAI won't train on your workspace's data."
    > "If you need invoice billing, purchase orders, bank transfer, wire, ACH, net terms, split payments, Zero Data Retention, BAAs, or other sales-led options, use a contracted offering instead of self-serve ChatGPT Business."

### ChatGPT Business Premium (`chatgpt-business-premium`)

- **URLs read:**
  - `https://help.openai.com/en/articles/8792828-chatgpt-business-overview`
  - `https://chatgpt.com/pricing/`
  - `https://chatgpt.com/business/`
  - `https://developers.openai.com/api/docs/guides/chatgpt-api-credits`
  - `https://help.openai.com/en/articles/20001354-gpt-6-and-other-models-in-chatgpt`
  - `https://help.openai.com/en/articles/5722486-how-your-data-is-used-to-improve-model-performance`
- **Date read:** 2026-12-07
- **Quoted price text:**
  - `help.openai.com/en/articles/8792828-chatgpt-business-overview`:
    > "Introducing Premium seats for ChatGPT Business. Premium seats cost $100 per user per month when billed annually, or $125 per user per month when billed monthly."
    > "Premium seat | Monthly plan: $125 per user per month; Annual plan: $100 per user per month, billed annually | ChatGPT, ChatGPT Work, and Codex with higher usage limits"
- **Quoted limit & API credit text:**
  - `help.openai.com/en/articles/8792828-chatgpt-business-overview`:
    > "Premium includes higher usage for ChatGPT Work and Codex than Standard seats, no five-hour usage limit, and the flexibility to mix, assign, and reassign seat types – all within one secure, centrally managed workspace."
  - `chatgpt.com/business/`:
    > "Premium includes significantly more usage and no five-hour limit and access to dots."
  - `developers.openai.com/api/docs/guides/chatgpt-api-credits`:
    > "Business Premium | $100 per paid Premium seat"
    > "Business API Credits are pooled and capped at $500 per workspace per month."
- **Quoted included-model & privacy text:**
  - Same included model families and workspace privacy terms as `chatgpt-business-standard` (`help.openai.com/en/articles/20001354-gpt-6-and-other-models-in-chatgpt` and `help.openai.com/en/articles/8792828-chatgpt-business-overview`).


---

## Google

Note: On `https://one.google.com/intl/en_us/about/google-ai-plans/`, card prices are populated client-side by `<g1-localized-price country="US">` from `https://one.google.com/intl/ALL_us/about/feeds/pricing_2026_11_16.json` (`PRICE_GEN_AI_PLUS_MONTHLY: 4.99`, `PRICE_GEN_AI_PRO_MONTHLY: 19.99`, `PRICE_GEN_AI_ULTRA_100_MONTHLY: 99.99`, `PRICE_GEN_AI_ULTRA_200_MONTHLY: 199.99`), while Pro's monthly/annual prices (`$19.99` / `$199.99`) and Ultra's monthly-only note (`$99.99/mo - Ultra plans are billed monthly only`) also appear directly in the page's savings calculator HTML.

### Google AI Pro (`google-ai-pro`)

- **URLs read:**
  - `https://one.google.com/intl/en_us/about/google-ai-plans/`
  - `https://one.google.com/intl/ALL_us/about/feeds/pricing_2026_11_16.json`
  - `https://support.google.com/gemini/answer/16275805?hl=en`
  - `https://support.google.com/googleone/answer/14534406?hl=en`
  - `https://antigravity.google/docs/plans/`
- **Date read:** 2026-12-07
- **Quoted price text:**
  - `one.google.com/intl/en_us/about/google-ai-plans/`:
    > `Google AI Pro` / `<g1-localized-price variant="PRICE_GEN_AI_PRO_MONTHLY" country="US"></g1-localized-price>/mo` / `5 TB storage`
    > `Monthly ($19.99)` / `Annual ($199.99)`
  - `one.google.com/intl/ALL_us/about/feeds/pricing_2026_11_16.json`:
    > `"COUNTRY_CODE": "US", "CURRENCY_CODE": "USD", "PRICE_GEN_AI_PRO_MONTHLY": 19.99`
- **Quoted limit & credit text:**
  - `one.google.com/intl/en_us/about/google-ai-plans/`:
    > "Higher Usage Limits | Four times (non-AI plans)"
    > "Usage access limits in the Gemini app: For the Gemini app, compute-based usage limits factor in the complexity of your prompt, the features you use, and the length of your chat. Your limit refreshes every 5 hours until you reach your weekly limit. You can extend your limits by purchasing AI credits."
    > "Google Flow Credits | 1,000/mo" / "Google Flow Music Credits | 10,000/mo"
    > "Google Antigravity | Agent requests | Expanded"
    > "Google Colab | Compute units | 200/mo"
    > "Google Developer Program premium | Google Cloud credits | $10 monthly credits"
    > "YouTube Premium Lite individual plan included", "Google Home Premium | Standard", "Google Health Premium | YES", "5 TB" storage
  - `support.google.com/gemini/answer/16275805?hl=en`:
    > "AI Pro | 4x higher than standard limits"
    > "AI Pro & AI Ultra | 1 million tokens"
    > "Your limit refreshes every 5 hours until you reach your weekly limit."
  - `antigravity.google/docs/plans/`:
    > "Paid Google AI Pro subscribers (and trials bundled with eligible premium devices) receive the following benefits: A high, generous quota, refreshed every five hours until the weekly limit is reached; A higher weekly rate limit; Access to frontier Gemini models—including Gemini 4 Neon, Gemini 4 Carbon, and Gemini 4 Hydrogen—within your shared Gemini quota, plus paid-tier third-party models"
- **Quoted included-model & privacy text:**
  - `one.google.com/intl/en_us/about/google-ai-plans/` comparison table:
    > Gemini app: "Access to Gemini 4 Carbon | NO", "Access to Gemini 4 Neon | YES", "Access to Gemini 4 Hydrogen | YES", "Video generation model access | Omni Flash", "Expanded token context window | 1 million"
    > Google Antigravity: "Access to Gemini 4 Carbon | YES", "Access to Gemini 4 Neon | YES", "Access to Gemini 4 Hydrogen | YES"
    > Google AI Studio: "Access to Gemini 4 Carbon | NO", "Access to Gemini 4 Neon | YES", "Access to Gemini 4 Hydrogen | YES"
    > FAQ: "Google Search: Get access to the Gemini 4 Carbon model in AI Mode"
  - Data-training defaults and zero-retention terms are not stated on the plans or Gemini limits pages read (`trainsOnInputsByDefault`, `optOutAvailable`, `zeroRetentionAvailable` left `null`).

### Google AI Ultra 5x (`google-ai-ultra-5x`, formerly bundled under `google-ai-ultra`)

- **URLs read:**
  - `https://one.google.com/intl/en_us/about/google-ai-plans/`
  - `https://one.google.com/intl/ALL_us/about/feeds/pricing_2026_11_16.json`
  - `https://support.google.com/gemini/answer/16275805?hl=en`
  - `https://support.google.com/googleone/answer/16286513?hl=en`
  - `https://support.google.com/googleone/answer/16476748?hl=en`
  - `https://antigravity.google/docs/plans/`
- **Date read:** 2026-12-07
- **Quoted price text:**
  - `one.google.com/intl/en_us/about/google-ai-plans/`:
    > `Google AI Ultra 5x` / `<g1-localized-price variant="PRICE_GEN_AI_ULTRA_100_MONTHLY" country="US"></g1-localized-price>/mo`
    > `$99.99/mo - Ultra plans are billed monthly only`
  - `one.google.com/intl/ALL_us/about/feeds/pricing_2026_11_16.json`:
    > `"PRICE_GEN_AI_ULTRA_100_MONTHLY": 99.99`
  - `support.google.com/googleone/answer/16476748?hl=en`:
    > "Choose between Google AI Ultra 5x (20 TB of storage) and Google AI Ultra 20x (30 TB of storage) to best meet your AI usage and storage space goals."
- **Quoted limit & credit text:**
  - `one.google.com/intl/en_us/about/google-ai-plans/`:
    > "Storage for Gmail, Google Drive, Google Photos | 20 TB"
    > "Higher Usage Limits | 5x (Pro plan)"
    > "Google Flow Credits | 10,000/mo" / "Google Flow Music Credits | 30,000/mo"
    > "Google Antigravity | Agent requests | Higher"
    > "Google Colab | Compute units | 1,000/mo"
    > "Google Developer Program premium | Google Cloud credits | $40 monthly credits"
    > "YouTube Premium Family plan included", "Google Home Premium | Advanced", "Google Health Premium | YES", "Project Genie | YES"
  - `support.google.com/gemini/answer/16275805?hl=en`:
    > "AI Ultra | 5x or 20x higher than AI Pro limits depending on your subscription"
    > "Your limit refreshes every 5 hours until you reach your weekly limit."
  - `antigravity.google/docs/plans/`:
    > "Google AI Ultra subscribers receive the following benefits: The highest, most generous quota, refreshed every five hours; The highest weekly rate limits; Full access to frontier Gemini models and third-party partner models"
- **Quoted included-model & privacy text:**
  - `one.google.com/intl/en_us/about/google-ai-plans/` comparison table:
    > Gemini app, Google Antigravity, and Google AI Studio: "Access to Gemini 4 Carbon | YES", "Access to Gemini 4 Neon | YES", "Access to Gemini 4 Hydrogen | YES", "Video generation model access | Omni Flash", "Expanded token context window | 1 million"
  - Data-training defaults and zero-retention terms are not stated on the plans or Gemini limits pages read.

### Google AI Ultra 20x (`google-ai-ultra-20x`, formerly bundled under `google-ai-ultra`)

- **URLs read:**
  - `https://one.google.com/intl/en_us/about/google-ai-plans/`
  - `https://one.google.com/intl/ALL_us/about/feeds/pricing_2026_11_16.json`
  - `https://support.google.com/gemini/answer/16275805?hl=en`
  - `https://support.google.com/googleone/answer/16286513?hl=en`
  - `https://support.google.com/googleone/answer/16476748?hl=en`
  - `https://antigravity.google/docs/plans/`
- **Date read:** 2026-12-07
- **Quoted price text:**
  - `one.google.com/intl/en_us/about/google-ai-plans/`:
    > `Google AI Ultra 20x` / `<g1-localized-price variant="PRICE_GEN_AI_ULTRA_200_MONTHLY" country="US"></g1-localized-price>/mo`
    > `$99.99/mo - Ultra plans are billed monthly only`
  - `one.google.com/intl/ALL_us/about/feeds/pricing_2026_11_16.json`:
    > `"PRICE_GEN_AI_ULTRA_200_MONTHLY": 199.99`
- **Quoted limit & credit text:**
  - `one.google.com/intl/en_us/about/google-ai-plans/`:
    > "Storage for Gmail, Google Drive, Google Photos | 30 TB"
    > "Higher Usage Limits | 20x (Pro plan)"
    > "Google Flow Credits | 25,000/mo" / "Google Flow Music Credits | 30,000/mo"
    > "Google Antigravity | Agent requests | Highest"
    > "Google Colab | Compute units | 2,000/mo"
    > "Google Developer Program premium | Google Cloud credits | $100 monthly credits"
    > "YouTube Premium Family plan included", "Google Home Premium | Advanced", "Google Health Premium | YES", "Project Genie | YES"
  - `support.google.com/gemini/answer/16275805?hl=en`:
    > "AI Ultra | 5x or 20x higher than AI Pro limits depending on your subscription"
    > "Your limit refreshes every 5 hours until you reach your weekly limit."
- **Quoted included-model & privacy text:**
  - Same model access as `google-ai-ultra-5x` (`Gemini 4 Carbon`, `Gemini 4 Neon`, `Gemini 4 Hydrogen`, `Gemini Omni Flash`, 1M context window). Data-training defaults and zero-retention terms are not stated on the plans or Gemini limits pages read.

### Google AI Plus (`google-ai-plus`)

- **URLs read:**
  - `https://one.google.com/intl/en_us/about/google-ai-plans/`
  - `https://one.google.com/intl/ALL_us/about/feeds/pricing_2026_11_16.json`
  - `https://support.google.com/gemini/answer/16275805?hl=en`
  - `https://antigravity.google/docs/plans/`
- **Date read:** 2026-12-07
- **Quoted price text:**
  - `one.google.com/intl/en_us/about/google-ai-plans/`:
    > `Google AI Plus` / `<g1-localized-price variant="PRICE_GEN_AI_PLUS_MONTHLY" country="US"></g1-localized-price>/mo` / `400 GB storage`
    > "The Google AI Premium plan has a new name: Google AI Plus. It includes the same benefits like the Gemini app, Gemini Notebook, 400 GB of storage, and more."
  - `one.google.com/intl/ALL_us/about/feeds/pricing_2026_11_16.json`:
    > `"PRICE_GEN_AI_PLUS_MONTHLY": 4.99`
- **Quoted limit & credit text:**
  - `one.google.com/intl/en_us/about/google-ai-plans/`:
    > "Storage for Gmail, Google Drive, Google Photos | 400 GB or 2 TB"
    > "Higher Usage Limits | Two times (non-AI plans)"
    > "Google Flow Credits | 200/mo" / "Google Flow Music Credits | 3,000/mo"
    > "Google Antigravity | Agent requests | Limited"
    > "Google Colab | Compute units | 50/mo"
    > "Google Developer Program premium | Google Cloud credits | NO"
  - `support.google.com/gemini/answer/16275805?hl=en`:
    > "AI Plus | 2x higher than standard limits"
    > "AI Plus | 128k tokens"
    > "Your limit refreshes every 5 hours until you reach your weekly limit."
  - `antigravity.google/docs/plans/`:
    > "Free and Google AI Plus users (not on Google AI Pro or Ultra plans) receive the following benefits: A meaningful quota, refreshed weekly; A weekly rate limit; Access to Gemini 4 Hydrogen"
- **Quoted included-model & privacy text:**
  - `one.google.com/intl/en_us/about/google-ai-plans/` comparison table:
    > Gemini app & Google AI Studio: "Access to Gemini 4 Carbon | NO", "Access to Gemini 4 Neon | NO", "Access to Gemini 4 Hydrogen | YES", "Video generation model access | Omni Flash"
    > Google Antigravity: "Access to Gemini 4 Carbon | NO", "Access to Gemini 4 Neon | NO", "Access to Gemini 4 Hydrogen | NO" (note: `antigravity.google/docs/plans/` states "Access to Gemini 4 Hydrogen" for Free and Google AI Plus users)
  - Data-training defaults, annual US pricing, and zero-retention terms are not stated on the pages read.

---

## GitHub Copilot

### GitHub Copilot Pro (`github-copilot-pro`)

- **URLs read:**
  - `https://github.com/features/copilot/plans`
  - `https://docs.github.com/en/copilot/get-started/plans`
  - `https://docs.github.com/en/copilot/reference/ai-models/supported-models`
  - `https://docs.github.com/en/copilot/concepts/billing-and-usage/individuals/billing`
- **Date read:** 2026-12-07
- **Quoted price text:**
  - `github.com/features/copilot/plans`:
    > "Pro" / "$10 USD per user / month"
  - `docs.github.com/en/copilot/get-started/plans`:
    > "Copilot Pro | $10 USD per month (free for some users)"
- **Quoted limit & credit text:**
  - `github.com/features/copilot/plans`:
    > "Unlimited code completion and next edit suggestions"
    > "Total GitHub AI Credits | Pro plan | $15 per month" ("Base credits | $10 per month", "Flex allotment | $5 per month")
    > "Every plan includes a monthly allowance: 1 AI credit = $0.01 USD."
  - `docs.github.com/en/copilot/get-started/plans` & `individuals/billing`:
    > "Copilot Pro | $10 USD | Base credits: 1,000 | Flex allotment: 500 | Total monthly AI credits: 1,500"
    > "Included AI credits do not carry over between months. Unused credits are forfeited, and your allowance resets to the full monthly amount at 00:00:00 UTC on the first day of each calendar month."
- **Quoted included-model & privacy text:**
  - `docs.github.com/en/copilot/get-started/plans` & `supported-models` (Pro column = Included):
    > `Claude Haiku 4.5`, `Claude Haiku 5.5`, `Claude Sonnet 4.6`, `Claude Sonnet 5`, `Claude Sonnet 5.5`, `Gemini 3.8 Flash`, `Gemini 4 Hydrogen`, `GPT-5.3-Codex`, `GPT-5.6 Luna`, `GPT-6 Luna`, `GPT-6.1 Terra`, `Grok 4.5`, `Grok 4.6`, `Grok 4.7`, `Kimi K3`, `MAI-Code-1.1-Flash`, `MAI Code 2`, `MAI Code 2 Flash`. (Not included on Pro: Claude Opus 4.8/5.5, Claude Fable 5/5.1/5.2, Gemini 4 Argon/Carbon/Neon, GPT-5.4 nano, GPT-5.6/6/6.1/6.2 Sol, GPT-6/6.2 Astra.)
  - `github.com/features/copilot/plans` Privacy FAQ:
    > "In addition, for Individual subscribers only: GitHub may use Copilot interaction data — including prompts (inputs), suggestions (outputs), and code snippets generated during Copilot sessions — to train and improve AI models."
    > "Individual subscribers can opt out of having their data used for AI model training at any time through https://github.com/settings/copilot/features."

### GitHub Copilot Pro+ (`github-copilot-pro-plus`)

- **URLs read:**
  - `https://github.com/features/copilot/plans`
  - `https://docs.github.com/en/copilot/get-started/plans`
  - `https://docs.github.com/en/copilot/reference/ai-models/supported-models`
  - `https://docs.github.com/en/copilot/concepts/billing-and-usage/individuals/billing`
- **Date read:** 2026-12-07
- **Quoted price text:**
  - `github.com/features/copilot/plans`:
    > "Pro+" / "$39 USD per user / month"
- **Quoted limit & credit text:**
  - `github.com/features/copilot/plans`:
    > "Unlimited code completion and next edit suggestions"
    > "4x+ included usage than Pro" / "$70 monthly total credits for Pro+" ("Base credits | $39 per month", "Flex allotment | $31 per month")
    > "Access to Copilot Fusion Standard, High, and Max"
  - `docs.github.com/en/copilot/get-started/plans`:
    > "Copilot Pro+ | $39 USD | Base credits: 3,900 | Flex allotment: 3,100 | Total monthly AI credits: 7,000"
- **Quoted included-model & privacy text:**
  - `docs.github.com/en/copilot/get-started/plans` & `supported-models` (Pro+ column = Included):
    > `Claude Haiku 4.5`, `Claude Haiku 5.5`, `Claude Opus 4.8`, `Claude Opus 5.5`, `Claude Fable 5`, `Claude Fable 5.1`, `Claude Fable 5.2`, `Claude Sonnet 4.6`, `Claude Sonnet 5`, `Claude Sonnet 5.5`, `Gemini 3.8 Flash`, `Gemini 4 Argon`, `Gemini 4 Carbon`, `Gemini 4 Hydrogen`, `Gemini 4 Neon`, `GPT-5.3-Codex`, `GPT-5.4 nano` (Codex VS Code extension), `GPT-5.6 Luna`, `GPT-5.6 Sol`, `GPT-6 Astra`, `GPT-6 Luna`, `GPT-6 Sol`, `GPT-6.1 Sol`, `GPT-6.1 Terra`, `GPT-6.2 Astra`, `GPT-6.2 Sol`, `Grok 4.5`, `Grok 4.6`, `Grok 4.7`, `Kimi K3`, `MAI-Code-1.1-Flash`, `MAI Code 2`, `MAI Code 2 Flash`.
  - Individual privacy terms same as `github-copilot-pro` (trains by default, opt-out available; ZDR not stated for individual plans).

### GitHub Copilot Free (`github-copilot-free`)

- **URLs read:**
  - `https://github.com/features/copilot/plans`
  - `https://docs.github.com/en/copilot/get-started/plans`
- **Date read:** 2026-12-07
- **Quoted price text:**
  - `github.com/features/copilot/plans`:
    > "Free" / "For getting started with GitHub Copilot." / "$0 USD" / "No credit card required."
- **Quoted limit & credit text:**
  - `github.com/features/copilot/plans`:
    > "2,000 completions per month"
    > "Total GitHub AI Credits | Free plan | Limited chat and agent usage"
    > "Flex allotment | Free plan | Not included" / "Purchase additional GitHub AI Credits | Free plan | Not included"
    > "Access to Copilot Fusion Standard"
  - `docs.github.com/en/copilot/get-started/plans`:
    > "Copilot Free | Free | An allowance of GitHub AI Credits | Limited | Auto model selection only"
    > "Limited to 2000 completions per month on Copilot Free."
- **Quoted included-model & privacy text:**
  - `github.com/features/copilot/plans`:
    > "Access to Haiku 4.5, GPT-5 mini, and more"
  - `docs.github.com/en/copilot/get-started/plans`:
    > "On Copilot Free and Copilot Student plans, access to models is available through auto model selection only."
  - Individual privacy terms same as `github-copilot-pro` ("Individual (Free/Pro/Pro+) Subscribers" may have interaction data used for training; opt-out available).

### GitHub Copilot Max (`github-copilot-max`)

- **URLs read:**
  - `https://github.com/features/copilot/plans`
  - `https://docs.github.com/en/copilot/get-started/plans`
  - `https://docs.github.com/en/copilot/reference/ai-models/supported-models`
  - `https://docs.github.com/en/copilot/concepts/billing-and-usage/individuals/billing`
- **Date read:** 2026-12-07
- **Quoted price text:**
  - `github.com/features/copilot/plans`:
    > "Max" / "For sustained, high-volume agent workflows with GitHub Copilot." / "$100 USD per user / month"
- **Quoted limit & credit text:**
  - `github.com/features/copilot/plans`:
    > "Everything in Pro+ and: Priority access to new models and features; 2.9x+ included usage than Pro+; $200 monthly total credits for Max"
    > "Total GitHub AI Credits | Max plan | $200 per month" ("Base credits | $100 per month", "Flex allotment | $100 per month")
    > "Inline suggestions | Max plan | Unlimited"
  - `docs.github.com/en/copilot/get-started/plans`:
    > "Copilot Max | $100 USD | Base credits: 10,000 | Flex allotment: 10,000 | Total monthly AI credits: 20,000"
- **Quoted included-model & privacy text:**
  - `docs.github.com/en/copilot/get-started/plans` & `supported-models` (Max column = Included):
    > `Claude Haiku 4.5`, `Claude Haiku 5.5`, `Claude Opus 5.5`, `Claude Fable 5`, `Claude Fable 5.1`, `Claude Fable 5.2`, `Claude Sonnet 5`, `Claude Sonnet 5.5`, `Gemini 3.8 Flash`, `Gemini 4 Argon`, `Gemini 4 Carbon`, `Gemini 4 Hydrogen`, `Gemini 4 Neon`, `GPT-5.3-Codex`, `GPT-5.4 nano` (listed on supported-models), `GPT-5.6 Luna`, `GPT-5.6 Sol`, `GPT-6 Astra`, `GPT-6 Luna`, `GPT-6 Sol`, `GPT-6.1 Sol`, `GPT-6.1 Terra`, `GPT-6.2 Astra`, `GPT-6.2 Sol`, `Grok 4.5`, `Grok 4.6`, `Grok 4.7`, `Kimi K3`, `MAI-Code-1.1-Flash`, `MAI Code 2`, `MAI Code 2 Flash`. (Claude Opus 4.8 and Claude Sonnet 4.6 listed as Not included on Max.)
  - Individual privacy terms same as `github-copilot-pro` (individual subscriber training with opt-out at github.com/settings/copilot/features).

### GitHub Copilot Business (`github-copilot-business`)

- **URLs read:**
  - `https://github.com/features/copilot/plans`
  - `https://docs.github.com/en/copilot/get-started/plans`
  - `https://docs.github.com/en/copilot/reference/ai-models/supported-models`
  - `https://docs.github.com/en/copilot/concepts/billing-and-usage/organizations-and-enterprises/billing`
- **Date read:** 2026-12-07
- **Quoted price text:**
  - `github.com/features/copilot/plans` (Business tab JSON):
    > `"heading":"Business"` / `"$19 per user / month"`
  - `docs.github.com/en/copilot/get-started/plans`:
    > "Copilot Business | $19 USD per granted seat per month | Total per user per month: 1,900 | Access to premium models"
- **Quoted limit & credit text:**
  - `docs.github.com/en/copilot/concepts/billing-and-usage/organizations-and-enterprises/billing`:
    > "Inline code completions and next edit suggestions are not billed in AI credits and remain unlimited. They remain available when a user has a $0 USD budget or reaches an enforced spending limit."
    > "Copilot Business | 1,900" (Total AI credits per user per month; 1 AI credit = $0.01 USD, equivalent to $19/user/month)
    > "A user's included AI credits are pooled at the billing entity level... Unused credits are forfeited, and the pool resets to the full monthly amount at 00:00:00 UTC on the first day of each calendar month."
    > "On Copilot Business and Copilot Enterprise, additional usage is enabled by default. If you want to prevent any spending beyond your included AI credits, an administrator must explicitly disable the AI credits paid usage policy"
- **Quoted included-model & privacy text:**
  - `docs.github.com/en/copilot/get-started/plans` & `supported-models` (Business column = Included):
    > `Claude Haiku 4.5`, `Claude Haiku 5.5`, `Claude Opus 5.5`, `Claude Fable 5`, `Claude Fable 5.1`, `Claude Fable 5.2`, `Claude Sonnet 5`, `Claude Sonnet 5.5`, `Gemini 3.8 Flash`, `Gemini 4 Argon`, `Gemini 4 Carbon`, `Gemini 4 Hydrogen`, `Gemini 4 Neon`, `GPT-5.3-Codex`, `GPT-5.6 Luna`, `GPT-5.6 Sol`, `GPT-6 Astra`, `GPT-6 Luna`, `GPT-6 Sol`, `GPT-6.1 Sol`, `GPT-6.1 Terra`, `GPT-6.2 Astra`, `GPT-6.2 Sol`, `Grok 4.5`, `Grok 4.6`, `Grok 4.7`, `Kimi K3`, `MAI-Code-1.1-Flash`, `MAI Code 2`, `MAI Code 2 Flash`.
  - `github.com/features/copilot/plans` Privacy FAQ:
    > "In addition, for Individual subscribers only: GitHub may use Copilot interaction data... to train and improve AI models." (Business and Enterprise are governed by GitHub's DPA and not trained on by default.)
  - `docs.github.com/en/copilot/get-started/plans` Footnote 2:
    > "Other Claude models, except for Claude Fable 5, Claude Fable 5.1, and Claude Fable 5.2, continue to operate under ZDR." (Time-bound Fable ZDR exemption available on request through end of 2026.)

---

## Cursor / Grok Build (`providerKey: 'cursor'`)

Note: Direct HTTP fetch to `https://cursor.com/pricing` returned **HTTP 403** (Cloudflare block referencing `grok.com`). However, `https://cursor.com/docs/account/pricing` redirected (HTTP 200) to `https://docs.grok.com/build/agents-window/models-and-pricing` and `https://cursor.com/docs/account/teams/pricing` redirected (HTTP 200) to `https://docs.grok.com/build/agents-window/account/teams/pricing`. Cursor is now sold as **Grok Build** under **The X Subscription** (SpaceXSI); previous Cursor plans (`Hobby`, `Start`, `Pro` $20/mo, `Pro+` $60/mo, `Ultra` $200/mo, `Teams Standard` $40/user/mo, `Teams Premium` $120/user/mo) are documented as legacy plans for existing subscribers only (`https://docs.grok.com/build/agents-window/account/pricing/legacy-cursor-plans`). Every figure below was read directly from the `docs.grok.com` pages.

### Grok Build Premium (`cursor-premium`, replaces legacy `cursor-pro`)

- **URLs read:**
  - `https://docs.grok.com/build/agents-window/models-and-pricing` (redirected from `https://cursor.com/docs/account/pricing`)
  - `https://docs.grok.com/x-subscription/pricing`
  - `https://docs.grok.com/x-subscription/usage-limits`
  - `https://docs.grok.com/build/agents-window/account/pricing/legacy-cursor-plans`
  - `https://docs.grok.com/build/agents-window/enterprise/privacy-and-data-governance`
- **Date read:** 2026-12-07
- **Quoted price text:**
  - `docs.grok.com/x-subscription/pricing`:
    > "Premium | $30/mo | $300/yr ($25/mo) | 4x"
    > "List prices do not include sales tax. Where required, tax may be added at checkout."
  - `docs.grok.com/build/agents-window/account/pricing/legacy-cursor-plans`:
    > "Pro | $20/mo | Premium ($30/mo)" ("New customers start on The X Subscription... Comparable means the closest tier, not an identical one.")
- **Quoted limit & credit text:**
  - `docs.grok.com/build/agents-window/models-and-pricing`:
    > "Premium | 4x Plus | API list price, from prepaid credit"
    > "Premium. Everything in Plus, with 4x the usage. Adds Cloud Agents and Automations, code hosting on Origin, code review with Bugbot, third-party models at API list price, and Grok Bot."
    > "Each paid plan includes one pool of usage for included models. The pool is shared across everything on your subscription: Agent in the editor, the Grok Build TUI, Cloud Agents, Grok Bot, and the Grok apps. It refreshes weekly, so one heavy day doesn't use up your month."
    > "Third-party models like Claude and Gemini aren't part of the included pool. On Premium and above, they're available in Grok Build at the model's API list price from the first request, paid from your prepaid credit."
- **Quoted included-model & privacy text:**
  - `docs.grok.com/build/agents-window/models-and-pricing`:
    > Included first-party pool: "The pool covers Grok 4.7, Grok 4.6, Grok 4.5, and Composer 2.5."
    > Third-party models (prepaid credit at API list price): `Claude Fable 5.2`, `Claude Haiku 5.5`, `Claude Opus 5.5`, `Claude Sonnet 5.5`, `Gemini 3.1 Pro`, `Gemini 3.8 Flash`, `Gemini 4 Argon`, `Gemini 4 Carbon`, `Gemini 4 Hydrogen`, `Gemini 4 Neon`, `GPT-6 Astra`, `GPT-6 Luna`, `GPT-6 Sol`, `GPT-6.1 Sol`, `GPT-6.1 Terra`, `GPT-6.2 Astra`, `GPT-6.2 Sol`, `Muse Wonder`.
  - `docs.grok.com/build/agents-window/enterprise/privacy-and-data-governance`:
    > "With Privacy Mode enabled your code is never used for training by Grok Build or other AI model providers."
    > "Most models run under Grok Build's ZDR agreements, so providers don't store inputs or outputs or train on your data." (Claude Fable 5/5.1/5.2 require data retention approval.)

### Grok Build Ultra (`cursor-ultra`)

- **URLs read:**
  - `https://docs.grok.com/build/agents-window/models-and-pricing`
  - `https://docs.grok.com/x-subscription/pricing`
  - `https://docs.grok.com/x-subscription/usage-limits`
  - `https://docs.grok.com/build/agents-window/account/pricing/legacy-cursor-plans`
  - `https://docs.grok.com/build/agents-window/enterprise/privacy-and-data-governance`
- **Date read:** 2026-12-07
- **Quoted price text:**
  - `docs.grok.com/x-subscription/pricing`:
    > "Ultra | $200/mo | $2000/yr ($167/mo) | 50x"
- **Quoted limit & credit text:**
  - `docs.grok.com/build/agents-window/models-and-pricing`:
    > "Ultra | 50x Plus | API list price, from prepaid credit"
    > "Ultra. Everything in Super, with 50x Plus usage and earliest access to new products and models."
    > "The pool is shared across everything on your subscription... It refreshes weekly."
- **Quoted included-model & privacy text:**
  - Same included first-party models (`Grok 4.7`, `Grok 4.6`, `Grok 4.5`, `Composer 2.5`), third-party models via prepaid credit, and Privacy Mode / ZDR terms as `cursor-premium`.

### Grok Build Free (`cursor-free`)

- **URLs read:**
  - `https://docs.grok.com/build/agents-window/models-and-pricing`
  - `https://docs.grok.com/x-subscription/pricing`
- **Date read:** 2026-12-07
- **Quoted price text:**
  - `docs.grok.com/x-subscription/pricing`:
    > "Free | $0 | $0 | Limited"
- **Quoted limit & model text:**
  - `docs.grok.com/build/agents-window/models-and-pricing`:
    > "Free | Limited | Not available"
    > "Free. Agent and Chat with limited usage."
    > "Plus and Free don't include third-party models."

### Grok Build Plus (`cursor-plus`)

- **URLs read:**
  - `https://docs.grok.com/build/agents-window/models-and-pricing`
  - `https://docs.grok.com/x-subscription/pricing`
  - `https://docs.grok.com/x-subscription/usage-limits`
- **Date read:** 2026-12-07
- **Quoted price text:**
  - `docs.grok.com/x-subscription/pricing`:
    > "Plus | $8/mo | $80/yr ($7/mo) | Base"
- **Quoted limit & model text:**
  - `docs.grok.com/build/agents-window/models-and-pricing`:
    > "Plus | Base | Not available"
    > "Plus. Agent with Grok Build's own models (Grok 4.7, Grok 4.6, Grok 4.5, and Composer 2.5) at fixed settings: Fast is off, effort is medium, and Grok 4.7 uses the 256k context window. Also Grok Chat, Voice, Imagine, Build, and Grok API access. No Auto, Cloud Agents, Automations, Bugbot, Origin, third-party models, or your own API keys."

### Grok Build Super (`cursor-super`)

- **URLs read:**
  - `https://docs.grok.com/build/agents-window/models-and-pricing`
  - `https://docs.grok.com/x-subscription/pricing`
  - `https://docs.grok.com/x-subscription/usage-limits`
  - `https://docs.grok.com/build/agents-window/account/pricing/legacy-cursor-plans`
- **Date read:** 2026-12-07
- **Quoted price text:**
  - `docs.grok.com/x-subscription/pricing`:
    > "Super | $100/mo | $1000/yr ($84/mo) | 15x"
  - `docs.grok.com/build/agents-window/account/pricing/legacy-cursor-plans`:
    > "Pro+ | $60/mo | Super ($100/mo)"
- **Quoted limit & model text:**
  - `docs.grok.com/build/agents-window/models-and-pricing`:
    > "Super | 15x Plus | API list price, from prepaid credit"
    > "Super. Everything in Premium, with 15x Plus usage and priority model access at peak times."
  - Same included first-party models, third-party models via prepaid credit, and Privacy Mode / ZDR terms as `cursor-premium`.

### Grok Build Teams Premium, Super, and Ultra (`cursor-teams-premium`, `cursor-teams-super`, `cursor-teams-ultra`)

- **URLs read:**
  - `https://docs.grok.com/build/agents-window/account/teams/pricing` (redirected from `https://cursor.com/docs/account/teams/pricing`)
  - `https://docs.grok.com/build/agents-window/models-and-pricing`
  - `https://docs.grok.com/x-subscription/pricing`
  - `https://docs.grok.com/build/agents-window/enterprise/privacy-and-data-governance`
- **Date read:** 2026-12-07
- **Quoted price text:**
  - `docs.grok.com/build/agents-window/account/teams/pricing`:
    > "Teams has three paid seat tiers and one free seat:"
    > "Premium: $30/user/mo with the Premium weekly usage pool"
    > "Super: $100/user/mo with the Super weekly usage pool, 3.75x Premium"
    > "Ultra: $200/user/mo with the Ultra weekly usage pool, 12.5x Premium"
    > "Teams created before The X Subscription use Standard ($40/user/mo) and Premium ($120/user/mo) seats... Teams Standard ($40/user/mo) -> Teams, Premium seat ($30/user/mo); Teams Premium ($120/user/mo) -> Teams, Super seat ($100/user/mo)."
- **Quoted limit & credit text:**
  - `docs.grok.com/build/agents-window/account/teams/pricing`:
    > "Each paid seat has its own weekly pool for first-party models (Grok 4.7, Grok 4.6, Grok 4.5, and Composer 2.5), shared across Grok Build and Grok for that person. Seats don't share weekly pools with each other, and usage doesn't transfer between team members. The pool refreshes weekly."
    > "Third-party models aren't included. They're billed at public list API prices plus the Grok Build Token Rate, paid from the team's prepaid balance from the first request."
    > "The Grok Build Token Rate is $0.25 per million tokens and is charged on eligible third-party model requests... Third-party models are also exempt when their cache-read price is strictly below $0.10 per million tokens across every pricing tier, including for BYOK."
- **Quoted privacy text:**
  - `docs.grok.com/build/agents-window/account/teams/pricing` & `privacy-and-data-governance`:
    > "Team-wide privacy mode enforcement and custom Chat data retention"
    > "Turn on Privacy Mode at the team level so every team member gets ZDR guarantees."
    > "Privacy Mode is on by default for Enterprise teams." (For self-serve Teams, Privacy Mode can be enabled and enforced org-wide by admins.)

---

## OpenRouter

### OpenRouter Credits / Standard (`openrouter-credits`)

- **URLs read:**
  - `https://openrouter.ai/pricing`
- **Date read:** 2026-12-07
- **Quoted price text:**
  - `openrouter.ai/pricing`:
    > "Standard Pay-as-you-go"
    > "Platform fees | Standard | 5.5%"
    > "Standard and Business: you buy credits, manually or with auto top-up, and each request deducts its cost from your balance. The only billing difference between the two is the fee on credit purchases, 5.5% on Standard and 8% on Business."
    > "Standard and Business have no minimums and no lock-in. You pay only for what you use."
- **Quoted limit & privacy text:**
  - `openrouter.ai/pricing`:
    > "Models | Standard | 700+ models" / "Providers | Standard | 100+ providers" / "Workspace limit | Standard | 5"
    > "BYOK Limits | Standard | $25,000 of list price inference / month with no fees, 5% fee after"
    > "Rate limits | Standard | Passthrough from the provider(s)"
    > "OpenRouter sets no plan-based rate limit on paid models... Free models are capped at 20 requests per minute and 50 per day, rising to 1,000 per day once your account has bought at least $10 of credits."
    > "Do you train on customer data? No. We do not train on your data. Provider-side retention can be disabled for the account or per request, and Zero Data Retention routing is available on every plan."

### OpenRouter Free (`openrouter-free`)

- **URLs read:**
  - `https://openrouter.ai/pricing`
- **Date read:** 2026-12-07
- **Quoted price text:**
  - `openrouter.ai/pricing`:
    > "Free" / "Get started for free" / "Platform fees | Free | N/A" / "Payment options | Free | No"
- **Quoted limit & privacy text:**
  - `openrouter.ai/pricing`:
    > "Models | Free | 25+ free models" / "Providers | Free | 4 free providers" / "Workspace limit | Free | 5" / "BYOK Limits | Free | No"
    > "Rate limits | Free | 50 requests/day"
    > "Free models are capped at 20 requests per minute and 50 per day, rising to 1,000 per day once your account has bought at least $10 of credits."
    > "Do you train on customer data? No. We do not train on your data. Provider-side retention can be disabled for the account or per request, and Zero Data Retention routing is available on every plan."

### OpenRouter Business (`openrouter-business`)

- **URLs read:**
  - `https://openrouter.ai/pricing`
- **Date read:** 2026-12-07
- **Quoted price text:**
  - `openrouter.ai/pricing`:
    > "Business Pay-as-you-go" / "Upgrade to Business"
    > "Platform fees | Business | 8%"
    > "Do I need to talk to sales to upgrade to Business? No. Upgrade from the settings of the account or organization you want on Business. There is no contract, no minimum spend, and no sales conversation. You can downgrade 30 days after the upgrade, from the same place."
- **Quoted limit & privacy text:**
  - `openrouter.ai/pricing`:
    > "Models | Business | 700+ models" / "Providers | Business | 100+ providers" / "Workspace limit | Business | 1,000"
    > "EU in-region routing | Business | Yes" / "US in-region routing | Business | Yes" / "Workload Identity Federation | Business | Yes" / "Advanced notifications | Business | Yes" / "DPA | Business | Via Terms of Service, signed copy on request"
    > "BYOK Limits | Business | $25,000 of list price inference / month with no fees, 5% fee after"
    > "Rate limits | Business | Passthrough from the provider(s)"
    > "No. We do not train on your data. Provider-side retention can be disabled for the account or per request, and Zero Data Retention routing is available on every plan."

---

## OpenCode

### OpenCode Go (`opencode-go`)

- **URLs read:**
  - `https://opencode.ai/console/go` (redirected from `https://opencode.ai/go`)
  - `https://opencode.ai/docs/console/go/` (redirected from `https://opencode.ai/docs/go/`)
- **Date read:** 2026-12-07
- **Quoted price text:**
  - `opencode.ai/console/go`:
    > "Go" / "$10 per month"
  - `opencode.ai/docs/console/go/`:
    > "Go | $10/month | Lower-cost access to the models below"
    > "Go and Go Plus cover the member who subscribes and the workspace’s API keys."
- **Quoted limit & privacy text:**
  - `opencode.ai/docs/console/go/`:
    > "The paid models you use on Go share one allowance."
    > "The 5-hour limit is 20% of your monthly allowance. The window starts when you first use your allowance and lasts five hours."
    > "The weekly limit is 50% of your monthly allowance. It resets on Monday at 00:00 UTC."
    > "Your monthly allowance resets when a new paid period starts."
    > "Decision and embedding models come at list price, with no Go discount: their monthly limit matches what you pay, $10 on Go and $40 on Go Plus."
    > "By default, paid endpoints that train on request data are blocked, and allowed regions are Europe & United States." (Privacy table lists 0-day retention for most open models, 30 days for Grok 4.7 / GPT 6 Luna / GPT 5.6 Luna / Claude Haiku 5.5 / Beam Contributor, 55 days for Gemini 4 Argon, Not ZDR for opt-in contributor/free models.)
  - `opencode.ai/console/go`:
    > "Go · Go Plus · 30 models · All Go models draw on the same limits"
    > Published Go monthly limits range from `$15` (Kimi K3, Gemini 4 Argon, Qwen3.8 Max, Grok 4.7, GLM-5.4, Step 5, Qwen4 Max, MiniMax M4, DeepSeek V4 Pro, GPT-5.6 Luna, MiMo-V2.6-Pro, Claude Haiku 5.5, GPT-6 Luna) to `$200` (GLM-5.3), plus `$10` on decision (`Jev 1.14`, `Gemini Decision 1`, `GPT 6 Luna Decision`) and embedding (`text-embedding-3-small`, `Qwen3 Embedding 8B`, `Gemini Embedding 2`) models, and `∞` on limited-time free/contributor models (`Beam Contributor`, `Iceman Contributor Free`, `SubQ Savant 1.4 Free`).

### OpenCode Go Plus (`opencode-go-plus`)

- **URLs read:**
  - `https://opencode.ai/console/go`
  - `https://opencode.ai/docs/console/go/`
- **Date read:** 2026-12-07
- **Quoted price text:**
  - `opencode.ai/console/go`:
    > "Go Plus" / "$40 per month"
  - `opencode.ai/docs/console/go/`:
    > "Go Plus | $40/month | Higher usage limits across the models below"
- **Quoted limit & privacy text:**
  - Same 5-hour (20%), weekly (50%, Monday 00:00 UTC), and monthly allowance rules and privacy defaults as `opencode-go`. Published Go Plus monthly limits range from `$60` to `$400` (`$40` on decision and embedding models).

### OpenCode Go Teams (`opencode-go-teams`)

- **URLs read:**
  - `https://opencode.ai/console/go`
  - `https://opencode.ai/docs/console/go/`
- **Date read:** 2026-12-07
- **Quoted price text:**
  - `opencode.ai/docs/console/go/`:
    > "Go Teams | $20/member/month, 2-member minimum | Every member gets their own limits, $5/month higher than Go on every model"
    > "Go Teams covers every member of the workspace at $20 per member per month, with a 2-member minimum ($40/month)... Service accounts are not covered by Go Teams."
- **Quoted limit & privacy text:**
  - `opencode.ai/docs/console/go/`:
    > "On Go Teams, each member has their own allowance across models."
    > "On Go Teams it’s $15, $5 higher than Go as on every model." (decision and embedding models)
    > "Go Teams starts with Extra Usage on, and you can turn it off or on again on the Go page."
  - Same 5-hour (20%), weekly (50%, Monday 00:00 UTC), and privacy defaults as `opencode-go`.

### OpenCode Console Credits (`opencode-console-credits`)

- **URLs read:**
  - `https://opencode.ai/docs/console/billing/`
  - `https://opencode.ai/console/teams`
  - `https://opencode.ai/docs/console/`
- **Date read:** 2026-12-07
- **Quoted price text:**
  - `opencode.ai/docs/console/billing/`:
    > "Console is free for any team size, with no seat fees. You pay only for usage, from prepaid credits that cover the whole workspace."
    > "Pick $10, $50, or $100, or choose Other and enter an amount."
    > "A processing fee of 4.6% + $0.31 is added on top, so a $50 purchase costs $52.61 and the full $50 is added to the balance."
  - `opencode.ai/console/teams`:
    > "All the features in Console are provided at no charge. You only pay if you choose to use inference hosted by OpenCode, or buy a Go subscription for yourself or your team."
- **Quoted limit & privacy text:**
  - `opencode.ai/docs/console/billing/`:
    > "Paid requests fail with HTTP 402 once the balance reaches zero. The balance never goes negative."
    > "Auto-recharge buys credits when the balance runs low."
    > "Usage through your own providers is billed by the provider, not by Console."
  - `opencode.ai/docs/console/`:
    > "Inference for both proprietary and open source models" (full hosted model catalogue billed per token; data-training and retention terms vary per model and workspace privacy settings).
