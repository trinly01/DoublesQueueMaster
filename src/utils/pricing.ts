// Pure helpers for time-based venue pricing. A tenant may define rate
// windows (JSON on book_tenants.rate_windows) that override the court's flat
// price_per_hour for slots whose START time falls inside the window. Both the
// customer slot picker and the venue walk-in console price cells through
// these helpers so estimates match the server-side computation.

export interface RateWindow {
  start: string; // "HH:MM" venue-local, inclusive
  end: string; // "HH:MM" venue-local, exclusive
  rate: number; // per hour, venue currency
}

export interface RateWindowHost {
  rate_windows?: unknown;
}

const HM = /^(\d{1,2}):(\d{2})(?::\d{2})?$/;

export function hmToMinutes(value: string | null | undefined): number | null {
  const m = typeof value === 'string' ? value.match(HM) : null;
  if (!m) return null;
  const minutes = Number(m[1]) * 60 + Number(m[2]);
  return minutes >= 0 && minutes < 24 * 60 ? minutes : null;
}

// Tolerant parser: malformed entries are dropped rather than breaking the UI.
// Server-side SQL applies the same semantics (array order = first match wins).
export function parseRateWindows(raw: unknown): RateWindow[] {
  if (!Array.isArray(raw)) return [];
  const out: RateWindow[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const { start, end, rate } = entry as Record<string, unknown>;
    const startMin = hmToMinutes(typeof start === 'string' ? start : null);
    const endMin = hmToMinutes(typeof end === 'string' ? end : null);
    const rateNum = Number(rate);
    if (startMin == null || endMin == null || endMin <= startMin) continue;
    if (!Number.isFinite(rateNum) || rateNum < 0) continue;
    out.push({ start: String(start), end: String(end), rate: rateNum });
  }
  return out;
}

// Per-hour rate for a cell starting `minuteOfDay` minutes after midnight.
export function hourlyRateAtMinute(
  windows: RateWindow[],
  baseRate: number,
  minuteOfDay: number,
): number {
  for (const w of windows) {
    const start = hmToMinutes(w.start);
    const end = hmToMinutes(w.end);
    if (start != null && end != null && minuteOfDay >= start && minuteOfDay < end) return w.rate;
  }
  return baseRate;
}

// Price of one slot cell, mirroring the server: rate chosen by start time.
export function cellPrice(
  windows: RateWindow[],
  baseRate: number,
  startMinute: number,
  cellMinutes: number,
): number {
  return Math.round(hourlyRateAtMinute(windows, baseRate, startMinute) * (cellMinutes / 60) * 100) / 100;
}

// Sum of per-cell prices across a contiguous run — walk-in estimates must
// match the per-cell rows the booking actually creates.
export function runPrice(
  windows: RateWindow[],
  baseRate: number,
  startMinute: number,
  durationMinutes: number,
  stepMinutes: number,
): number {
  let total = 0;
  for (let piece = startMinute; piece < startMinute + durationMinutes; piece += stepMinutes) {
    const cellLen = Math.min(piece + stepMinutes, startMinute + durationMinutes) - piece;
    total += cellPrice(windows, baseRate, piece, cellLen);
  }
  return Math.round(total * 100) / 100;
}

// Display range for court chips/cards: base rate is always a possible rate
// because windows may not cover the whole operating day.
export function rateRange(windows: RateWindow[], baseRate: number): { min: number; max: number; varies: boolean } {
  const rates = [baseRate, ...windows.map((w) => w.rate)];
  const min = Math.min(...rates);
  const max = Math.max(...rates);
  return { min, max, varies: min !== max };
}
