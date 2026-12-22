import { describe, it, expect } from 'vitest';
import {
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
