import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'fs';

// Mock quasar LocalStorage (matchmaking.ts instantiates MatchmakingApp at
// module load). Same pattern as syncDirtyTracker.spec.ts.
const store = vi.hoisted(() => new Map<string, unknown>());
vi.mock('quasar', () => ({
  LocalStorage: {
    getItem: vi.fn((key: string) => store.get(key) ?? null),
    set: vi.fn((key: string, value: unknown) => {
      store.set(key, value);
    }),
    remove: vi.fn((key: string) => {
      store.delete(key);
    }),
    has: vi.fn((key: string) => store.has(key)),
  },
}));

import { reactive } from 'vue';
import {
  mergeAppState,
  enforceCompletedCaps,
  completedMatchCheckpointTime,
  LocalMatchmakingSystem,
} from './matchmaking';
import {
  computeDirtyUnits,
  captureBaseline,
  buildLocalForMerge,
  type DirtyBaseline,
} from './syncDirtyTracker';
import {
  detectServerResetAdvantage,
  applyServerResetAdvantage,
  applyMergedState,
} from './cloudSyncHelpers';
import type { AppState, CompletedMatch, ActiveMatch } from './matchmaking';

const CLUB = '2bf82b31-5217-4237-820b-b06bc3439754';
const server = JSON.parse(
  readFileSync('C:/tmp/dnkx_server_matchmaking.json', 'utf8'),
) as AppState;

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

const FAKE_CM_IDS = ['localtest1', 'localtest2', 'localtest3'];
const FAKE_AM_ID = 'localactive1';
const FAKE_Q_USER = '__fakequeueuser__';

// Pick usernames that are NOT in any live (non-deleted) active match, so the
// fake active match can't be killed by enforceOneMatchPerPlayerOnState.
const liveMatchUsers = new Set<string>();
(server.activeMatches ?? []).forEach((m) => {
  if (m.deletedAt) return;
  (m.teamA ?? []).forEach((u) => liveMatchUsers.add(u));
  (m.teamB ?? []).forEach((u) => liveMatchUsers.add(u));
});
const freeUsers = Object.keys(server.players ?? {}).filter(
  (u) => !liveMatchUsers.has(u),
);
console.log(
  '[repro] live-match users:',
  liveMatchUsers.size,
  'free players:',
  freeUsers.length,
  freeUsers.slice(0, 8),
);

const makeFakeCompleted = (
  matchId: string,
  completedAt: number,
  template: CompletedMatch,
): CompletedMatch => ({
  ...clone(template),
  matchId,
  teamAScore: 11,
  teamBScore: 9,
  startedAt: completedAt - 1800000,
  completedAt,
  updatedAt: completedAt,
  club: CLUB,
  meta: {
    generatedBy: 'LocalAdmin',
    scoredBy: 'LocalAdmin',
    matchmakingMode: 'variety_first',
    generationType: 'auto',
    ratingApplied: false,
    ratingSkippedReason: 'unrated_mode',
  },
});

const makeFakeActive = (matchId: string, now: number): ActiveMatch => ({
  matchId,
  queueSource: 'GENERAL',
  teamA: [freeUsers[0] ?? 'p1', freeUsers[1] ?? 'p2'],
  teamB: [freeUsers[2] ?? 'p3', freeUsers[3] ?? 'p4'],
  expectedDifference: 0,
  status: 'waiting',
  createdAt: now,
  updatedAt: now,
  originalQueueTypes: {},
  oldestQueueEntryAt: now,
  minGamesPlayed: 0,
  generatedBy: 'LocalAdmin',
  matchmakingMode: 'variety_first',
  generationType: 'auto',
  club: CLUB,
});

// Build a "local device" state: deep copy of server + unsynced local writes.
const buildLocal = (
  opts: {
    staleCheckpoints?: boolean;
    completedAt?: number;
    lastModified?: number;
  } = {},
): AppState => {
  const now = Date.now();
  const local = clone(server);
  const completedAt = opts.completedAt ?? now;
  const template = server.completedMatches[0]!;
  FAKE_CM_IDS.forEach((id, i) => {
    local.completedMatches.push(
      makeFakeCompleted(id, completedAt - i * 60000, template),
    );
  });
  local.completedMatchIds = [
    ...new Set([...(local.completedMatchIds ?? []), ...FAKE_CM_IDS]),
  ];
  local.activeMatches.push(makeFakeActive(FAKE_AM_ID, now));
  local.queues.push({
    username: FAKE_Q_USER,
    queueType: 'GENERAL',
    enteredAt: now,
    createdAt: now,
    updatedAt: now,
    queuedAt: now,
  } as never);
  if (opts.staleCheckpoints) {
    // Device last synced before the server-side resets propagated.
    local.playersResetAt = 0;
    local.statsResetAt = 0;
    local.queuesResetAt = 0;
    local.matchesResetAt = 0;
    local.completedMatchesResetAt = 0;
    local.actionLogsResetAt = 0;
    local.settingsFieldTimestamps = {};
  }
  local.lastModified = opts.lastModified ?? now;
  return local;
};

interface StageResult {
  stage: string;
  ok: boolean;
  error?: string;
  stack?: string;
  completedIds?: string[];
  activeIds?: string[];
  completedCount?: number;
}

const runMergePipeline = (
  label: string,
  local: AppState,
  baseline: DirtyBaseline | null,
): { stages: StageResult[]; merged?: AppState } => {
  const stages: StageResult[] = [];
  let merged: AppState | undefined;
  const serverCp = clone(server);

  const rec = (stage: string, fn: () => void) => {
    try {
      fn();
      stages.push({ stage, ok: true });
    } catch (e) {
      const err = e as Error;
      stages.push({
        stage,
        ok: false,
        error: `${err.name}: ${err.message}`,
        stack: err.stack,
      });
    }
  };

  let mergeDirty: Set<string> | undefined;
  rec('detectServerResetAdvantage', () => {
    const adv = detectServerResetAdvantage(local, serverCp);
    stages.push({
      stage: 'detectServerResetAdvantage.flags',
      ok: true,
      error: JSON.stringify(adv),
    });
    (globalThis as Record<string, unknown>).__adv = adv;
  });
  rec('enforceCompletedCaps(server)', () => {
    enforceCompletedCaps(serverCp);
  });
  rec('computeDirtyUnits', () => {
    mergeDirty = computeDirtyUnits(local, baseline);
    stages.push({
      stage: 'computeDirtyUnits.count',
      ok: true,
      error: String(mergeDirty?.size),
    });
    const interesting = [...(mergeDirty ?? [])].filter(
      (k) =>
        k.includes('completedMatches') ||
        k.includes('activeMatches') ||
        k.includes('completedMatchIds') ||
        k.startsWith('coll:queues'),
    );
    stages.push({
      stage: 'computeDirtyUnits.interesting',
      ok: true,
      error: interesting.join(', '),
    });
  });
  let built: AppState | undefined;
  rec('buildLocalForMerge', () => {
    built = buildLocalForMerge(local, serverCp, mergeDirty ?? new Set());
    const ids = (built.completedMatches ?? []).map((m) => m.matchId);
    stages.push({
      stage: 'buildLocalForMerge.completedIds',
      ok: true,
      error: ids.filter((id) => FAKE_CM_IDS.includes(id)).join(',') || '(none)',
      completedIds: ids,
      completedCount: ids.length,
    });
  });
  rec('mergeAppState', () => {
    merged = mergeAppState(built!, serverCp);
    const ids = (merged!.completedMatches ?? []).map((m) => m.matchId);
    stages.push({
      stage: 'mergeAppState.completedIds',
      ok: true,
      error:
        ids.filter((id) => FAKE_CM_IDS.includes(id)).join(',') || '(none)',
      completedIds: ids,
      completedCount: ids.length,
    });
    const aids = (merged!.activeMatches ?? []).map((m) => m.matchId);
    stages.push({
      stage: 'mergeAppState.activeIds',
      ok: true,
      error: aids.includes(FAKE_AM_ID)
        ? `${FAKE_AM_ID} present (deletedAt=${(merged!.activeMatches ?? []).find((m) => m.matchId === FAKE_AM_ID)?.deletedAt ?? 'none'})`
        : `${FAKE_AM_ID} ABSENT`,
      activeIds: aids,
    });
  });
  rec('applyMergedState+enforceOneMatchPerPlayer', () => {
    if (!merged) return;
    const target = clone(local);
    applyMergedState(target, merged);
    // mirror useClubData: MatchmakingApp.enforceOneMatchPerPlayer()
    // (enforceOneMatchPerPlayerOnState is already run inside mergeAppState)
    const cmIds = (target.completedMatches ?? []).map((m) => m.matchId);
    stages.push({
      stage: 'post-merge.completedIds',
      ok: true,
      error: cmIds.filter((id) => FAKE_CM_IDS.includes(id)).join(',') || '(none)',
      completedIds: cmIds,
    });
  });
  rec('applyServerResetAdvantage', () => {
    if (!merged) return;
    const adv = (globalThis as Record<string, unknown>).__adv as ReturnType<
      typeof detectServerResetAdvantage
    >;
    const anyFlag = Object.values(adv).some(Boolean);
    if (anyFlag) {
      applyServerResetAdvantage(merged, serverCp, adv);
      const ids = (merged.completedMatches ?? []).map((m) => m.matchId);
      stages.push({
        stage: 'post-resetAdvantage.completedIds',
        ok: true,
        error:
          ids.filter((id) => FAKE_CM_IDS.includes(id)).join(',') || '(none)',
        completedIds: ids,
        completedCount: ids.length,
      });
      const aids = (merged.activeMatches ?? []).map((m) => m.matchId);
      stages.push({
        stage: 'post-resetAdvantage.activeIds',
        ok: true,
        error: aids.includes(FAKE_AM_ID) ? 'present' : `${FAKE_AM_ID} ABSENT`,
      });
    } else {
      stages.push({
        stage: 'post-resetAdvantage',
        ok: true,
        error: 'no flags — skipped',
      });
    }
  });
  rec('saveState-style completed purge', () => {
    if (!merged) return;
    // mirrors saveState lines ~325-342: drop completedAt <= completedMatchesResetAt
    const checkpoint = merged.completedMatchesResetAt ?? 0;
    const before = merged.completedMatches.length;
    const kept = merged.completedMatches.filter(
      (m) => completedMatchCheckpointTime(m, Date.now()) > checkpoint,
    );
    stages.push({
      stage: 'saveStatePurge.completedIds',
      ok: true,
      error: `checkpoint=${checkpoint} kept=${kept.length}/${before} fakes=${kept
        .map((m) => m.matchId)
        .filter((id) => FAKE_CM_IDS.includes(id)).join(',')}`,
      completedIds: kept.map((m) => m.matchId),
    });
  });
  return { stages, merged };
};

describe('loadClubData merge repro — unsynced local scored matches', () => {
  it('scenario A: fresh baseline (server fingerprint), current checkpoints', () => {
    const local = buildLocal();
    const baseline = captureBaseline(clone(server));
    const { stages } = runMergePipeline('A', local, baseline);
    for (const s of stages) console.log(`[A] ${s.stage}: ${s.error ?? s.ok}`);
    const failed = stages.find((s) => !s.ok);
    expect(failed, JSON.stringify(stages, null, 2)).toBeUndefined();
  });

  it('scenario B: baseline=null (all dirty)', () => {
    const local = buildLocal();
    const { stages } = runMergePipeline('B', local, null);
    for (const s of stages) console.log(`[B] ${s.stage}: ${s.error ?? s.ok}`);
    const failed = stages.find((s) => !s.ok);
    expect(failed, JSON.stringify(stages, null, 2)).toBeUndefined();
  });

  it('scenario C: stale local checkpoints (device missed server resets)', () => {
    const local = buildLocal({ staleCheckpoints: true });
    const baseline = captureBaseline(clone(server));
    const { stages } = runMergePipeline('C', local, baseline);
    for (const s of stages) console.log(`[C] ${s.stage}: ${s.error ?? s.ok}`);
    const failed = stages.find((s) => !s.ok);
    expect(failed, JSON.stringify(stages, null, 2)).toBeUndefined();
  });

  it('scenario D: fake completedAt BEFORE server completedMatchesResetAt', () => {
    const resetAt = server.completedMatchesResetAt ?? 0;
    const local = buildLocal({ completedAt: resetAt - 3600000 }); // 1h before reset
    const baseline = captureBaseline(clone(server));
    const { stages } = runMergePipeline('D', local, baseline);
    for (const s of stages) console.log(`[D] ${s.stage}: ${s.error ?? s.ok}`);
    const failed = stages.find((s) => !s.ok);
    expect(failed, JSON.stringify(stages, null, 2)).toBeUndefined();
  });

  it('scenario E: local state as reactive() proxy (real MatchmakingApp.state)', () => {
    const plain = buildLocal();
    const local = reactive(clone(plain)) as AppState;
    const baseline = captureBaseline(clone(server));
    const { stages } = runMergePipeline('E', local, baseline);
    for (const s of stages) console.log(`[E] ${s.stage}: ${s.error ?? s.ok}`);
    const failed = stages.find((s) => !s.ok);
    expect(failed, JSON.stringify(stages, null, 2)).toBeUndefined();
  });

  it('scenario F: full LocalMatchmakingSystem.state round-trip', () => {
    // Most faithful: real system instance, state swapped for our local blob.
    const sys = new LocalMatchmakingSystem(2);
    const local = buildLocal();
    // assign through reactive state like the app does
    Object.assign(sys.state, clone(local));
    const baseline = captureBaseline(clone(server));
    const { stages } = runMergePipeline('F', sys.state, baseline);
    for (const s of stages) console.log(`[F] ${s.stage}: ${s.error ?? s.ok}`);
    const failed = stages.find((s) => !s.ok);
    expect(failed, JSON.stringify(stages, null, 2)).toBeUndefined();
  });

  it('scenario G: stale checkpoints + reactive (worst case)', () => {
    const sys = new LocalMatchmakingSystem(2);
    const local = buildLocal({ staleCheckpoints: true });
    Object.assign(sys.state, clone(local));
    const baseline = captureBaseline(clone(server));
    const { stages } = runMergePipeline('G', sys.state, baseline);
    for (const s of stages) console.log(`[G] ${s.stage}: ${s.error ?? s.ok}`);
    const failed = stages.find((s) => !s.ok);
    expect(failed, JSON.stringify(stages, null, 2)).toBeUndefined();
  });

  it('scenario H: local activeMatch with missing teamA (corrupt entry)', () => {
    const local = buildLocal();
    // Simulate a corrupt/legacy activeMatch entry lacking team arrays.
    (local.activeMatches as unknown[]).push({
      matchId: 'corrupt1',
      status: 'waiting',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      club: CLUB,
    });
    const baseline = captureBaseline(clone(server));
    const { stages } = runMergePipeline('H', local, baseline);
    for (const s of stages) console.log(`[H] ${s.stage}: ${s.error ?? s.ok}`);
    const failed = stages.find((s) => !s.ok);
    // We EXPECT a failure here — report it, don't assert.
    console.log('[H] failed stage:', JSON.stringify(failed ?? null));
  });

  it('scenario I: local completedMatches stamped with FOREIGN club uuid', () => {
    const local = buildLocal();
    // Matches scored while state.clubUUID pointed at another club
    // (open-play inheritance / club switch — see commit 6634f6e).
    local.completedMatches.forEach((m) => {
      if (FAKE_CM_IDS.includes(m.matchId)) {
        m.club = '00000000-0000-0000-0000-000000000000';
      }
    });
    const baseline = captureBaseline(clone(server));
    const { stages } = runMergePipeline('I', local, baseline);
    for (const s of stages) console.log(`[I] ${s.stage}: ${s.error ?? s.ok}`);
    const failed = stages.find((s) => !s.ok);
    console.log('[I] failed stage:', JSON.stringify(failed ?? null));
  });

  it('scenario J: local completedMatches with EMPTY club stamp', () => {
    const local = buildLocal();
    local.completedMatches.forEach((m) => {
      if (FAKE_CM_IDS.includes(m.matchId)) {
        m.club = '';
      }
    });
    const baseline = captureBaseline(clone(server));
    const { stages } = runMergePipeline('J', local, baseline);
    for (const s of stages) console.log(`[J] ${s.stage}: ${s.error ?? s.ok}`);
    const failed = stages.find((s) => !s.ok);
    console.log('[J] failed stage:', JSON.stringify(failed ?? null));
  });

  it('scenario K: ONLY completedMatches+matches checkpoints stale (partial)', () => {
    const local = buildLocal();
    // Device synced after the players/queues/stats/actionLogs reset
    // (1795599177783) but before the completedMatches/matches reset
    // (1795516843118)... impossible ordering — instead simulate the
    // reverse: completedMatches checkpoint never adopted while others were.
    local.completedMatchesResetAt = 0;
    local.matchesResetAt = 0;
    local.settingsFieldTimestamps = {};
    const baseline = captureBaseline(clone(server));
    const { stages } = runMergePipeline('K', local, baseline);
    for (const s of stages) console.log(`[K] ${s.stage}: ${s.error ?? s.ok}`);
    const failed = stages.find((s) => !s.ok);
    console.log('[K] failed stage:', JSON.stringify(failed ?? null));
  });

  it('scenario L: local completedMatchesResetAt stale, stamp current (Path-3 regression)', () => {
    const local = buildLocal();
    // Field regressed to 0 but per-field stamp retains the epoch —
    // effective-vs-effective should NOT flag (equal effective).
    local.completedMatchesResetAt = 0;
    local.settingsFieldTimestamps = { completedMatchesResetAt: 1795516843118 };
    const baseline = captureBaseline(clone(server));
    const { stages } = runMergePipeline('L', local, baseline);
    for (const s of stages) console.log(`[L] ${s.stage}: ${s.error ?? s.ok}`);
    const failed = stages.find((s) => !s.ok);
    console.log('[L] failed stage:', JSON.stringify(failed ?? null));
  });
});
