/**
 * Self-service venue onboarding — any logged-in player can register a venue.
 *
 * Architecture (all live-verified against this instance):
 *
 * 1. Player-policy CREATE permission on book_tenants — input fields only
 *    (name/slug/description/address/geo/contact). Players cannot send
 *    status/subscription/max_courts; the flow forces them server-side.
 *
 * 2. book_tenant POLICY attached to the Player ROLE (one-time). Union model:
 *    everyone keeps player powers (clubs/open play) at all times; venue
 *    powers come from the same policy, scoped by book_tenant_users
 *    membership — a player with no memberships matches nothing, so there is
 *    no practical privilege expansion. No per-user access rows needed.
 *
 * 3. Flow `venue_selfserve_provision` on items.create book_tenants:
 *      ctx      — extract tenant id; skip scripted provisioning (payload
 *                 carries subscription_plan — players can't send it)
 *      gate     — condition: only proceed for self-service creates
 *      force_tenant / fix_slug — likha_sql UPDATEs (trial 1mo, max_courts 1,
 *                 booking defaults, collision-safe slug)
 *      read_tenant — item-read ($full) for user_created (the owner)
 *      membership — item-create book_tenant_users role=owner ($full). Goes
 *                 through the items service → fires tenant_user_sync →
 *                 book_tenant/book_tenant_ids mirror is automatic
 *      court_one — item-create book_courts Court 1, ₱200 fallback price
 *      build_hours + default_hours — 7 venue-wide rows 07:00-23:00
 *      anti_abuse — creator already owns another active venue → suspend the
 *                 new one (manual) — 1 venue per account on trial
 *
 * Why not likha_sql INSERTs? likha_sql cannot INSERT on this instance
 * (UPDATE/DELETE work — verified). Core item-create ops with permissions
 * '$full' are the write path.
 *
 * Idempotent. Usage: node scripts/setup-venue-selfserve.mjs
 */
try { process.loadEnvFile(new URL('../.env', import.meta.url)); } catch { /* .env optional — vars may come from the shell */ }
const TOKEN = process.env.BOOKING_ADMIN_TOKEN;
if (!TOKEN) throw new Error('BOOKING_ADMIN_TOKEN is not set — copy .env.example to .env and fill it in');
const BASE = 'https://api.dinkmatch.club';
const PLAYER_POLICY = 'e42bc857-e635-4813-8df4-cce3477bb559';
const TENANT_POLICY = '6dae3bf8-8f04-4223-b011-c64c5c1c2da1';
const PLAYER_ROLE = '2f2b5b78-25ed-4f65-8fe3-0549b4d3a72c';

async function api(method, path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { Authorization: TOKEN, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status}: ${JSON.stringify(json?.errors?.[0] || json).slice(0, 300)}`);
  return json?.data ?? json;
}
const T = (v) => `{{${v}}}`;

async function ensurePlayerCreatePerm() {
  const existing = await api('GET', `/permissions?limit=-1&filter[policy][_eq]=${PLAYER_POLICY}&filter[collection][_eq]=book_tenants&filter[action][_eq]=create&fields=id`);
  if (existing.length) { console.log('= player book_tenants.create perm exists'); return; }
  await api('POST', '/permissions', {
    policy: PLAYER_POLICY, collection: 'book_tenants', action: 'create',
    fields: ['name', 'slug', 'description', 'address', 'latitude', 'longitude', 'contact_phone', 'contact_email'],
  });
  console.log('+ player book_tenants.create perm (input fields only)');
}

async function ensureRolePolicyAttachment() {
  const existing = await api('GET', `/access?filter[role][_eq]=${PLAYER_ROLE}&filter[policy][_eq]=${TENANT_POLICY}&fields=id`);
  if ((existing || []).length) { console.log('= book_tenant policy already attached to Player role'); return; }
  await api('POST', '/access', { role: PLAYER_ROLE, policy: TENANT_POLICY });
  console.log('+ book_tenant policy attached to Player role (union model)');
}

const FORCE_TENANT_SQL = `
UPDATE book_tenants t
SET status = 'active',
    suspension_reason = NULL,
    subscription_plan = 'trial',
    subscription_status = 'trialing',
    subscription_renews_at = NOW() + INTERVAL '1 month',
    max_courts = 1,
    timezone = 'Asia/Manila',
    currency = 'PHP',
    slot_minutes = 60,
    min_duration = 60,
    max_duration = 240,
    buffer_minutes = 10,
    cancel_cutoff_hours = 24,
    payment_timeout_minutes = 15,
    allow_non_contiguous_slots = false,
    auto_confirm_payments = false
WHERE t.id = ?::uuid`;

const FIX_SLUG_SQL = `
UPDATE book_tenants t
SET slug = x.final_slug
FROM (
  SELECT t2.id,
    COALESCE(NULLIF(BTRIM(lower(regexp_replace(t2.name, '[^a-zA-Z0-9]+', '-', 'g')), '-'), ''), 'venue') AS base
  FROM book_tenants t2 WHERE t2.id = ?::uuid
) src,
LATERAL (
  SELECT CASE
    WHEN EXISTS (SELECT 1 FROM book_tenants o WHERE o.slug = src.base AND o.id <> src.id)
      THEN src.base || '-' || substr(src.id::text, 1, 4)
    ELSE src.base
  END AS final_slug
) x
WHERE t.id = src.id`;

const ANTI_ABUSE_SQL = `
UPDATE book_tenants t
SET status = 'suspended', suspension_reason = 'manual'
WHERE t.id = ?::uuid AND EXISTS (
  SELECT 1 FROM book_tenant_users j
  JOIN book_tenants other ON other.id = j.tenant
  WHERE j."user" = ?::uuid AND j.role = 'owner' AND j.tenant <> ?::uuid
    AND other.status <> 'suspended'
)`;

async function ensureFlow() {
  const existing = await api('GET', '/flows?limit=-1&fields=id,name');
  const old = existing.find((f) => f.name === 'venue_selfserve_provision');
  if (old) {
    const detail = await api('GET', `/flows/${old.id}?fields=*,operations.id`);
    for (const op of detail.operations || []) {
      try { await api('DELETE', `/operations/${op.id}`); } catch {}
    }
    await api('DELETE', `/flows/${old.id}`);
    console.log('- venue_selfserve_provision rebuilt');
  }
  const flow = await api('POST', '/flows', {
    name: 'venue_selfserve_provision', icon: 'storefront',
    description: 'Self-service venue registration: trial defaults (1mo), owner membership, Court 1 + default hours, collision-safe slug, 1-venue-per-owner anti-abuse. Skips scripted provisioning (payload carries subscription_plan).',
    status: 'active', trigger: 'event', accountability: 'all',
    options: { type: 'action', scope: ['items.create'], collections: ['book_tenants'] },
  });

  // created in reverse for resolve-chaining; each entry [key, type, options]
  // live-verified primitives on this instance:
  //   {{$trigger.key}} = created tenant id; payload carries INPUT only (no
  //   server fields); {{$accountability.user}} = creator (needs
  //   accountability 'all'); likha_sql INSERT/SELECT-output capture do NOT
  //   work — writes go through item-create with permissions '$full'.
  const OPS = [
    ['ctx', 'exec', {
      code: `module.exports = async function(data) {
        const t = data.$trigger || {};
        const p = t.payload || {};
        const id = t.key ?? p.id ?? (p.item && p.item.id);
        const uid = (data.$accountability || {}).user ?? null;
        if (id == null) throw new Error('no tenant id in trigger');
        // scripted provisioning (provision-venue.mjs) always sends
        // subscription_plan/max_courts — players can't (field perms strip them)
        if (p.subscription_plan != null || p.max_courts != null) return { tid: null, uid: null };
        return { tid: id, uid };
      };`,
    }],
    ['gate', 'condition', {
      filter: { ctx: { tid: { _nnull: true } } },
    }],
    ['force_tenant', 'likha_sql', { sql: FORCE_TENANT_SQL, binding: [T('ctx.tid')] }],
    ['fix_slug', 'likha_sql', { sql: FIX_SLUG_SQL, binding: [T('ctx.tid')] }],
    ['membership', 'item-create', {
      collection: 'book_tenant_users', permissions: '$full',
      payload: { tenant: T('ctx.tid'), user: T('ctx.uid'), role: 'owner' },
    }],
    ['court_one', 'item-create', {
      collection: 'book_courts', permissions: '$full',
      payload: { tenant: T('ctx.tid'), name: 'Court 1', price_per_hour: 200, status: 'active', sort: 1 },
    }],
    ['build_hours', 'exec', {
      code: `module.exports = async function(data) {
        const tid = data.ctx && data.ctx.tid;
        const rows = [0,1,2,3,4,5,6].map((d) => ({
          tenant: tid, court: null, day_of_week: d,
          open_time: '07:00', close_time: '23:00', closed: false,
        }));
        return { rows };
      };`,
    }],
    ['default_hours', 'item-create', {
      collection: 'book_opening_hours', permissions: '$full',
      payload: T('build_hours.rows'),
    }],
    // item-create ops do NOT emit events by default → tenant_user_sync never
    // fires for the membership row. Mirror the ids deterministically instead
    // (same recompute as tenant_user_sync, scoped to the creator).
    ['mirror', 'likha_sql', {
      sql: `
        UPDATE directus_users u
        SET book_tenant_ids = COALESCE((
              SELECT json_agg(j.tenant ORDER BY j.seq)
              FROM book_tenant_users j WHERE j."user" = u.id
            ), '[]'::json),
            book_tenant = CASE
              WHEN u.book_tenant IS NOT NULL
                   AND EXISTS (SELECT 1 FROM book_tenant_users j
                               WHERE j."user" = u.id AND j.tenant = u.book_tenant)
              THEN u.book_tenant
              ELSE (SELECT j.tenant FROM book_tenant_users j
                    WHERE j."user" = u.id ORDER BY j.seq LIMIT 1)
            END
        WHERE u.id = ?::uuid`,
      binding: [T('ctx.uid')],
    }],
    ['anti_abuse', 'likha_sql', {
      sql: ANTI_ABUSE_SQL,
      binding: [T('ctx.tid'), T('ctx.uid'), T('ctx.tid')],
    }],
  ];

  let prevId = null;
  const opIds = [];
  for (let i = OPS.length - 1; i >= 0; i--) {
    const [key, type, options] = OPS[i];
    const op = await api('POST', '/operations', {
      flow: flow.id, name: key, key, type,
      position_x: 19 + i * 18, position_y: 10,
      options, resolve: prevId, reject: null,
    });
    prevId = op.id;
    opIds.unshift(op.id);
  }
  await api('PATCH', `/flows/${flow.id}`, { operation: opIds[0] });
  console.log(`+ venue_selfserve_provision flow (${OPS.length} ops)`);
}

await ensurePlayerCreatePerm();
await ensureRolePolicyAttachment();
await ensureFlow();
console.log('done.');
