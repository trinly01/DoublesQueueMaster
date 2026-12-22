/**
 * Coach directory data layer — Directus queries + flow calls.
 *
 * Contracts (verified by scripts/test-coaching-scenarios.mjs):
 *  - Guests must NEVER request contact fields or `user` on reviews —
 *    Directus 403s the whole query, it does not strip fields. Contact
 *    details are a separate auth-only fetch.
 *  - Flows ALWAYS return HTTP 200 — check body.ok, never the status.
 *  - Directus decimal fields come back as strings ("4.00000").
 */
import 'src/css/book.scss';
import 'src/css/coach.scss';
import { LocalStorage } from 'quasar';
import { likhaClient, LIKHA_URL } from 'src/services/likhaClient';
import { readItems, readMe } from '@likha-erp/likha-sdk';
import {
  buildCoachListQuery,
  type CoachArea,
  type CoachListParams,
} from 'src/utils/coachHelpers';

// ---------- types ----------
export interface CoachUserPublic {
  id: string;
  first_name: string | null;
  last_name: string | null;
  avatar: string | null;
  rating: number | null;
  dupr_id: string | null;
  dupr_singles_rating: number | null;
  dupr_doubles_rating: number | null;
  last_payment?: string | null;
}

export interface CoachProfileRow {
  id: string;
  user: string | CoachUserPublic;
  slug: string | null;
  status?: string;
  display_name: string | null;
  headline: string | null;
  bio: string | null;
  credentials: string | null;
  accepting_students: boolean;
  areas: CoachArea[] | null;
  review_count: number;
  rating_avg: string | number | null;
  published_at: string | null;
  date_created?: string | null;
  contact_phone?: string | null;
  contact_email?: string | null;
  submitted_at?: string | null;
  rejection_reason?: string | null;
}

export interface CoachReviewRow {
  id: string;
  coach: string;
  user?: string;
  reviewer_name: string;
  rating: number;
  comment: string | null;
  date_created: string | null;
}

export interface CoachListResult {
  rows: CoachProfileRow[];
  total: number;
}

type ReqOp = Parameters<typeof likhaClient.request>[0];
async function req<T>(op: ReqOp): Promise<T> {
  return (await likhaClient.request(op)) as T;
}

function authHeaders(): Record<string, string> {
  try {
    const data = LocalStorage.getItem('likha-data') as { access_token?: string } | null;
    if (data?.access_token) return { Authorization: `Bearer ${data.access_token}` };
  } catch {
    // ignore
  }
  return {};
}

// ---------- settings (flow endpoint discovery) ----------
export interface CoachSettings {
  save_flow_url: string;
  unpublish_flow_url: string;
  review_flow_url: string;
}
let settingsCache: CoachSettings | null = null;
export async function fetchCoachSettings(force = false): Promise<CoachSettings | null> {
  if (settingsCache && !force) return settingsCache;
  try {
    // singleton collection — plain GET returns the one row; raw fetch keeps
    // this consistent with the directory query (SDK drops meta/context)
    const res = await fetch(
      `${LIKHA_URL}/items/coach_settings?fields[]=save_flow_url&fields[]=unpublish_flow_url&fields[]=review_flow_url`,
      { headers: { ...authHeaders() } },
    );
    if (!res.ok) return settingsCache;
    const json = (await res.json()) as { data?: CoachSettings | CoachSettings[] };
    const first = Array.isArray(json.data) ? json.data[0] : json.data;
    if (first?.save_flow_url) settingsCache = first;
  } catch {
    // non-fatal — callers surface "Service unavailable"
  }
  return settingsCache;
}

// ---------- guest-safe DUPR helpers ----------
// useDupr.fetchSettings requests the full dupr_settings field list, which
// 403s for guests — public coach pages use this narrower read instead.
export interface PublicDuprSettings {
  hide_internal_rating: boolean;
  ratings_flow_url: string | null;
  environment: string | null;
}
let duprSettingsCache: PublicDuprSettings | null = null;
export async function fetchPublicDuprSettings(): Promise<PublicDuprSettings | null> {
  if (duprSettingsCache) return duprSettingsCache;
  try {
    const rows = await req<unknown>(
      readItems('dupr_settings', {
        fields: ['hide_internal_rating', 'ratings_flow_url', 'environment'],
        limit: 1,
      } as never),
    );
    const first = Array.isArray(rows) ? (rows[0] as PublicDuprSettings) : null;
    if (first) duprSettingsCache = first;
  } catch {
    // non-fatal — pages degrade to projection-only ratings
  }
  return duprSettingsCache;
}

export interface LiveDuprRating {
  singles: number | null;
  doubles: number | null;
}

/**
 * Live DUPR rating backfill — same public-accountability flow useDupr uses,
 * callable by guests. Projected directus_users.dupr_*_rating fields are only
 * populated for a minority of users, so pages call this for visible rows.
 */
export async function fetchLiveDuprRatings(duprIds: string[]): Promise<Record<string, LiveDuprRating>> {
  const settings = await fetchPublicDuprSettings();
  if (!settings?.ratings_flow_url) return {};
  const ids = [...new Set(duprIds.filter(Boolean))];
  if (!ids.length) return {};
  try {
    const res = await fetch(settings.ratings_flow_url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify({ duprIds: ids }),
    });
    const data = (await res.json()) as { ratings?: Record<string, LiveDuprRating> };
    return data?.ratings ?? {};
  } catch {
    return {};
  }
}

// ---------- directory ----------
const LIST_FIELDS = [
  'id', 'slug', 'display_name', 'headline', 'accepting_students',
  'areas', 'review_count', 'rating_avg', 'published_at',
  'user.first_name', 'user.last_name', 'user.avatar', 'user.rating',
  'user.dupr_id', 'user.dupr_singles_rating', 'user.dupr_doubles_rating', 'user.last_payment',
];

export async function fetchCoachesPage(params: CoachListParams): Promise<CoachListResult> {
  const q = buildCoachListQuery(params);
  const usp = new URLSearchParams();
  for (const f of LIST_FIELDS) usp.append('fields[]', f);
  usp.set('filter[status][_eq]', 'published');
  const areaIdx = q.filter.area_index as
    | { area_code?: { _eq: string }; province_code?: { _eq: string } }
    | undefined;
  if (areaIdx?.area_code) usp.set('filter[area_index][area_code][_eq]', areaIdx.area_code._eq);
  else if (areaIdx?.province_code) usp.set('filter[area_index][province_code][_eq]', areaIdx.province_code._eq);
  const userFilter = q.filter.user as { last_payment?: { _gte: string } } | undefined;
  if (userFilter?.last_payment) {
    usp.set('filter[user][last_payment][_gte]', userFilter.last_payment._gte);
  }
  const ors = q.filter._or as Record<string, { _icontains: string }>[] | undefined;
  if (ors) {
    ors.forEach((clause, i) => {
      const field = Object.keys(clause)[0];
      usp.set(`filter[_or][${i}][${field}][_icontains]`, clause[field]._icontains);
    });
  }
  q.sort.forEach((s) => usp.append('sort[]', s));
  usp.set('page', String(q.page));
  usp.set('limit', String(q.limit));
  usp.set('meta', 'filter_count');
  try {
    const res = await fetch(`${LIKHA_URL}/items/coach_profiles?${usp.toString()}`, {
      headers: { ...authHeaders() },
    });
    if (!res.ok) return { rows: [], total: 0 };
    const json = (await res.json()) as { data?: CoachProfileRow[]; meta?: { filter_count?: number } };
    return {
      rows: json.data ?? [],
      total: json.meta?.filter_count ?? json.data?.length ?? 0,
    };
  } catch {
    return { rows: [], total: 0 };
  }
}

// ---------- detail ----------
export async function fetchCoachBySlug(slug: string): Promise<CoachProfileRow | null> {
  const rows = await req<unknown>(
    readItems('coach_profiles', {
      fields: [
        'id', 'slug', 'display_name', 'headline', 'bio', 'credentials',
        'accepting_students', 'areas', 'review_count', 'rating_avg', 'published_at',
        'user.id', 'user.first_name', 'user.last_name', 'user.avatar', 'user.rating',
        'user.dupr_id', 'user.dupr_singles_rating', 'user.dupr_doubles_rating', 'user.last_payment',
      ],
      filter: { slug: { _eq: slug }, status: { _eq: 'published' } },
      limit: 1,
    } as never),
  );
  const list = Array.isArray(rows) ? rows : [];
  return (list[0] as CoachProfileRow) ?? null;
}

/**
 * Auth-only contact fetch — NEVER call for guests. Guests don't have the
 * fields in their whitelist, so the query would 403 and — more importantly
 * — the server correctly never emits contact data to them.
 */
export async function fetchCoachContact(id: string): Promise<{ contact_phone: string | null; contact_email: string | null } | null> {
  const rows = await req<unknown>(
    readItems('coach_profiles', {
      fields: ['id', 'contact_phone', 'contact_email'],
      filter: { id: { _eq: id } },
      limit: 1,
    } as never),
  );
  const list = Array.isArray(rows) ? rows : [];
  return (list[0] as { contact_phone: string | null; contact_email: string | null }) ?? null;
}

// ---------- reviews ----------
export async function fetchCoachReviews(coachId: string, includeUser: boolean): Promise<CoachReviewRow[]> {
  const fields = ['id', 'coach', 'reviewer_name', 'rating', 'comment', 'date_created'];
  if (includeUser) fields.push('user');
  const rows = await req<unknown>(
    readItems('coach_reviews', {
      fields,
      filter: { coach: { _eq: coachId } },
      sort: ['-date_created'],
      limit: 100,
    } as never),
  );
  return (Array.isArray(rows) ? rows : []) as CoachReviewRow[];
}

// ---------- owner profile ----------
export async function fetchMyCoachProfile(): Promise<CoachProfileRow | null> {
  const me = await req<{ id: string }>(readMe() as never);
  if (!me?.id) return null;
  const rows = await req<unknown>(
    readItems('coach_profiles', {
      fields: [
        'id', 'user', 'slug', 'status', 'display_name', 'headline', 'bio', 'credentials',
        'accepting_students', 'areas', 'contact_phone', 'contact_email',
        'review_count', 'rating_avg', 'submitted_at', 'published_at', 'rejection_reason',
      ],
      filter: { user: { _eq: me.id } },
      limit: 1,
    } as never),
  );
  const list = Array.isArray(rows) ? rows : [];
  return (list[0] as CoachProfileRow) ?? null;
}

// ---------- flow calls (contract: 200 + {ok,error?...} — never trust status) ----------
export interface FlowResult {
  ok: boolean;
  error?: string;
  [key: string]: unknown;
}

async function callFlow(url: string, body: unknown): Promise<FlowResult> {
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify(body),
    });
    const json = (await res.json().catch(() => ({}))) as FlowResult;
    if (typeof json.ok !== 'boolean') {
      return { ok: false, error: 'Unexpected server response — please try again' };
    }
    return json;
  } catch {
    return { ok: false, error: 'Network error — please try again' };
  }
}

export interface CoachSavePayload {
  display_name: string;
  headline: string;
  bio: string;
  credentials: string;
  contact_phone: string;
  contact_email: string;
  accepting_students: boolean;
  areas: CoachArea[];
}

export async function saveCoachProfile(payload: CoachSavePayload, action: 'save' | 'submit'): Promise<FlowResult> {
  const settings = await fetchCoachSettings();
  if (!settings?.save_flow_url) return { ok: false, error: 'Service unavailable' };
  return callFlow(settings.save_flow_url, { ...payload, action });
}

export async function unpublishCoachProfile(): Promise<FlowResult> {
  const settings = await fetchCoachSettings();
  if (!settings?.unpublish_flow_url) return { ok: false, error: 'Service unavailable' };
  return callFlow(settings.unpublish_flow_url, {});
}

export async function submitCoachReview(
  coachId: string,
  rating: number,
  comment: string,
): Promise<FlowResult> {
  const settings = await fetchCoachSettings();
  if (!settings?.review_flow_url) return { ok: false, error: 'Service unavailable' };
  return callFlow(settings.review_flow_url, { coachId, rating, comment, action: 'upsert' });
}

export async function deleteCoachReview(coachId: string): Promise<FlowResult> {
  const settings = await fetchCoachSettings();
  if (!settings?.review_flow_url) return { ok: false, error: 'Service unavailable' };
  return callFlow(settings.review_flow_url, { coachId, action: 'delete' });
}
