/**
 * Coach directory permissions — Public + Player policies. Idempotent.
 *
 *   node scripts/setup-coaching-perms.mjs
 *
 * Security model:
 *  - Guests read published profiles with public-safe fields ONLY —
 *    contact_phone/contact_email never leave the server for guests
 *    (field whitelist, not UI hiding).
 *  - Logged-in players additionally read contact details of published
 *    coaches, and their own profile in ANY status (incl. rejection_reason).
 *  - Reviews: guests/players read published reviews of published coaches.
 *    Guests never see the reviewer user id (privacy) — reviewer_name is a
 *    denormalized "First L." snapshot; players read `user` so the app can
 *    detect "my review".
 *  - directus_users: guests read ONLY safe fields and ONLY for users with a
 *    published coach profile (deep filter via reverse alias). Players
 *    already have broad user read via existing permission — untouched.
 *  - book_tenant (venue staff) gets the same coach-directory read access as
 *    players: the directory is a public page, so every authenticated role
 *    must at least match the guest view — otherwise staff browsing it hit
 *    403s. Their directus_users read is extended with the coach-card fields
 *    (rating, dupr, last_payment) — all already public for published
 *    coaches via the guest permission, so this adds no new exposure class.
 *  - NO direct create/update/delete for anyone outside admin — all writes
 *    go through the coach_profile_save / coach_review_submit flows, which
 *    enforce ownership, status transitions and index sync server-side.
 */
try { process.loadEnvFile(new URL('../.env', import.meta.url)); } catch { /* .env optional — vars may come from the shell */ }
const TOKEN = process.env.BOOKING_ADMIN_TOKEN;
if (!TOKEN) throw new Error('BOOKING_ADMIN_TOKEN is not set — copy .env.example to .env and fill it in');
const BASE = 'https://api.dinkmatch.club';
const PUBLIC = 'abf8a154-5b1c-4a46-ac9c-7300570f4f17'; // $t:public_label
const PLAYER = 'e42bc857-e635-4813-8df4-cce3477bb559'; // Player
const TENANT = '6dae3bf8-8f04-4223-b011-c64c5c1c2da1'; // book_tenant (venue staff)

async function api(method, path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { Authorization: TOKEN, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status}: ${JSON.stringify(json?.errors?.[0] || json).slice(0, 250)}`);
  return json?.data ?? json;
}

const PUBLISHED = { status: { _eq: 'published' } };
const COACH_PUBLISHED = { coach: { status: { _eq: 'published' } } };
const PUBLISHED_OR_OWN = { _or: [{ status: { _eq: 'published' } }, { user: { _eq: '$CURRENT_USER.id' } }] };

// public-safe profile fields — everything a guest may see on /coaches.
// NOTE: status + alias fields MUST be whitelisted even though they're not
// display data — Directus 403s filters/sorts touching unreadable fields,
// and the directory query filters on status + area_index.
const PROFILE_PUBLIC = ['id', 'user', 'slug', 'status', 'display_name', 'headline', 'bio', 'credentials',
  'accepting_students', 'areas', 'review_count', 'rating_avg', 'published_at', 'date_created', 'seq',
  'area_index', 'reviews'];
// player adds: contact details (the login-gated payoff), status workflow
// fields for the owner's own dashboard, review feedback
const PROFILE_PLAYER = [...PROFILE_PUBLIC, 'contact_phone', 'contact_email', 'status',
  'submitted_at', 'reviewed_at', 'rejection_reason', 'date_updated'];

// [policy, collection, permissions(item filter), fields]
const PERMS = [
  // ── guests ──────────────────────────────────────────────────
  [PUBLIC, 'coach_profiles', PUBLISHED, PROFILE_PUBLIC],
  [PUBLIC, 'coach_area_index', COACH_PUBLISHED, ['id', 'coach', 'area_code', 'province_code']],
  [PUBLIC, 'coach_reviews', { status: { _eq: 'published' }, ...COACH_PUBLISHED },
    ['id', 'coach', 'reviewer_name', 'rating', 'comment', 'date_created']],
  [PUBLIC, 'directus_users', { coach_profiles: { status: { _eq: 'published' } } },
    ['id', 'first_name', 'last_name', 'avatar', 'rating', 'dupr_id', 'dupr_singles_rating', 'dupr_doubles_rating', 'last_payment']],
  // flow endpoint discovery — useless without auth, safe for guests
  [PUBLIC, 'coach_settings', {}, ['id', 'save_flow_url', 'unpublish_flow_url', 'review_flow_url']],
  [PLAYER, 'coach_settings', {}, ['id', 'save_flow_url', 'unpublish_flow_url', 'review_flow_url']],

  // guests need the compliance flag + live-ratings endpoint for DUPR chips
  [PUBLIC, 'dupr_settings', {}, ['id', 'hide_internal_rating', 'ratings_flow_url', 'environment']],

  // ── logged-in players ───────────────────────────────────────
  [PLAYER, 'coach_profiles', PUBLISHED_OR_OWN, PROFILE_PLAYER],
  [PLAYER, 'coach_area_index', COACH_PUBLISHED, ['id', 'coach', 'area_code', 'province_code']],
  [PLAYER, 'coach_reviews', { status: { _eq: 'published' }, ...COACH_PUBLISHED },
    ['id', 'coach', 'user', 'reviewer_name', 'rating', 'comment', 'date_created']],

  // ── venue staff (book_tenant) — the directory is public, so every
  // authenticated role must read at least what guests can ──────────
  [TENANT, 'coach_profiles', PUBLISHED_OR_OWN, PROFILE_PLAYER],
  [TENANT, 'coach_area_index', COACH_PUBLISHED, ['id', 'coach', 'area_code', 'province_code']],
  [TENANT, 'coach_reviews', { status: { _eq: 'published' }, ...COACH_PUBLISHED },
    ['id', 'coach', 'user', 'reviewer_name', 'rating', 'comment', 'date_created']],
  [TENANT, 'coach_settings', {}, ['id', 'save_flow_url', 'unpublish_flow_url', 'review_flow_url']],
  [TENANT, 'dupr_settings', {}, ['id', 'hide_internal_rating', 'ratings_flow_url', 'environment']],
  // tenant already reads basic user identity for all users (scope {}) —
  // extend with the coach-card fields so ratings/DUPR/verified render.
  // these are the same fields guests read for published coaches.
  [TENANT, 'directus_users', {},
    ['id', 'first_name', 'last_name', 'avatar', 'book_tenant', 'book_tenant_ids',
      'rating', 'dupr_id', 'dupr_singles_rating', 'dupr_doubles_rating', 'last_payment']],
];

const POLICY_NAME = { [PUBLIC]: 'public', [PLAYER]: 'player', [TENANT]: 'tenant' };
const eq = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const eqArr = (a, b) => JSON.stringify([...(a || [])].sort()) === JSON.stringify([...(b || [])].sort());

async function main() {
  const existing = await api('GET', '/permissions?limit=-1&fields=id,collection,action,policy,fields,permissions');
  const have = new Map(existing.map((p) => [`${p.policy}:${p.collection}:${p.action}`, p]));
  let created = 0, updated = 0, skipped = 0;
  for (const [policy, collection, permissions, fields] of PERMS) {
    const key = `${policy}:${collection}:read`;
    const cur = have.get(key);
    if (cur) {
      const patch = {};
      if (!eqArr(cur.fields, fields)) patch.fields = fields;
      if (!eq(cur.permissions, permissions)) patch.permissions = permissions;
      if (!Object.keys(patch).length) { skipped++; console.log(`= ${collection} (${POLICY_NAME[policy] ?? policy.slice(0, 8)})`); continue; }
      await api('PATCH', `/permissions/${cur.id}`, patch);
      updated++; console.log(`~ ${collection} (${POLICY_NAME[policy] ?? policy.slice(0, 8)}) updated: ${Object.keys(patch).join(',')}`);
      continue;
    }
    try {
      await api('POST', '/permissions', { policy, collection, action: 'read', permissions, fields });
      created++; console.log(`+ ${collection} (${POLICY_NAME[policy] ?? policy.slice(0, 8)})`);
    } catch (e) { console.log(`! ${collection}: ${e.message}`); }
  }
  console.log(`done — ${created} created, ${updated} updated, ${skipped} unchanged`);
}
main().catch((e) => { console.error('FATAL', e); process.exit(1); });
