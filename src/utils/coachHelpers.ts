/**
 * Pure helpers for the coach directory — no Directus/Vue dependencies,
 * unit-tested in coachHelpers.spec.ts.
 */

export interface CoachArea {
  code: string;
  name: string;
  provinceCode: string;
  provinceName: string;
}

/** Metro Manila pseudo-province code — see scripts/generate-psgc-json.mjs */
export const NCR_PROVINCE_CODE = '1300000000';

// ---------- credentials ----------
/** Newline-separated credentials → trimmed non-empty bullets, max 8 shown. */
export function parseCredentials(text: string | null | undefined): string[] {
  if (!text) return [];
  return text
    .split('\n')
    .map((line) => line.trim().replace(/^[-•*]\s*/, ''))
    .filter((line) => line.length > 0)
    .slice(0, 8);
}

// ---------- areas ----------
export function coachAreaLabel(area: CoachArea): string {
  return area.provinceName ? `${area.name}, ${area.provinceName}` : area.name;
}

/**
 * Compact card label: first two areas joined, "+n more" overflow.
 * Empty when the coach somehow has no areas.
 */
export function areasSummary(areas: CoachArea[] | null | undefined, max = 2): string {
  if (!areas?.length) return '';
  const names = areas.slice(0, max).map((a) => a.name);
  const extra = areas.length - max;
  return extra > 0 ? `${names.join(' · ')} +${extra}` : names.join(' · ');
}

/** Unique provinces across a coach's areas — card chip context. */
export function provincesOf(areas: CoachArea[] | null | undefined): string[] {
  if (!areas?.length) return [];
  return [...new Set(areas.map((a) => a.provinceName).filter(Boolean))];
}

// ---------- directory query construction ----------
export type CoachSort = 'name' | 'rating' | 'newest' | 'dupr' | 'internal';

export interface CoachListParams {
  page: number;
  perPage: number;
  provinceCode?: string | null;
  areaCode?: string | null;
  search?: string | null;
  sort?: CoachSort;
  /** ISO cutoff — only coaches whose user.last_payment is at or after this
   * instant. Callers compute it as now - PRO_WINDOW_MS so the filter matches
   * the isProActive badge rule exactly. */
  proSince?: string | null;
}

/**
 * Build the Directus query for the paginated directory. Server-side
 * filtering is mandatory — client filtering cannot compose with pagination.
 * Area filtering goes through the coach_area_index junction alias.
 */
export function buildCoachListQuery(p: CoachListParams): {
  filter: Record<string, unknown>;
  sort: string[];
  page: number;
  limit: number;
} {
  const filter: Record<string, unknown> = { status: { _eq: 'published' } };
  // city/municipality narrow wins over province broad — both may be sent,
  // city is simply the stricter intersect
  if (p.areaCode) {
    filter.area_index = { area_code: { _eq: p.areaCode } };
  } else if (p.provinceCode) {
    filter.area_index = { province_code: { _eq: p.provinceCode } };
  }
  if (p.search?.trim()) {
    const q = p.search.trim();
    filter._or = [
      { display_name: { _icontains: q } },
      { headline: { _icontains: q } },
      { credentials: { _icontains: q } },
    ];
  }
  const userFilter: Record<string, unknown> = {};
  if (p.proSince) {
    userFilter.last_payment = { _gte: p.proSince };
  }
  if (p.sort === 'dupr') {
    // DESC sort puts NULLs first in postgres — DUPR-less coaches would float
    // to the top. You cannot rank by a rating someone does not have, so the
    // sort legitimately narrows to DUPR-connected coaches instead.
    userFilter.dupr_doubles_rating = { _nnull: true };
  }
  if (Object.keys(userFilter).length) {
    filter.user = userFilter;
  }
  const sortMap: Record<CoachSort, string[]> = {
    // rating_avg is 0 (never null) when reviewless — unrated sink correctly.
    // review_count tiebreak keeps well-reviewed coaches above one-hit wonders.
    rating: ['-rating_avg', '-review_count', 'display_name'],
    newest: ['-published_at', 'display_name'],
    name: ['display_name'],
    // nested m2o sorts — Directus joins the user row. internal rating is never
    // null so every coach ranks; dupr relies on the _nnull filter above.
    dupr: ['-user.dupr_doubles_rating', 'display_name'],
    internal: ['-user.rating', 'display_name'],
  };
  return {
    filter,
    sort: sortMap[p.sort ?? 'name'],
    page: Math.max(1, p.page),
    limit: p.perPage,
  };
}

// ---------- ratings ----------
/**
 * Append a Directus filter object to query params, recursively:
 * nested objects → filter[a][b], arrays → filter[key][0], scalars stringified.
 * Produces exactly the shapes the directory uses: filter[status][_eq],
 * filter[area_index][area_code][_eq], filter[user][last_payment][_gte],
 * filter[_or][0][display_name][_icontains]. Generic so new filter dimensions
 * cannot silently drop at the serialization layer again.
 */
export function appendFilterParams(
  usp: URLSearchParams,
  prefix: string,
  val: unknown,
): void {
  if (val && typeof val === 'object') {
    const entries = Array.isArray(val)
      ? val.map((v, i) => [String(i), v] as const)
      : Object.entries(val as Record<string, unknown>);
    for (const [k, v] of entries) appendFilterParams(usp, `${prefix}[${k}]`, v);
    return;
  }
  usp.set(prefix, String(val));
}

export interface CoachRatingInput {
  duprDoubles: number | null | undefined;
  internalRating: number | null | undefined;
  hideInternalRating: boolean;
}

export interface CoachRatingDisplay {
  kind: 'dupr' | 'internal' | 'none';
  label: string;
  value: string;
}

/**
 * DUPR-primary display rule: a real DUPR doubles rating always wins.
 * Fallback is the internal rating rendered on the converted 2.0–8.0 scale
 * (never raw Dink Points — the hide_internal_rating compliance mode is on
 * in production). Never both side by side.
 */
export function coachRatingDisplay(
  input: CoachRatingInput,
  toDuprScale: (n: number) => number,
): CoachRatingDisplay {
  if (typeof input.duprDoubles === 'number' && input.duprDoubles > 0) {
    return { kind: 'dupr', label: 'DUPR', value: input.duprDoubles.toFixed(3) };
  }
  if (typeof input.internalRating === 'number' && input.internalRating > 0) {
    // compliance mode on (production): converted generic scale, never raw
    // Dink Points. mode off (non-partner envs): raw points, matching the
    // private profile page's behavior.
    if (input.hideInternalRating) {
      const scaled = toDuprScale(input.internalRating);
      // the beginner seed (1400) converts to exactly 3.0 — showing it carries
      // no signal beyond "no rated games yet", and below-seed conversions
      // are worse. Suppress the chip at or under the baseline.
      if (Math.round(scaled * 100) / 100 <= 3) return { kind: 'none', label: '', value: '' };
      return { kind: 'internal', label: 'Rating', value: scaled.toFixed(2) };
    }
    return { kind: 'internal', label: 'Rating', value: String(Math.round(input.internalRating)) };
  }
  return { kind: 'none', label: '', value: '' };
}

// ---------- reviews ----------
export function formatReviewCount(count: number | null | undefined): string {
  const n = Number(count) || 0;
  if (n === 0) return 'No reviews yet';
  return n === 1 ? '1 review' : `${n} reviews`;
}

export function formatRatingAvg(avg: number | string | null | undefined): string {
  const n = Number(avg);
  return n > 0 ? n.toFixed(1) : '';
}

/** "2025-12-01T…" / ISO → "Dec 2025" — review timestamps stay coarse. */
export function reviewDateLabel(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-PH', { year: 'numeric', month: 'short' });
}
