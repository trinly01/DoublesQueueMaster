/**
 * One-off backfill: link existing unlinked bookings to user accounts.
 * Mirrors the customer_link/customer_claim flow logic in JS:
 *   email exact (case-insensitive) wins over phone (last 10 digits).
 * PATCHes only the customer field — never status — so booking_status_mail's
 * guard (notifiable transition required) does not fire. Dry-run by default;
 * pass --write to apply.
 */
try { process.loadEnvFile(new URL('../.env', import.meta.url)); } catch { /* .env optional */ }
const TOKEN = process.env.BOOKING_ADMIN_TOKEN;
if (!TOKEN) throw new Error('BOOKING_ADMIN_TOKEN is not set');
const BASE = 'https://api.dinkmatch.club';
const WRITE = process.argv.includes('--write');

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

const digits = (v) => String(v || '').replace(/[^0-9]/g, '');
const phoneKey = (v) => { const d = digits(v); return d.length >= 10 ? d.slice(-10) : null; };

const users = await api('GET', '/users?limit=-1&fields=id,email,phone,first_name,last_name');
console.log('users:', users.length, '| with phone:', users.filter((u) => u.phone).length);

const byEmail = new Map();
const byPhone = new Map();
for (const u of users) {
  if (u.email) byEmail.set(String(u.email).toLowerCase(), u);
  const pk = phoneKey(u.phone);
  if (pk && !byPhone.has(pk)) byPhone.set(pk, u);
}

const bookings = await api('GET', '/items/book_bookings?limit=-1&fields=id,ref,customer_name,customer_email,customer_phone,tenant.slug&filter[customer][_null]=true');
console.log('unlinked bookings:', bookings.length);

let matched = 0, applied = 0;
const unmatched = [];
for (const b of bookings) {
  const email = (b.customer_email || '').trim().toLowerCase();
  const pk = phoneKey(b.customer_phone);
  const hit = (email && byEmail.get(email)) || (pk && byPhone.get(pk)) || null;
  if (!hit) { unmatched.push(b); continue; }
  matched++;
  const via = email && byEmail.get(email) ? 'email' : 'phone';
  console.log(`  match: "${b.customer_name}" (${b.tenant?.slug}) → ${hit.first_name || hit.email} via ${via}`);
  if (WRITE) {
    await api('PATCH', `/items/book_bookings/${b.id}`, { customer: hit.id });
    applied++;
  }
}
console.log(`matched ${matched}/${bookings.length} — ${WRITE ? `applied ${applied}` : 'dry-run, pass --write to apply'}`);
if (unmatched.length <= 8) for (const b of unmatched) console.log(`  no account: "${b.customer_name}" (${b.customer_phone || 'no phone'})`);
