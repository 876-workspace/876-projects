-- Phase 1 execution foundation: harness sessions, execution session linkage,
-- and the database-backed AI catalog (seeded from the code fallback).

-- CreateTable
CREATE TABLE "projects_harness_sessions" (
    "id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "project_id" TEXT,
    "repository_id" TEXT,
    "user_id" TEXT,
    "harness_key" TEXT,
    "harness_version" TEXT,
    "client_name" TEXT,
    "client_version" TEXT,
    "external_session_id" TEXT,
    "source_ref" TEXT,
    "parent_session_id" TEXT,
    "status" TEXT NOT NULL DEFAULT 'active',
    "started_at" BIGINT NOT NULL,
    "ended_at" BIGINT,
    "last_seen_at" BIGINT NOT NULL,
    "metadata" JSONB,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_harness_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "projects_harness_sessions_tenant_id_source_ref_key" ON "projects_harness_sessions"("tenant_id", "source_ref");

-- CreateIndex
CREATE INDEX "projects_harness_sessions_tenant_id_status_last_seen_at_idx" ON "projects_harness_sessions"("tenant_id", "status", "last_seen_at");

-- CreateIndex
CREATE INDEX "projects_harness_sessions_tenant_id_project_id_idx" ON "projects_harness_sessions"("tenant_id", "project_id");

-- AddForeignKey
ALTER TABLE "projects_harness_sessions" ADD CONSTRAINT "projects_harness_sessions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "projects_tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AlterTable: link executions to their harness session (nullable; history stays valid)
ALTER TABLE "projects_agent_executions" ADD COLUMN "harness_session_id" TEXT;

-- CreateIndex
CREATE INDEX "projects_agent_executions_tenant_id_harness_session_id_idx" ON "projects_agent_executions"("tenant_id", "harness_session_id");

-- AddForeignKey
ALTER TABLE "projects_agent_executions" ADD CONSTRAINT "projects_agent_executions_harness_session_id_fkey" FOREIGN KEY ("harness_session_id") REFERENCES "projects_harness_sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateTable
CREATE TABLE "projects_ai_providers" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "icon_key" TEXT,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_ai_providers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "projects_ai_providers_key_key" ON "projects_ai_providers"("key");

-- CreateTable
CREATE TABLE "projects_ai_models" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "provider_key" TEXT NOT NULL,
    "icon_key" TEXT,
    "aliases" TEXT[] NOT NULL DEFAULT '{}',
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_ai_models_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "projects_ai_models_key_key" ON "projects_ai_models"("key");

-- CreateIndex
CREATE INDEX "projects_ai_models_provider_key_idx" ON "projects_ai_models"("provider_key");

-- AddForeignKey
ALTER TABLE "projects_ai_models" ADD CONSTRAINT "projects_ai_models_provider_key_fkey" FOREIGN KEY ("provider_key") REFERENCES "projects_ai_providers"("key") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateTable
CREATE TABLE "projects_ai_harnesses" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "icon_key" TEXT,
    "provider_key" TEXT,
    "capabilities" TEXT[] NOT NULL DEFAULT '{}',
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_ai_harnesses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "projects_ai_harnesses_key_key" ON "projects_ai_harnesses"("key");

-- AddForeignKey
ALTER TABLE "projects_ai_harnesses" ADD CONSTRAINT "projects_ai_harnesses_provider_key_fkey" FOREIGN KEY ("provider_key") REFERENCES "projects_ai_providers"("key") ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateTable
CREATE TABLE "projects_ai_routes" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "gateway_provider_key" TEXT,
    "created_at" BIGINT NOT NULL,
    "updated_at" BIGINT NOT NULL,

    CONSTRAINT "projects_ai_routes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "projects_ai_routes_key_key" ON "projects_ai_routes"("key");

-- AddForeignKey
ALTER TABLE "projects_ai_routes" ADD CONSTRAINT "projects_ai_routes_gateway_provider_key_fkey" FOREIGN KEY ("gateway_provider_key") REFERENCES "projects_ai_providers"("key") ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateTable
CREATE TABLE "projects_ai_harness_routes" (
    "id" TEXT NOT NULL,
    "harness_key" TEXT NOT NULL,
    "route_key" TEXT NOT NULL,
    "provider_key" TEXT,
    "created_at" BIGINT NOT NULL,

    CONSTRAINT "projects_ai_harness_routes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "projects_ai_harness_routes_harness_key_route_key_key" ON "projects_ai_harness_routes"("harness_key", "route_key");

-- AddForeignKey
ALTER TABLE "projects_ai_harness_routes" ADD CONSTRAINT "projects_ai_harness_routes_harness_key_fkey" FOREIGN KEY ("harness_key") REFERENCES "projects_ai_harnesses"("key") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_ai_harness_routes" ADD CONSTRAINT "projects_ai_harness_routes_route_key_fkey" FOREIGN KEY ("route_key") REFERENCES "projects_ai_routes"("key") ON DELETE CASCADE ON UPDATE CASCADE;

-- Seed: providers (mirrors the code catalog; stable registry IDs)
INSERT INTO "projects_ai_providers" ("id", "key", "name", "icon_key", "created_at", "updated_at") VALUES
('aipvd_openai', 'openai', 'OpenAI', 'providers/openai', EXTRACT(EPOCH FROM NOW())::BIGINT, EXTRACT(EPOCH FROM NOW())::BIGINT),
('aipvd_anthropic', 'anthropic', 'Anthropic', 'providers/anthropic', EXTRACT(EPOCH FROM NOW())::BIGINT, EXTRACT(EPOCH FROM NOW())::BIGINT),
('aipvd_google', 'google', 'Google', 'providers/google', EXTRACT(EPOCH FROM NOW())::BIGINT, EXTRACT(EPOCH FROM NOW())::BIGINT),
('aipvd_meta', 'meta', 'Meta', 'providers/meta', EXTRACT(EPOCH FROM NOW())::BIGINT, EXTRACT(EPOCH FROM NOW())::BIGINT),
('aipvd_deepseek', 'deepseek', 'DeepSeek', 'providers/deepseek', EXTRACT(EPOCH FROM NOW())::BIGINT, EXTRACT(EPOCH FROM NOW())::BIGINT),
('aipvd_moonshot', 'moonshot', 'Moonshot', 'providers/moonshot', EXTRACT(EPOCH FROM NOW())::BIGINT, EXTRACT(EPOCH FROM NOW())::BIGINT),
('aipvd_openrouter', 'openrouter', 'OpenRouter', 'providers/openrouter', EXTRACT(EPOCH FROM NOW())::BIGINT, EXTRACT(EPOCH FROM NOW())::BIGINT),
('aipvd_xai', 'xai', 'Grok', 'providers/xai', EXTRACT(EPOCH FROM NOW())::BIGINT, EXTRACT(EPOCH FROM NOW())::BIGINT),
('aipvd_mistral', 'mistral', 'Mistral', 'providers/mistral', EXTRACT(EPOCH FROM NOW())::BIGINT, EXTRACT(EPOCH FROM NOW())::BIGINT),
('aipvd_alibaba', 'alibaba', 'Alibaba', 'providers/qwen', EXTRACT(EPOCH FROM NOW())::BIGINT, EXTRACT(EPOCH FROM NOW())::BIGINT),
('aipvd_microsoft', 'microsoft', 'Microsoft', 'providers/microsoft', EXTRACT(EPOCH FROM NOW())::BIGINT, EXTRACT(EPOCH FROM NOW())::BIGINT),
('aipvd_zhipu', 'zhipu', 'Zhipu', 'providers/zhipu', EXTRACT(EPOCH FROM NOW())::BIGINT, EXTRACT(EPOCH FROM NOW())::BIGINT)
ON CONFLICT DO NOTHING;

-- Seed: harnesses. Registry presence is not an integration claim: rows exist
-- so executions can attribute honestly, including harnesses with no adapter yet.
INSERT INTO "projects_ai_harnesses" ("id", "key", "name", "icon_key", "provider_key", "capabilities", "created_at", "updated_at") VALUES
('aihar_claude-code', 'claude-code', 'Claude Code', 'harnesses/claude-code', NULL, '{}', EXTRACT(EPOCH FROM NOW())::BIGINT, EXTRACT(EPOCH FROM NOW())::BIGINT),
('aihar_codex-cli', 'codex-cli', 'Codex CLI', 'harnesses/codex-cli', NULL, '{}', EXTRACT(EPOCH FROM NOW())::BIGINT, EXTRACT(EPOCH FROM NOW())::BIGINT),
('aihar_cline', 'cline', 'Cline', 'harnesses/cline', NULL, '{}', EXTRACT(EPOCH FROM NOW())::BIGINT, EXTRACT(EPOCH FROM NOW())::BIGINT),
('aihar_opencode', 'opencode', 'OpenCode', 'harnesses/opencode', NULL, '{}', EXTRACT(EPOCH FROM NOW())::BIGINT, EXTRACT(EPOCH FROM NOW())::BIGINT),
('aihar_command-code', 'command-code', 'Command Code', 'harnesses/command-code', NULL, '{}', EXTRACT(EPOCH FROM NOW())::BIGINT, EXTRACT(EPOCH FROM NOW())::BIGINT),
('aihar_chatgpt-web', 'chatgpt-web', 'ChatGPT Web', 'harnesses/chatgpt-web', NULL, '{}', EXTRACT(EPOCH FROM NOW())::BIGINT, EXTRACT(EPOCH FROM NOW())::BIGINT),
('aihar_muse-code', 'muse-code', 'Muse Code', 'harnesses/muse-code', NULL, '{}', EXTRACT(EPOCH FROM NOW())::BIGINT, EXTRACT(EPOCH FROM NOW())::BIGINT),
('aihar_vscode', 'vscode', 'Visual Studio Code', 'harnesses/vscode', 'microsoft', '{}', EXTRACT(EPOCH FROM NOW())::BIGINT, EXTRACT(EPOCH FROM NOW())::BIGINT),
('aihar_kilo-code', 'kilo-code', 'Kilo Code', 'harnesses/kilo-code', NULL, '{}', EXTRACT(EPOCH FROM NOW())::BIGINT, EXTRACT(EPOCH FROM NOW())::BIGINT),
('aihar_antigravity', 'antigravity', 'Antigravity', 'harnesses/antigravity', 'google', '{}', EXTRACT(EPOCH FROM NOW())::BIGINT, EXTRACT(EPOCH FROM NOW())::BIGINT),
('aihar_github-copilot', 'github-copilot', 'GitHub Copilot', 'harnesses/github-copilot', NULL, '{}', EXTRACT(EPOCH FROM NOW())::BIGINT, EXTRACT(EPOCH FROM NOW())::BIGINT),
('aihar_cursor', 'cursor', 'Cursor', 'harnesses/cursor', NULL, '{}', EXTRACT(EPOCH FROM NOW())::BIGINT, EXTRACT(EPOCH FROM NOW())::BIGINT),
('aihar_roo-code', 'roo-code', 'Roo Code', 'harnesses/roo-code', NULL, '{}', EXTRACT(EPOCH FROM NOW())::BIGINT, EXTRACT(EPOCH FROM NOW())::BIGINT),
('aihar_gemini-cli', 'gemini-cli', 'Gemini CLI', 'harnesses/gemini-cli', NULL, '{}', EXTRACT(EPOCH FROM NOW())::BIGINT, EXTRACT(EPOCH FROM NOW())::BIGINT),
('aihar_pi', 'pi', 'Pi', 'harnesses/pi', NULL, '{}', EXTRACT(EPOCH FROM NOW())::BIGINT, EXTRACT(EPOCH FROM NOW())::BIGINT),
('aihar_aider', 'aider', 'Aider', 'harnesses/aider', NULL, '{}', EXTRACT(EPOCH FROM NOW())::BIGINT, EXTRACT(EPOCH FROM NOW())::BIGINT),
('aihar_continue', 'continue', 'Continue', 'harnesses/continue', NULL, '{}', EXTRACT(EPOCH FROM NOW())::BIGINT, EXTRACT(EPOCH FROM NOW())::BIGINT),
('aihar_goose', 'goose', 'Goose', 'harnesses/goose', NULL, '{}', EXTRACT(EPOCH FROM NOW())::BIGINT, EXTRACT(EPOCH FROM NOW())::BIGINT),
('aihar_windsurf', 'windsurf', 'Windsurf', 'harnesses/windsurf', NULL, '{}', EXTRACT(EPOCH FROM NOW())::BIGINT, EXTRACT(EPOCH FROM NOW())::BIGINT),
('aihar_mistral-vibe', 'mistral-vibe', 'Mistral Vibe', 'harnesses/mistral-vibe', NULL, '{}', EXTRACT(EPOCH FROM NOW())::BIGINT, EXTRACT(EPOCH FROM NOW())::BIGINT),
('aihar_kimi-code', 'kimi-code', 'Kimi Code', 'harnesses/kimi-code', NULL, '{}', EXTRACT(EPOCH FROM NOW())::BIGINT, EXTRACT(EPOCH FROM NOW())::BIGINT),
('aihar_zcode', 'zcode', 'ZCode', 'harnesses/zcode', NULL, '{}', EXTRACT(EPOCH FROM NOW())::BIGINT, EXTRACT(EPOCH FROM NOW())::BIGINT),
('aihar_minimax-code', 'minimax-code', 'MiniMax Code', 'harnesses/minimax-code', NULL, '{}', EXTRACT(EPOCH FROM NOW())::BIGINT, EXTRACT(EPOCH FROM NOW())::BIGINT),
('aihar_openhands', 'openhands', 'OpenHands', 'harnesses/openhands', NULL, '{}', EXTRACT(EPOCH FROM NOW())::BIGINT, EXTRACT(EPOCH FROM NOW())::BIGINT),
('aihar_swe-agent', 'swe-agent', 'SWE-agent', 'harnesses/swe-agent', NULL, '{}', EXTRACT(EPOCH FROM NOW())::BIGINT, EXTRACT(EPOCH FROM NOW())::BIGINT),
('aihar_mini-swe-agent', 'mini-swe-agent', 'mini-swe-agent', 'harnesses/mini-swe-agent', NULL, '{}', EXTRACT(EPOCH FROM NOW())::BIGINT, EXTRACT(EPOCH FROM NOW())::BIGINT)
ON CONFLICT DO NOTHING;

-- Seed: models (mirrors the code catalog)
INSERT INTO "projects_ai_models" ("id", "key", "name", "provider_key", "icon_key", "aliases", "created_at", "updated_at") VALUES
('aimod_gpt-6-sol', 'gpt-6-sol', 'GPT-6 Sol', 'openai', 'providers/openai', '{}', EXTRACT(EPOCH FROM NOW())::BIGINT, EXTRACT(EPOCH FROM NOW())::BIGINT),
('aimod_gpt-6-luna', 'gpt-6-luna', 'GPT-6 Luna', 'openai', 'providers/openai', '{}', EXTRACT(EPOCH FROM NOW())::BIGINT, EXTRACT(EPOCH FROM NOW())::BIGINT),
('aimod_gpt-6-astra', 'gpt-6-astra', 'GPT-6 Astra', 'openai', 'providers/openai', '{}', EXTRACT(EPOCH FROM NOW())::BIGINT, EXTRACT(EPOCH FROM NOW())::BIGINT),
('aimod_claude-opus-5-5', 'claude-opus-5-5', 'Claude Opus 5.5', 'anthropic', 'providers/anthropic', '{}', EXTRACT(EPOCH FROM NOW())::BIGINT, EXTRACT(EPOCH FROM NOW())::BIGINT),
('aimod_claude-sonnet-5', 'claude-sonnet-5', 'Claude Sonnet 5', 'anthropic', 'providers/anthropic', '{}', EXTRACT(EPOCH FROM NOW())::BIGINT, EXTRACT(EPOCH FROM NOW())::BIGINT),
('aimod_claude-fable-5-1', 'claude-fable-5-1', 'Claude Fable 5.1', 'anthropic', 'providers/anthropic', '{}', EXTRACT(EPOCH FROM NOW())::BIGINT, EXTRACT(EPOCH FROM NOW())::BIGINT),
('aimod_muse-spark-1-3-contributor', 'muse-spark-1.3-contributor', 'Muse Spark 1.3 Contributor', 'meta', 'providers/meta', '{}', EXTRACT(EPOCH FROM NOW())::BIGINT, EXTRACT(EPOCH FROM NOW())::BIGINT),
('aimod_deepseek-v4-1-flash', 'deepseek-v4.1-flash', 'DeepSeek V4.1 Flash', 'deepseek', 'providers/deepseek', '{}', EXTRACT(EPOCH FROM NOW())::BIGINT, EXTRACT(EPOCH FROM NOW())::BIGINT),
('aimod_gemini-3-1-pro', 'gemini-3.1-pro', 'Gemini 3.1 Pro', 'google', 'models/gemini', '{}', EXTRACT(EPOCH FROM NOW())::BIGINT, EXTRACT(EPOCH FROM NOW())::BIGINT),
('aimod_gemini-3-8-flash', 'gemini-3.8-flash', 'Gemini 3.8 Flash', 'google', 'models/gemini', '{}', EXTRACT(EPOCH FROM NOW())::BIGINT, EXTRACT(EPOCH FROM NOW())::BIGINT),
('aimod_nex-agi-nex-n2-5-pro', 'nex-agi/nex-n2.5-pro', 'Nex N2.5 Pro', 'openrouter', 'providers/openrouter', '{}', EXTRACT(EPOCH FROM NOW())::BIGINT, EXTRACT(EPOCH FROM NOW())::BIGINT),
('aimod_kimi-k3', 'kimi-k3', 'Kimi K3', 'moonshot', 'providers/moonshot', '{}', EXTRACT(EPOCH FROM NOW())::BIGINT, EXTRACT(EPOCH FROM NOW())::BIGINT),
('aimod_glm-5-3', 'glm-5.3', 'GLM 5.3', 'zhipu', 'providers/zhipu', '{}', EXTRACT(EPOCH FROM NOW())::BIGINT, EXTRACT(EPOCH FROM NOW())::BIGINT),
('aimod_deepseek-v4-pro', 'deepseek-v4-pro', 'DeepSeek V4 Pro', 'deepseek', 'providers/deepseek', '{}', EXTRACT(EPOCH FROM NOW())::BIGINT, EXTRACT(EPOCH FROM NOW())::BIGINT)
ON CONFLICT DO NOTHING;

-- Seed: routes (mirrors the code catalog)
INSERT INTO "projects_ai_routes" ("id", "key", "name", "gateway_provider_key", "created_at", "updated_at") VALUES
('airte_native', 'native', 'Native', NULL, EXTRACT(EPOCH FROM NOW())::BIGINT, EXTRACT(EPOCH FROM NOW())::BIGINT),
('airte_muse', 'muse', 'Muse', 'meta', EXTRACT(EPOCH FROM NOW())::BIGINT, EXTRACT(EPOCH FROM NOW())::BIGINT),
('airte_openrouter', 'openrouter', 'OpenRouter', 'openrouter', EXTRACT(EPOCH FROM NOW())::BIGINT, EXTRACT(EPOCH FROM NOW())::BIGINT),
('airte_cline-free', 'cline-free', 'Cline Free', NULL, EXTRACT(EPOCH FROM NOW())::BIGINT, EXTRACT(EPOCH FROM NOW())::BIGINT),
('airte_opencode-free', 'opencode-free', 'OpenCode Free', NULL, EXTRACT(EPOCH FROM NOW())::BIGINT, EXTRACT(EPOCH FROM NOW())::BIGINT),
('airte_command-code', 'command-code', 'Command Code', NULL, EXTRACT(EPOCH FROM NOW())::BIGINT, EXTRACT(EPOCH FROM NOW())::BIGINT)
ON CONFLICT DO NOTHING;

-- Seed: harness routes (mirrors the code catalog)
INSERT INTO "projects_ai_harness_routes" ("id", "harness_key", "route_key", "provider_key", "created_at") VALUES
('aiharr_codex-cli-native', 'codex-cli', 'native', 'openai', EXTRACT(EPOCH FROM NOW())::BIGINT),
('aiharr_codex-cli-muse', 'codex-cli', 'muse', 'meta', EXTRACT(EPOCH FROM NOW())::BIGINT),
('aiharr_codex-cli-openrouter', 'codex-cli', 'openrouter', NULL, EXTRACT(EPOCH FROM NOW())::BIGINT),
('aiharr_cline-cline-free', 'cline', 'cline-free', NULL, EXTRACT(EPOCH FROM NOW())::BIGINT),
('aiharr_cline-openrouter', 'cline', 'openrouter', NULL, EXTRACT(EPOCH FROM NOW())::BIGINT),
('aiharr_opencode-opencode-free', 'opencode', 'opencode-free', NULL, EXTRACT(EPOCH FROM NOW())::BIGINT),
('aiharr_command-code-command-code', 'command-code', 'command-code', NULL, EXTRACT(EPOCH FROM NOW())::BIGINT),
('aiharr_claude-code-native', 'claude-code', 'native', 'anthropic', EXTRACT(EPOCH FROM NOW())::BIGINT),
('aiharr_muse-code-native', 'muse-code', 'native', 'meta', EXTRACT(EPOCH FROM NOW())::BIGINT),
('aiharr_chatgpt-web-native', 'chatgpt-web', 'native', 'openai', EXTRACT(EPOCH FROM NOW())::BIGINT),
('aiharr_vscode-native', 'vscode', 'native', 'microsoft', EXTRACT(EPOCH FROM NOW())::BIGINT),
('aiharr_kilo-code-native', 'kilo-code', 'native', NULL, EXTRACT(EPOCH FROM NOW())::BIGINT),
('aiharr_kilo-code-openrouter', 'kilo-code', 'openrouter', NULL, EXTRACT(EPOCH FROM NOW())::BIGINT),
('aiharr_antigravity-native', 'antigravity', 'native', 'google', EXTRACT(EPOCH FROM NOW())::BIGINT),
('aiharr_github-copilot-native', 'github-copilot', 'native', NULL, EXTRACT(EPOCH FROM NOW())::BIGINT)
ON CONFLICT DO NOTHING;
