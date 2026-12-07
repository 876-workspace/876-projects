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
