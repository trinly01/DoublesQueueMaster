/**
 * Coach directory flows — webhook-triggered, synchronous. Rebuilds by name
 * (delete + recreate). Idempotent.
 *
 *   node scripts/setup-coaching-flows.mjs
 *
 * VERIFIED LIVE BEHAVIOR (test-coaching-scenarios):
 *  - A throwing exec op makes the webhook return HTTP 200 with {} — errors
 *    are invisible to callers. THEREFORE: ops NEVER throw for user-facing
 *    errors. Validation/decision failures are data: {ok:false,error}.
 *    SQL writes are guarded by the ok flag so failed validation no-ops.
 *    Contract: flow always returns 200 + {ok:boolean, error?, ...}.
 *  - {{}} interpolation mangles arrays/objects/nulls — ALL flow input is
 *    passed to likha_sql as ONE JSON string param, parsed server-side with
 *    jsonb_to_record. Never bind structured values individually.
 *  - likha_sql does not throw on PG errors — it returns the error object as
 *    its result. Respond ops treat non-array results as generic failure.
 *  - likha_sql SUCCESS shape is {sql, binding, rows} — always unwrap .rows.
 *  - Postgres data-modifying CTEs share ONE snapshot per statement: writes
 *    in one CTE are INVISIBLE to sibling CTEs and the final SELECT. Never
 *    re-read mutated tables in the same statement — compute responses from
 *    flow data, or use a second operation (new snapshot).
 *
 * likha_sql runs raw SQL (full access — bypasses Directus ACL), so every
 * flow starts by requiring $accountability.user.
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
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status}: ${JSON.stringify(json?.errors?.[0] || json).slice(0, 300)}`);
  return json?.data ?? json;
}
const sql = (query, binding = []) => ({ sql: query, binding });
const T = (v) => `{{${v}}}`;

// ─────────────────────────────────────────────────────────────
// coach_profile_save — validate → read current → decide → guarded write → respond
// ─────────────────────────────────────────────────────────────
const saveValidate = {
  name: 'validate', key: 'validate', type: 'exec',
  options: { code: `module.exports = async function(data) {
    const fail = (error) => ({ ok: false, error, payload: '{\"ok\":false}' });
    const uid = (data.$accountability || {}).user;
    if (!uid) return fail('Sign in required');
    const b = (data.$trigger && data.$trigger.body) || {};
    const action = b.action === 'submit' ? 'submit' : 'save';
    const str = (v, max) => (typeof v === 'string' ? v.slice(0, max).trim() : '');
    const display_name = str(b.display_name, 80);
    const headline = str(b.headline, 120);
    const bio = str(b.bio, 2000);
    const credentials = str(b.credentials, 1500);
    const contact_phone = str(b.contact_phone, 32);
    const contact_email = str(b.contact_email, 120);
    if (contact_email && !/^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$/.test(contact_email)) {
      return fail('Contact email looks invalid');
    }
    const rawAreas = Array.isArray(b.areas) ? b.areas : [];
    if (rawAreas.length > 10) return fail('Pick at most 10 areas');
    const seen = new Set();
    const areas = [];
    for (const a of rawAreas) {
      if (!a || typeof a !== 'object') continue;
      const code = String(a.code || '');
      if (!/^\\d{10}$/.test(code)) return fail('Invalid area code');
      if (seen.has(code)) continue;
      seen.add(code);
      areas.push({
        code,
        name: str(a.name, 80),
        provinceCode: String(a.provinceCode || '').slice(0, 12),
        provinceName: str(a.provinceName, 80),
      });
    }
    if (action === 'submit') {
      if (display_name.length < 2) return fail('Display name is required');
      if (!bio) return fail('A short bio is required');
      if (!contact_phone && !contact_email) return fail('Add at least one contact method');
      if (!areas.length) return fail('Pick at least one coaching area');
    }
    const payload = JSON.stringify({
      uid, display_name, headline, bio, credentials,
      contact_phone, contact_email, areas,
      accepting: b.accepting_students !== false,
    });
    return { ok: true, error: null, payload, action };
  };` },
};

// read current row — reuses the payload json (uid extraction in SQL)
const saveReadCurrent = {
  name: 'read_current', key: 'read_current', type: 'likha_sql',
  options: sql(
    `SELECT id, status, slug FROM coach_profiles
     WHERE "user" = (?::jsonb->>'uid')::uuid LIMIT 1`,
    [T('validate.payload')]),
};

const saveDecide = {
  name: 'decide', key: 'decide', type: 'exec',
  options: { code: `module.exports = async function(data) {
    const fail = (error) => ({ ok: false, error, writeJson: '{\"ok\":false}' });
    if (!data.validate.ok) return fail(data.validate.error);
    const v = JSON.parse(data.validate.payload);
    const rows = Array.isArray(data.read_current && data.read_current.rows) ? data.read_current.rows : [];
    const cur = rows[0] || null;
    const status = cur ? cur.status : null;
    if (status === 'suspended') return fail('This coach profile is suspended — contact support');
    let new_status = null;   // null = keep existing
    let submitted = false;
    if (data.validate.action === 'submit') {
      if (status !== 'published') {
        new_status = 'published';
        submitted = true;
      }
    }
    let new_slug = null;
    if (submitted && !(cur && cur.slug)) {
      const base = v.display_name.toLowerCase()
        .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'coach';
      new_slug = base + '-' + Math.random().toString(36).slice(2, 8);
    }
    const writeJson = JSON.stringify({
      ...v, new_status, new_slug, submitted, ok: true,
    });
    return { ok: true, error: null, writeJson };
  };` },
};

// single statement = atomic: upsert profile + replace area index.
// everything no-ops when input.ok is false.
const saveWrite = {
  name: 'write_profile', key: 'write_profile', type: 'likha_sql',
  options: sql(
    `WITH input AS (
       SELECT * FROM jsonb_to_record(?::jsonb) AS x(
         uid uuid, display_name text, headline text, bio text, credentials text,
         contact_phone text, contact_email text, accepting boolean, areas jsonb,
         new_status text, new_slug text, submitted boolean, ok boolean
       )
     ),
     existing AS (
       SELECT cp.id FROM coach_profiles cp, input i WHERE cp."user" = i.uid AND i.ok
     ),
     ins AS (
       INSERT INTO coach_profiles ("user", display_name, headline, bio, credentials,
         contact_phone, contact_email, accepting_students, areas, status, slug,
         submitted_at, published_at, date_created, date_updated)
       SELECT i.uid, i.display_name, i.headline, i.bio, i.credentials,
         i.contact_phone, i.contact_email, i.accepting, i.areas,
         COALESCE(i.new_status, 'draft'), i.new_slug,
         CASE WHEN i.submitted THEN now() ELSE NULL END,
         CASE WHEN i.new_status = 'published' THEN now() ELSE NULL END,
         now(), now()
       FROM input i
       WHERE i.ok AND NOT EXISTS (SELECT 1 FROM existing)
       RETURNING id
     ),
     upd AS (
       UPDATE coach_profiles cp SET
         display_name = i.display_name, headline = i.headline, bio = i.bio,
         credentials = i.credentials, contact_phone = i.contact_phone,
         contact_email = i.contact_email, accepting_students = i.accepting,
         areas = i.areas,
         status = COALESCE(i.new_status, cp.status),
         slug = COALESCE(i.new_slug, cp.slug),
         submitted_at = CASE WHEN i.submitted THEN now() ELSE cp.submitted_at END,
         published_at = CASE WHEN i.new_status = 'published' AND cp.status IS DISTINCT FROM 'published' THEN now() ELSE cp.published_at END,
         date_updated = now()
       FROM input i
       WHERE cp."user" = i.uid AND i.ok AND EXISTS (SELECT 1 FROM existing)
       RETURNING cp.id
     ),
     prof AS (SELECT id FROM ins UNION ALL SELECT id FROM upd),
     del AS (DELETE FROM coach_area_index WHERE coach IN (SELECT id FROM prof)),
     ins_idx AS (
       INSERT INTO coach_area_index (coach, area_code, province_code)
       SELECT p.id, a.code, a."provinceCode"
       FROM prof p, input i,
            jsonb_to_recordset(i.areas)
              AS a(code text, name text, "provinceCode" text, "provinceName" text)
       WHERE i.ok
       RETURNING id
     )
     SELECT (SELECT id FROM prof) AS id,
            (SELECT count(*) FROM ins_idx) AS areas_indexed`,
    [T('decide.writeJson')]),
};

const saveRespond = {
  name: 'respond', key: 'respond', type: 'exec',
  options: { code: `module.exports = async function(data) {
    if (!data.decide.ok) return { ok: false, error: data.decide.error };
    const rows = Array.isArray(data.write_profile && data.write_profile.rows) ? data.write_profile.rows : [];
    const row = rows[0] || {};
    if (!row.id) return { ok: false, error: 'Save failed — please try again' };
    // status/slug CANNOT be re-selected in the write statement (CTE snapshot
    // isolation) — compute them: mutation inputs win over the pre-read row
    const w = JSON.parse(data.decide.writeJson);
    const cur = (Array.isArray(data.read_current && data.read_current.rows) ? data.read_current.rows : [])[0] || {};
    const status = w.new_status || cur.status || 'draft';
    const slug = w.new_slug || cur.slug || null;
    return { ok: true, id: row.id, status, slug, areas_indexed: Number(row.areas_indexed) || 0 };
  };` },
};

// ─────────────────────────────────────────────────────────────
// coach_profile_unpublish — validate → guarded update → respond
// ─────────────────────────────────────────────────────────────
const unpubValidate = {
  name: 'validate', key: 'validate', type: 'exec',
  options: { code: `module.exports = async function(data) {
    const uid = (data.$accountability || {}).user;
    if (!uid) return { ok: false, error: 'Sign in required', payload: '{\"ok\":false}' };
    return { ok: true, error: null, payload: JSON.stringify({ uid, ok: true }) };
  };` },
};
const unpubWrite = {
  name: 'unpublish', key: 'unpublish', type: 'likha_sql',
  options: sql(
    `WITH input AS (
       SELECT * FROM jsonb_to_record(?::jsonb) AS x(uid uuid, ok boolean)
     ),
     upd AS (
       UPDATE coach_profiles cp SET status = 'unpublished', date_updated = now()
       FROM input i
       WHERE cp."user" = i.uid AND cp.status = 'published' AND i.ok
       RETURNING cp.id, cp.status
     )
     SELECT id, status FROM upd`,
    [T('validate.payload')]),
};
const unpubRespond = {
  name: 'respond', key: 'respond', type: 'exec',
  options: { code: `module.exports = async function(data) {
    if (!data.validate.ok) return { ok: false, error: data.validate.error };
    const rows = Array.isArray(data.unpublish && data.unpublish.rows) ? data.unpublish.rows : [];
    if (!rows.length) return { ok: false, error: 'Nothing to unpublish — profile is not currently published' };
    return { ok: true, id: rows[0].id, status: rows[0].status };
  };` },
};

// ─────────────────────────────────────────────────────────────
// coach_review_submit — validate → read coach → decide → guarded write+agg → respond
// ─────────────────────────────────────────────────────────────
const revValidate = {
  name: 'validate', key: 'validate', type: 'exec',
  options: { code: `module.exports = async function(data) {
    const fail = (error) => ({ ok: false, error, payload: '{\"ok\":false}' });
    const uid = (data.$accountability || {}).user;
    if (!uid) return fail('Sign in required');
    const b = (data.$trigger && data.$trigger.body) || {};
    const coach = String(b.coachId || '');
    if (!/^[0-9a-f-]{36}$/i.test(coach)) return fail('Missing coach id');
    const action = b.action === 'delete' ? 'delete' : 'upsert';
    const rating = Math.round(Number(b.rating));
    if (action === 'upsert' && (!(rating >= 1 && rating <= 5))) return fail('Rating must be 1-5');
    const comment = typeof b.comment === 'string' ? b.comment.slice(0, 1000).trim() : '';
    return { ok: true, error: null, payload: JSON.stringify({ uid, coach, rating, comment, action }) };
  };` },
};
const revReadCoach = {
  name: 'read_coach', key: 'read_coach', type: 'likha_sql',
  options: sql(
    `SELECT id, "user" AS owner, status FROM coach_profiles
     WHERE id = (?::jsonb->>'coach')::uuid LIMIT 1`,
    [T('validate.payload')]),
};
const revDecide = {
  name: 'decide', key: 'decide', type: 'exec',
  options: { code: `module.exports = async function(data) {
    const fail = (error) => ({ ok: false, error, writeJson: '{\"ok\":false}' });
    if (!data.validate.ok) return fail(data.validate.error);
    const rows = Array.isArray(data.read_coach && data.read_coach.rows) ? data.read_coach.rows : [];
    const coach = rows[0];
    if (!coach) return fail('Coach not found');
    if (coach.status !== 'published') return fail('This coach is not currently listed');
    const v = JSON.parse(data.validate.payload);
    if (coach.owner === v.uid) return fail('You cannot review your own coach profile');
    const writeJson = JSON.stringify({ ...v, ok: true });
    return { ok: true, error: null, writeJson };
  };` },
};
const revWrite = {
  name: 'write_review', key: 'write_review', type: 'likha_sql',
  options: sql(
    `WITH input AS (
       SELECT * FROM jsonb_to_record(?::jsonb) AS x(
         uid uuid, coach uuid, rating int, comment text, action text, ok boolean
       )
     ),
     ins AS (
       INSERT INTO coach_reviews (coach, "user", reviewer_name, rating, comment, status, date_created, date_updated)
       SELECT i.coach, i.uid,
         (SELECT coalesce(nullif(trim(u.first_name), ''), 'DinkMatch user') ||
           CASE WHEN nullif(trim(coalesce(u.last_name, '')), '') IS NULL THEN ''
                ELSE ' ' || upper(left(trim(u.last_name), 1)) || '.' END
          FROM directus_users u WHERE u.id = i.uid),
         i.rating, nullif(i.comment, ''), 'published', now(), now()
       FROM input i
       WHERE i.ok AND i.action = 'upsert'
         AND NOT EXISTS (SELECT 1 FROM coach_reviews r WHERE r.coach = i.coach AND r."user" = i.uid)
       RETURNING id
     ),
     upd AS (
       UPDATE coach_reviews r SET
         rating = i.rating, comment = nullif(i.comment, ''), status = 'published',
         reviewer_name = (SELECT coalesce(nullif(trim(u.first_name), ''), 'DinkMatch user') ||
           CASE WHEN nullif(trim(coalesce(u.last_name, '')), '') IS NULL THEN ''
                ELSE ' ' || upper(left(trim(u.last_name), 1)) || '.' END
          FROM directus_users u WHERE u.id = i.uid),
         date_updated = now()
       FROM input i
       WHERE r.coach = i.coach AND r."user" = i.uid AND i.ok AND i.action = 'upsert'
         AND NOT EXISTS (SELECT 1 FROM ins)
       RETURNING r.id
     ),
     del AS (
       DELETE FROM coach_reviews r USING input i
       WHERE r.coach = i.coach AND r."user" = i.uid AND i.ok AND i.action = 'delete'
       RETURNING r.id
     )
     SELECT (SELECT count(*) FROM ins) AS inserted,
            (SELECT count(*) FROM upd) AS updated,
            (SELECT count(*) FROM del) AS deleted`,
    [T('decide.writeJson')]),
};
// separate op = new statement snapshot → sees the review write above
const revSyncAgg = {
  name: 'sync_agg', key: 'sync_agg', type: 'likha_sql',
  options: sql(
    `WITH input AS (
       SELECT * FROM jsonb_to_record(?::jsonb) AS x(uid uuid, coach uuid, ok boolean)
     ),
     agg AS (
       UPDATE coach_profiles cp SET
         review_count = stats.cnt,
         rating_avg = stats.avg,
         date_updated = now()
       FROM input i, (
         -- COALESCE to 0 (not null): unrated coaches must sink below rated
         -- ones in ORDER BY rating_avg DESC — Postgres sorts NULLs first in
         -- DESC, which would put no-review coaches on top
         SELECT count(*)::int AS cnt, COALESCE(round(avg(rating)::numeric, 2), 0) AS avg
         FROM coach_reviews
         WHERE coach = (SELECT coach FROM input) AND status = 'published'
       ) stats
       WHERE cp.id = i.coach AND i.ok
       RETURNING cp.id, stats.cnt, stats.avg
     )
     SELECT cnt AS review_count, avg AS rating_avg FROM agg`,
    [T('decide.writeJson')]),
};

const revRespond = {
  name: 'respond', key: 'respond', type: 'exec',
  options: { code: `module.exports = async function(data) {
    if (!data.decide.ok) return { ok: false, error: data.decide.error };
    const rows = Array.isArray(data.write_review && data.write_review.rows) ? data.write_review.rows : [];
    const row = rows[0] || {};
    const wrote = Number(row.inserted) + Number(row.updated) + Number(row.deleted);
    if (!wrote) return { ok: false, error: 'Nothing changed' };
    const aggRows = Array.isArray(data.sync_agg && data.sync_agg.rows) ? data.sync_agg.rows : [];
    const agg = aggRows[0] || {};
    return {
      ok: true,
      review_count: Number(agg.review_count) || 0,
      rating_avg: agg.rating_avg === null || agg.rating_avg === undefined ? null : Number(agg.rating_avg),
    };
  };` },
};

const FLOWS = [
  {
    name: 'coach_profile_save', icon: 'save',
    description: 'Owner upsert of coach profile + area index — webhook, auth required. Contract: 200 + {ok,error?}',
    options: { method: 'POST', async: false },
    ops: [saveValidate, saveReadCurrent, saveDecide, saveWrite, saveRespond],
  },
  {
    name: 'coach_profile_unpublish', icon: 'visibility_off',
    description: 'Owner unpublishes their live coach profile — webhook, auth required. Contract: 200 + {ok,error?}',
    options: { method: 'POST', async: false },
    ops: [unpubValidate, unpubWrite, unpubRespond],
  },
  {
    name: 'coach_review_submit', icon: 'star',
    description: 'Upsert/delete own review + recompute coach aggregates — webhook, auth required. Contract: 200 + {ok,error?}',
    options: { method: 'POST', async: false },
    ops: [revValidate, revReadCoach, revDecide, revWrite, revSyncAgg, revRespond],
  },
];

async function main() {
  const existing = await api('GET', '/flows?limit=-1&fields=id,name');
  const byName = new Map(existing.map((f) => [f.name, f.id]));
  const flowIds = {};
  for (const spec of FLOWS) {
    if (byName.has(spec.name)) {
      const old = await api('GET', `/flows/${byName.get(spec.name)}?fields=*,operations.id`);
      for (const op of old.operations || []) {
        try { await api('DELETE', `/operations/${op.id}`); } catch {}
      }
      await api('DELETE', `/flows/${byName.get(spec.name)}`);
      console.log(`- ${spec.name} rebuilt`);
    }
    const flow = await api('POST', '/flows', {
      name: spec.name, icon: spec.icon, description: spec.description,
      status: 'active', trigger: 'webhook', accountability: 'all',
      options: spec.options,
    });
    const fid = flow.id;
    let prevId = null;
    const opIds = [];
    for (let i = spec.ops.length - 1; i >= 0; i--) {
      const o = spec.ops[i];
      const op = await api('POST', '/operations', {
        flow: fid, name: o.name, key: o.key, type: o.type,
        position_x: 30 + i * 20, position_y: 10,
        options: o.options, resolve: prevId, reject: null,
      });
      prevId = op.id;
      opIds.unshift(op.id);
    }
    await api('PATCH', `/flows/${fid}`, { operation: opIds[0] });
    console.log(`+ ${spec.name} (${spec.ops.length} ops) — /flows/trigger/${fid}`);
    flowIds[spec.name] = fid;
  }

  // publish endpoints into the coach_settings singleton so clients can
  // discover them at runtime (same pattern as dupr_settings flow urls)
  const url = (name) => `${BASE}/flows/trigger/${flowIds[name]}`;
  const payload = {
    save_flow_url: url('coach_profile_save'),
    unpublish_flow_url: url('coach_profile_unpublish'),
    review_flow_url: url('coach_review_submit'),
  };
  try {
    // singletons expose PATCH/PUT on /items/<collection> — POST 404s once created
    const cur = await api('GET', '/items/coach_settings');
    if (cur && cur.id) {
      await api('PATCH', '/items/coach_settings', payload);
    } else {
      await api('POST', '/items/coach_settings', payload);
    }
    console.log('coach_settings URLs published');
  } catch (e) {
    console.log('! coach_settings update failed:', e.message);
  }
  console.log('done');
}
main().catch((e) => { console.error('FATAL', e); process.exit(1); });
