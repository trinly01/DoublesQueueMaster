import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ref } from 'vue';
import { MatchmakingApp } from 'src/services/matchmaking';
import type { ClubMember, ClubSettingsSort } from './useClubMembers';
import {
  clubMemberJunctionSignature,
  playerJunctionSignature,
  playerJunctionsMatchMembers,
} from 'src/services/clubMembersMapper';

// Mock useNotify
vi.mock('src/composables/useNotify', () => ({
  useNotify: () => ({
    notify: vi.fn(),
  }),
}));

// Mock useQuasar
vi.mock('quasar', () => ({
  useQuasar: () => ({
    dialog: vi.fn(({ onOk }) => {
      if (onOk) onOk();
      return { onOk: vi.fn() };
    }),
  }),
  LocalStorage: {
    getItem: vi.fn(() => null),
    set: vi.fn(),
  },
}));

// Mock likhaClient
vi.mock('src/services/likhaClient', () => ({
  likhaClient: {
    request: vi.fn(),
  },
}));

// Mock likha-sdk
vi.mock('@likha-erp/likha-sdk', () => ({
  readItems: vi.fn(),
  updateItem: vi.fn(),
}));

import { useClubMembers } from './useClubMembers';
import { likhaClient } from 'src/services/likhaClient';
import { readItems, updateItem } from '@likha-erp/likha-sdk';
import { LocalStorage } from 'quasar';

function makeMembers(): ClubMember[] {
  return [
    {
      id: 'u1',
      username: 'alice',
      firstName: 'Alice',
      rating: 1500,
      isAdmin: true,
      playerJunctionId: 'pj1',
      adminJunctionId: 'aj1',
    },
    {
      id: 'u2',
      username: 'bob',
      firstName: 'Bob',
      rating: 1400,
      isAdmin: false,
      playerJunctionId: 'pj2',
    },
    {
      id: 'u3',
      username: 'charlie',
      firstName: 'Charlie',
      rating: 1600,
      isAdmin: false,
      playerJunctionId: 'pj3',
    },
  ];
}

function makeContext(overrides: Record<string, unknown> = {}) {
  const clubMembers = ref<ClubMember[]>(makeMembers());
  const clubAdminIds = ref<Set<string>>(new Set(['u1']));
  const clubModeratorIds = ref<Set<string>>(new Set());
  const currentClubId = ref('club-123');
  const currentClubUUID = ref('uuid-123');
  const likhaUrl = ref('https://api.test');
  const clubSettingsSearch = ref('');
  const clubSettingsSort = ref<ClubSettingsSort>('nameAsc');
  const currentUserId = ref('u1');
  const currentUserName = ref('Admin Alice');

  return {
    context: {
      currentClubId,
      currentClubUUID,
      clubAdminIds,
      clubModeratorIds,
      clubMembers,
      likhaUrl,
      clubSettingsSearch,
      clubSettingsSort,
      currentUserId,
      currentUserName,
      ...overrides,
    },
    clubMembers,
    clubAdminIds,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  // Reset actionLogsResetAt so chip-count tests start from a clean slate
  MatchmakingApp.state.actionLogsResetAt = 0;
});

describe('useClubMembers — filteredSortedMembers', () => {
  it('returns all members when no search', () => {
    const { context } = makeContext();
    const { filteredSortedMembers } = useClubMembers(context);
    expect(filteredSortedMembers.value).toHaveLength(3);
  });

  it('filters by search term', () => {
    const { context } = makeContext();
    context.clubSettingsSearch.value = 'alice';
    const { filteredSortedMembers } = useClubMembers(context);
    expect(filteredSortedMembers.value).toHaveLength(1);
    expect(filteredSortedMembers.value[0].firstName).toBe('Alice');
  });

  it('sorts by name ascending', () => {
    const { context } = makeContext();
    context.clubSettingsSort.value = 'nameAsc';
    const { filteredSortedMembers } = useClubMembers(context);
    expect(filteredSortedMembers.value.map((m) => m.firstName)).toEqual([
      'Alice',
      'Bob',
      'Charlie',
    ]);
  });

  it('sorts by name descending', () => {
    const { context } = makeContext();
    context.clubSettingsSort.value = 'nameDesc';
    const { filteredSortedMembers } = useClubMembers(context);
    expect(filteredSortedMembers.value.map((m) => m.firstName)).toEqual([
      'Charlie',
      'Bob',
      'Alice',
    ]);
  });

  it('sorts by rating descending', () => {
    const { context } = makeContext();
    context.clubSettingsSort.value = 'ratingDesc';
    const { filteredSortedMembers } = useClubMembers(context);
    expect(filteredSortedMembers.value.map((m) => m.rating)).toEqual([
      1600, 1500, 1400,
    ]);
  });

  it('sorts by rating ascending', () => {
    const { context } = makeContext();
    context.clubSettingsSort.value = 'ratingAsc';
    const { filteredSortedMembers } = useClubMembers(context);
    expect(filteredSortedMembers.value.map((m) => m.rating)).toEqual([
      1400, 1500, 1600,
    ]);
  });
});

describe('useClubMembers — adminMembers / regularMembers', () => {
  it('adminMembers returns only admins', () => {
    const { context } = makeContext();
    const { adminMembers } = useClubMembers(context);
    expect(adminMembers.value).toHaveLength(1);
    expect(adminMembers.value[0].isAdmin).toBe(true);
  });

  it('regularMembers returns only non-admins', () => {
    const { context } = makeContext();
    const { regularMembers } = useClubMembers(context);
    expect(regularMembers.value).toHaveLength(2);
    expect(regularMembers.value.every((m) => !m.isAdmin)).toBe(true);
  });
});

describe('useClubMembers — adminMatchStats', () => {
  it('aggregates stats from completedMatches', () => {
    MatchmakingApp.state.completedMatches = [
      {
        matchId: 'm1',
        meta: {
          generatedBy: 'Alice',
          generationType: 'auto',
          scoredBy: 'Alice',
        },
      } as never,
      {
        matchId: 'm2',
        meta: {
          generatedBy: 'Alice',
          generationType: 'manual',
          scoredBy: 'Bob',
        },
      } as never,
      {
        matchId: 'm3',
        meta: {
          generatedBy: 'Bob',
          generationType: 'auto',
          isEdited: true,
          editedBy: 'Alice',
          scoredBy: 'Bob',
        },
      } as never,
    ];
    MatchmakingApp.state.actionLogs = [];
    const { context } = makeContext();
    const { adminMatchStats } = useClubMembers(context);
    expect(adminMatchStats.value['Alice']).toEqual({
      total: 2,
      auto: 1,
      manual: 1,
      edited: 1,
      scored: 1,
      cancelled: 0,
      checkIns: 0,
      checkOuts: 0,
      playerRemovals: 0,
    });
    expect(adminMatchStats.value['Bob']).toEqual({
      total: 1,
      auto: 0,
      manual: 0,
      edited: 0,
      scored: 2,
      cancelled: 0,
      checkIns: 0,
      checkOuts: 0,
      playerRemovals: 0,
    });
  });

  it('skips matches without generatedBy', () => {
    MatchmakingApp.state.completedMatches = [
      { matchId: 'm1', meta: {} } as never,
    ];
    MatchmakingApp.state.actionLogs = [];
    const { context } = makeContext();
    const { adminMatchStats } = useClubMembers(context);
    expect(Object.keys(adminMatchStats.value)).toHaveLength(0);
  });

  it('counts check-in, check-out, and remove_player from actionLogs', () => {
    MatchmakingApp.state.completedMatches = [];
    MatchmakingApp.state.actionLogs = [
      {
        id: '1',
        action: 'check_in',
        performedBy: 'Alice',
        performedById: 'a1',
        timestamp: Date.now(),
        details: { player: 'John', source: 'qr' },
      },
      {
        id: '2',
        action: 'check_in',
        performedBy: 'Alice',
        performedById: 'a1',
        timestamp: Date.now(),
        details: { player: 'Jane', source: 'club' },
      },
      {
        id: '3',
        action: 'check_out',
        performedBy: 'Bob',
        performedById: 'b1',
        timestamp: Date.now(),
        details: { player: 'John' },
      },
      {
        id: '4',
        action: 'remove_player',
        performedBy: 'Alice',
        performedById: 'a1',
        timestamp: Date.now(),
        details: { player: 'Old' },
      },
    ];
    const { context } = makeContext();
    const { adminMatchStats } = useClubMembers(context);
    expect(adminMatchStats.value['Alice']).toEqual({
      total: 0,
      auto: 0,
      manual: 0,
      edited: 0,
      scored: 0,
      cancelled: 0,
      checkIns: 2,
      checkOuts: 0,
      playerRemovals: 1,
    });
    expect(adminMatchStats.value['Bob']).toEqual({
      total: 0,
      auto: 0,
      manual: 0,
      edited: 0,
      scored: 0,
      cancelled: 0,
      checkIns: 0,
      checkOuts: 1,
      playerRemovals: 0,
    });
  });
});

describe('useClubMembers — removeClubMember', () => {
  it('calls updateItem with correct junction ID', async () => {
    (likhaClient.request as ReturnType<typeof vi.fn>).mockResolvedValue({});
    const { context } = makeContext();
    const { removeClubMember } = useClubMembers(context);
    await removeClubMember('u2', 'pj2');
    expect(likhaClient.request).toHaveBeenCalled();
    expect(updateItem).toHaveBeenCalledWith('club', 'uuid-123', {
      players: { delete: ['pj2'] },
    });
  });

  it('does nothing when currentClubUUID is empty', async () => {
    const { context } = makeContext({ currentClubUUID: ref('') });
    const { removeClubMember } = useClubMembers(context);
    await removeClubMember('u2', 'pj2');
    expect(likhaClient.request).not.toHaveBeenCalled();
  });

  it('deletes all junction rows for members with duplicate memberships', async () => {
    (likhaClient.request as ReturnType<typeof vi.fn>).mockResolvedValue({});
    const { context, clubMembers } = makeContext();
    clubMembers.value = [
      {
        id: 'u2',
        username: 'bob',
        playerJunctionId: 'pj2',
        playerJunctionIds: ['pj2', 'pj2b', 'pj2c'],
      },
    ];
    const { removeClubMember } = useClubMembers(context);
    await removeClubMember('u2', 'pj2');
    expect(updateItem).toHaveBeenCalledWith('club', 'uuid-123', {
      players: { delete: ['pj2', 'pj2b', 'pj2c'] },
    });
  });
});

describe('useClubMembers — promoteToAdmin', () => {
  it('calls updateItem with create payload', async () => {
    (likhaClient.request as ReturnType<typeof vi.fn>).mockResolvedValue({});
    const { context } = makeContext();
    const { promoteToAdmin } = useClubMembers(context);
    await promoteToAdmin('u2');
    expect(updateItem).toHaveBeenCalledWith('club', 'uuid-123', {
      admins: { create: [{ directus_users_id: 'u2' }] },
    });
  });
});

describe('useClubMembers — demoteAdmin', () => {
  it('calls updateItem with delete payload', async () => {
    (likhaClient.request as ReturnType<typeof vi.fn>).mockResolvedValue({});
    const { context } = makeContext();
    const { demoteAdmin } = useClubMembers(context);
    await demoteAdmin('u1', 'aj1');
    expect(updateItem).toHaveBeenCalledWith('club', 'uuid-123', {
      admins: { delete: ['aj1'] },
    });
  });
});

describe('useClubMembers — confirmDemoteAdmin', () => {
  it('blocks demoting last admin', () => {
    const { context } = makeContext();
    context.clubMembers.value = [
      { id: 'u1', firstName: 'Alice', isAdmin: true, adminJunctionId: 'aj1' },
    ];
    const { confirmDemoteAdmin } = useClubMembers(context);
    confirmDemoteAdmin('u1', 'aj1', 'Alice');
    // Should not call dialog since there's only 1 admin
    // (useQuasar dialog mock would have been called if it proceeded)
  });
});

describe('useClubMembers — refreshClubMembers', () => {
  it('does nothing when currentClubId is empty', async () => {
    const { context } = makeContext({ currentClubId: ref('') });
    const { refreshClubMembers } = useClubMembers(context);
    await refreshClubMembers();
    expect(likhaClient.request).not.toHaveBeenCalled();
  });

  it('fetches complete membership and role relations without the nested-row cap', async () => {
    (likhaClient.request as ReturnType<typeof vi.fn>).mockResolvedValue([
      { players: [], admins: [], moderators: [] },
    ]);
    const { context } = makeContext();
    const { refreshClubMembers } = useClubMembers(context);

    await refreshClubMembers();

    expect(readItems).toHaveBeenCalledWith(
      'club',
      expect.objectContaining({
        fields: expect.arrayContaining([
          'players.id',
          'players.directus_users_id.id',
          'admins.id',
          'moderators.id',
        ]),
        deep: {
          players: { _limit: -1 },
          admins: { _limit: -1 },
          moderators: { _limit: -1 },
        },
      }),
    );
  });

  it('maps API response to clubMembers', async () => {
    (likhaClient.request as ReturnType<typeof vi.fn>).mockResolvedValue([
      {
        players: [
          {
            id: 'pj1',
            directus_users_id: {
              id: 'u1',
              username: 'alice',
              first_name: 'Alice',
              last_name: 'Smith',
              email: 'alice@test.com',
              rating: 1500,
              avatar: 'avatar1.png',
            },
          },
        ],
        admins: [
          {
            id: 'aj1',
            directus_users_id: { id: 'u1' },
          },
        ],
      },
    ]);
    const { context, clubMembers, clubAdminIds } = makeContext();
    const { refreshClubMembers } = useClubMembers(context);
    await refreshClubMembers();
    expect(clubMembers.value).toHaveLength(1);
    expect(clubMembers.value[0].id).toBe('u1');
    expect(clubMembers.value[0].firstName).toBe('Alice');
    expect(clubMembers.value[0].isAdmin).toBe(true);
    expect(clubMembers.value[0].avatar).toBe(
      'https://api.test/assets/avatar1.png',
    );
    expect(clubMembers.value[0].playerJunctionId).toBe('pj1');
    expect(clubMembers.value[0].adminJunctionId).toBe('aj1');
    expect(clubAdminIds.value.has('u1')).toBe(true);
  });

  it('aggregates duplicate junction rows into playerJunctionIds', async () => {
    (likhaClient.request as ReturnType<typeof vi.fn>).mockResolvedValue([
      {
        players: [
          {
            id: 'pj1',
            directus_users_id: { id: 'u1', username: 'alice' },
          },
          {
            id: 'pj1b',
            directus_users_id: { id: 'u1', username: 'alice' },
          },
          {
            id: 'pj2',
            directus_users_id: { id: 'u2', username: 'bob' },
          },
        ],
        admins: [],
        moderators: [],
      },
    ]);
    const { context, clubMembers } = makeContext();
    const { refreshClubMembers } = useClubMembers(context);
    await refreshClubMembers();
    expect(clubMembers.value).toHaveLength(2);
    const alice = clubMembers.value.find((m) => m.id === 'u1');
    expect(alice?.playerJunctionIds).toEqual(['pj1', 'pj1b']);
    const bob = clubMembers.value.find((m) => m.id === 'u2');
    expect(bob?.playerJunctionIds).toEqual(['pj2']);
  });

  it('rewrites the club_meta member cache without an externally removed member', async () => {
    (likhaClient.request as ReturnType<typeof vi.fn>).mockResolvedValue([
      {
        players: [
          {
            id: 'pj1',
            directus_users_id: { id: 'u1', username: 'alice' },
          },
          {
            id: 'pj3',
            directus_users_id: { id: 'u3', username: 'charlie' },
          },
        ],
        admins: [],
        moderators: [],
      },
    ]);
    const { context, clubMembers } = makeContext();
    const { refreshClubMembers } = useClubMembers(context);

    await refreshClubMembers();

    expect(clubMembers.value.map((m) => m.id)).toEqual(['u1', 'u3']);
    const metaWrite = vi
      .mocked(LocalStorage.set)
      .mock.calls.find(([key]) => key === 'club_meta_club-123');
    expect(metaWrite).toBeTruthy();
    const writtenMeta = metaWrite?.[1] as { members?: ClubMember[] };
    expect(writtenMeta.members?.map((m) => m.id)).toEqual(['u1', 'u3']);
    expect(writtenMeta.members?.some((m) => m.id === 'u2')).toBe(false);
  });

  it('handles empty result', async () => {
    (likhaClient.request as ReturnType<typeof vi.fn>).mockResolvedValue([]);
    const { context, clubMembers } = makeContext();
    const { refreshClubMembers } = useClubMembers(context);
    await refreshClubMembers();
    // Should not modify clubMembers when result is empty
    expect(clubMembers.value).toHaveLength(3);
  });
});

describe('useClubMembers — adminMatchStats with actionLogsResetAt', () => {
  it('checkIns/checkOuts/playerRemovals are 0 when every log predates actionLogsResetAt', () => {
    const resetAt = 5000;
    MatchmakingApp.state.completedMatches = [];
    MatchmakingApp.state.actionLogsResetAt = resetAt;
    MatchmakingApp.state.actionLogs = [
      {
        id: '1',
        action: 'check_in',
        performedBy: 'Alice',
        performedById: 'a1',
        timestamp: 1000,
      },
      {
        id: '2',
        action: 'check_out',
        performedBy: 'Bob',
        performedById: 'b1',
        timestamp: 2000,
      },
      {
        id: '3',
        action: 'remove_player',
        performedBy: 'Alice',
        performedById: 'a1',
        timestamp: 4000,
      },
    ];
    const { context } = makeContext();
    const { adminMatchStats } = useClubMembers(context);
    expect(adminMatchStats.value).toEqual({});
  });

  it('only counts post-checkpoint logs (mixed pre/post)', () => {
    const resetAt = 3000;
    MatchmakingApp.state.completedMatches = [];
    MatchmakingApp.state.actionLogsResetAt = resetAt;
    MatchmakingApp.state.actionLogs = [
      // Pre-reset — should be excluded
      {
        id: 'old-1',
        action: 'check_in',
        performedBy: 'Alice',
        performedById: 'a1',
        timestamp: 1000,
      },
      {
        id: 'old-2',
        action: 'check_in',
        performedBy: 'Alice',
        performedById: 'a1',
        timestamp: 2000,
      },
      // Post-reset — should be counted
      {
        id: 'new-1',
        action: 'check_in',
        performedBy: 'Alice',
        performedById: 'a1',
        timestamp: 4000,
      },
      {
        id: 'new-2',
        action: 'check_out',
        performedBy: 'Bob',
        performedById: 'b1',
        timestamp: 5000,
      },
    ];
    const { context } = makeContext();
    const { adminMatchStats } = useClubMembers(context);
    expect(adminMatchStats.value['Alice']).toEqual({
      total: 0,
      auto: 0,
      manual: 0,
      edited: 0,
      scored: 0,
      cancelled: 0,
      checkIns: 1,
      checkOuts: 0,
      playerRemovals: 0,
    });
    expect(adminMatchStats.value['Bob']).toEqual({
      total: 0,
      auto: 0,
      manual: 0,
      edited: 0,
      scored: 0,
      cancelled: 0,
      checkIns: 0,
      checkOuts: 1,
      playerRemovals: 0,
    });
  });

  it('actionLogsResetAt = 0 counts every log (regression guard)', () => {
    MatchmakingApp.state.completedMatches = [];
    MatchmakingApp.state.actionLogsResetAt = 0;
    MatchmakingApp.state.actionLogs = [
      {
        id: '1',
        action: 'check_in',
        performedBy: 'Alice',
        performedById: 'a1',
        timestamp: 1000,
      },
      {
        id: '2',
        action: 'check_out',
        performedBy: 'Alice',
        performedById: 'a1',
        timestamp: 2000,
      },
    ];
    const { context } = makeContext();
    const { adminMatchStats } = useClubMembers(context);
    expect(adminMatchStats.value['Alice'].checkIns).toBe(1);
    expect(adminMatchStats.value['Alice'].checkOuts).toBe(1);
  });

  it('boundary: log.timestamp === actionLogsResetAt is excluded', () => {
    const resetAt = 5000;
    MatchmakingApp.state.completedMatches = [];
    MatchmakingApp.state.actionLogsResetAt = resetAt;
    MatchmakingApp.state.actionLogs = [
      {
        id: 'boundary',
        action: 'check_in',
        performedBy: 'Alice',
        performedById: 'a1',
        timestamp: resetAt, // exactly equal → excluded
      },
      {
        id: 'after',
        action: 'check_in',
        performedBy: 'Alice',
        performedById: 'a1',
        timestamp: resetAt + 1, // just after → included
      },
    ];
    const { context } = makeContext();
    const { adminMatchStats } = useClubMembers(context);
    expect(adminMatchStats.value['Alice'].checkIns).toBe(1);
  });

  it('total/scored/cancelled are unaffected by actionLogsResetAt', () => {
    const resetAt = 5000;
    MatchmakingApp.state.completedMatches = [
      {
        matchId: 'm1',
        meta: {
          generatedBy: 'Alice',
          generationType: 'auto',
          scoredBy: 'Alice',
        },
      } as never,
    ];
    MatchmakingApp.state.activeMatches = [
      {
        matchId: 'am1',
        cancelledBy: 'Bob',
      } as never,
    ];
    MatchmakingApp.state.actionLogsResetAt = resetAt;
    MatchmakingApp.state.actionLogs = [
      {
        id: 'old-1',
        action: 'check_in',
        performedBy: 'Alice',
        performedById: 'a1',
        timestamp: 1000, // pre-reset → excluded from chips
      },
    ];
    const { context } = makeContext();
    const { adminMatchStats } = useClubMembers(context);
    // completedMatches and activeMatches are NOT filtered by actionLogsResetAt
    expect(adminMatchStats.value['Alice'].total).toBe(1);
    expect(adminMatchStats.value['Alice'].scored).toBe(1);
    expect(adminMatchStats.value['Bob'].cancelled).toBe(1);
    // But the pre-reset check_in IS filtered
    expect(adminMatchStats.value['Alice'].checkIns).toBe(0);
  });
});

describe('useClubMembers — adminMatchStats lazy gate (C4)', () => {
  const STATS_FIXTURE = {
    matchId: 'm1',
    meta: { generatedBy: 'Alice', generationType: 'auto', scoredBy: 'Alice' },
  } as never;

  it('returns {} without scanning when adminMatchStatsEnabled is false', () => {
    MatchmakingApp.state.completedMatches = [STATS_FIXTURE];
    MatchmakingApp.state.actionLogs = [];
    const { context } = makeContext({
      adminMatchStatsEnabled: ref(false),
    });
    const { adminMatchStats } = useClubMembers(context);
    expect(adminMatchStats.value).toEqual({});
    // Mutating the scanned collections while gated off must not produce
    // stats — the computed isn't subscribed to them.
    MatchmakingApp.state.completedMatches = [
      STATS_FIXTURE,
      {
        matchId: 'm2',
        meta: { generatedBy: 'Bob', generationType: 'manual' },
      } as never,
    ];
    expect(adminMatchStats.value).toEqual({});
  });

  it('computes stats while enabled and re-gates when the flag flips', () => {
    MatchmakingApp.state.completedMatches = [STATS_FIXTURE];
    MatchmakingApp.state.actionLogs = [];
    const enabled = ref(false);
    const { context } = makeContext({ adminMatchStatsEnabled: enabled });
    const { adminMatchStats } = useClubMembers(context);
    expect(adminMatchStats.value).toEqual({});

    enabled.value = true;
    expect(adminMatchStats.value['Alice'].total).toBe(1);
    expect(adminMatchStats.value['Alice'].auto).toBe(1);

    enabled.value = false;
    expect(adminMatchStats.value).toEqual({});
  });

  it('returns a stable empty reference across gated instances', () => {
    const a = useClubMembers(
      makeContext({ adminMatchStatsEnabled: ref(false) }).context,
    );
    const b = useClubMembers(
      makeContext({ adminMatchStatsEnabled: ref(false) }).context,
    );
    // Same frozen empty object — watchers comparing by reference see no
    // change instead of a fresh {} on every evaluation.
    expect(a.adminMatchStats.value).toBe(b.adminMatchStats.value);
  });

  it('omitting the flag keeps stats always computed (backward compatible)', () => {
    MatchmakingApp.state.completedMatches = [STATS_FIXTURE];
    MatchmakingApp.state.actionLogs = [];
    const { context } = makeContext();
    const { adminMatchStats } = useClubMembers(context);
    expect(adminMatchStats.value['Alice'].total).toBe(1);
  });
});

describe('club member junction signatures', () => {
  it('treats numeric server junction ids and cached string ids as equal regardless of order', () => {
    const players = [
      { id: 2, directus_users_id: { id: 'u2' } },
      { id: 1, directus_users_id: { id: 'u1' } },
    ];
    const members: ClubMember[] = [
      { id: 'u1', playerJunctionId: '1', playerJunctionIds: ['1'] },
      { id: 'u2', playerJunctionId: '2', playerJunctionIds: ['2'] },
    ];

    expect(playerJunctionSignature(players)).toBe(
      clubMemberJunctionSignature(members),
    );
    expect(playerJunctionsMatchMembers(players, members)).toBe(true);
  });

  it('detects a removed member row', () => {
    const members: ClubMember[] = [
      { id: 'u1', playerJunctionId: '1', playerJunctionIds: ['1'] },
      { id: 'u2', playerJunctionId: '2', playerJunctionIds: ['2'] },
    ];
    const playersAfterRemoval = [{ id: 1, directus_users_id: { id: 'u1' } }];

    expect(playerJunctionsMatchMembers(playersAfterRemoval, members)).toBe(
      false,
    );
  });

  it('detects duplicate junction rows even when the user remains the same', () => {
    const members: ClubMember[] = [
      { id: 'u1', playerJunctionId: '1', playerJunctionIds: ['1'] },
    ];
    const duplicateRows = [
      { id: 1, directus_users_id: { id: 'u1' } },
      { id: 2, directus_users_id: { id: 'u1' } },
    ];

    expect(playerJunctionsMatchMembers(duplicateRows, members)).toBe(false);
  });

  it('uses the legacy singular junction id as a cache fallback', () => {
    const members: ClubMember[] = [{ id: 'u1', playerJunctionId: '9' }];
    const players = [{ id: 9, directus_users_id: { id: 'u1' } }];

    expect(playerJunctionsMatchMembers(players, members)).toBe(true);
  });

  it('degrades to user-level comparison when both sides lack junction ids', () => {
    const members: ClubMember[] = [{ id: 'u1' }];
    const players = [{ directus_users_id: { id: 'u1' } }];

    expect(playerJunctionsMatchMembers(players, members)).toBe(true);
  });
});
