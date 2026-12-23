// Pure helpers for time-based venue pricing. Each court may define rate
// windows (JSON on book_courts.rate_windows) that override its flat
// price_per_hour for slots whose START time falls inside the window — e.g.
// cheaper daylight hours when no lights are needed. Both the customer slot
// picker and the venue walk-in console price cells through these helpers so
// estimates match the server-side computation.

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
    if (startMin == null || endMin == null || endMin === startMin) continue;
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
  // callers pass extended minutes for overnight slots (>= 1440 = next day) —
  // rate windows are time-of-day, matching the server's start_time comparison
  const tod = minuteOfDay % 1440;
  for (const w of windows) {
    const start = hmToMinutes(w.start);
    const end = hmToMinutes(w.end);
    if (start == null || end == null) continue;
    // end before start = window wraps midnight (e.g. 15:00–01:00 covers both
    // late evening and the first post-midnight hours)
    if (end > start ? tod >= start && tod < end : tod >= start || tod < end) return w.rate;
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

// ---------- staff-console editor helpers ----------

export function minutesToHm(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** Windows ordered by start time — keeps the server "first match wins" rule obvious. */
export function sortRateWindows(windows: RateWindow[]): RateWindow[] {
  return [...windows].sort((a, b) => (hmToMinutes(a.start) ?? 0) - (hmToMinutes(b.start) ?? 0));
}

/**
 * Editor validation — returns a human-readable problem or ''. Malformed rows
 * and overlaps are hard errors: overlaps silently shadow under first-match-wins,
 * which is never what the person editing intended.
 */
export function validateRateWindows(windows: RateWindow[]): string {
  for (const [i, w] of windows.entries()) {
    const start = hmToMinutes(w.start);
    const end = hmToMinutes(w.end);
    if (start == null || end == null) return `Window ${i + 1}: choose start and end times.`;
    if (end === start) return `Window ${i + 1}: end time must differ from the start time.`;
    if (!Number.isFinite(w.rate) || w.rate < 0) return `Window ${i + 1}: rate must be zero or more.`;
  }
  // overlap check in time-of-day space — overnight windows (end < start) wrap
  // midnight, so they occupy two ranges: [start, 1440) and [0, end)
  const rangesOf = (w: RateWindow): [number, number][] => {
    const start = hmToMinutes(w.start) ?? 0;
    const end = hmToMinutes(w.end) ?? 0;
    return end > start ? [[start, end]] : [[start, 1440], [0, end]];
  };
  for (let i = 0; i < windows.length; i++) {
    for (let j = i + 1; j < windows.length; j++) {
      for (const [a1, a2] of rangesOf(windows[i])) {
        for (const [b1, b2] of rangesOf(windows[j])) {
          if (a1 < b2 && b1 < a2) {
            return 'Windows overlap — each time of day can only have one rate.';
          }
        }
      }
    }
  }
  return '';
}
