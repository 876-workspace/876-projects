# Projects issues to file (876 Projects MCP was unauthorized on 2026-09-29; file these once it reconnects)

Project: the mobile app's project (key to confirm via workspace_get). Labels: projects-mobile.

## 1. Projects mobile: iOS-native redesign and React Native structure  (priority: medium, status: in review)
Redesigned apps/projects-mobile to Apple HIG conventions (iOS 26): native tab bar (expo-router NativeTabs, SF Symbols,
unread badge), native large titles + header search bars, inset grouped lists, system semantic colours (light/dark),
form sheets for create/edit, alert confirmations for destructive actions, haptics, pull-to-refresh, empty/error states.
Structure: routes thin under app/; src/theme, src/components/ui primitives, src/features/{issues,projects,format},
src/navigation, src/api (workspace-context removes per-screen null-session boilerplate). Deleted src/components/states.tsx.
Verification: tsc clean, 75 vitest tests pass, iOS bundle compiles (1504 modules). On-device check in Expo Go pending.

## 2. Projects mobile: sign-in crashed in Expo Go ("Property 'crypto' doesn't exist")  (priority: high, status: done)
randomState() used the global crypto.getRandomValues, absent in Hermes. Replaced with AuthRequest.state
(expo-crypto backed), deleted the helper. Regression risk: none for iOS/Android; unit tests updated.

## 3. Enterprise native-authorize redirected to https://localhost:3001/login behind a tunnel  (priority: high, status: done)
apps/enterprise/src/app/api/oauth/native-authorize/route.ts built the login URL from request.url. Now uses the existing
requestUrl() public-origin helper. Uncommitted at time of writing.

## 4. Projects mobile: search/filter changes never refetched (query keys ignored filters)  (priority: medium, status: done)
useProjects key omitted its query; list and detail keys could collide. Keys now include filters; detail keys namespaced
('projects','detail',id) / ('issues','detail',ref). Done by Codex gpt-6-sol (medium); 16 key tests + 51 format tests.

## 5. Enterprise API_876_KEY rejected by Core (api-key/invalid) — blocks all Enterprise sign-in incl. Google  (priority: urgent, status: open)
POST enterprise-dev.87six.dev/api/auth/social-login -> api-key/invalid. Key has the 876_app_secret_ prefix; Core reports
unknown hash (not revoked/expired). Suspect key rotation (apps/api/.env.bak-rotate, Sep 20) not propagated to
apps/enterprise/.env. Fix: issue a new key in Console -> Apps -> 876 Enterprise -> API Keys, set API_876_KEY, restart.
Also: the 876-projects MCP entry in .mcp.json returns projects/unauthorized (same rotation theme; PROJECTS_INTERNAL_KEY).

## 6. Dev host memory: OOM kills Metro / pnpm during parallel work  (priority: low, status: open)
7.7 GB host runs Core, Enterprise dev, a second Next server, Metro, cloudflared and delegates; the OOM killer killed Metro
and `pnpm add`. Avoid running typecheck while Metro + Next dev + Codex are all up.
