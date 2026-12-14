<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Waist Championship 3D (`ศึกชิงบัลลังก์เอวเอส 3D`) — Agent Guide

## 1. Tech Stack & Architecture
- **Framework**: Next.js 16 (App Router) + React 19 + TypeScript (`strict: true`). Remember that `context.params` in dynamic Route Handlers (`app/api/.../[param]/route.ts`) is a `Promise` in Next.js 16.
- **3D Engine**: Three.js (`three`) inside `src/engine/` (**100% Pure TypeScript — zero React imports/hooks allowed inside `src/engine/**`**) with adaptive device quality tiers (`high` / `medium` / `lite` and `devicePixelRatio <= 2` in `src/engine/scene/scene_manager.ts`). Always clean up GPU geometries/materials/textures with `disposeObject3D(...)` and remove projected HTML tags on scene teardown.
- **Database**: Turso / libSQL (`@libsql/client`) via `lib/turso_client.ts` (`file:local.db` fallback in local dev). Schema migrations run idempotently inside `ensureSchema()`.
- **Realtime**: Decoupled online networking in `src/network/` (`supabase_client.ts`, `room_presence.ts`, `realtime_sync.ts`, `state_interpolator.ts`) — dual-layer `BroadcastChannel` + Supabase Realtime (`waist-arena-live` and per-room channels) with 60 FPS Client-side Lerp & Prediction.

## 2. Directory Map (`snake_case` inside `src/`)
- `src/engine/` — **Pure TypeScript 60 FPS Game Engine** (`core/game_loop.ts`, `core/input_manager.ts`, `core/asset_loader.ts`, `core/audio_manager.ts`, `scene/scene_manager.ts`, `scene/camera_controller.ts`, `scene/volleyball_2d_renderer.ts`, `entities/*`, and `physics/*`). Never import React here.
- `src/network/` — **Online Networking & State Interpolation** (`supabase_client.ts`, `room_presence.ts`, `realtime_sync.ts`, `state_interpolator.ts`).
- `src/store/game_ui_store.ts` — **Reactive Engine-to-UI Bridge** (`useSyncExternalStore` storing only discrete UI state such as camera mode, scores, timers, proximity flags, and lobbies — never per-frame `x, y, z` coordinates).
- `src/components/` — **React UI & HUD (`snake_case`)** (`canvas/game_canvas.tsx`, `hud/virtual_gamepad.tsx`, `hud/camera_toggle_hud.tsx`, `hud/scoreboard_hud.tsx`, `hud/island_proximity_hud.tsx`, `hud/tycoon_overlay_hud.tsx`, `hud/festival_hud.tsx`, and `lobby/*`).
- `src/types/` — Shared TypeScript interfaces (`game_types.ts`, `network_types.ts`).
- `app/` — Next.js App Router pages (`app/page.tsx`, `/steps`, `/tycoon`, `/volleyball`, `/penalty`) and REST Route Handlers (`app/api/*`).
- `components/` — Non-competitive island feature modals (`PetCafeModal.tsx`, `FortuneTellerModal.tsx`, `GuardDanceLoader.tsx`).
- `lib/` — Server DB modules (`lib/turso_client.ts`, `lib/health_sync.ts`, `lib/tycoon_db.ts`) and static RPG/fishing/prank/weather catalogs.
- `games/` — **Pluggable Competitive & Party Mini-Game Registry & Modals** (`volleyball`, `soccer`, `sumo`, `taekwondo`, `casino`, and `shabu` delegating physics/rules to `src/engine/physics/*` and networking to `src/network/*`).
- `festivals/` — **Pluggable Seasonal Festival System** (Loy Krathong and future seasonal events).
- `tests/` — Automated Node test suites (`node --test tests/*.test.mjs`, including `tests/architecture_boundaries.test.mjs`).

## 3. Competitive & Party Mini-Game System (`games/`)
**Do NOT hardcode mini-game session states, live lobby banners, 3D Sports Plaza zone meshes, proximity checks, or modal mounts directly inside `app/page.tsx`.**

Instead, `app/page.tsx` integrates with `@/games` through generic hooks and controllers:
- `useIslandGames(...)` — Manages the active game session, live lobby map across all 6 games, 15s auto-expiry on abrupt host disconnect, zone proximity flags, realtime broadcast routing (`ALL_GAME_REALTIME_EVENTS`), and pair-activity menu delegation.
- `createIslandGameZonesController(...)` — Mounts, animates, projects tags, checks proximity, and disposes 3D Sports Plaza zones (`volleyball`, `soccer`, `sumo`, `taekwondo`) plus live 3D playing character showcases (`createIslandActorShowcaseController`).
- `<GameFloatingBanners />`, `<GameProximityActions />`, `<GameModalHost />`, `<LockedArenaShowcaseModal />` — Declarative HUD & single-session arena lock UI (rendering live 3D character avatars with zero extra WebSocket connections when a match is in progress to conserve Supabase Realtime quota).
- `games/schema.ts` & `games/<slug>/server.ts` — Acyclic DB table migrations (`ensureGameSchemas` called by `lib/turso_client.ts`) and server handlers backing `/api/volleyball/leaderboard`, `/api/penalty/leaderboard`, `/api/sumo`, `/api/taekwondo`, and `/api/pokdeng`.

Before modifying an existing mini-game or creating a new competitive game, read [`games/AGENTS.md`](./games/AGENTS.md).

## 4. Seasonal Festival System (`festivals/`)
**Do NOT hardcode seasonal festival state, 3D sky/props, polling, BGM tracks, or festival buttons directly inside `app/page.tsx`.**

Instead, `app/page.tsx` integrates with `@/festivals` through generic hooks and controllers:
- `useActiveFestival(...)` — Resolves whichever festival in `festivals/registry.ts` is currently in `'live'` or `'encore'` phase, manages the automatic morning cutoff (`'live'` -> `'encore'` 1-day revisit button `"ควันหลง..."` -> `'ended'`), syncs festival BGM (`lib/bgm.ts`), and polls/submits festival items.
- `createIslandNightSkyController(...)` & `resolveIslandWeatherTargets(...)` — Applies optional festival sky/lighting overrides (e.g., Loy Krathong full-moon night sky + sky lanterns) while rendering the lightweight standard starry night sky (`festivals/defaultSky3d.ts`) in normal island mode.
- `FestivalModule.createSceneController(...)` — Mounts, animates, raycasts, and disposes 3D festival objects in the island scene without flickering.
- `<FestivalHeaderBadge />`, `<FestivalMobileMenuItem />`, `<FestivalShoreActions />`, `<FestivalModalHost />` — Declarative UI surfaces driven by `FestivalDefinition`.
- `festivals/schema.ts`, `festivals/server.ts` & `app/api/festivals/[festivalId]/route.ts` — Separates acyclic DB table migrations (`ensureFestivalSchemas` called by `lib/turso_client.ts`) from API dispatching (`dispatchFestivalGet` / `dispatchFestivalPost` with automatic `assertActiveUserSession` enforcement).

Before modifying an existing festival or creating a new seasonal event, read [`festivals/AGENTS.md`](./festivals/AGENTS.md).

## 5. Verification & Git Rules
- Run TypeScript check: `npx tsc --noEmit`
- Run unit/integration tests: `node --test tests/*.test.mjs`
- Run production build check when touching App Router / UI / Three.js bundles: `npm run build`
- **Git safety**: Never `git push` or overwrite uncommitted user work unless explicitly asked by the user. Keep the managed `<!-- BEGIN:nextjs-agent-rules -->` block at the top of this file intact.

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
