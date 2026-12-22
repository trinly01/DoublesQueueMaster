/**
 * Lazy-loaded PSGC reference data (provinces + cities/municipalities).
 * The 66KB JSON is a Vite code-split chunk fetched only when a page needs
 * area pickers — never in the main bundle. Data is static reference data,
 * so the memoized promise is app-lifetime cache.
 *
 * Source/regeneration: scripts/generate-psgc-json.mjs
 */
import { NCR_PROVINCE_CODE } from 'src/utils/coachHelpers';

export interface PsgcProvince {
  code: string;
  name: string;
}
export interface PsgcArea {
  code: string;
  name: string;
  provinceCode: string;
}

interface RawPsgc {
  provinces: [string, string][];
  areas: [string, string, string][];
}

export interface PsgcData {
  provinces: PsgcProvince[];
  areas: PsgcArea[];
  byProvince: Map<string, PsgcArea[]>;
  provinceByCode: Map<string, PsgcProvince>;
  areaByCode: Map<string, PsgcArea>;
}

let cache: Promise<PsgcData> | null = null;

export function loadPsgcAreas(): Promise<PsgcData> {
  if (!cache) {
    cache = import('src/assets/psgc-areas.json').then((mod) => {
      const raw = (mod.default ?? mod) as unknown as RawPsgc;
      const provinces = raw.provinces.map(([code, name]) => ({ code, name }));
      const areas = raw.areas.map(([code, name, provinceCode]) => ({ code, name, provinceCode }));
      const byProvince = new Map<string, PsgcArea[]>();
      for (const a of areas) {
        const list = byProvince.get(a.provinceCode) ?? [];
        list.push(a);
        byProvince.set(a.provinceCode, list);
      }
      return {
        provinces,
        areas,
        byProvince,
        provinceByCode: new Map(provinces.map((p) => [p.code, p])),
        areaByCode: new Map(areas.map((a) => [a.code, a])),
      };
    });
    // a failed fetch should not poison the cache forever
    cache.catch(() => { cache = null; });
  }
  return cache;
}

/** Case-insensitive substring search over "Name, Province" labels. */
export function searchPsgcAreas(data: PsgcData, query: string, limit = 50): PsgcArea[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const out: PsgcArea[] = [];
  for (const a of data.areas) {
    const prov = data.provinceByCode.get(a.provinceCode)?.name ?? '';
    if (`${a.name} ${prov}`.toLowerCase().includes(q)) {
      out.push(a);
      if (out.length >= limit) break;
    }
  }
  return out;
}

/** Display label for picker UIs — disambiguates same-name municipalities. */
export function psgcAreaLabel(data: PsgcData, area: PsgcArea): string {
  const prov = data.provinceByCode.get(area.provinceCode)?.name ?? '';
  return prov ? `${area.name}, ${prov}` : area.name;
}

export { NCR_PROVINCE_CODE };
