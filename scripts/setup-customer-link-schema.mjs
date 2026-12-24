/**
 * Customer-linking schema: adds `phone` to directus_users so walk-in
 * bookings (which capture phone, rarely email) can resolve to accounts.
 * Players may write their own phone — it is how a venue's walk-in entry
 * silently finds their account. Idempotent.
 */
try { process.loadEnvFile(new URL('../.env', import.meta.url)); } catch { /* .env optional */ }
const TOKEN = process.env.BOOKING_ADMIN_TOKEN;
if (!TOKEN) throw new Error('BOOKING_ADMIN_TOKEN is not set');
const BASE = 'https://api.dinkmatch.club';
const PLAYER_POLICY = 'e42bc857-e635-4813-8df4-cce3477bb559';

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

// 1) phone field on directus_users
try {
  await api('GET', '/fields/directus_users/phone');
  console.log('phone field already exists');
} catch {
  await api('POST', '/fields/directus_users', {
    field: 'phone', type: 'string',
    meta: { interface: 'input', note: 'Mobile number — links your walk-in bookings at venues to your account automatically', hidden: false },
    schema: { is_nullable: true },
  });
  console.log('+ phone field created on directus_users');
}

// 2) players may write their own phone — extend the existing self-update permission
const perms = await api('GET', `/permissions?limit=-1&filter[policy][_eq]=${PLAYER_POLICY}&filter[collection][_eq]=directus_users&filter[action][_eq]=update&fields=id,fields`);
const rows = Array.isArray(perms) ? perms : [];
for (const perm of rows) {
  const fields = Array.isArray(perm.fields) ? perm.fields : [];
  if (fields.includes('phone')) { console.log('phone already writable by players'); continue; }
  await api('PATCH', `/permissions/${perm.id}`, { fields: [...fields, 'phone'] });
  console.log('+ phone added to player self-update fields');
}
if (!rows.length) console.log('WARN: no player self-update permission found — users cannot save phone');
console.log('done');
