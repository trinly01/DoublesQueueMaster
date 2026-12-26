/**
 * Provision a new venue tenant end-to-end (client onboarding):
 *   user account (Player role + per-user book_tenant policy) → tenant →
 *   owner membership → courts → venue-wide weekly opening hours → optional
 *   time-based rate windows.
 *
 * Union model: venue owners stay Player-role users (clubs/open play keep
 * working); the book_tenant policy attaches to the USER via /access — never
 * to the Player role (role attachment merges staff presets/validations into
 * every customer's permission set and breaks customer booking creation).
 *
 * Usage:
 *   node scripts/provision-venue.mjs path/to/venue-config.json
 *
 * Config shape (keep the file OUT of git — it carries the initial password):
 * {
 *   "email": "owner@example.com",
 *   "password": "initial-password",
 *   "firstName": "Venue",
 *   "lastName": "Owner",
 *   "venue": {
 *     "name": "Venue Name", "slug": "venue-slug",
 *     "timezone": "Asia/Manila", "currency": "PHP",
 *     "slot_minutes": 60, "min_duration": 60, "max_duration": 960,
 *     "buffer_minutes": 10, "cancel_cutoff_hours": 24, "payment_timeout_minutes": 15
 *   },
 *   "subscription": { "plan": "trial", "renewsAt": "2027-01-09", "maxCourts": 3 },
 *   "courts": [{ "name": "Court 1", "pricePerHour": 150 }],
 *   "hours": { "open": "06:00", "close": "23:00", "days": [0,1,2,3,4,5,6] },
 *   "rateWindows": [{ "start": "06:00", "end": "12:00", "rate": 150 }]
 * }
 *
 * Auth: BOOKING_ADMIN_TOKEN must be a full admin/static token WITH its Bearer
 * prefix (e.g. export BOOKING_ADMIN_TOKEN="Bearer $DINK_TOKEN").
 * Safety: refuses to run when the slug or email already exists.
 */
try { process.loadEnvFile(new URL('../.env', import.meta.url)); } catch { /* .env optional */ }
import { readFileSync } from 'node:fs';

const TOKEN = process.env.BOOKING_ADMIN_TOKEN;
if (!TOKEN) throw new Error('BOOKING_ADMIN_TOKEN is not set');
const BASE = 'https://api.dinkmatch.club';

const configPath = process.argv[2];
if (!configPath) throw new Error('usage: node scripts/provision-venue.mjs <config.json>');
const cfg = JSON.parse(readFileSync(configPath, 'utf8'));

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

const hm = (v) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(v ?? '');
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

function validate() {
  const problems = [];
  for (const key of ['email', 'password', 'firstName', 'lastName']) if (!cfg[key]) problems.push(`missing ${key}`);
  if (!cfg.venue?.name || !cfg.venue?.slug) problems.push('venue.name and venue.slug are required');
  if (!/^[a-z0-9-]+$/.test(cfg.venue?.slug ?? '')) problems.push('venue.slug must be lowercase-slug-format');
  if (!Array.isArray(cfg.courts) || !cfg.courts.length) problems.push('at least one court is required');
  const step = Number(cfg.venue?.slot_minutes) || 60;
  for (const w of cfg.rateWindows ?? []) {
    const s = hm(w.start), e = hm(w.end);
    if (s == null || e == null || e <= s) problems.push(`rate window ${w.start}–${w.end} is invalid`);
    else if (s % step !== 0 || e % step !== 0) problems.push(`rate window ${w.start}–${w.end} is not aligned to the ${step}-minute slot grid`);
    if (!Number.isFinite(Number(w.rate)) || Number(w.rate) < 0) problems.push(`rate window ${w.start}–${w.end} has an invalid rate`);
  }
  if (hm(cfg.hours?.open) == null || hm(cfg.hours?.close) == null || hm(cfg.hours.open) >= hm(cfg.hours.close)) {
    problems.push('hours.open/hours.close invalid');
  }
  if (problems.length) throw new Error(`config problems:\n- ${problems.join('\n- ')}`);
}

async function main() {
  validate();

  // 1. user account — reuse if the email is already registered
  const existingUsers = await api('GET', `/users?filter[email][_eq]=${encodeURIComponent(cfg.email)}&fields=id,email&limit=1`);
  let userId = existingUsers?.[0]?.id ?? null;
  if (userId) console.log(`= user exists ${cfg.email} (${userId}) — reusing, password untouched`);
  const roles = await api('GET', '/roles?filter[name][_eq]=Player&fields=id&limit=1');
  const roleId = roles?.[0]?.id;
  if (!roleId) throw new Error('Player role not found');
  if (!userId) {
    const user = await api('POST', '/users', {
      email: cfg.email, password: cfg.password,
      first_name: cfg.firstName, last_name: cfg.lastName, role: roleId,
    });
    userId = user.id;
    console.log(`+ user ${cfg.email} (${userId})`);
  }

  // 2. tenant — refuse to double-provision a slug
  const existingTenant = await api('GET', `/items/book_tenants?filter[slug][_eq]=${cfg.venue.slug}&fields=id&limit=1`);
  if (existingTenant?.length) throw new Error(`slug "${cfg.venue.slug}" already exists (${existingTenant[0].id}) — refusing to overwrite`);
  const sub = cfg.subscription ?? {};
  const tenant = await api('POST', '/items/book_tenants', {
    name: cfg.venue.name,
    slug: cfg.venue.slug,
    status: 'active',
    timezone: cfg.venue.timezone ?? 'Asia/Manila',
    currency: cfg.venue.currency ?? 'PHP',
    slot_minutes: cfg.venue.slot_minutes ?? 60,
    min_duration: cfg.venue.min_duration ?? 60,
    max_duration: cfg.venue.max_duration ?? 240,
    buffer_minutes: cfg.venue.buffer_minutes ?? 10,
    cancel_cutoff_hours: cfg.venue.cancel_cutoff_hours ?? 24,
    payment_timeout_minutes: cfg.venue.payment_timeout_minutes ?? 15,
    allow_non_contiguous_slots: false,
    auto_confirm_payments: false,
    subscription_plan: sub.plan ?? 'trial',
    subscription_status: sub.plan === 'trial' || !sub.plan ? 'trialing' : 'active',
    subscription_renews_at: sub.renewsAt ?? null,
    max_courts: sub.maxCourts ?? cfg.courts.length,
  });
  console.log(`+ tenant ${cfg.venue.name} (${tenant.id})`);

  // 3. owner membership — tenant_user_sync mirrors book_tenant/_ids and sets
  // the staff status whitelist on the user (membership create emits events)
  await api('POST', '/items/book_tenant_users', { tenant: tenant.id, user: userId, role: 'owner' });
  console.log('+ membership owner');

  // 4. per-user book_tenant policy attachment — venue powers without touching
  // the Player role. Idempotent: skip if the access row already exists.
  const TENANT_POLICY = '6dae3bf8-8f04-4223-b011-c64c5c1c2da1';
  const existingAccess = await api('GET', `/access?filter[user][_eq]=${userId}&filter[policy][_eq]=${TENANT_POLICY}&fields=id&limit=1`);
  if (!existingAccess?.length) {
    await api('POST', '/access', { user: userId, policy: TENANT_POLICY });
    console.log('+ book_tenant policy attached to user');
  } else {
    console.log('= book_tenant policy already attached to user');
  }

  // the backend's registration hook resets new users to the default Player
  // role — re-assert Player AFTER all creation side-effects settled
  await api('PATCH', `/users/${userId}`, { role: roleId });
  const check = await api('GET', `/users/${userId}?fields=role`);
  if (check?.role !== roleId) throw new Error(`role assertion failed — user role is ${check?.role}, expected ${roleId}`);
  console.log('= role Player verified');

  // 5. courts
  for (const [i, court] of cfg.courts.entries()) {
    await api('POST', '/items/book_courts', {
      tenant: tenant.id, name: court.name,
      price_per_hour: court.pricePerHour,
      rate_windows: (court.rateWindows ?? cfg.rateWindows)?.length ? (court.rateWindows ?? cfg.rateWindows) : null,
      status: 'active', sort: court.sort ?? i + 1,
    });
    console.log(`+ court ${court.name} ₱${court.pricePerHour}/hr`);
  }

  // 6. venue-wide weekly hours (court=null → default all courts inherit)
  const days = cfg.hours.days ?? [0, 1, 2, 3, 4, 5, 6];
  for (const day of days) {
    await api('POST', '/items/book_opening_hours', {
      tenant: tenant.id, court: null, day_of_week: day,
      open_time: `${cfg.hours.open}:00`, close_time: `${cfg.hours.close}:00`, closed: false,
    });
  }
  console.log(`+ hours ${cfg.hours.open}–${cfg.hours.close} for ${days.length} days`);
  if (cfg.rateWindows?.length) console.log(`+ rate windows per court: ${cfg.rateWindows.map((w) => `${w.start}–${w.end}=₱${w.rate}`).join(', ')}`);

  console.log('\nDONE — verify in /manage, then configure payment methods.');
  console.log('Next manual steps: venue logo/photos, payment methods (GCash/bank), refund policy.');
}

main().catch((e) => { console.error('FATAL', e.message ?? e); process.exit(1); });
