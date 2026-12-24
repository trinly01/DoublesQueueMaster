// Frame math for venues operating past midnight. Storage convention: every
// slot row's date is the calendar date its START falls on. A quantum starting
// before midnight lives on the evening's date (its end may wrap — end_time
// earlier than start_time means it crosses into the next day). A quantum
// starting at/after midnight lives on the NEXT date with ordinary small
// times. Everything semantic is then exactly date + time, which keeps the
// server's past-guard, pricing, and collision checks honest.
//
// Display and picking work in the "evening frame": minutes since midnight of
// the evening's date, allowed to exceed 1440 — 1500 means 1:00 AM next day.

export interface SlotTimeRow {
  date: string;
  start_time: string;
  end_time: string;
}

export interface PieceRow {
  date: string;
  start: string; // HH:MM
  end: string;   // HH:MM — earlier than start means crosses midnight
}

const DAY = 1440;

export function hmOf(time: string | null | undefined): number {
  const m = typeof time === 'string' ? time.match(/^(\d{1,2}):(\d{2})/) : null;
  return m ? Number(m[1]) * 60 + Number(m[2]) : 0;
}

export function hmStr(mins: number): string {
  return `${String(Math.floor(mins / 60) % 24).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
}

export function addDaysISO(date: string, delta: number): string {
  const d = new Date(`${date}T12:00:00`);
  d.setDate(d.getDate() + delta);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** End minute in same-date frame, unwrapping past midnight when end <= start. */
export function endUnwrapped(startMin: number, endMin: number): number {
  return endMin <= startMin ? endMin + DAY : endMin;
}

/** Convert one evening-frame piece (minutes may exceed 1440) into its storage
 * row: start before midnight stays on the evening date (end may wrap); start
 * at/after midnight moves to the next date with wrapped times. */
export function pieceToRow(eveningDate: string, startMin: number, endMin: number): PieceRow {
  if (startMin >= DAY) {
    return { date: addDaysISO(eveningDate, 1), start: hmStr(startMin), end: hmStr(endMin) };
  }
  return { date: eveningDate, start: hmStr(startMin), end: hmStr(endMin) };
}

/** Evening-frame interval of one stored row, or null when the row does not
 * belong to this evening's frame. Rows on the next date shift +1440. */
export function frameIntervalOf(
  rowDate: string,
  startMin: number,
  endMin: number,
  eveningDate: string,
): [number, number] | null {
  const end = endUnwrapped(startMin, endMin);
  if (rowDate === eveningDate) return [startMin, end];
  if (rowDate === addDaysISO(eveningDate, 1)) return [startMin + DAY, end + DAY];
  return null;
}

/** Translate stored slot rows into evening-frame occupancy intervals
 * [startMin, endMin). Rows on the evening date use direct unwrapping; rows on
 * the next date shift +1440. Intervals outside the evening range are harmless
 * — callers compare against cells inside the operating window only. */
export function occupancyIntervals(
  slots: SlotTimeRow[],
  eveningDate: string,
): [number, number][] {
  const next = addDaysISO(eveningDate, 1);
  const out: [number, number][] = [];
  for (const s of slots) {
    const start = hmOf(s.start_time);
    const end = endUnwrapped(start, hmOf(s.end_time));
    if (s.date === eveningDate) out.push([start, end]);
    else if (s.date === next) out.push([start + DAY, end + DAY]);
  }
  return out;
}

/** Absolute minute of a slot's start, using a fixed UTC reference so
 * cross-midnight ordering is correct regardless of frame. */
export function absStartMin(s: SlotTimeRow): number {
  const dayNum = Math.round(Date.UTC(
    Number(s.date.slice(0, 4)), Number(s.date.slice(5, 7)) - 1, Number(s.date.slice(8, 10)),
  ) / 60000);
  return dayNum + hmOf(s.start_time);
}

export function absEndMin(s: SlotTimeRow): number {
  const dayNum = Math.round(Date.UTC(
    Number(s.date.slice(0, 4)), Number(s.date.slice(5, 7)) - 1, Number(s.date.slice(8, 10)),
  ) / 60000);
  const rawEnd = dayNum + hmOf(s.end_time);
  return hmOf(s.end_time) <= hmOf(s.start_time) ? rawEnd + DAY : rawEnd;
}

export interface AssembledRun<T> {
  pieces: T[];
  startAbs: number;
  endAbs: number;
  court: string;
  startDate: string;
}

/** Group slot pieces into contiguous runs in absolute time — a piece ending
 * exactly when the next starts chains across midnight (even across dates).
 * Court changes always break runs. Input pieces need date/start/end times
 * plus a court id under `courtKey` (string or object with id). */
export function assembleRuns<T extends SlotTimeRow & { court?: unknown }>(
  slots: T[],
  courtKey: (s: T) => string,
): AssembledRun<T>[] {
  // assemble per court first — interleaved courts must not break chaining
  const byCourt = new Map<string, T[]>();
  for (const piece of slots) {
    const key = courtKey(piece);
    const list = byCourt.get(key) ?? [];
    list.push(piece);
    byCourt.set(key, list);
  }
  const runs: AssembledRun<T>[] = [];
  for (const [court, pieces] of byCourt) {
    const ordered = [...pieces].sort((a, b) => absStartMin(a) - absStartMin(b));
    for (const piece of ordered) {
      const start = absStartMin(piece);
      const end = absEndMin(piece);
      const last = runs[runs.length - 1];
      if (last && last.court === court && last.endAbs === start) {
        last.pieces.push(piece);
        last.endAbs = end;
      } else {
        runs.push({ pieces: [piece], startAbs: start, endAbs: end, court, startDate: piece.date });
      }
    }
  }
  return runs.sort((a, b) => a.startAbs - b.startAbs);
}

/** "10:00 PM–1:00 AM" style labels with overnight wrap. */
export function fmtRangeLabel(startAbs: number, endAbs: number, fmt: (mins: number) => string): string {
  return `${fmt(startAbs)}–${fmt(endAbs)}`;
}
