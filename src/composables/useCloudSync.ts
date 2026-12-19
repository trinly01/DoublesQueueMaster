import {
  ref,
  watch,
  onMounted,
  onUnmounted,
  type Ref,
  type ComputedRef,
} from 'vue';
import { readItems, updateItems } from '@likha-erp/likha-sdk';
import { likhaClient } from 'src/services/likhaClient';
import {
  MatchmakingApp,
  mergeAppState,
  enforceCompletedCaps,
  filterForeignClubMatches,
  isForeignClubMatch,
} from 'src/services/matchmaking';
import type { AppState } from 'src/services/matchmaking';
import { useNotify } from 'src/composables/useNotify';
import { useAuth, registerBeforeLogoutHook } from 'src/composables/useAuth';
import {
  isClubPrivilegeMetaVerified,
  playerJunctionsMatchMembers,
  type ClubMember,
  type ClubPrivilegeMeta,
} from 'src/services/clubMembersMapper';
import {
  shouldUseLightweightRead,
  shouldSkipFullRead,
  parseLightweightTimestamp,
  applyMergedState,
  collectionEqual,
  detectServerResetAdvantage,
  applyServerResetAdvantage,
} from 'src/services/cloudSyncHelpers';
import {
  buildLocalForMerge,
  captureBaseline,
  computeDirtyUnits,
  loadBaseline,
  refreshBaselineAfterMerge,
  saveBaseline,
} from 'src/services/syncDirtyTracker';
import { perfMeasure, observeLongTasks } from 'src/utils/perfTelemetry';
import type { Router } from 'vue-router';
import { LocalStorage, type QNotifyCreateOptions } from 'quasar';

type NotifyFn = (opts: QNotifyCreateOptions) => void;
type HandleAuthErrorFn = (err: unknown, router: Router) => Promise<boolean>;

// Async twin of perfTelemetry.perfMeasure — perfMeasure only spans
// synchronous work, so network awaits get the same mark/measure treatment
// here. No-ops when performance.mark is unavailable (tests/SSR).
const perfMeasureAsync = async <T>(
  name: string,
  fn: () => Promise<T>,
): Promise<T> => {
  if (
    typeof performance === 'undefined' ||
    typeof performance.mark !== 'function'
  ) {
    return fn();
  }
  const start = `perf-${name}-start`;
  const end = `perf-${name}-end`;
  try {
    performance.mark(start);
    const result = await fn();
    performance.mark(end);
    performance.measure(`perf-${name}`, start, end);
    return result;
  } catch (err) {
    try {
      performance.mark(end);
      performance.measure(`perf-${name}`, start, end);
    } catch {
      /* ignore */
    }
    throw err;
  }
};

export interface CloudSyncContext {
  currentClubUUID: Ref<string>;
  currentClubId: Ref<string>;
  clubAdminIds: Ref<Set<string>>;
  clubModeratorIds: Ref<Set<string>>;
  clubMembers: Ref<ClubMember[]>;
  currentUserId: Ref<string>;
  isOpenPlay: ComputedRef<boolean>;
  likhaUrl: Ref<string>;
  // Returns whether the server payload (incl. member list) was applied —
  // callers may ignore it.
  loadClubData: (clubId: string) => Promise<unknown>;
  refreshClubMembers: () => Promise<void>;
  refreshPlayerRatings: () => Promise<void>;
  router: Router;
  lastSyncedServerTimestamp: Ref<number>;
  saveLastSyncedTimestamp: (clubId: string, ts: number) => void;
  // Commit-order token: server row's date_updated (ms) of the newest club
  // commit whose appState this device has incorporated. date_updated is
  // stamped by Directus in commit order — unlike lastModified (the
  // writer's client clock) it cannot invert under clock skew, so it is
  // the only trustworthy "latest wins" ordering key for inbound payloads.
  lastAppliedCommitTs: Ref<number>;
  saveLastAppliedCommitTs: (clubId: string, ts: number) => void;
}

export function useCloudSync(ctx: CloudSyncContext) {
  // PR-A instrumentation: longtask observer for the jank investigation.
  // Idempotent — safe across composable instances.
  observeLongTasks();
  const {
    currentClubUUID,
    currentClubId,
    clubAdminIds,
    clubModeratorIds,
    clubMembers,
    currentUserId,
    isOpenPlay,
    likhaUrl,
    loadClubData,
    refreshClubMembers,
    router,
    lastSyncedServerTimestamp,
    saveLastSyncedTimestamp,
    lastAppliedCommitTs,
    saveLastAppliedCommitTs,
  } = ctx;
  const { notify: ctxNotify } = useNotify();
  const { handleAuthError: ctxHandleAuthError } = useAuth();
  const notify = ctxNotify as NotifyFn;
  const handleAuthError = ctxHandleAuthError as HandleAuthErrorFn;

  // Hidden tabs don't need fresh directus_users ratings — resume-sync
  // (doResumeSync → loadClubData) re-pulls full state, ratings included,
  // when the user returns. Guarding the injected callback here covers
  // every caller: the 60s poll plus both reconnect paths in
  // updateOnlineStatus.
  const refreshPlayerRatings = async () => {
    if (typeof document !== 'undefined' && document.hidden) return;
    await ctx.refreshPlayerRatings();
  };

  // Cloud sync state
  const isOnline = ref(navigator.onLine);
  const hasPendingCloudSync = ref(false);
  const syncAjaxBar = ref<{ start: () => void; stop: () => void } | null>(null);
  const dataFetchBar = ref<{ start: () => void; stop: () => void } | null>(
    null,
  );

  // Club switch guard: suppresses cloud sync while clubs are being switched
  // to prevent pushing reset defaults to the new club's server.
  const clubSwitchInProgress = ref(false);
  let clubSwitchTimeout: ReturnType<typeof setTimeout> | null = null;
  const setClubSwitchInProgress = (value: boolean) => {
    clubSwitchInProgress.value = value;
    if (clubSwitchTimeout) clearTimeout(clubSwitchTimeout);
    // Safety: auto-clear after 10s in case loadClubData never completes
    if (value) {
      clubSwitchTimeout = setTimeout(() => {
        clubSwitchInProgress.value = false;
      }, 10000);
    }
  };
  watch(hasPendingCloudSync, (pending) => {
    if (pending) {
      syncAjaxBar.value?.start();
      // Durable intent: remember which club owes a push so a club switch,
      // reload, or failed push can't silently lose it (Phase 3 #15).
      markPendingSync(currentClubId.value);
    } else {
      syncAjaxBar.value?.stop();
    }
  });
  // Track when we went offline to detect sleep/long offline periods
  const offlineSince = ref<number | null>(null);

  // Sync mutex: prevent overlapping performCloudSync calls
  let syncInProgress = false;
  let syncRetryPending = false;

  // Debounce timer for batching rapid local mutations into one sync
  let syncDebounceTimer: ReturnType<typeof setTimeout> | null = null;

  // Set when the most recent push attempt failed. While true, the pending
  // flag means "push failed, awaiting retry" rather than "push armed" — the
  // staleness poll is allowed to PULL server state in that case (pending
  // blocks push-dedup, not pull).
  let pushFailed = false;

  // ---- Durable per-club pending-sync marker (RESET_DECISION Phase 3 #15) ----
  // hasPendingCloudSync is session state — a push dropped by the club-switch
  // guard (or a failed push before reload) loses the write club-wide if the
  // club is never revisited in a state that re-arms it. Persisting a dirty
  // marker per club lets the mount/switch-in path re-arm the push.
  const pendingSyncKey = (clubId: string) => `pending_sync_${clubId}`;
  const markPendingSync = (clubId: string) => {
    if (clubId) LocalStorage.set(pendingSyncKey(clubId), Date.now());
  };
  const clearPendingSync = (clubId: string) => {
    if (clubId) LocalStorage.remove(pendingSyncKey(clubId));
  };
  const hasPendingSyncMarker = (clubId: string): boolean =>
    !!clubId && LocalStorage.getItem(pendingSyncKey(clubId)) != null;

  // Smart-merge wrapper: runs reset-advantage detection first; when the
  // server carries a newer reset checkpoint for a collection, that
  // collection is adopted wholesale from the server instead of LWW-merged
  // (contract §2). Unflagged collections/settings stay on mergeAppState.
  const RESET_DISCARDED_MESSAGE =
    'Club data was reset — unsynced changes discarded';
  const mergeWithResetAdvantage = (
    local: AppState,
    server: AppState,
  ): AppState => {
    const advantage = detectServerResetAdvantage(local, server);
    const flagged =
      advantage.players ||
      advantage.queues ||
      advantage.matches ||
      advantage.completedMatches ||
      advantage.actionLogs ||
      advantage.stats;
    if (!flagged) {
      return perfMeasure('cloudsync.merge', () =>
        mergeAppState(local, server, currentClubUUID.value),
      );
    }
    const merged = perfMeasure('cloudsync.merge', () => {
      const m = mergeAppState(local, server, currentClubUUID.value);
      applyServerResetAdvantage(
        m,
        server,
        advantage,
        currentClubUUID.value,
      );
      return m;
    });
    notify({
      type: 'info',
      message: RESET_DISCARDED_MESSAGE,
      timeout: 4000,
    });
    return merged;
  };

  // Dirty-unit tracked merge shared by the push path (pre-push /
  // CAS-retry re-merge) and the inbound read path (privileged+dirty
  // applyServerMatchmaking): only units genuinely edited since the last
  // sync baseline compete in mergeAppState's client-clock LWW — clean
  // units are pre-seeded with the server version so a stale offline
  // admin's untouched carryover can't out-stamp newer server content and
  // re-propagate (or get laundered into state on the read path). After
  // the merge, refreshBaselineAfterMerge — NOT captureBaseline —
  // re-baselines the clean (server-adopted) units while dirty units keep
  // their pre-merge fingerprints: still owed to the server. baseline=null
  // → all units dirty → identical to the pre-fix merge.
  const mergeForPush = (serverMatchmaking: AppState) => {
    const clubUUID = currentClubUUID.value;
    const baseline = loadBaseline(clubUUID);
    const dirty = computeDirtyUnits(MatchmakingApp.state, baseline);
    const merged = mergeWithResetAdvantage(
      buildLocalForMerge(MatchmakingApp.state, serverMatchmaking, dirty),
      serverMatchmaking,
    );
    // Assign only keys whose content actually changed — identical merges
    // keep their references and don't invalidate the page's computeds.
    perfMeasure('cloudsync.apply-state', () =>
      applyMergedState(MatchmakingApp.state, merged),
    );
    // Re-baseline the clean (server-adopted) units so a later merge in
    // the same push — e.g. a CAS-retry re-merge — or the next push
    // doesn't mistake adopted content for local edits. Dirty units keep
    // their pre-merge fingerprints: still owed to the server.
    const nextBaseline = refreshBaselineAfterMerge(
      baseline,
      MatchmakingApp.state,
      dirty,
    );
    if (nextBaseline && nextBaseline !== baseline) {
      saveBaseline(clubUUID, nextBaseline);
    }
  };

  // Realtime subscription handle — declared early so performCloudSync can
  // check isRealtimeActive() via closure. Assigned in startRealtime().
  let realtimeUnsub: (() => void) | null = null;
  const isRealtimeActive = () => realtimeUnsub !== null && isOnline.value;

  // Timestamp-only read — cheap probe for whether the server state moved.
  const readServerTimestamp = async (): Promise<number> => {
    const lightResult = await likhaClient.request(
      readItems('club', {
        filter: { id: { _eq: currentClubUUID.value } },
        fields: [
          'json(appState, matchmaking.lastModified)',
        ] as unknown as string[],
      }),
    );
    return parseLightweightTimestamp(lightResult);
  };

  const readServerMatchmaking = async (): Promise<AppState | undefined> => {
    const serverResult = await likhaClient.request(
      readItems('club', {
        filter: { id: { _eq: currentClubUUID.value } },
        fields: ['appState'],
      }),
    );
    const serverAppState = (
      serverResult?.[0] as unknown as {
        appState?: { matchmaking?: AppState };
      }
    )?.appState;
    return serverAppState?.matchmaking;
  };

  // Pre-write verify + CAS probe result. `lastModified` is the moved-check
  // timestamp; `undefined` means the json() alias couldn't vouch for it
  // (field absent/unsupported) → caller must fall back to the full blob
  // read. `matchmaking` is only populated by the full-probe fallback.
  type ClubRowProbe = {
    dateUpdated?: string;
    lastModified?: number;
    matchmaking?: AppState;
  };

  // Slim probe (PR-B B2): one read returning the row's `date_updated`
  // (the compare-and-swap token for the conditional PATCH below) plus the
  // matchmaking lastModified via the json() field function — NOT the full
  // appState blob. The blob is only fetched when the timestamp says the
  // server moved (or can't be trusted), removing 1-2 full-blob reads per
  // push attempt on the common no-conflict path.
  const readServerClubRow = async (): Promise<ClubRowProbe | undefined> => {
    const rows = await likhaClient.request(
      readItems('club', {
        filter: { id: { _eq: currentClubUUID.value } },
        fields: [
          'date_updated',
          'json(appState,matchmaking.lastModified)',
        ] as unknown as string[],
      }),
    );
    const row = rows?.[0] as
      | {
          date_updated?: string;
          appState_matchmaking_lastModified_json?: number | null;
        }
      | undefined;
    if (!row) return undefined;
    const rawTs = row.appState_matchmaking_lastModified_json;
    return {
      dateUpdated: row.date_updated,
      // Alias key absent → json() path unusable → undefined forces the
      // full blob read below (pre-slim verify behavior). A present null
      // legitimately means "no lastModified" → 0.
      lastModified:
        rawTs === undefined ? undefined : Number(rawTs ?? 0),
    };
  };

  // Full probe — the pre-slim shape (appState + date_updated). Used only
  // when the slim probe's request itself fails (json() rejected outright),
  // so the CAS token AND the merge blob arrive in one read.
  const readServerClubRowFull = async (): Promise<
    ClubRowProbe | undefined
  > => {
    const rows = await likhaClient.request(
      readItems('club', {
        filter: { id: { _eq: currentClubUUID.value } },
        fields: ['appState', 'date_updated'],
      }),
    );
    const row = rows?.[0] as
      | {
          appState?: { matchmaking?: AppState };
          date_updated?: string;
        }
      | undefined;
    if (!row) return undefined;
    return {
      dateUpdated: row.date_updated,
      lastModified: row.appState?.matchmaking?.lastModified,
      matchmaking: row.appState?.matchmaking,
    };
  };

  // Immediate sync to cloud (read-before-write for multi-admin conflict detection)
  const performCloudSync = async (skipServerMerge = false) => {
    if (isOpenPlay.value) return;
    if (clubSwitchInProgress.value) {
      // Drop this attempt, but the durable per-club marker written when the
      // pending flag armed keeps the intent alive for the next visit.
      hasPendingCloudSync.value = false;
      return;
    }

    // Mutex: if another sync is in-flight, mark pending and bail.
    if (syncInProgress) {
      syncRetryPending = true;
      return;
    }
    syncInProgress = true;
    hasPendingCloudSync.value = true;

    if (!isOnline.value || !likhaUrl.value || !currentClubUUID.value) {
      syncInProgress = false;
      return;
    }

    try {
      // 1. Read current server state first (skip if we're coming back online with offline changes)
      let serverMatchmaking: AppState | undefined;
      let serverTimestamp = 0;
      if (!skipServerMerge) {
        if (shouldUseLightweightRead(isRealtimeActive(), isOnline.value)) {
          // Lightweight read: just check lastModified timestamp via json() function.
          // When realtime is active, it keeps lastSyncedServerTimestamp current,
          // so a timestamp-only check is sufficient to detect concurrent writes.
          try {
            serverTimestamp = await perfMeasureAsync(
              'cloudsync.read-ts',
              () => readServerTimestamp(),
            );

            // If timestamp matches, skip full read — realtime kept us current.
            if (
              !shouldSkipFullRead(
                serverTimestamp,
                lastSyncedServerTimestamp.value,
              )
            ) {
              // Timestamp moved — do full read to get changes for merging.
              serverMatchmaking = await perfMeasureAsync(
                'cloudsync.read-full',
                () => readServerMatchmaking(),
              );
              serverTimestamp = serverMatchmaking?.lastModified ?? 0;
            }
          } catch {
            // json() failed — fall back to full read (safe).
            serverMatchmaking = await perfMeasureAsync(
              'cloudsync.read-full',
              () => readServerMatchmaking(),
            );
            serverTimestamp = serverMatchmaking?.lastModified ?? 0;
          }
        } else {
          // Realtime not active — do full read (existing behavior).
          serverMatchmaking = await perfMeasureAsync(
            'cloudsync.read-full',
            () => readServerMatchmaking(),
          );
          serverTimestamp = serverMatchmaking?.lastModified ?? 0;
        }
      }

      // 2. Only allow admins/moderators to write to the cloud.
      // Privilege fail-closed (reset-detection contract §4): clubAdminIds /
      // clubModeratorIds may be seeded from the club_meta_* cache and drive
      // UI only — they never authorize a push. Authorization requires the
      // meta entry to pass isClubPrivilegeMetaVerified — `verified: true`
      // written only after a fresh admins/moderators M2M fetch, inside
      // CLUB_PRIVILEGE_META_TTL_MS, with a non-future timestamp — AND the
      // user present in that verified id snapshot. Legacy, expired, or
      // future-dated entries → no push (a stale verified flag alone must
      // not authorize pushes indefinitely once fetches stop).
      const privilegeMeta = LocalStorage.getItem(
        `club_meta_${currentClubId.value}`,
      ) as ClubPrivilegeMeta | null;
      const verifiedIds = isClubPrivilegeMetaVerified(privilegeMeta)
        ? [
            ...(privilegeMeta?.adminIds ?? []),
            ...(privilegeMeta?.moderatorIds ?? []),
          ]
        : [];
      const isVerifiedPrivileged =
        !!currentUserId.value && verifiedIds.includes(currentUserId.value);
      if (!isVerifiedPrivileged) {
        // Non-privileged (or privilege-unverified) users still advance their
        // base version so they don't false-conflict later.
        lastSyncedServerTimestamp.value = serverTimestamp;
        hasPendingCloudSync.value = false;
        pushFailed = false;
        syncInProgress = false;
        // Durable marker: keep it only while the user still looks privileged
        // in the UI-seeded refs — their role may simply be unverified and a
        // later fresh fetch can confirm it. Plain non-privileged users can
        // never push; their local edits resolve via server-wins on load.
        const uiPrivileged =
          !!currentUserId.value &&
          (clubAdminIds.value.has(currentUserId.value) ||
            clubModeratorIds.value.has(currentUserId.value));
        if (!uiPrivileged) clearPendingSync(currentClubId.value);
        return;
      }

      // 2b. Only sync if local state belongs to this club
      if (MatchmakingApp.state.clubId !== currentClubId.value) {
        hasPendingCloudSync.value = false;
        pushFailed = false;
        syncInProgress = false;
        return;
      }

      // 3. Optimistic concurrency: if the server moved since the version our local
      // state was based on, another privileged user wrote concurrently → smart-merge before pushing.
      if (
        serverMatchmaking &&
        serverTimestamp !== lastSyncedServerTimestamp.value
      ) {
        // mergeForPush: dirty-unit tracked merge — clean units adopt the
        // server version wholesale, dirty units LWW; reset-advantage
        // adoption still runs inside (contract §2, hook point b).
        mergeForPush(serverMatchmaking);
        // Extra safety: ensure no player appears in multiple matches
        MatchmakingApp.enforceOneMatchPerPlayer();
        notify({
          type: 'info',
          message: 'Merged concurrent changes from another session.',
          timeout: 3000,
        });
      }

      // 4. Pre-write verify + CAS push. Directus has no native OCC, but a
      // PATCH /items/club whose body carries
      //   { query: { filter: { id: {_eq}, date_updated: {_eq: <token>} } },
      //     data: { appState } }
      // (what updateItems emits for a Query argument) is an atomic
      // conditional UPDATE: the write lands only while the row still
      // matches, so a concurrent write in the read→PATCH gap yields an
      // empty result instead of a silent clobber. On conflict we re-fetch,
      // reset-aware merge, and retry exactly once — bounded, no loop.
      const MAX_CAS_ATTEMPTS = 2;
      let casConflict = false;
      for (let attempt = 0; attempt < MAX_CAS_ATTEMPTS; attempt++) {
        // Fresh probe: date_updated CAS token + json() lastModified moved-
        // check. The full appState blob is fetched ONLY when the timestamp
        // demands it (moved / unverifiable / CAS retry). No token → abort:
        // an unconditional PATCH would reopen the clobber window this
        // guard exists to close, and the outer catch arms pushFailed/
        // pending for a later retry.
        let probe: ClubRowProbe | undefined;
        try {
          probe = await perfMeasureAsync('cloudsync.cas-probe', () =>
            readServerClubRow(),
          );
        } catch {
          // json() alias rejected outright (older Directus / field-
          // function error) — fall back to the full probe shape so both
          // the CAS token and the merge blob arrive in one read.
          probe = await perfMeasureAsync('cloudsync.cas-probe-full', () =>
            readServerClubRowFull(),
          );
        }
        const casToken = probe?.dateUpdated;
        if (!casToken) {
          throw new Error(
            '[cloudSync] pre-write verify read returned no club row',
          );
        }
        // Commit-order check: the probe's date_updated is the newest
        // server commit. If it is ahead of this device's commit
        // watermark, the server holds state we haven't incorporated
        // (realtime dead + poll not yet run) — force the blob read and
        // merge even when lastModified coincidentally matches, so the
        // push can't clobber a fresher commit.
        const probeCommitTs = casToken ? Date.parse(casToken) || 0 : 0;
        const serverAheadOfApplied =
          probeCommitTs > 0 && probeCommitTs > lastAppliedCommitTs.value;
        const observedTimestamp =
          serverTimestamp || lastSyncedServerTimestamp.value;
        // Blob required when: CAS retry (merge is forced — the conflicting
        // write may carry a reset whose checkpoint compare alone wouldn't
        // surface), the slim probe couldn't produce a timestamp (json()
        // field absent → fallback to the pre-slim full read), or the
        // server timestamp moved since our observed version.
        const probeTs = probe?.lastModified;
        const blobRequired =
          attempt > 0 ||
          probeTs === undefined ||
          probeTs !== observedTimestamp ||
          serverAheadOfApplied;
        let fresh = probe?.matchmaking;
        if (blobRequired && fresh === undefined) {
          fresh = await perfMeasureAsync('cloudsync.cas-blob', () =>
            readServerMatchmaking(),
          );
        }
        // The blob's own stamp is the freshest moved-check signal — prefer
        // it over the probe's json() value (the blob read is the later
        // request and may reflect a write that landed in between).
        const verifyTimestamp = fresh?.lastModified ?? probeTs ?? 0;
        if (
          fresh &&
          (attempt > 0 ||
            verifyTimestamp !== observedTimestamp ||
            serverAheadOfApplied)
        ) {
          // Same reset-advantage adoption as the pre-push merge — the
          // server may have moved precisely because another admin reset
          // (contract §2, hook point c). Dirty-unit tracked like the
          // pre-push merge so clean units adopt this fresher blob.
          mergeForPush(fresh);
          MatchmakingApp.enforceOneMatchPerPlayer();
          // The merge just incorporated the server's newest commit —
          // advance the watermark so delayed older payloads are dropped.
          if (
            serverAheadOfApplied &&
            probeCommitTs > lastAppliedCommitTs.value
          ) {
            lastAppliedCommitTs.value = probeCommitTs;
            if (currentClubId.value) {
              saveLastAppliedCommitTs(currentClubId.value, probeCommitTs);
            }
          }
        }

        // 5. Stamp, push to cloud, persist locally, and advance our base
        // version. Re-stamped per attempt so a post-conflict merge retry
        // carries a fresh lastModified.
        const stamp = Date.now();
        MatchmakingApp.state.lastModified = stamp;
        MatchmakingApp.state.clubUUID = currentClubUUID.value;
        // NOTE: no `club` backfill here. Stamping unstamped matches with the
        // current club UUID laundered potentially-foreign matches into "proven
        // local" — they then passed isForeignClubMatch forever. Unstamped
        // matches already pass the conservative predicate, so the stamp bought
        // nothing for legit matches and only destroyed provenance.

        // Cross-club contamination guard (club-contamination-fix-spec §B):
        // the PATCHed appState strips matches proven stamped with a
        // different club UUID so they can never reach this club's row,
        // regardless of how they entered local state. Sanitizes a payload
        // COPY only — live MatchmakingApp.state keeps them until the
        // merge-side filter drops them locally; unstamped matches and an
        // empty club context always pass (isForeignClubMatch is
        // conservative by design).
        const cu = currentClubUUID.value;
        const pushedActiveMatches = filterForeignClubMatches(
          MatchmakingApp.state.activeMatches,
          cu,
        );
        const pushedCompletedMatches = filterForeignClubMatches(
          MatchmakingApp.state.completedMatches,
          cu,
        );
        const strippedForeignCount =
          MatchmakingApp.state.activeMatches.length -
            pushedActiveMatches.length +
          (MatchmakingApp.state.completedMatches.length -
            pushedCompletedMatches.length);

        // completedMatchIds is a bare string list with no club stamp — keep
        // it consistent with the stripped match set so a foreign matchId
        // can't leak into this club's row or poison tombstone classification.
        const foreignMatchIds = new Set<string>();
        if (strippedForeignCount > 0) {
          for (const m of [
            ...MatchmakingApp.state.activeMatches,
            ...MatchmakingApp.state.completedMatches,
          ]) {
            if (isForeignClubMatch(m.club, cu)) foreignMatchIds.add(m.matchId);
          }
        }
        const pushedCompletedMatchIds = foreignMatchIds.size
          ? (MatchmakingApp.state.completedMatchIds ?? []).filter(
              (id) => !foreignMatchIds.has(id),
            )
          : MatchmakingApp.state.completedMatchIds;

        if (strippedForeignCount > 0) {
          // Sanitize LIVE state too, not just the payload copy: proven-
          // foreign matches don't belong to this club's blob, and leaving
          // them lets cache-restore / other adoption paths re-seed them.
          MatchmakingApp.state.activeMatches = [...pushedActiveMatches];
          MatchmakingApp.state.completedMatches = [...pushedCompletedMatches];
          if (foreignMatchIds.size && MatchmakingApp.state.completedMatchIds) {
            MatchmakingApp.state.completedMatchIds = [
              ...(pushedCompletedMatchIds ?? []),
            ];
          }
          console.info(
            `[cloudSync] push stripped ${strippedForeignCount} foreign-club match(es) from payload + live state`,
          );
        }
        const payload = {
          matchmaking: {
            ...MatchmakingApp.state,
            activeMatches: pushedActiveMatches,
            completedMatches: pushedCompletedMatches,
            completedMatchIds: pushedCompletedMatchIds ?? [],
          },
        };
        // Dirty-tracker baseline for THIS pushed blob — fingerprint the
        // STRIPPED payload shape (not live state) so baseline ≡ the accepted
        // commit. Fingerprinting unstripped state would record foreign
        // matches as clean/synced and let them skip dirty-tracking next merge.
        // Snapshot now, before the network await, so edits landing mid-flight
        // are not in the accepted commit and must stay dirty for next merge.
        const pushedBaseline = captureBaseline({
          ...MatchmakingApp.state,
          activeMatches: pushedActiveMatches,
          completedMatches: pushedCompletedMatches,
          completedMatchIds: pushedCompletedMatchIds ?? [],
        } as AppState);

        const casResult: unknown = await perfMeasureAsync(
          'cloudsync.push',
          () =>
            likhaClient.request(
              updateItems(
                'club',
                {
                  filter: {
                    id: { _eq: currentClubUUID.value },
                    date_updated: { _eq: casToken },
                  },
                },
                {
                  appState: payload,
                },
              ),
            ),
        );

        if (Array.isArray(casResult) && casResult.length === 0) {
          // CAS conflict: the row's date_updated moved between our probe
          // and the PATCH — someone else wrote first. Loop re-probes,
          // merges their state in, and retries with the fresh token.
          casConflict = true;
          console.warn(
            '[cloudSync] CAS conflict — server row changed mid-push, re-merging and retrying once',
          );
          continue;
        }
        casConflict = false;

        perfMeasure('cloudsync.persist', () =>
          MatchmakingApp.persistSilently(),
        );
        lastSyncedServerTimestamp.value = stamp;
        if (currentClubId.value) {
          saveLastSyncedTimestamp(currentClubId.value, stamp);
        }
        // Our PATCH just created the newest commit — advance the
        // watermark so delayed older payloads are dropped on arrival.
        const pushedRow = (
          Array.isArray(casResult) ? casResult[0] : casResult
        ) as { date_updated?: string } | undefined;
        const pushedCommitTs = pushedRow?.date_updated
          ? Date.parse(pushedRow.date_updated) || 0
          : 0;
        if (
          pushedCommitTs > 0 &&
          pushedCommitTs > lastAppliedCommitTs.value &&
          currentClubId.value
        ) {
          lastAppliedCommitTs.value = pushedCommitTs;
          saveLastAppliedCommitTs(currentClubId.value, pushedCommitTs);
        }
        hasPendingCloudSync.value = false;
        pushFailed = false;
        clearPendingSync(currentClubId.value);
        // Dirty-tracker baseline: the pushed blob is now the sync point —
        // re-fingerprint so only post-push edits count as dirty next time.
        // pushedBaseline was captured at payload-build time (pre-await) so
        // it describes exactly what the server accepted.
        if (currentClubUUID.value) {
          saveBaseline(currentClubUUID.value, pushedBaseline);
        }
        syncRetryPending = false;
        break;
      }

      if (casConflict) {
        // Bounded retry exhausted — leave pending + the durable marker
        // armed; the debounce/rearm/poll machinery retries on the next
        // trigger rather than spinning here.
        throw new Error(
          '[cloudSync] CAS conflict persisted after bounded retry',
        );
      }
    } catch (err) {
      // Handle 401 Unauthorized errors
      if (await handleAuthError(err, router)) {
        syncInProgress = false;
        return;
      }
      console.error('Failed to sync to cloud:', err);
      hasPendingCloudSync.value = true;
      // Durable intent survives the failure — the per-club marker re-arms
      // the push on the next mount/switch-in even if this session ends.
      pushFailed = true;
      markPendingSync(currentClubId.value);
    } finally {
      syncInProgress = false;
      // If another sync was requested while we were busy, run one follow-up.
      if (syncRetryPending) {
        syncRetryPending = false;
        performCloudSync();
      }
    }
  };

  // Pre-logout flush (RESET_DECISION Phase 3 #16): useAuth.logout() drains
  // registered hooks BEFORE credentials are wiped, so a pending push still
  // has a valid token — otherwise the debounce/pagehide flush would fire
  // post-wipe, 401, and drop e.g. a just-issued reset. Bounded to 5s by
  // useAuth's flushBeforeLogout; performCloudSync's own gates (online,
  // verified privilege, club match, reset-aware merge, CAS) keep it safe.
  const unregisterBeforeLogout = registerBeforeLogoutHook(async () => {
    if (syncDebounceTimer) {
      clearTimeout(syncDebounceTimer);
      syncDebounceTimer = null;
    }
    if (
      !hasPendingCloudSync.value &&
      !hasPendingSyncMarker(currentClubId.value)
    ) {
      return;
    }
    await performCloudSync();
  });

  const updateOnlineStatus = () => {
    const wasOffline = !isOnline.value;
    isOnline.value = navigator.onLine;

    // Track when we went offline
    if (!isOnline.value && wasOffline) {
      offlineSince.value = Date.now();
    }

    // If we just came back online and have pending sync, sync now with retry
    if (isOnline.value && wasOffline && hasPendingCloudSync.value) {
      const attemptSync = async (retries = 3, delay = 1000) => {
        try {
          // Check if we were offline for a long time (e.g., sleep)
          const offlineDuration = offlineSince.value
            ? Date.now() - offlineSince.value
            : 0;
          const wasSleeping = offlineDuration > 5 * 60 * 1000; // 5 minutes

          // When coming back online after sleep/offline, prioritize server state
          // to avoid overwriting newer changes from other devices (e.g., phone)
          await performCloudSync(false);
          // After successful sync, refresh ratings to pull the updated values from cloud
          void refreshPlayerRatings();

          if (wasSleeping) {
            notify({
              type: 'info',
              message: 'Back online. Synced with server data.',
              timeout: 3000,
            });
          }
        } catch {
          if (retries > 0) {
            setTimeout(() => attemptSync(retries - 1, delay * 2), delay);
          } else {
            notify({
              type: 'negative',
              message: 'Cloud sync failed after reconnect. Will retry.',
              timeout: 3000,
            });
          }
        }
      };
      attemptSync();
      notify({
        type: 'positive',
        message: 'Back online. Syncing to cloud...',
        timeout: 2000,
      });
    }

    // Re-establish live updates after a reconnect if the socket dropped, and
    // refresh ratings that may have changed while we were offline.
    // Skip refreshPlayerRatings if we have pending sync (offline changes to push)
    // to avoid stale DB ratings overwriting our local offline changes before they sync.
    if (isOnline.value && wasOffline) {
      offlineSince.value = null; // Reset offline tracking
      restartRealtime(); // Force clean reconnect
      // If we have pending sync, don't refresh ratings yet - let the sync complete first
      // Otherwise, refresh to get latest data from server
      if (!hasPendingCloudSync.value) void refreshPlayerRatings();
    }
  };

  // ---- Real-time sync (WebSocket subscription) ----
  // Pushes other privileged users' changes to this client instantly, then smart-merges them.
  // realtimeUnsub is declared earlier (near performCloudSync) so the closure can check isRealtimeActive().
  let realtimeStarting = false;

  type ClubRealtimeMessage = {
    type?: string;
    event?: 'init' | 'create' | 'update' | 'delete';
    data?:
      | Array<{
          id?: string;
          date_updated?: string;
          appState?: { matchmaking?: AppState };
        }>
      | {
          id?: string;
          date_updated?: string;
          appState?: { matchmaking?: AppState };
        };
  };

  // ---- Realtime membership/role-field watch (contract §4 freshness) -----
  // The subscription carries the players/admins/moderators M2M ids. Role
  // changes are diffed against the previous realtime payload (the local
  // privilege sets are intersected with members, so they are not a faithful
  // role snapshot). Player membership rows are compared directly with the
  // cached/mapped member list — including junction ids — so an externally
  // removed or duplicated member is detected even on the first update after
  // the subscription starts. Either change makes the verified club_meta_*
  // privilege snapshot stale: invalidate it fail-closed, then refresh. A
  // role change uses the full loadClubData path; a players-only change only
  // needs the lighter member refresh, which rewrites club_meta_*.members.
  let lastRoleSnapshot: { uuid: string; key: string } | null = null;
  let memberRefreshInFlight = false;
  let memberRefreshQueued = false;

  // Membership edits can arrive in bursts (or while the first authoritative
  // refetch is still in flight). Never overlap refetches, but remember that a
  // newer edit was observed so eventual consistency does not depend on whether
  // the in-flight response happened to include that edit.
  const requestMemberRefresh = () => {
    if (memberRefreshInFlight) {
      memberRefreshQueued = true;
      return;
    }
    memberRefreshInFlight = true;
    void refreshClubMembers()
      .catch((err) => {
        console.warn('[realtime] member-change refresh failed:', err);
      })
      .finally(() => {
        memberRefreshInFlight = false;
        if (memberRefreshQueued) {
          memberRefreshQueued = false;
          requestMemberRefresh();
        }
      });
  };

  const extractRoleIds = (rel: unknown): string[] => {
    if (!Array.isArray(rel)) return [];
    const ids = rel
      .map((entry) => {
        const user = (
          entry as {
            directus_users_id?: { id?: unknown } | string | null;
          } | null
        )?.directus_users_id;
        if (typeof user === 'string') return user;
        const id = (user as { id?: unknown } | null | undefined)?.id;
        return typeof id === 'string' ? id : undefined;
      })
      .filter((id): id is string => typeof id === 'string');
    return ids.sort();
  };

  const invalidateVerifiedClubMeta = () => {
    const metaKey = `club_meta_${currentClubId.value}`;
    const meta = LocalStorage.getItem(metaKey) as Record<
      string,
      unknown
    > | null;
    if (meta && typeof meta === 'object') {
      LocalStorage.set(metaKey, { ...meta, verified: false });
    }
  };

  const handleRealtimeMembershipFields = (item: unknown) => {
    const row = item as {
      admins?: unknown;
      moderators?: unknown;
      players?: unknown;
    } | null;
    // Payloads without any M2M fields (older server, stripped response)
    // carry no membership signal — nothing to diff.
    if (
      !row ||
      (row.admins === undefined &&
        row.moderators === undefined &&
        row.players === undefined)
    ) {
      return;
    }

    let rolesChanged = false;
    if (row.admins !== undefined || row.moderators !== undefined) {
      const uuid = currentClubUUID.value;
      const key = JSON.stringify({
        admins: extractRoleIds(row.admins),
        moderators: extractRoleIds(row.moderators),
      });
      const firstObservation =
        !lastRoleSnapshot || lastRoleSnapshot.uuid !== uuid;
      rolesChanged =
        !firstObservation && lastRoleSnapshot?.key !== key;
      lastRoleSnapshot = { uuid, key };
    }

    const playersChanged =
      row.players !== undefined &&
      !playerJunctionsMatchMembers(row.players, clubMembers.value);

    if (!rolesChanged && !playersChanged) return;
    invalidateVerifiedClubMeta();

    if (rolesChanged) {
      if (currentClubId.value) {
        void loadClubData(currentClubId.value).catch((err) => {
          console.warn('[realtime] role-change refresh failed:', err);
        });
      }
      return;
    }

    requestMemberRefresh();
  };

  // Non-privileged server-wins overwrite, extracted so the whole sweep is
  // one perfMeasure span ('cloudsync.apply-serverwins'). collectionEqual
  // guards keep identical collections' references so the Club page
  // computeds aren't invalidated by a no-op overwrite; it early-exits at
  // the first differing element instead of serializing whole collections.
  const overwriteStateFromServer = (serverMatchmaking: AppState) => {
    if (
      serverMatchmaking.players &&
      !collectionEqual(
        MatchmakingApp.state.players,
        serverMatchmaking.players,
      )
    ) {
      MatchmakingApp.state.players = { ...serverMatchmaking.players };
    }
    if (
      serverMatchmaking.queues &&
      !collectionEqual(MatchmakingApp.state.queues, serverMatchmaking.queues)
    ) {
      MatchmakingApp.state.queues = [...serverMatchmaking.queues];
    }
    // Cross-club guard: this wholesale overwrite bypasses mergeAppState's
    // foreign-match filter, so a contaminated server blob would adopt
    // foreign-club matches verbatim for non-privileged/clean devices.
    // Strip proven-foreign matches; unstamped/legacy ones are kept. Also
    // (re)stamp state.clubUUID to the authoritative current club — this path
    // previously never set it, leaving a stale stamp that fed the
    // mergeClubUUID ambiguity hole.
    const overwriteClubUUID = currentClubUUID.value;
    MatchmakingApp.state.clubUUID = overwriteClubUUID;
    if (
      serverMatchmaking.activeMatches &&
      !collectionEqual(
        MatchmakingApp.state.activeMatches,
        serverMatchmaking.activeMatches,
      )
    ) {
      MatchmakingApp.state.activeMatches = filterForeignClubMatches(
        serverMatchmaking.activeMatches,
        overwriteClubUUID,
      );
    }
    if (
      serverMatchmaking.completedMatches &&
      !collectionEqual(
        MatchmakingApp.state.completedMatches,
        serverMatchmaking.completedMatches,
      )
    ) {
      MatchmakingApp.state.completedMatches = filterForeignClubMatches(
        serverMatchmaking.completedMatches,
        overwriteClubUUID,
      );
    }
    if (
      serverMatchmaking.completedMatchIds &&
      !collectionEqual(
        MatchmakingApp.state.completedMatchIds,
        serverMatchmaking.completedMatchIds,
      )
    ) {
      MatchmakingApp.state.completedMatchIds = [
        ...serverMatchmaking.completedMatchIds,
      ];
    }
    if (
      serverMatchmaking.actionLogs &&
      !collectionEqual(
        MatchmakingApp.state.actionLogs,
        serverMatchmaking.actionLogs,
      )
    ) {
      MatchmakingApp.state.actionLogs = [...serverMatchmaking.actionLogs];
    }
    // Overwrite settings — non-privileged users don't have local settings to preserve
    copyServerSettings(serverMatchmaking, SETTINGS_OVERWRITE_FIELDS, false);
    // Carry checkpoint timestamps
    MatchmakingApp.state.playersResetAt =
      serverMatchmaking.playersResetAt ?? 0;
    MatchmakingApp.state.queuesResetAt = serverMatchmaking.queuesResetAt ?? 0;
    MatchmakingApp.state.matchesResetAt =
      serverMatchmaking.matchesResetAt ?? 0;
    MatchmakingApp.state.statsResetAt = serverMatchmaking.statsResetAt ?? 0;
    MatchmakingApp.state.completedMatchesResetAt =
      serverMatchmaking.completedMatchesResetAt ?? 0;
    MatchmakingApp.state.actionLogsResetAt =
      serverMatchmaking.actionLogsResetAt ?? 0;
    if (serverMatchmaking.settingsFieldTimestamps) {
      MatchmakingApp.state.settingsFieldTimestamps = {
        ...serverMatchmaking.settingsFieldTimestamps,
      };
    }
    // Server-wins overwrite discards any local unpushed intent — the
    // durable marker is stale now.
    clearPendingSync(currentClubId.value);
    // Wholesale adoption: the adopted content is synced, not a local
    // edit — refresh the dirty-tracker baseline so it isn't flagged
    // dirty (and re-competed in LWW) on the next push.
    if (currentClubUUID.value) {
      saveBaseline(
        currentClubUUID.value,
        captureBaseline(MatchmakingApp.state),
      );
    }
  };

  const applyServerMatchmaking = (
    serverMatchmaking?: AppState,
    rowCommitTs = 0,
  ) => {
    if (!serverMatchmaking) return;
    // Commit-order guard: date_updated is stamped by Directus in commit
    // order — the only trustworthy recency key (lastModified is the
    // writer's client clock and inverts under skew). A payload whose
    // commit is older than the newest one this device has already seen
    // is strictly stale: its appState is an older whole-state snapshot
    // that can only regress local data. Drop it before any merge.
    if (
      rowCommitTs > 0 &&
      lastAppliedCommitTs.value > 0 &&
      rowCommitTs < lastAppliedCommitTs.value
    ) {
      return;
    }
    // Advance the commit watermark on sight — even if the apply below
    // echo-skips or throws, the next pull re-reads the same (or newer)
    // commit and self-heals. Equal timestamps pass: same-commit
    // redelivery is handled idempotently by the merge/echo checks.
    if (rowCommitTs > lastAppliedCommitTs.value) {
      lastAppliedCommitTs.value = rowCommitTs;
      if (currentClubId.value) {
        saveLastAppliedCommitTs(currentClubId.value, rowCommitTs);
      }
    }
    const incomingTs = serverMatchmaking.lastModified ?? 0;
    // Ignore the echo of our own last write.
    if (incomingTs === lastSyncedServerTimestamp.value) {
      return;
    }

    // Bound the incoming history the same way local writes do — an uncapped
    // blob written by an older client otherwise stays large forever here.
    perfMeasure('cloudsync.apply-prep', () =>
      enforceCompletedCaps(serverMatchmaking),
    );

    const isCurrentUserPrivilegedForSync =
      currentUserId.value &&
      (clubAdminIds.value.has(currentUserId.value) ||
        clubModeratorIds.value.has(currentUserId.value));

    // Suppress settings_change logs during programmatic merge —
    // server-driven settings changes should not be attributed to the
    // local admin in the action log.
    MatchmakingApp.suppressSettingsLog = true;
    try {
      // Only merge when this device actually has unsynced local writes —
      // lastModified (stamped by saveState on every mutation, never by
      // persistSilently) ahead of the last-synced server stamp. A clean
      // device that only views data takes the server-wins overwrite so its
      // stale persisted entities can't union-merge back and get re-pushed.
      // hasPendingCloudSync also counts as dirty: a failed push leaves
      // lastModified == lastSynced after a pull-merge while edits are still
      // owed to the server — they must keep merging, not be overwritten.
      const localHasUnsyncedChanges =
        (MatchmakingApp.state.lastModified ?? 0) >
          lastSyncedServerTimestamp.value || hasPendingCloudSync.value;
      if (isCurrentUserPrivilegedForSync && localHasUnsyncedChanges) {
        // Privileged + dirty: smart-merge so local offline edits are
        // preserved. mergeForPush runs the SAME dirty-unit tracked merge
        // as the push path — clean units adopt the server version
        // wholesale so stale local carryover can't win LWW and get
        // laundered into state (the read-path hole); only genuinely dirty
        // units compete, and refreshBaselineAfterMerge keeps them dirty
        // (still owed to the server). mergeWithResetAdvantage inside
        // wholesale-adopts collections whose server reset checkpoint beats
        // ours (contract §2, hook point a).
        mergeForPush(serverMatchmaking);
        // The merge result still owes the server a push — keep the durable
        // marker honest even if the session pending flag was dropped.
        markPendingSync(currentClubId.value);
        // Extra safety: ensure no player appears in multiple matches
        // and no court has multiple in-progress matches
        MatchmakingApp.enforceOneMatchPerPlayer();
        MatchmakingApp.enforceOneMatchPerCourt();
      } else {
        // Non-privileged: server is source of truth — direct overwrite, no merge.
        perfMeasure('cloudsync.apply-serverwins', () =>
          overwriteStateFromServer(serverMatchmaking),
        );
      }
    } finally {
      // Re-enable settings_change logging now that the merge is complete —
      // finally so a merge exception can't leave logging stuck off.
      MatchmakingApp.suppressSettingsLog = false;
    }

    perfMeasure('cloudsync.persist', () =>
      MatchmakingApp.persistSilently(),
    );
    // Base version only moves forward — an out-of-order older realtime
    // message must not regress it and trigger spurious conflict merges.
    lastSyncedServerTimestamp.value = Math.max(
      lastSyncedServerTimestamp.value,
      incomingTs,
    );
    if (currentClubId.value) {
      saveLastSyncedTimestamp(
        currentClubId.value,
        lastSyncedServerTimestamp.value,
      );
    }
  };

  // ---- Realtime appState coalescing (PR-B B1) --------------------------
  // A burst of WS messages (multi-admin edits, or our own push echo
  // landing in the same window as a remote write) would otherwise run a
  // full merge + collectionEqual sweep + persist per message. Buffer the
  // appState payloads and flush the newest-wins winner after a ~50ms
  // trailing window instead.
  //
  // Selection is by MAX lastModified, NOT last-arrived: our own push echo
  // can arrive AFTER a remote write in the same window, and keeping the
  // last arrival would retain the echo — which applyServerMatchmaking then
  // echo-suppresses — while the newer remote write is dropped entirely.
  // Max-ts keeps the remote write; the echo loses the buffer slot.
  //
  // Timer-based (not rAF): rAF stalls in hidden tabs. pagehide /
  // visibilitychange flush immediately because background-tab timers are
  // throttled/suspended. Lossless: snapshots supersede — the flushed
  // payload is a full appState, and lastSyncedServerTimestamp's Math.max
  // keeps the base version monotonic regardless of flush order.
  const REALTIME_COALESCE_MS = 50;
  let realtimeCoalesceTimer: ReturnType<typeof setTimeout> | null = null;
  let pendingRealtimeMatchmaking:
    | { matchmaking: AppState; commitTs: number }
    | undefined;

  const flushRealtimeMatchmaking = () => {
    if (realtimeCoalesceTimer) {
      clearTimeout(realtimeCoalesceTimer);
      realtimeCoalesceTimer = null;
    }
    const pending = pendingRealtimeMatchmaking;
    pendingRealtimeMatchmaking = undefined;
    if (pending) {
      perfMeasure('cloudsync.realtime-flush', () =>
        applyServerMatchmaking(pending.matchmaking, pending.commitTs),
      );
    }
  };

  const bufferRealtimeMatchmaking = (
    matchmaking?: AppState,
    commitTs = 0,
  ) => {
    // Stripped/empty payloads never enter the buffer — and must not clear
    // a pending newer payload either.
    if (!matchmaking) return;
    const pending = pendingRealtimeMatchmaking;
    const pendingTs = pending?.matchmaking.lastModified ?? 0;
    const incomingTs = matchmaking.lastModified ?? 0;
    // Newest COMMIT wins the buffer slot: date_updated is stamped in
    // commit order and cannot invert under client clock skew, so it
    // beats lastModified whenever both are known. Ties/absent stamps
    // fall back to the payload's lastModified (pre-commit-token behavior).
    const pendingCommitTs = pending?.commitTs ?? 0;
    const wins =
      !pending ||
      commitTs > pendingCommitTs ||
      (commitTs === pendingCommitTs && incomingTs > pendingTs);
    if (wins) {
      pendingRealtimeMatchmaking = { matchmaking, commitTs };
    }
    // Arm the window on the FIRST buffered message only — a fixed trailing
    // window bounds flush latency to ~50ms even under a sustained burst
    // (debounce-reset would postpone indefinitely).
    if (!realtimeCoalesceTimer) {
      realtimeCoalesceTimer = setTimeout(
        flushRealtimeMatchmaking,
        REALTIME_COALESCE_MS,
      );
    }
  };

  // Watchdog state: distinguishes a dropped stream (retry with backoff)
  // from an intentional stop, and drives the polling fallback for
  // foregrounded-but-idle viewers (TV / second screen) who never emit a
  // focus/visibility event to trigger restartRealtime().
  let realtimeWanted = false;
  let realtimeRetryTimer: ReturnType<typeof setTimeout> | null = null;
  let realtimeRetryDelay = 3000;
  // Last time the stream produced any message. A stream can stay "open"
  // while silently delivering nothing (e.g. WS handshake auth issues for
  // cookie-mode logins) — the staleness poll below detects that.
  let lastRealtimeMessageAt = 0;

  const scheduleRealtimeRetry = () => {
    if (realtimeRetryTimer || !realtimeWanted) return;
    realtimeRetryTimer = setTimeout(() => {
      realtimeRetryTimer = null;
      if (realtimeWanted && isOnline.value && currentClubUUID.value) {
        void startRealtime();
      }
    }, realtimeRetryDelay);
    realtimeRetryDelay = Math.min(realtimeRetryDelay * 2, 30000);
  };

  const startRealtime = async () => {
    if (realtimeUnsub || realtimeStarting) return;
    if (!isOnline.value || !currentClubUUID.value) return;

    realtimeWanted = true;
    realtimeStarting = true;
    try {
      await likhaClient.connect();
      const { subscription, unsubscribe } = await likhaClient.subscribe(
        'club',
        {
          event: 'update',
          query: {
            filter: { id: { _eq: currentClubUUID.value } },
            fields: [
              'id',
              'appState',
              // Commit-order token — the coalescer/apply guard order by
              // this, never by the skewable in-payload lastModified.
              'date_updated',
              // Membership/role M2M ids ride along so server-side membership
              // changes can invalidate the verified club_meta_* privilege
              // snapshot and refresh the member-list cache (contract §4).
              // Dot-notation M2M verified for Player tokens.
              'players.id',
              'players.directus_users_id.id',
              'admins.directus_users_id.id',
              'moderators.directus_users_id.id',
            ],
            // Nested relations otherwise cap at ~100 rows; large clubs need
            // the complete players signature or a member past the cap would
            // look spuriously added/removed on every realtime payload.
            deep: {
              players: { _limit: -1 },
              admins: { _limit: -1 },
              moderators: { _limit: -1 },
            },
          },
        },
      );

      realtimeUnsub = unsubscribe;

      void (async () => {
        try {
          for await (const message of subscription) {
            const msg = message as ClubRealtimeMessage;
            if (msg.type && msg.type !== 'subscription') {
              continue;
            }
            // data is an array for create/update, but tolerate a bare object
            // in case a server/SDK version returns the item directly.
            const item = Array.isArray(msg.data) ? msg.data[0] : msg.data;
            // A club switch unsubscribes the old stream, but an already
            // queued message can still be delivered while the iterator is
            // settling. Never apply or refresh from a row for another club.
            if (
              typeof item?.id === 'string' &&
              item.id !== currentClubUUID.value
            ) {
              continue;
            }
            // Membership/role diffs run PER-MESSAGE before buffering — they
            // are tiny but must not wait for (or be dropped by) the appState
            // coalescer, and they refresh membership/privilege caches.
            handleRealtimeMembershipFields(item);
            const matchmaking = item?.appState?.matchmaking;
            const itemCommitTs = item?.date_updated
              ? Date.parse(item.date_updated)
              : 0;
            // Only a message carrying usable data proves the stream is
            // healthy — stripped/empty payloads (e.g. permission-filtered
            // appState) must not suppress the staleness poll. The stamp is
            // on RECEIPT, not flush: the ~50ms coalesce window must not
            // look like stream silence to the 20s staleness poll.
            if (matchmaking) lastRealtimeMessageAt = Date.now();
            // Non-appState messages (role fields handled above, other
            // collections, stripped payloads) bypass coalescing — they
            // simply never enter the buffer.
            bufferRealtimeMatchmaking(
              matchmaking,
              Number.isFinite(itemCommitTs) ? itemCommitTs : 0,
            );
          }
        } catch (err) {
          console.warn('Realtime stream ended:', err);
        } finally {
          // Stream closed (drop or unsubscribe). Unless stopRealtime() ran,
          // the stream was dropped — come back with exponential backoff so
          // idle viewers (TV/second screen, no focus events) self-heal.
          realtimeUnsub = null;
          scheduleRealtimeRetry();
        }
      })();

      realtimeRetryDelay = 3000; // healthy subscribe → reset backoff
    } catch (err) {
      console.warn(
        'Realtime subscribe failed; falling back to polling/manual refresh',
        err,
      );
      scheduleRealtimeRetry();
    } finally {
      realtimeStarting = false;
    }
  };

  const stopRealtime = () => {
    realtimeWanted = false;
    if (realtimeRetryTimer) {
      clearTimeout(realtimeRetryTimer);
      realtimeRetryTimer = null;
    }
    // Flush any coalesced payload BEFORE unsubscribing — preserves the
    // pre-coalescing invariant that every received appState is applied.
    // Runs while MatchmakingApp.state still belongs to this club (club
    // switches call stopRealtime before resetState).
    flushRealtimeMatchmaking();
    if (realtimeUnsub) {
      try {
        realtimeUnsub();
      } catch {
        /* noop */
      }
      realtimeUnsub = null;
    }
  };

  let lastResumeSyncAt = 0;

  const restartRealtime = () => {
    if (!isOnline.value || !currentClubUUID.value) return;
    stopRealtime();
    void startRealtime();
  };

  const doResumeSync = async () => {
    // Throttle: ignore if we synced < 3s ago
    if (Date.now() - lastResumeSyncAt < 3000) return;
    lastResumeSyncAt = Date.now();
    if (isOnline.value && currentClubId.value) {
      // loadClubData reads server state and merges. For privileged users (admins/moderators), persist() arms
      // the debounced cloud sync (1500ms) which handles the push — no need for
      // a separate performCloudSync() call here (that would do a second read).
      // Non-privileged users just get the direct overwrite via persistSilently().
      await loadClubData(currentClubId.value);
      // refreshPlayerRatings is no longer needed here — loadClubData now fetches
      // rating_updated_at and applies LWW rating adoption + clubMembers sync.
    }
    // Always reconnect realtime when app comes back to foreground.
    restartRealtime();
  };

  // Staleness watchdog: a realtime stream can be "open" yet silently
  // deliver nothing (WS handshake authenticated but permission-filtered,
  // cookie-mode SSO sockets, proxy buffering). Viewers can't rely on the
  // stream alone, so every POLL_MS we compare the server's matchmaking
  // timestamp against our last-synced one and pull on drift. Skipped
  // entirely while the stream is healthy (a message arrived recently),
  // so realtime costs nothing extra.
  const STALENESS_POLL_MS = 20000;
  let pollInFlight = false;
  const pollServerState = async () => {
    if (typeof document !== 'undefined' && document.hidden) return;
    if (pollInFlight) return;
    if (isOpenPlay.value || clubSwitchInProgress.value) return;
    if (!isOnline.value || !currentClubUUID.value || !currentClubId.value)
      return;
    // Don't pull mid-edit: an admin's debounced push is armed or in flight.
    // Exception: when the last push FAILED (pushFailed), pending means
    // "awaiting retry" with no retry necessarily scheduled — pulling is the
    // only way this device converges, and applyServerMatchmaking's dirty
    // check (hasPendingCloudSync counts as dirty) keeps unpushed edits safe.
    if (syncInProgress) return;
    if (hasPendingCloudSync.value && !pushFailed) return;
    // Healthy stream delivered recently — nothing to check.
    if (Date.now() - lastRealtimeMessageAt < STALENESS_POLL_MS) return;

    pollInFlight = true;
    try {
      const light = await likhaClient.request(
        readItems('club', {
          filter: { id: { _eq: currentClubUUID.value } },
          fields: [
            'date_updated',
            'json(appState, matchmaking.lastModified)',
          ] as unknown as string[],
        }),
      );
      const serverTs = parseLightweightTimestamp(light);
      // Commit moved even when lastModified coincides (non-appState
      // writes bump date_updated; same-ms stamps can collide) — pull on
      // either signal. The apply-side commit guard drops the result if
      // realtime already incorporated a newer commit during the read,
      // closing the light→full read TOCTOU window.
      const lightRow = (
        light as Array<{ date_updated?: string }> | undefined
      )?.[0];
      const lightCommitTs = lightRow?.date_updated
        ? Date.parse(lightRow.date_updated) || 0
        : 0;
      const commitMoved =
        lightCommitTs > 0 && lightCommitTs > lastAppliedCommitTs.value;
      if (
        (serverTs && serverTs !== lastSyncedServerTimestamp.value) ||
        commitMoved
      ) {
        const full = await likhaClient.request(
          readItems('club', {
            filter: { id: { _eq: currentClubUUID.value } },
            fields: ['appState', 'date_updated'],
          }),
        );
        const fullRow = full?.[0] as
          | {
              date_updated?: string;
              appState?: { matchmaking?: AppState };
            }
          | undefined;
        const fullCommitTs = fullRow?.date_updated
          ? Date.parse(fullRow.date_updated) || 0
          : 0;
        applyServerMatchmaking(
          fullRow?.appState?.matchmaking,
          fullCommitTs,
        );
      }
    } catch (err) {
      console.warn('[poll] staleness check failed:', err);
      // Lightweight read unsupported/failed and realtime is dead — fall
      // back to a full pull so viewers still converge.
      if (!realtimeUnsub && !realtimeStarting && currentClubId.value) {
        try {
          await loadClubData(currentClubId.value);
        } catch {
          /* offline-ish */
        }
      }
    } finally {
      pollInFlight = false;
    }
  };

  // Watch for matchmaking state changes and sync to cloud
  // Debounced wrapper: batch rapid mutations into a single sync attempt.
  const debouncedCloudSync = () => {
    if (clubSwitchInProgress.value) return;
    hasPendingCloudSync.value = true;
    if (syncDebounceTimer) clearTimeout(syncDebounceTimer);
    syncDebounceTimer = setTimeout(() => {
      performCloudSync();
    }, 1500);
  };

  MatchmakingApp.onStateChange = debouncedCloudSync;

  // Durable pending-sync re-arm (Phase 3 #15): when a club with a pending
  // marker becomes current — on mount, club switch-in, or when the switch
  // guard releases — re-arm the push through the normal debounced path.
  // performCloudSync's own gates (online, verified privilege, club match,
  // merge-before-push) keep this safe; if it gets dropped again mid-switch
  // the marker persists and the next trigger retries.
  const maybeRearmPendingSync = () => {
    const clubId = currentClubId.value;
    if (!clubId || isOpenPlay.value || hasPendingCloudSync.value) return;
    if (!hasPendingSyncMarker(clubId)) return;
    // Only re-arm once local state actually belongs to this club.
    if (
      MatchmakingApp.state.clubId &&
      MatchmakingApp.state.clubId !== clubId
    ) {
      return;
    }
    debouncedCloudSync();
  };
  watch(currentClubId, maybeRearmPendingSync, { immediate: true });
  watch(clubSwitchInProgress, (inProgress) => {
    if (!inProgress) maybeRearmPendingSync();
  });

  // Sync-related event listeners (mounted/unmounted in composable)
  let ratingsRefreshInterval: ReturnType<typeof setInterval> | null = null;
  let stalenessPollInterval: ReturnType<typeof setInterval> | null = null;

  // Flush any pending debounced sync immediately on pagehide (tab close /
  // navigation / mobile backgrounding). The async performCloudSync may not
  // complete before the page unloads, but the fetch request usually reaches
  // the server. LocalStorage (written by saveState) is the backup for the
  // next load via restoreFromCache + mergeAppState.
  const handlePageHide = () => {
    if (syncDebounceTimer) {
      clearTimeout(syncDebounceTimer);
      syncDebounceTimer = null;
    }
    // Hidden-tab timers are throttled/suspended — apply any coalesced
    // realtime payload now rather than waiting out the 50ms window.
    flushRealtimeMatchmaking();
    if (hasPendingCloudSync.value) {
      void performCloudSync();
    }
  };

  // visibilitychange covers the cases pagehide misses (mobile tab
  // switchers, bfcache restores, AND screen-lock — which fires hidden but
  // never pagehide). On hidden, flush the coalescer AND the deferred
  // LocalStorage persist: the pending requestIdleCallback write may never
  // run once the OS suspends the renderer, so a match scored in the last
  // ~2s would otherwise be lost entirely. Kick the pending push too — the
  // durable pending_sync_* marker covers a freeze that kills it mid-flight.
  const handleVisibilityChange = () => {
    flushRealtimeMatchmaking();
    if (typeof document !== 'undefined' && document.hidden) {
      MatchmakingApp.persistSilently();
      if (hasPendingCloudSync.value) {
        void performCloudSync();
      }
    }
  };

  onMounted(() => {
    window.addEventListener('online', updateOnlineStatus);
    window.addEventListener('offline', updateOnlineStatus);
    window.addEventListener('pagehide', handlePageHide);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    // Player ratings live in directus_users (not in club.appState), so realtime
    // can't observe them. Poll the club.players M2M periodically to keep ratings fresh.
    ratingsRefreshInterval = setInterval(() => {
      if (!isOnline.value || !currentClubUUID.value) return;
      void refreshPlayerRatings();
    }, 60000);

    // Staleness watchdog: catches streams that are open but silent, plus
    // fully-dead sockets, without relying on focus events. Cheap — skips
    // entirely while realtime is delivering.
    stalenessPollInterval = setInterval(() => {
      void pollServerState();
    }, STALENESS_POLL_MS);
  });

  onUnmounted(() => {
    unregisterBeforeLogout();
    window.removeEventListener('online', updateOnlineStatus);
    window.removeEventListener('offline', updateOnlineStatus);
    window.removeEventListener('pagehide', handlePageHide);
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    stopRealtime();
    if (ratingsRefreshInterval) {
      clearInterval(ratingsRefreshInterval);
      ratingsRefreshInterval = null;
    }
    if (stalenessPollInterval) {
      clearInterval(stalenessPollInterval);
      stalenessPollInterval = null;
    }
  });

  // Settings copy helper — moved from ClubPage.vue (Step 1.6)
  const SETTINGS_SEED_FIELDS = [
    'availableCourts',
    'autoAdvanceMatches',
    'queueReturnMethod',
    'autoSortQueue',
    'queuePriorityMode',
    'matchmakingMode',
    'sortBy',
    'matchType',
    'allStarSortDirection',
    'matchesFilterBy',
    'ttsEnabled',
  ] as const;
  const SETTINGS_OVERWRITE_FIELDS = [
    ...SETTINGS_SEED_FIELDS,
    'qrContinueScan',
    'scoreType',
    'teamSize',
  ] as const;

  const copyServerSettings = (
    server: AppState,
    fields: readonly string[],
    onlyIfUndefined: boolean,
  ) => {
    const local = MatchmakingApp.state as unknown as Record<string, unknown>;
    const srv = server as unknown as Record<string, unknown>;
    for (const field of fields) {
      if (srv[field] !== undefined) {
        if (!onlyIfUndefined || local[field] === undefined) {
          local[field] = srv[field];
        }
      }
    }
  };

  return {
    isOnline,
    hasPendingCloudSync,
    lastSyncedServerTimestamp,
    lastAppliedCommitTs,
    syncAjaxBar,
    dataFetchBar,
    clubSwitchInProgress,
    setClubSwitchInProgress,
    performCloudSync,
    startRealtime,
    restartRealtime,
    stopRealtime,
    updateOnlineStatus,
    doResumeSync,
    pollServerState, // exposed for tests — the staleness interval calls it
    // exposed for tests + pagehide/visibilitychange wiring — applies any
    // coalesced realtime payload immediately
    flushRealtimeMatchmaking,
  };
}
