import { describe, it, expect } from 'vitest';
import {
  appendFilterParams,
  parseCredentials,
  coachAreaLabel,
  areasSummary,
  provincesOf,
  buildCoachListQuery,
  coachRatingDisplay,
  formatReviewCount,
  formatRatingAvg,
  reviewDateLabel,
  NCR_PROVINCE_CODE,
  type CoachArea,
} from './coachHelpers';

const MAKATI: CoachArea = { code: '1380300000', name: 'Makati City', provinceCode: NCR_PROVINCE_CODE, provinceName: 'Metro Manila' };
const TAGUIG: CoachArea = { code: '1381500000', name: 'Taguig City', provinceCode: NCR_PROVINCE_CODE, provinceName: 'Metro Manila' };
const CEBU: CoachArea = { code: '0730600000', name: 'Cebu City', provinceCode: '0721700000', provinceName: 'Cebu' };

describe('parseCredentials', () => {
  it('splits newline bullets and trims', () => {
    expect(parseCredentials('PTR Certified\n5 years coaching')).toEqual(['PTR Certified', '5 years coaching']);
  });
  it('strips manual bullet characters', () => {
    expect(parseCredentials('• PTR Certified\n- Level 2\n* First aid')).toEqual(['PTR Certified', 'Level 2', 'First aid']);
  });
  it('drops empty lines and caps at 8', () => {
    expect(parseCredentials('a\n\n\nb')).toEqual(['a', 'b']);
    expect(parseCredentials('1\n2\n3\n4\n5\n6\n7\n8\n9\n10')).toHaveLength(8);
  });
  it('handles null/empty', () => {
    expect(parseCredentials(null)).toEqual([]);
    expect(parseCredentials('')).toEqual([]);
    expect(parseCredentials('  \n  ')).toEqual([]);
  });
});

describe('area labels', () => {
  it('coachAreaLabel includes province', () => {
    expect(coachAreaLabel(MAKATI)).toBe('Makati City, Metro Manila');
    expect(coachAreaLabel(CEBU)).toBe('Cebu City, Cebu');
  });
  it('areasSummary joins first two with overflow count', () => {
    expect(areasSummary([MAKATI])).toBe('Makati City');
    expect(areasSummary([MAKATI, TAGUIG])).toBe('Makati City · Taguig City');
    expect(areasSummary([MAKATI, TAGUIG, CEBU])).toBe('Makati City · Taguig City +1');
    expect(areasSummary([])).toBe('');
    expect(areasSummary(null)).toBe('');
  });
  it('provincesOf dedupes', () => {
    expect(provincesOf([MAKATI, TAGUIG, CEBU])).toEqual(['Metro Manila', 'Cebu']);
    expect(provincesOf([])).toEqual([]);
  });
});

describe('buildCoachListQuery', () => {
  it('base query filters published only', () => {
    const q = buildCoachListQuery({ page: 1, perPage: 24 });
    expect(q.filter).toEqual({ status: { _eq: 'published' } });
    expect(q.limit).toBe(24);
    expect(q.page).toBe(1);
  });
  it('province filter goes through area_index junction', () => {
    const q = buildCoachListQuery({ page: 1, perPage: 24, provinceCode: NCR_PROVINCE_CODE });
    expect(q.filter.area_index).toEqual({ province_code: { _eq: NCR_PROVINCE_CODE } });
  });
  it('city filter wins over province when both given', () => {
    const q = buildCoachListQuery({ page: 1, perPage: 24, provinceCode: NCR_PROVINCE_CODE, areaCode: MAKATI.code });
    expect(q.filter.area_index).toEqual({ area_code: { _eq: MAKATI.code } });
  });
  it('search builds case-insensitive or across name/headline/credentials', () => {
    const q = buildCoachListQuery({ page: 1, perPage: 24, search: '  ana  ' });
    expect(q.filter._or).toEqual([
      { display_name: { _icontains: 'ana' } },
      { headline: { _icontains: 'ana' } },
      { credentials: { _icontains: 'ana' } },
    ]);
  });
  it('blank search adds nothing', () => {
    const q = buildCoachListQuery({ page: 1, perPage: 24, search: '   ' });
    expect(q.filter._or).toBeUndefined();
  });
  it('sort maps', () => {
    expect(buildCoachListQuery({ page: 1, perPage: 24, sort: 'rating' }).sort).toEqual(['-rating_avg', '-review_count', 'display_name']);
    expect(buildCoachListQuery({ page: 1, perPage: 24, sort: 'newest' }).sort).toEqual(['-published_at', 'display_name']);
    expect(buildCoachListQuery({ page: 1, perPage: 24, sort: 'name' }).sort).toEqual(['display_name']);
    expect(buildCoachListQuery({ page: 1, perPage: 24, sort: 'dupr' }).sort).toEqual(['-user.dupr_doubles_rating', 'display_name']);
    expect(buildCoachListQuery({ page: 1, perPage: 24, sort: 'internal' }).sort).toEqual(['-user.rating', 'display_name']);
  });

  it('dupr sort narrows to dupr-connected coaches (nulls would float on DESC)', () => {
    const q = buildCoachListQuery({ page: 1, perPage: 24, sort: 'dupr' });
    expect(q.filter.user).toEqual({ dupr_doubles_rating: { _nnull: true } });
  });

  it('internal sort does not narrow the set', () => {
    const q = buildCoachListQuery({ page: 1, perPage: 24, sort: 'internal' });
    expect(q.filter.user).toBeUndefined();
  });

  it('dupr sort composes with the verified filter in one user object', () => {
    const q = buildCoachListQuery({ page: 1, perPage: 24, sort: 'dupr', proSince: '2026-01-01T00:00:00Z' });
    expect(q.filter.user).toEqual({
      last_payment: { _gte: '2026-01-01T00:00:00Z' },
      dupr_doubles_rating: { _nnull: true },
    });
  });
  it('rating sort sinks unrated via review_count tiebreak', () => {
    // documents the contract: rating_avg is 0 when reviewless (never null),
    // so DESC numeric sort sinks them — see setup-coaching-flows agg COALESCE
    const q = buildCoachListQuery({ page: 1, perPage: 24, sort: 'rating' });
    expect(q.sort[0]).toBe('-rating_avg');
  });
  it('proSince adds nested user last_payment filter', () => {
    const q = buildCoachListQuery({ page: 1, perPage: 24, proSince: '2026-11-22T00:00:00Z' });
    expect(q.filter.user).toEqual({ last_payment: { _gte: '2026-11-22T00:00:00Z' } });
  });
  it('no proSince means no user filter at all', () => {
    const q = buildCoachListQuery({ page: 1, perPage: 24 });
    expect(q.filter.user).toBeUndefined();
  });
  it('proSince composes with area and search filters', () => {
    const q = buildCoachListQuery({
      page: 1, perPage: 24, proSince: 'x', provinceCode: '1300000000', search: 'ana',
    });
    expect(q.filter.user).toBeDefined();
    expect(q.filter.area_index).toBeDefined();
    expect(q.filter._or).toBeDefined();
  });
  it('page never below 1', () => {
    expect(buildCoachListQuery({ page: 0, perPage: 24 }).page).toBe(1);
    expect(buildCoachListQuery({ page: -3, perPage: 24 }).page).toBe(1);
  });
});

describe('coachRatingDisplay', () => {
  const scale = (n: number) => 2 + (n / 1400) * 6; // rough stand-in shape for toDuprScale
  it('dupr wins when present', () => {
    const r = coachRatingDisplay({ duprDoubles: 4.25, internalRating: 1400, hideInternalRating: true }, scale);
    expect(r).toEqual({ kind: 'dupr', label: 'DUPR', value: '4.250' });
  });
  it('internal fallback converts scale, never raw', () => {
    const r = coachRatingDisplay({ duprDoubles: null, internalRating: 1400, hideInternalRating: true }, scale);
    expect(r.kind).toBe('internal');
    expect(r.label).toBe('Rating');
    expect(Number(r.value)).toBeCloseTo(8, 1);
    expect(r.value).not.toBe('1400');
  });
  it('dupr zero/negative treated as absent', () => {
    expect(coachRatingDisplay({ duprDoubles: 0, internalRating: 1000, hideInternalRating: true }, scale).kind).toBe('internal');
  });
  it('nothing when neither exists', () => {
    expect(coachRatingDisplay({ duprDoubles: null, internalRating: null, hideInternalRating: true }, scale).kind).toBe('none');
  });
  it('hides the internal chip at or below the 3.0 baseline seed conversion', () => {
    // real conversion shape: beginner seed 1400 -> exactly 3.0, 220 points per unit
    const realScale = (n: number) => Math.min(8, Math.max(2, 3.0 + (n - 1400) / 220));
    expect(coachRatingDisplay({ duprDoubles: null, internalRating: 1400, hideInternalRating: true }, realScale).kind).toBe('none');
    expect(coachRatingDisplay({ duprDoubles: null, internalRating: 1300, hideInternalRating: true }, realScale).kind).toBe('none');
    expect(coachRatingDisplay({ duprDoubles: null, internalRating: 1000, hideInternalRating: true }, realScale).kind).toBe('none');
  });
  it('shows the internal chip above the baseline', () => {
    const realScale = (n: number) => Math.min(8, Math.max(2, 3.0 + (n - 1400) / 220));
    const r = coachRatingDisplay({ duprDoubles: null, internalRating: 1500, hideInternalRating: true }, realScale);
    expect(r.kind).toBe('internal');
    expect(r.value).toBe('3.45');
  });
  it('raw mode (non-compliance) is unaffected by the baseline rule', () => {
    const r = coachRatingDisplay({ duprDoubles: null, internalRating: 1400, hideInternalRating: false }, scale);
    expect(r.kind).toBe('internal');
    expect(r.value).toBe('1400');
  });
});

describe('review formatting', () => {
  it('formatReviewCount', () => {
    expect(formatReviewCount(0)).toBe('No reviews yet');
    expect(formatReviewCount(null)).toBe('No reviews yet');
    expect(formatReviewCount(1)).toBe('1 review');
    expect(formatReviewCount(7)).toBe('7 reviews');
  });
  it('formatRatingAvg handles decimal strings', () => {
    expect(formatRatingAvg('4.00000')).toBe('4.0');
    expect(formatRatingAvg(4.5)).toBe('4.5');
    expect(formatRatingAvg(0)).toBe('');
    expect(formatRatingAvg(null)).toBe('');
  });
  it('reviewDateLabel is coarse', () => {
    expect(reviewDateLabel('2025-12-01T10:00:00Z')).toMatch(/Dec 2025/);
    expect(reviewDateLabel(null)).toBe('');
    expect(reviewDateLabel('garbage')).toBe('');
  });
});

describe('appendFilterParams', () => {
  function serialize(filter: Record<string, unknown>): URLSearchParams {
    const usp = new URLSearchParams();
    for (const [key, val] of Object.entries(filter)) {
      appendFilterParams(usp, `filter[${key}]`, val);
    }
    return usp;
  }

  it('serializes every filter dimension the builder produces', () => {
    const q = buildCoachListQuery({
      page: 1, perPage: 24, sort: 'dupr',
      proSince: '2026-01-01T00:00:00Z', search: 'ria', areaCode: '012345',
    });
    const usp = serialize(q.filter);
    expect(usp.get('filter[status][_eq]')).toBe('published');
    expect(usp.get('filter[area_index][area_code][_eq]')).toBe('012345');
    // the regression: nested user filters must not silently drop
    expect(usp.get('filter[user][dupr_doubles_rating][_nnull]')).toBe('true');
    expect(usp.get('filter[user][last_payment][_gte]')).toBe('2026-01-01T00:00:00Z');
    expect(usp.get('filter[_or][0][display_name][_icontains]')).toBe('ria');
    expect(usp.get('filter[_or][2][credentials][_icontains]')).toBe('ria');
  });

  it('serializes province-only queries identically to the old manual shape', () => {
    const q = buildCoachListQuery({ page: 1, perPage: 24, provinceCode: '130000000' });
    const usp = serialize(q.filter);
    expect(usp.get('filter[area_index][province_code][_eq]')).toBe('130000000');
    expect(usp.get('filter[area_index][area_code][_eq]')).toBeNull();
  });
});
