/**
 * Create coach_* collections + fields + relations for the public coach
 * directory. Idempotent — safe to re-run; skips what already exists.
 *
 *   node scripts/setup-coaching-schema.mjs
 *
 * Model (deliberately flat):
 *  - coach_profiles.areas JSON = display copy of service areas
 *    [{code,name,provinceCode,provinceName}] — max ~10, written by flow
 *  - coach_area_index = thin relational index (coach,area_code,province_code)
 *    so Postgres can WHERE by area for paginated directory queries.
 *    Written ONLY by the coach_profile_save flow — never by clients.
 *  - coach_reviews: one per (coach,user), enforced in coach_review_submit
 *    flow. review_count/rating_avg denormalized onto coach_profiles there.
 *  - coach_profiles.user reverse alias 'coach_profiles' on directus_users
 *    enables the public-read permission filter (only published coaches'
 *    safe user fields are guest-readable).
 */
try { process.loadEnvFile(new URL('../.env', import.meta.url)); } catch { /* .env optional — vars may come from the shell */ }
const TOKEN = process.env.BOOKING_ADMIN_TOKEN;
if (!TOKEN) throw new Error('BOOKING_ADMIN_TOKEN is not set — copy .env.example to .env and fill it in');
const BASE = 'https://api.dinkmatch.club';

async function api(method, path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { Authorization: TOKEN, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json;
  try { json = JSON.parse(text); } catch { json = { raw: text }; }
  if (!res.ok) {
    const msg = json?.errors?.[0]?.message || text.slice(0, 300);
    throw new Error(`${method} ${path} → ${res.status}: ${msg}`);
  }
  return json?.data ?? json;
}

let sortCounter = 1;
function F(field, type, meta = {}, schema = {}) {
  return {
    field, type,
    meta: { interface: 'input', width: 'full', sort: sortCounter++, ...meta },
    schema: { is_nullable: true, ...schema },
  };
}
const half = { width: 'half' };
const req = { is_nullable: false };
const choices = (vals) => ({ choices: vals.map((v) => ({ text: v, value: v })) });
const m2o = (template) => ({ interface: 'select-dropdown-m2o', options: { template } });
const dt = () => ({ interface: 'datetime', options: { include_time: true, include_seconds: false, '24hr': true } });
const sel = (vals) => ({ interface: 'select-dropdown', options: choices(vals) });
const grp = (name, interfaceName = 'group-detail', group = null) => ({
  field: name, type: 'alias',
  meta: { interface: interfaceName, special: ['alias', 'no-data', 'group'], width: 'full', sort: sortCounter++, hidden: false,
    ...(group ? { group } : {}) },
  schema: null,
});
const o2m = (field, template, extraMeta = {}) => ({
  field, type: 'alias',
  meta: { interface: 'list-o2m', special: ['o2m'], width: 'full', options: { template }, sort: sortCounter++, ...extraMeta },
  schema: null,
});

const UUID_PK = {
  field: 'id', type: 'uuid',
  meta: { interface: 'input', hidden: true, sort: 1 },
  schema: { is_primary_key: true, has_auto_increment: false, is_nullable: false, default_value: 'gen_random_uuid()' },
};
const seqF = () => F('seq', 'bigInteger',
  { hidden: true, readonly: true, note: 'Creation order' },
  { has_auto_increment: true, is_nullable: false });
const dateCreated = () => F('date_created', 'timestamp', { ...half, readonly: true, hidden: true, special: ['date-created'] });
const dateUpdated = () => F('date_updated', 'timestamp', { ...half, readonly: true, hidden: true, special: ['date-updated'] });

const SETTINGS_SPEC = {
  collection: 'coach_settings',
  meta: { icon: 'settings', note: 'Coach directory config — flow endpoints the client calls', singleton: true },
  fields: [
    F('save_flow_url', 'string', { ...half, readonly: true, note: 'coach_profile_save webhook — set by setup-coaching-flows.mjs' }),
    F('unpublish_flow_url', 'string', { ...half, readonly: true }),
    F('review_flow_url', 'string', { ...half, readonly: true }),
  ],
};

const SPECS = [
  {
    collection: 'coach_profiles',
    meta: { icon: 'sports_tennis', note: 'Public coach directory profiles — one per user, review-gated' },
    fields: [
      seqF(),
      grp('g_main', 'group-tabs'),
      grp('g_listing', 'group-detail', 'g_main'), grp('g_contact', 'group-detail', 'g_main'),
      grp('g_review', 'group-detail', 'g_main'), grp('g_meta', 'group-detail', 'g_main'),
      F('user', 'uuid', { ...half, group: 'g_listing', ...m2o('{{first_name}} {{last_name}} — {{email}}'), readonly: true, note: 'Owner account — set once by the save flow' }, req),
      F('slug', 'string', { ...half, group: 'g_listing', readonly: true, note: 'Public URL /coaches/{slug} — generated at first submit' }),
      F('status', 'string', { ...half, group: 'g_review', ...sel(['draft', 'pending_review', 'published', 'rejected', 'unpublished', 'suspended']), note: 'Admin-controlled — owners never write this directly' }, { default_value: 'draft' }),
      F('display_name', 'string', { ...half, group: 'g_listing', note: 'Public coach name' }),
      F('headline', 'string', { ...half, group: 'g_listing', note: 'One-liner, e.g. "Beginner-friendly coach in Makati"' }),
      F('bio', 'text', { group: 'g_listing', interface: 'input-multiline', note: 'About the coach — shown on public profile' }),
      F('credentials', 'text', { group: 'g_listing', interface: 'input-multiline', note: 'One credential per line — rendered as bullets. Coach-provided.' }),
      F('accepting_students', 'boolean', { ...half, group: 'g_listing', interface: 'boolean', note: 'Display badge only — no enrollment flow' }, { default_value: true }),
      F('areas', 'json', { group: 'g_listing', interface: 'input-code', note: 'Service areas display copy — [{code,name,provinceCode,provinceName}], max 10. Written by flow only.' }),
      F('contact_phone', 'string', { ...half, group: 'g_contact', note: 'Visible to logged-in users only — never guests' }),
      F('contact_email', 'string', { ...half, group: 'g_contact', note: 'Visible to logged-in users only — never guests' }),
      F('review_count', 'integer', { ...half, group: 'g_meta', readonly: true, note: 'Denormalized — maintained by review flow' }, { default_value: 0 }),
      F('rating_avg', 'decimal', { ...half, group: 'g_meta', readonly: true, note: 'Denormalized avg of published reviews — null when none' }),
      F('submitted_at', 'timestamp', { ...half, group: 'g_review', ...dt(), readonly: true }),
      F('published_at', 'timestamp', { ...half, group: 'g_review', ...dt(), readonly: true, note: 'Set manually or by admin when first publishing' }),
      F('reviewed_at', 'timestamp', { ...half, group: 'g_review', ...dt(), readonly: true }),
      F('reviewed_by', 'uuid', { ...half, group: 'g_review', ...m2o('{{first_name}} {{last_name}}'), readonly: true }),
      F('rejection_reason', 'text', { group: 'g_review', interface: 'input-multiline', note: 'Shown to the coach — required when rejecting' }),
      o2m('area_index', '{{area_code}}', { group: 'g_meta', note: 'Relational filter index — managed by the save flow, do not edit' }),
      o2m('reviews', '{{reviewer_name}} · {{rating}} stars', { group: 'g_meta' }),
      dateCreated(), dateUpdated(),
    ],
  },
  {
    collection: 'coach_area_index',
    meta: { icon: 'place', note: 'Thin relational index for area filtering — written only by coach_profile_save flow', hidden: true },
    fields: [
      seqF(),
      F('coach', 'uuid', { ...half, ...m2o('{{display_name}}') }, req),
      F('area_code', 'string', { ...half, note: 'PSGC 10-digit city/municipality code' }, req),
      F('province_code', 'string', { ...half, note: 'PSGC province code (incl. Metro Manila pseudo 1300000000)' }, req),
    ],
  },
  {
    collection: 'coach_reviews',
    meta: { icon: 'star', note: 'User reviews of coaches — one per user per coach, written only by coach_review_submit flow' },
    fields: [
      seqF(),
      F('coach', 'uuid', { ...half, ...m2o('{{display_name}}') }, req),
      F('user', 'uuid', { ...half, ...m2o('{{first_name}} {{last_name}}'), readonly: true, note: 'Reviewer — set by flow' }, req),
      F('reviewer_name', 'string', { ...half, readonly: true, note: 'Privacy-safe snapshot "First L." — denormalized so guests never read user records' }),
      F('rating', 'integer', { ...half, note: '1-5 stars' }, req),
      F('comment', 'text', { interface: 'input-multiline' }),
      F('status', 'string', { ...half, ...sel(['published', 'hidden']), note: 'hidden = admin moderation' }, { default_value: 'published' }),
      dateCreated(), dateUpdated(),
    ],
  },
];
SPECS.push(SETTINGS_SPEC);

// ---------- relations: [childCollection, childField, parentCollection, onDelete]
const RELATIONS = [
  ['coach_profiles', 'user', 'directus_users', 'CASCADE'],
  ['coach_profiles', 'reviewed_by', 'directus_users', 'SET NULL'],
  ['coach_area_index', 'coach', 'coach_profiles', 'CASCADE'],
  ['coach_reviews', 'coach', 'coach_profiles', 'CASCADE'],
  ['coach_reviews', 'user', 'directus_users', 'SET NULL'],
];

// O2M alias field on parent for each M2O (childField → aliasName)
const O2M_ALIASES = {
  coach_profiles: { area_index: 'coach_area_index.coach', reviews: 'coach_reviews.coach' },
  // reverse alias on users — required for the public permission filter
  // "users readable only when they have a published coach profile"
  directus_users: { coach_profiles: 'coach_profiles.user' },
};

async function main() {
  for (const spec of SPECS) {
    try {
      await api('GET', `/collections/${spec.collection}`);
      console.log(`= ${spec.collection} exists`);
    } catch {
      await api('POST', '/collections', {
        collection: spec.collection,
        meta: { icon: spec.meta.icon, note: spec.meta.note, hidden: spec.meta.hidden ?? false, singleton: spec.meta.singleton ?? false },
        schema: {},
        fields: [UUID_PK, ...(spec.fields ?? []).filter((f) => f.field === 'seq')],
      });
      console.log(`+ ${spec.collection} created`);
    }
    const existing = new Set(
      (await api('GET', `/fields/${spec.collection}?limit=-1`)).map((f) => f.field),
    );
    for (const f of spec.fields) {
      if (existing.has(f.field)) continue;
      const body = { field: f.field, type: f.type, meta: f.meta, schema: f.schema ?? null };
      try {
        await api('POST', `/fields/${spec.collection}`, body);
        console.log(`  + ${spec.collection}.${f.field} (${f.type})`);
      } catch (e) {
        console.log(`  ! ${spec.collection}.${f.field}: ${e.message}`);
      }
    }
  }

  const existingRels = await api('GET', '/relations?limit=-1');
  const relKey = (r) => `${r.collection}.${r.field}->${r.related_collection}`;
  const have = new Set(existingRels.map(relKey));

  for (const [child, field, parent, onDelete] of RELATIONS) {
    const key = `${child}.${field}->${parent}`;
    if (have.has(key)) { console.log(`= rel ${key} exists`); continue; }
    const aliasEntry = Object.entries(O2M_ALIASES[parent] || {}).find(
      ([, v]) => v === `${child}.${field}`,
    );
    const oneField = aliasEntry ? aliasEntry[0] : null;
    try {
      await api('POST', '/relations', {
        collection: child,
        field,
        related_collection: parent,
        schema: { on_delete: onDelete, on_update: 'NO ACTION' },
        meta: {
          many_collection: child,
          many_field: field,
          one_collection: parent,
          one_field: oneField,
          one_allowed_collections: null,
          junction_field: null,
          sort_field: null,
        },
      });
      console.log(`+ rel ${key}${oneField ? ` (alias ${parent}.${oneField})` : ''}`);
    } catch (e) {
      console.log(`! rel ${key}: ${e.message}`);
    }
  }
  console.log('done');
}

main().catch((e) => { console.error('FATAL', e); process.exit(1); });
