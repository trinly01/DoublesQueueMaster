/**
 * Coach-directory scenario simulation — exercises flows + permissions
 * against the LIVE Directus instance. coach_* collections only.
 *
 * Usage: node scripts/test-coaching-scenarios.mjs
 * Env: BOOKING_ADMIN_TOKEN (admin bearer), BOOKING_TEST_PASSWORD (test accounts)
 *
 * Prints PASS/FAIL per check + a summary. Fixtures (two Player users, one
 * coach profile) are idempotent — re-runnable.
 *
 * Flow contract (verified): webhook flows ALWAYS return HTTP 200 — check
 * body.ok, never the status. Failures are {ok:false,error}.
 */
try { process.loadEnvFile(new URL('../.env', import.meta.url)); } catch { /* .env optional — vars may come from the shell */ }
const TOKEN = process.env.BOOKING_ADMIN_TOKEN;
if (!TOKEN) throw new Error('BOOKING_ADMIN_TOKEN is not set — copy .env.example to .env and fill it in');
const PASSW = process.env.BOOKING_TEST_PASSWORD;
if (!PASSW) throw new Error('BOOKING_TEST_PASSWORD is not set');
const BASE = 'https://api.dinkmatch.club';
const ROLE_PLAYER = '2f2b5b78-25ed-4f65-8fe3-0549b4d3a72c';

const COACH_EMAIL = 'coach-fixture@test.dinkmatch.club';
const REVIEWER_EMAIL = 'reviewer-fixture@test.dinkmatch.club';
const MAKATI = { code: '1380300000', name: 'Makati City', provinceCode: '1300000000', provinceName: 'Metro Manila' };
const TAGUIG = { code: '1381500000', name: 'Taguig City', provinceCode: '1300000000', provinceName: 'Metro Manila' };
const CEBU = { code: '0730600000', name: 'Cebu City', provinceCode: '0721700000', provinceName: 'Cebu' };

let pass = 0, fail = 0; const failures = [];
function check(name, cond, detail = '') {
  if (cond) { pass++; console.log(`  PASS  ${name}`); }
  else { fail++; failures.push(name); console.log(`  FAIL  ${name}  ${detail}`); }
}
async function api(method, path, body, token = TOKEN, raw = false) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = token;
  const res = await fetch(`${BASE}${path}`, {
    method, headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch { json = { raw: text }; }
  if (raw) return { status: res.status, json };
  if (!res.ok) {
    const msg = json?.errors?.[0]?.message || text.slice(0, 200);
    const err = new Error(`${method} ${path} → ${res.status}: ${msg}`);
    err.status = res.status; err.body = json; throw err;
  }
  return json?.data ?? json;
}
async function login(email) {
  const r = await api('POST', '/auth/login', { email, password: PASSW }, null, true);
  if (r.status !== 200) throw new Error(`login ${email} → ${r.status}`);
  return 'Bearer ' + r.json.data.access_token;
}
async function ensureUser(email, first, last) {
  const found = await api('GET', `/users?filter[email][_eq]=${encodeURIComponent(email)}&fields=id,email,role`, null, TOKEN);
  let usr = Array.isArray(found) ? found[0] : null;
  if (!usr) {
    usr = await api('POST', '/users', { email, password: PASSW, first_name: first, last_name: last }, TOKEN);
    console.log(`   + user ${email} id=${usr.id}`);
  }
  if (usr.role !== ROLE_PLAYER) {
    await api('PATCH', `/users/${usr.id}`, { role: ROLE_PLAYER }, TOKEN);
  }
  return usr.id;
}
async function flowUrl(key) {
  const s = await api('GET', '/items/coach_settings', null, TOKEN);
  return s[key];
}
async function callFlow(url, body, token) {
  return api('POST', url.replace(BASE, ''), body, token, true);
}

// Valid complete profile payload
function fullPayload(areas) {
  return {
    display_name: 'Fixture Coach',
    headline: 'Test coach for scenarios',
    bio: 'A coach fixture bio — long enough to be meaningful for testing.',
    credentials: 'Fixture Certified Level 1\n5 years coaching',
    contact_phone: '09170000099',
    contact_email: 'coach-fixture@test.dinkmatch.club',
    accepting_students: true,
    areas,
  };
}

async function main() {
  console.log('== FIXTURES ==');
  const coachUid = await ensureUser(COACH_EMAIL, 'Fixture', 'Coach');
  const reviewerUid = await ensureUser(REVIEWER_EMAIL, 'Ria', 'Reviewer');
  const coachTok = await login(COACH_EMAIL);
  const reviewerTok = await login(REVIEWER_EMAIL);
  console.log(`   coach=${coachUid} reviewer=${reviewerUid}`);

  // deterministic starting state: profile (if any) back to draft —
  // earlier runs may have left it published/unpublished
  const resetRows = await api('GET', `/items/coach_profiles?filter[user][_eq]=${coachUid}&fields=id,status`, null, TOKEN);
  if (resetRows.length) {
    await api('PATCH', `/items/coach_profiles/${resetRows[0].id}`, { status: 'draft' }, TOKEN);
    console.log('   fixture reset to draft');
  }

  const saveUrl = await flowUrl('save_flow_url');
  const unpublishUrl = await flowUrl('unpublish_flow_url');
  const reviewUrl = await flowUrl('review_flow_url');
  check('F0 settings expose flow urls', !!(saveUrl && unpublishUrl && reviewUrl));

  // ---- write-path security ----
  console.log('\n== DIRECT WRITE BLOCKS ==');
  const direct1 = await api('POST', '/items/coach_profiles', { display_name: 'hack' }, coachTok, true);
  check('W1 player cannot POST coach_profiles directly', direct1.status === 403, `got ${direct1.status}`);
  const direct2 = await api('POST', '/items/coach_area_index', { area_code: 'x' }, coachTok, true);
  check('W2 player cannot POST coach_area_index directly', direct2.status === 403, `got ${direct2.status}`);
  const direct3 = await api('POST', '/items/coach_reviews', { rating: 5 }, reviewerTok, true);
  check('W3 player cannot POST coach_reviews directly', direct3.status === 403, `got ${direct3.status}`);
  const direct4 = await api('POST', saveUrl.replace(BASE, ''), fullPayload([MAKATI]), null, true);
  check('W4 guest cannot call save flow', direct4.json?.ok === false, `got ${direct4.status} ${JSON.stringify(direct4.json).slice(0,100)}`);

  // ---- save flow ----
  console.log('\n== PROFILE SAVE FLOW ==');
  const save1 = await callFlow(saveUrl, { ...fullPayload([MAKATI, TAGUIG]), action: 'save' }, coachTok);
  check('S1 save draft succeeds', save1.json?.ok === true && save1.json.id, `got ${save1.status} ${JSON.stringify(save1.json).slice(0, 150)}`);
  check('S2 draft status', save1.json.status === 'draft', save1.json.status);
  check('S3 areas indexed', save1.json.areas_indexed === 2, `indexed=${save1.json.areas_indexed}`);

  const idxRows = await api('GET', `/items/coach_area_index?filter[coach][user][_eq]=${coachUid}`, null, TOKEN);
  check('S4 index rows match areas', idxRows.length === 2 && idxRows.every((r) => r.province_code === '1300000000'), (JSON.stringify(idxRows.map((r) => r.area_code)) || ''));

  // re-save with different areas → index replaced, not duplicated
  const save2 = await callFlow(saveUrl, { ...fullPayload([MAKATI, CEBU]), action: 'save' }, coachTok);
  check('S5 re-save succeeds', save2.json?.ok === true, `got ${save2.status}`);
  const idxRows2 = await api('GET', `/items/coach_area_index?filter[coach][user][_eq]=${coachUid}`, null, TOKEN);
  check('S6 index replaced not duplicated', idxRows2.length === 2, `rows=${idxRows2.length}`);
  check('S7 index reflects new areas', idxRows2.some((r) => r.area_code === CEBU.code), (JSON.stringify(idxRows2.map((r) => r.area_code)) || ''));

  // validation: incomplete submit
  const bad = await callFlow(saveUrl, { display_name: 'X', areas: [], action: 'submit' }, coachTok);
  check('S8 incomplete submit rejected', bad.json?.ok === false, `got ${bad.status} ${JSON.stringify(bad.json).slice(0,100)}`);
  const badAreas = await callFlow(saveUrl, { ...fullPayload([MAKATI]), areas: Array(11).fill(MAKATI), action: 'save' }, coachTok);
  check('S9 >10 areas rejected', badAreas.json?.ok === false, `got ${badAreas.status}`);

  // ---- visibility gates before publish ----
  console.log('\n== VISIBILITY GATES (pre-publish) ==');
  const guestListPre = await api('GET', '/items/coach_profiles?limit=-1&fields=id,display_name,slug', null, null, true);
  const preRows = Array.isArray(guestListPre.json?.data) ? guestListPre.json.data : [];
  check('V1 guest cannot see draft profile', !preRows.some((r) => r.display_name === 'Fixture Coach'), `rows=${preRows.length}`);
  const ownRead = await api('GET', `/items/coach_profiles?filter[user][_eq]=${coachUid}&fields=id,status,contact_phone`, null, coachTok, true);
  const ownRows = ownRead.json?.data || [];
  check('V2 owner can read own draft incl contact', ownRows.length === 1 && ownRows[0].contact_phone === '09170000099', JSON.stringify(ownRows).slice(0, 150));
  const otherRead = await api('GET', `/items/coach_profiles?filter[user][_eq]=${coachUid}`, null, reviewerTok, true);
  check('V3 other player cannot see someone else draft', (otherRead.json?.data || []).length === 0, `rows=${(otherRead.json?.data || []).length}`);

  // ---- submit flow ----
  console.log('\n== SUBMIT ==');
  const sub = await callFlow(saveUrl, { ...fullPayload([MAKATI, TAGUIG]), action: 'submit' }, coachTok);
  check('U1 submit succeeds → published (auto-approved)', sub.json?.ok === true && sub.json.status === 'published', `got ${sub.status} ${sub.json.status} ${JSON.stringify(sub.json).slice(0,120)}`);
  check('U2 slug minted', typeof sub.json.slug === 'string' && sub.json.slug.length > 8, sub.json.slug);
  const slug = sub.json.slug;

  // auto-approved — no admin step; just resolve the profile id
  const profRows = await api('GET', `/items/coach_profiles?filter[user][_eq]=${coachUid}&fields=id`, null, TOKEN);
  const profId = profRows[0].id;

  // ---- public read surface ----
  console.log('\n== PUBLIC READ (guest) ==');
  const pubQ = '/items/coach_profiles?filter[status][_eq]=published&fields=id,slug,display_name,areas,review_count,rating_avg&limit=5&meta=filter_count';
  const guestList = await api('GET', pubQ, null, null, true);
  const gRows = guestList.json?.data || [];
  const mine = gRows.find((r) => r.slug === slug);
  check('P1 guest sees published profile', !!mine, `rows=${gRows.length}`);
  check('P2 meta filter_count present', typeof guestList.json?.meta?.filter_count === 'number', JSON.stringify(guestList.json?.meta || ''));
  check('P3 areas json present', Array.isArray(mine?.areas) && mine.areas.length === 2, (JSON.stringify(mine?.areas) || '').slice(0, 120));

  const guestContact = await api('GET', `/items/coach_profiles/${profId}?fields=id,contact_phone,contact_email`, null, null, true);
  const gcData = guestContact.json?.data;
  const contactLeaked = gcData && (gcData.contact_phone || gcData.contact_email);
  check('P4 guest NEVER receives contact fields', !contactLeaked, (JSON.stringify(gcData) || '').slice(0, 150));

  // user relation: guests read safe coach user fields
  const relQ = `/items/coach_profiles/${profId}?fields=user.first_name,user.last_name,user.rating,user.dupr_id,user.avatar`;
  const relRead = await api('GET', relQ, null, null, true);
  const relUser = relRead.json?.data?.user;
  check('P5 guest reads coach user safe fields', !!relUser && typeof relUser === 'object' && 'first_name' in relUser, (JSON.stringify(relUser) || '').slice(0, 150) + ' status=' + relRead.status);
  const emailLeak = relUser && typeof relUser === 'object' && 'email' in relUser;
  check('P6 user relation never exposes email', !emailLeak, (JSON.stringify(relUser) || '').slice(0, 150));

  // guests cannot read non-coach users
  const nonCoach = await api('GET', `/users?filter[email][_eq]=${encodeURIComponent(REVIEWER_EMAIL)}&fields=id,first_name`, null, null, true);
  const ncRows = nonCoach.json?.data || [];
  check('P7 guest cannot read non-coach user records', ncRows.length === 0, `rows=${ncRows.length} status=${nonCoach.status}`);

  // area index filtering — the paginated directory query shape
  console.log('\n== AREA INDEX FILTERING ==');
  const mmFilter = '/items/coach_profiles?filter[status][_eq]=published&filter[area_index][province_code][_eq]=1300000000&fields=id,slug&limit=24&meta=filter_count';
  const mmRes = await api('GET', mmFilter, null, null, true);
  check('A1 metro manila filter finds coach', (mmRes.json?.data || []).some((r) => r.slug === slug), `rows=${(mmRes.json?.data || []).length} status=${mmRes.status}`);
  const cebuFilter = `/items/coach_profiles?filter[status][_eq]=published&filter[area_index][area_code][_eq]=${CEBU.code}&fields=id,slug&limit=24`;
  const cebuRes = await api('GET', cebuFilter, null, null, true);
  check('A2 cebu filter excludes mm-only coach', !(cebuRes.json?.data || []).some((r) => r.slug === slug), `rows=${(cebuRes.json?.data || []).length}`);
  const makatiFilter = `/items/coach_profiles?filter[status][_eq]=published&filter[area_index][area_code][_eq]=${MAKATI.code}&fields=id,slug&limit=24`;
  const makatiRes = await api('GET', makatiFilter, null, null, true);
  check('A3 makati filter includes coach', (makatiRes.json?.data || []).some((r) => r.slug === slug), `rows=${(makatiRes.json?.data || []).length}`);

  // logged-in contact access
  console.log('\n== LOGGED-IN CONTACT ACCESS ==');
  const playerContact = await api('GET', `/items/coach_profiles/${profId}?fields=id,contact_phone,contact_email`, null, reviewerTok, true);
  const pcData = playerContact.json?.data;
  check('L1 logged-in user reads contact fields', pcData?.contact_phone === '09170000099' && pcData?.contact_email === 'coach-fixture@test.dinkmatch.club', JSON.stringify(pcData).slice(0, 150));

  // ---- reviews ----
  console.log('\n== REVIEWS ==');
  const selfReview = await callFlow(reviewUrl, { coachId: profId, rating: 5, comment: 'self' }, coachTok);
  check('R1 self-review blocked', selfReview.json?.ok === false, `got ${selfReview.status} ${JSON.stringify(selfReview.json).slice(0, 120)}`);
  const guestReview = await callFlow(reviewUrl, { coachId: profId, rating: 5 }, null);
  check('R2 guest review blocked', guestReview.json?.ok === false, `got ${guestReview.status}`);

  // pollution-tolerant: real users review this fixture in production, so assertions
  // are delta-based. start deterministic — remove any prior row from OUR reviewer.
  await callFlow(reviewUrl, { coachId: profId, action: 'delete' }, reviewerTok);
  const baseProf = await api('GET', `/items/coach_profiles/${profId}?fields=review_count,rating_avg`, null, TOKEN);
  const C0 = Number(baseProf.review_count) || 0;
  const A0 = Number(baseProf.rating_avg) || 0;
  const close = (a, b) => Math.abs(Number(a) - b) < 0.001;
  const avgAfter = (rating) => (A0 * C0 + rating) / (C0 + 1);

  const rev1 = await callFlow(reviewUrl, { coachId: profId, rating: 4, comment: 'Solid fundamentals coaching.' }, reviewerTok);
  check('R3 review submit succeeds', rev1.json?.ok === true, `got ${rev1.status} ${JSON.stringify(rev1.json).slice(0, 150)}`);
  check('R4 aggregates computed', rev1.json.review_count === C0 + 1 && close(rev1.json.rating_avg, avgAfter(4)), `count=${rev1.json.review_count} (base ${C0}) avg=${rev1.json.rating_avg} want~${avgAfter(4).toFixed(3)}`);

  const rev2 = await callFlow(reviewUrl, { coachId: profId, rating: 5, comment: 'Updated: even better.' }, reviewerTok);
  check('R5 second submit updates not duplicates', rev2.json?.ok === true && rev2.json.review_count === C0 + 1 && close(rev2.json.rating_avg, avgAfter(5)), `count=${rev2.json.review_count} avg=${rev2.json.rating_avg}`);
  const allRevs = await api('GET', `/items/coach_reviews?filter[coach][_eq]=${profId}`, null, TOKEN);
  const riaRows = allRevs.filter((r) => r.reviewer_name === 'Ria R.');
  check('R6 exactly one review row per user', riaRows.length === 1, `ria rows=${riaRows.length} total=${allRevs.length}`);
  check('R7 reviewer_name privacy shape', /^Ria R\.$/.test(riaRows[0]?.reviewer_name || ''), riaRows[0]?.reviewer_name);

  const profAfter = await api('GET', `/items/coach_profiles/${profId}?fields=review_count,rating_avg`, null, TOKEN);
  check('R8 denormalized aggregates on profile', profAfter.review_count === C0 + 1 && close(profAfter.rating_avg, avgAfter(5)), JSON.stringify(profAfter));

  // guest read of review: reviewer_name yes. Real client field list (no user) —
  // then prove the user field is entirely forbidden for guests (whole query 403s)
  const guestRev = await api('GET', `/items/coach_reviews?filter[coach][_eq]=${profId}&fields=id,reviewer_name,rating,comment`, null, null, true);
  const gRev = (guestRev.json?.data || []).find((r) => r.reviewer_name === 'Ria R.');
  check('R9 guest reads review content', !!gRev && gRev.rating === 5, (JSON.stringify(gRev) || '').slice(0, 150));
  const guestRevUser = await api('GET', `/items/coach_reviews?filter[coach][_eq]=${profId}&fields=id,user`, null, null, true);
  const userForbidden = guestRevUser.status === 403 || ((guestRevUser.json?.data || [])[0] && !(guestRevUser.json.data[0].user));
  check('R10 guest cannot see reviewer user id', !!userForbidden, `status=${guestRevUser.status}`);
  const playerRev = await api('GET', `/items/coach_reviews?filter[coach][_eq]=${profId}&fields=id,user,rating`, null, reviewerTok, true);
  const pRev = (playerRev.json?.data || []).find((r) => r.user === reviewerUid);
  check('R11 player sees user id (own-review detection)', !!pRev, (JSON.stringify(pRev) || ''));

  const revDel = await callFlow(reviewUrl, { coachId: profId, action: 'delete' }, reviewerTok);
  check('R12 delete own review', revDel.json?.ok === true && revDel.json.review_count === C0, `got ${revDel.status} count=${revDel.json?.review_count} want=${C0}`);
  const profAfterDel = await api('GET', `/items/coach_profiles/${profId}?fields=review_count,rating_avg`, null, TOKEN);
  check('R13 aggregates return to baseline', profAfterDel.review_count === C0 && close(profAfterDel.rating_avg, C0 ? A0 : 0), JSON.stringify(profAfterDel));
  // restore a review for fixture completeness
  await callFlow(reviewUrl, { coachId: profId, rating: 4, comment: 'Restored fixture review.' }, reviewerTok);

  // ---- unpublish ----
  console.log('\n== UNPUBLISH ==');
  const unpub = await callFlow(unpublishUrl, {}, coachTok);
  check('X1 unpublish succeeds', unpub.json?.ok === true && unpub.json.status === 'unpublished', `got ${unpub.status} ${JSON.stringify(unpub.json).slice(0,100)}`);
  const guestGone = await api('GET', `/items/coach_profiles?filter[slug][_eq]=${slug}&fields=id`, null, null, true);
  check('X2 guest no longer sees profile', (guestGone.json?.data || []).length === 0, `rows=${(guestGone.json?.data || []).length}`);
  const unpub2 = await callFlow(unpublishUrl, {}, coachTok);
  check('X3 double unpublish errors cleanly', unpub2.json?.ok === false, `got ${unpub2.status}`);

  // end state: draft — the suite resets to draft at the start anyway, and a
  // published fixture pollutes the real production directory next to actual
  // coaches. Real coaches exist now, so no UI-dev reason to keep it listed.
  await api('PATCH', `/items/coach_profiles/${profId}`, { status: 'draft' }, TOKEN);
  console.log('   fixture reset to draft (keeps the production directory clean)');

  console.log(`\n== SUMMARY: ${pass} passed, ${fail} failed ==`);
  if (failures.length) { console.log('failures:', failures.join(' | ')); process.exit(1); }
}
main().catch((e) => { console.error('FATAL', e); process.exit(1); });
