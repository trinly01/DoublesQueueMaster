/**
 * Generate src/assets/psgc-areas.json — compact two-level Philippine
 * geography for the coach directory (provinces + cities/municipalities).
 *
 * Source: @jobuntux/psgc (devDependency, MIT) — PSA PSGC 2025-2Q.
 * Regenerate after upgrading the dependency:
 *
 *   node scripts/generate-psgc-json.mjs
 *
 * Transform decisions (raw data quirks — verify before removing any):
 * 1. HUC muncity self-entries have malformed 5-digit codes ("30100").
 *    Dropped; the 33 HUCs are re-added from the provinces file, which
 *    carries proper 10-digit codes.
 * 2. Manila's 14 internal districts (Binondo, Ermita, ...) are
 *    municipality-level in PSGC but meaningless for area search — dropped.
 *    Metro Manila keeps only the 17 real LGUs (16 HUC cities + Pateros).
 * 3. Non-NCR HUCs (Cebu City, Davao, Baguio, ...) are province-level in
 *    PSGC — filtering by them as provinces would be confusing. They are
 *    reattached to their geographic province via HUC_PROVINCE_MAP.
 * 4. NCR cities group under a synthetic "Metro Manila" province entry
 *    (code = NCR region code) since NCR has no provinces.
 * 5. Names trimmed ("City of Bacolod " has trailing whitespace) and
 *    "City of X" normalized to "X City" for display consistency.
 */
import { readFileSync, writeFileSync } from 'node:fs';

const DATA = 'node_modules/@jobuntux/psgc/data/2025-2Q';
const OUT = 'src/assets/psgc-areas.json';
const NCR_PROVINCE_CODE = '1300000000'; // NCR region code reused as pseudo-province

const provinces = JSON.parse(readFileSync(`${DATA}/provinces.json`, 'utf8'));
const muncities = JSON.parse(readFileSync(`${DATA}/muncities.json`, 'utf8'));

// HUC province-code → geographic province NAME (looked up, never hardcoded).
const HUC_PROVINCE_MAP = {
  '301': 'Pampanga',          // Angeles
  '302': 'Negros Occidental', // Bacolod
  '303': 'Benguet',           // Baguio
  '304': 'Agusan del Norte',  // Butuan
  '305': 'Misamis Oriental',  // Cagayan de Oro
  '307': 'Davao del Sur',     // Davao
  '308': 'South Cotabato',    // General Santos
  '309': 'Lanao del Norte',   // Iligan
  '310': 'Iloilo',            // Iloilo City
  '312': 'Quezon',            // Lucena
  '314': 'Zambales',          // Olongapo
  '315': 'Palawan',           // Puerto Princesa
  '316': 'Leyte',             // Tacloban
  '317': 'Zamboanga del Sur', // Zamboanga
  // Cebu-province HUCs handled by name below (306/311/313 → Cebu)
  '306': 'Cebu', '311': 'Cebu', '313': 'Cebu',
};

const trim = (s) => (s || '').trim();
function displayName(raw) {
  let n = trim(raw);
  const m = n.match(/^City of (.+)$/i);
  if (m) n = `${m[1].trim()} City`;
  return n;
}

const plainProvinces = provinces.filter((p) => !p.cityClass);
const hucs = provinces.filter((p) => p.cityClass);
const provByName = new Map(plainProvinces.map((p) => [trim(p.provName), p]));

// ---- provinces out: 82 real + Metro Manila pseudo-province ----
const provOut = plainProvinces.map((p) => [p.psgcCode, trim(p.provName)]);
provOut.push([NCR_PROVINCE_CODE, 'Metro Manila']);
provOut.sort((a, b) => a[1].localeCompare(b[1]));

// ---- areas out ----
const areas = [];
const seen = new Set();
const push = (code, name, provCode) => {
  if (seen.has(code)) throw new Error(`duplicate area code ${code} (${name})`);
  seen.add(code);
  areas.push([code, name, provCode]);
};

// Orphan muncities whose PSGC province grouping has no province-level entry:
// - City of Isabela: part of Basilan province geographically but administered
//   under Region IX (it voted to stay out of BARMM) — users look for it under
//   Basilan, so group it there.
// - 8 BARMM Special Geographic Area municipalities (Kadayangan, Kapalawan, …):
//   carved out of Cotabato in 2024, currently belonging to NO province
//   (PSGC province code 999 = unassigned). Grouped under Cotabato because
//   that is where users geographically look for them — revisit once PSA
//   assigns real province codes.
function specialProvinceName(m) {
  if (String(m.psgcCode) === '0990101000') return 'Basilan';
  if (m.regCode === '19' && m.provCode === '999') return 'Cotabato';
  return null;
}

// 1. proper muncities: 10-digit codes, excluding Manila sub-districts.
//    In region 13 the ONLY proper muncity is Pateros — the real cities are
//    HUC province-level entries, everything else 10-digit is a sub-district.
let droppedSub = 0, droppedMalformed = 0;
for (const m of muncities) {
  const code = String(m.psgcCode);
  if (code.length !== 10) { droppedMalformed++; continue; }
  if (m.regCode === '13') {
    // NCR has no plain provinces — the only proper muncity here is Pateros
    if (trim(m.munCityName) !== 'Pateros') { droppedSub++; continue; }
    push(code, displayName(m.munCityName), NCR_PROVINCE_CODE);
    continue;
  }
  let prov = plainProvinces.find((p) => p.regCode === m.regCode && p.provCode === m.provCode);
  if (!prov) {
    const special = specialProvinceName(m);
    if (special) prov = provByName.get(special);
  }
  if (!prov) throw new Error(`muncity ${m.munCityName} (${code}) has no plain province r${m.regCode}/p${m.provCode}`);
  push(code, displayName(m.munCityName), prov.psgcCode);
}

// 2. HUCs as city-level areas using their proper province-level codes
for (const h of hucs) {
  const name = displayName(h.provName);
  if (h.regCode === '13') {
    push(h.psgcCode, name, NCR_PROVINCE_CODE);
    continue;
  }
  const geoName = HUC_PROVINCE_MAP[h.provCode];
  if (!geoName) throw new Error(`no geographic mapping for HUC ${h.provName} (${h.provCode})`);
  const geo = provByName.get(geoName);
  if (!geo) throw new Error(`geographic province '${geoName}' not found for HUC ${h.provName}`);
  push(h.psgcCode, name, geo.psgcCode);
}

areas.sort((a, b) => a[1].localeCompare(b[1]));

// ---- sanity checks ----
const mmAreas = areas.filter((a) => a[2] === NCR_PROVINCE_CODE);
if (mmAreas.length !== 17) throw new Error(`Metro Manila should have 17 LGUs, got ${mmAreas.length}`);
for (const must of ['Makati City', 'Quezon City', 'Manila City', 'Pateros', 'Cebu City', 'Davao City', 'Baguio City']) {
  if (!areas.some((a) => a[1] === must)) throw new Error(`missing expected area: ${must}`);
}
if (droppedMalformed !== 33) throw new Error(`expected 33 malformed HUC self-entries, got ${droppedMalformed}`);
if (droppedSub !== 14) throw new Error(`expected 14 Manila sub-districts, got ${droppedSub}`);

const out = {
  _meta: {
    source: '@jobuntux/psgc data/2025-2Q — Philippine Statistics Authority PSGC',
    license: 'MIT (data transform) — government data per IP Code Sec. 176',
    generated: new Date().toISOString().slice(0, 10),
    format: 'provinces: [code,name] · areas: [code,name,provinceCode] — cities/municipalities only, no sub-districts',
  },
  provinces: provOut,
  areas,
};
writeFileSync(OUT, JSON.stringify(out));
const kb = (Buffer.byteLength(JSON.stringify(out)) / 1024).toFixed(1);
console.log(`wrote ${OUT}: ${provOut.length} provinces, ${areas.length} areas, ${kb} KB raw`);
console.log(`checks: metro manila LGUs=${mmAreas.length}, dropped malformed=${droppedMalformed}, subdistricts=${droppedSub}`);
