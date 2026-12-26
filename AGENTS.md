# Agent Notes — DinkMatch

## Environment

- **Node ≥22.22.0 required for `quasar dev`/`quasar build`** (@quasar/app-vite 2.6.x enforces it). Default shell node may be older — use `nvm use 24.21.0` (or any installed ≥22.22) before building. `vitest`/`eslint`/`vue-tsc` run fine on older node.
  - The nvm-windows git-bash shim is flaky ("Now using…" then `node: command not found`). Reliable alternative: `export PATH="$LOCALAPPDATA/nvm/v24.21.0:$PATH"` — the version dirs live under `%LOCALAPPDATA%
vm<version>
ode.exe`.
- Windows + Git Bash. nvm-windows root: `%LOCALAPPDATA%\nvm`.
- Live-backend browser smoke tests should use `http://localhost:9100` — the API CORS allowlist includes that origin, not ad-hoc ports such as 9101.

## Commands

- `npm test` — vitest (23 files / ~590 tests)
- `npm run typecheck` — `vue-tsc --noEmit` (vue-tsc 2.x; the vite-plugin-checker `vueTsc` overlay was removed — it only supports vue-tsc 1.x)
- `npm run lint` — eslint
- `npm run build` — `quasar build -m pwa`, outputs to `docs/` (GitHub Pages). **Rebuild and commit `docs/` whenever `src/` ships.**

## Toolchain (post-2025 upgrade)

- quasar 2.35.3, @quasar/app-vite 2.6.2 (rolldown-vite underneath), vue 3.5.45, typescript ~5.8.3, vue-tsc ~2.2.x.
- `tsconfig.json` has **inlined compilerOptions** — app-vite 2.6 removed `tsconfig-preset`; do not re-add `extends: "@quasar/app-vite/tsconfig-preset"`.
- `skipLibCheck: true` is set — required (workbox/vite .d.ts noise across duplicate vite majors).
- vue-tsc 3.x reports false-positive TS6133 on string template `ref="x"` bindings; 2.x does not — stay on 2.x unless 3.x issues are resolved.

## Architecture pointers

- Routing is **history mode** (clean paths, no `#/`) since 2026-12-20 — Facebook/Messenger strip hash fragments. GitHub Pages SPA fallback = `docs/404.html` copied from `index.html` by `scripts/postbuild-spa-404.mjs` (chained into `npm run build` — do not run bare `quasar build` for deploys). Legacy `#/x` and `?r=/x` links resolve via a client-side guard in `src/router/index.ts` — never use reload-based redirects for link compat (service-worker version skew makes them ping-pong).
- `src/services/matchmaking.ts` — `LocalMatchmakingSystem` (deep `reactive()` AppState). `saveState()` = ~11 O(state) enforce/purge passes → `schedulePersist()` (idle-deferred LS write) → `onStateChange` → cloud-sync debounce.
- `src/composables/useCloudSync.ts` — realtime WS (50ms max-lastModified coalescer), 20s staleness poll, CAS push (`date_updated` precondition), reset-advantage detection. **Reset contract: `.devin/handoffs/reset-detection-contract.md` — do not bypass collection-granular reset adoption.**
- `src/utils/perfTelemetry.ts` — `perfMeasure(name, fn)` marks + `observeLongTasks()`/`drainLongTasks()` for jank investigation.
- Perf work tracked in `UI_PERF_FIX_PLAN.md` / `UI_PERF_AUDIT.md`; reset saga in `RESET_DECISION.md`.

## Booking backend (Directus) operations

- **`BOOKING_ADMIN_TOKEN` in `.env` is stale (401)** — use the `DINK_TOKEN` static token instead, WITH a Bearer prefix: `export BOOKING_ADMIN_TOKEN="Bearer $DINK_TOKEN"` before running `scripts/setup-booking-*.mjs` (they send the env value raw as the Authorization header). Directus session JWTs embed the user's role — role changes need a re-login to take effect.
- **Venue staff are Player-role users with the `book_tenant` policy attached PER-USER** (union model, corrected 2026-12-26 after a production outage). Everyone keeps player powers (clubs/open play) at all times; venue powers come from the same membership-scoped policy. Do NOT assign the `book_tenant` role, and NEVER attach `book_tenant` to the Player ROLE — role-level attachment merges staff presets/validations into every customer's permission set and breaks customer booking creation (preset collision: staff walk-in presets overwrote customer `pending_payment` presets → 400s). Venue powers attach per-user via `/access` rows (staff migrations, `provision-venue.mjs`, and the self-serve flow's `attach_policy` request op). The registration-hook role reset to Player is correct in this model.
- **Permission merge semantics (hard-won, 2026-12-26)**: Directus merges same-collection+action permissions across ALL of a user's policies. Presets merge with later-policy-wins per key; validations merge into root `_or`/`_and` — hand-written combined validation in ONE perm works, split validations across policies do NOT (merge corrupts them). Validation only checks fields PRESENT in the payload — absent-field rules vacuously pass, so `_or` branches keyed on absent fields are security holes. Actor discrimination (customer vs staff) therefore lives in `directus_users.allowed_write_statuses` — a JSON whitelist synced by `tenant_user_sync` (staff: full transition set; customers: `["cancelled","pending"]`); validations use `{status: {_in: '$CURRENT_USER.allowed_write_statuses'}}`. `book_bookings` create validation on the Player policy carries a staff branch `{tenant: {_in: '$CURRENT_USER.book_tenant_ids'}}`; the tenant policy's bookings-create validation MUST stay null. `/items/directus_access` is not writable via the items API — use the `/access` REST endpoint (flow `request` ops can call it).
- **likha_sql cannot INSERT on this instance** (UPDATE/DELETE/DDL work; INSERT silently no-ops the op and kills the flow chain). likha_sql SELECT results are NOT captured into the flow data chain. Server-side row creation in flows must use core `item-create` ops with `permissions: '$full'` — verified working. Flow data-chain primitives (verified): `{{$trigger.key}}` = created item id; trigger payload carries INPUT only (no server-populated fields like user_created); `{{$accountability.user}}` resolves only when flow accountability is `'all'`; any op error without a reject link ends the chain silently.
- **Self-service venue onboarding**: players create `book_tenants` rows (input fields only) → `venue_selfserve_provision` flow forces trial defaults (1 month, max_courts 1), creates owner membership + Court 1 + 7 venue-wide hours rows, mirrors ids + staff whitelist, attaches the book_tenant policy per-user via a `request` op to `/access` (embeds the admin token in flow options — same trust domain as `.env`), and suspends extra venues (1 active venue per owner — anti-trial-farming). Skips scripted provisioning (payload carries subscription_plan). Redeploy/inspect via `scripts/setup-venue-selfserve.mjs` — it also REMOVES the book_tenant policy from the Player role if it ever reappears. Item-create ops do NOT emit events by default — tenant_user_sync does not fire for flow-created memberships (the mirror op handles ids + whitelist instead).
- **Overnight slot storage contract**: a slot row's `date` is always the calendar date its START falls on. Quanta starting before midnight live on the evening's date (end may wrap — `end_time <= start_time` means crossing midnight); quanta starting at/after midnight live on the NEXT date with ordinary small times. Never create post-midnight-start slots on the evening's date — `slot_init`'s past-guard will auto-cancel them (they look a day old). Client frame math lives in `src/utils/overnightSlots.ts` — picking/display work in the "evening frame" (minutes may exceed 1440); convert with `pieceToRow` at creation, translate occupancy with `occupancyIntervals`/`frameIntervalOf`. Rate-window lookups use time-of-day — pass wrapped minutes (`m % 1440`).
- Venue onboarding is scripted: `node scripts/provision-venue.mjs <config.json>` (config shape in the script header; never commit config files — they carry the initial password).
- Time-based pricing: `book_courts.rate_windows` JSON **per court** — owner/manager-editable in the edit-court dialog (ManageRateWindows.vue embedded in ManageCourtDialog.vue), slot priced by START time, first matching window wins, `court.price_per_hour` is the fallback. Server-side in `slot_init`/`booking_totals` SQL (`c.rate_windows`); estimates mirror it via `src/utils/pricing.ts`. After changing flows re-export `backend_schema_flows/flow-manager.json` (GET /flows?limit=-1&fields=*,operations.*).
