<template>
  <q-page class="player-page flex flex-center">
    <q-ajax-bar ref="dataFetchBar" position="top" color="amber-4" size="3px" />
    <q-card
      class="player-card shadow-4 q-pa-md relative-position flex column"
      bordered
    >
      <PlayerFeedbackButton
        v-if="currentUserId"
        :player-id="currentUserId"
        :sticky="false"
      />

      <q-card-section class="text-center q-pb-md" style="padding-top: 42px">
        <q-avatar size="100px" class="shadow-3 q-mb-md relative-position">
          <img v-if="avatarUrl" :src="avatarUrl" alt="Player Avatar" />
          <q-icon v-else name="person" size="60px" color="grey-5" />
          <q-badge
            v-if="currentUserId"
            floating
            color="primary"
            class="cursor-pointer"
            @click="triggerAvatarUpload"
          >
            <q-icon name="photo_camera" size="14px" />
          </q-badge>
          <input
            ref="avatarInput"
            type="file"
            accept="image/*"
            style="display: none"
            @change="onAvatarSelected"
          />
        </q-avatar>

        <div
          class="text-h4 text-weight-bolder text-primary brand-title q-mb-none"
        >
          {{ firstName }}
        </div>

        <div
          class="column items-center"
          style="width: 240px; gap: 8px; margin: 0 auto"
        >
          <q-btn
            v-if="username"
            no-caps
            rounded
            text-color="grey-7"
            :label="`@${username}`"
            dense
            flat
            class="full-width"
            @click="openQrDialog"
          />

          <!-- DUPR Connected -->
          <q-btn
            v-if="duprConnected"
            color="primary"
            icon="verified"
            :label="`DUPR: ${duprId}`"
            size="sm"
            dense
            flat
            rounded
            class="full-width"
            style="border-radius: 12px"
          >
            <q-tooltip
              anchor="top middle"
              self="bottom middle"
              :offset="[0, 8]"
            >
              <div class="text-center">
                <div>Verified DUPR Connection</div>
                <div v-if="duprSinglesRating !== null">
                  Singles: {{ duprSinglesRating }}
                </div>
                <div v-if="duprDoublesRating !== null">
                  Doubles: {{ duprDoublesRating }}
                </div>
              </div>
            </q-tooltip>
            <q-menu anchor="bottom middle" self="top middle" :offset="[0, 8]">
              <q-list dense style="min-width: 160px">
                <q-item clickable v-close-popup @click="openDuprApp">
                  <q-item-section avatar>
                    <q-icon name="open_in_new" color="primary" size="18px" />
                  </q-item-section>
                  <q-item-section>Open DUPR</q-item-section>
                </q-item>
                <q-item clickable v-close-popup @click="handleDisconnectDupr">
                  <q-item-section avatar>
                    <q-icon name="link_off" color="negative" size="18px" />
                  </q-item-section>
                  <q-item-section>Disconnect DUPR</q-item-section>
                </q-item>
              </q-list>
            </q-menu>
          </q-btn>

          <!-- DUPR Not Connected -->
          <q-btn
            v-else
            color="primary"
            outline
            icon="link"
            :label="
              PlayerProfile.state.duprId
                ? 'Connect to Verify DUPR'
                : 'Connect DUPR'
            "
            size="sm"
            dense
            unelevated
            rounded
            no-caps
            class="full-width"
            style="border-radius: 12px"
            :loading="Dupr.state.connecting"
            @click="handleConnectDupr"
          >
            <q-tooltip v-if="PlayerProfile.state.duprId">
              Manual DUPR ID detected — connect to verify
            </q-tooltip>
          </q-btn>

          <!-- DUPR badge — primary; always shown for linked players -->
          <div
            v-if="duprConnected"
            class="rating-badge"
            :style="{
              background: 'linear-gradient(135deg,#3a7be0,#1e3fa8)',
              width: '100%',
              display: 'flex',
            }"
          >
            <div class="column items-center">
              <span class="text-h4 text-weight-bold text-white">
                <q-skeleton
                  v-if="duprRatingPending"
                  type="text"
                  class="q-my-xs"
                  style="width: 4.5rem; height: 2rem"
                />
                <template v-else>
                  {{
                    duprDoublesRating !== null
                      ? duprDoublesRating.toFixed(3)
                      : 'NR'
                  }}
                </template>
              </span>
              <span class="text-caption text-white">
                DUPR Doubles
                <template v-if="duprRatingPending">
                  · S
                  <q-skeleton
                    type="text"
                    style="
                      width: 2.4rem;
                      height: 0.7rem;
                      display: inline-block;
                      vertical-align: middle;
                    "
                  />
                </template>
                <template v-else-if="duprSinglesRating !== null"
                  >· S {{ duprSinglesRating.toFixed(3) }}</template
                >
              </span>
            </div>
          </div>
          <!-- Internal rating — hidden when dupr_settings.hide_internal_rating
               and the player has a real DUPR rating; DUPR-less players keep a
               converted chip so they aren't left rating-less -->
          <div
            v-if="duprDoublesRating === null && !duprRatingPending"
            class="rating-badge"
            :style="{
              background: getRatingGradient(ratingColor),
              width: '100%',
              display: 'flex',
            }"
          >
            <div class="column items-center">
              <span class="text-h4 text-weight-bold text-white">{{
                ratingChipText(playerRating)
              }}</span>
              <span class="text-caption text-white">{{
                hideInternalRating ? 'Rating' : 'Dink Points'
              }}</span>
            </div>
          </div>

          <q-btn
            v-if="showReplayChip"
            no-caps
            rounded
            size="sm"
            dense
            class="full-width replay-rating-btn"
            :style="{
              background: replayReliable
                ? getRatingGradient(replayRatingColor)
                : 'linear-gradient(135deg, #9e9e9e, #757575)',
              borderRadius: '12px',
            }"
          >
            <q-popup-proxy
              anchor="top middle"
              self="bottom middle"
              :offset="[0, 8]"
            >
              <q-card class="lb-tooltip" flat>
                <q-card-section class="q-pb-md">
                  <div class="lb-tooltip-title row items-center">
                    <q-icon name="analytics" size="18px" class="q-mr-xs" />
                    Computed Rating
                  </div>
                </q-card-section>
                <q-card-section class="q-pt-none">
                  <div class="lb-tooltip-body">
                    <p class="lb-line">
                      Replayed from your last 30 days of matches (up to 500
                      fetched), re-seeding everyone at
                      {{ ratingChipText(1450) }}.
                    </p>
                    <p class="lb-line">
                      May differ from your saved
                      {{ hideInternalRating ? 'rating' : 'Dink Points' }} — the
                      replay only sees this 30-day window. Shows NR until you
                      reach
                      {{ CLUB_RANKING_CONFIG.provisionalThreshold }} matches in
                      the window.
                    </p>
                  </div>
                </q-card-section>
              </q-card>
            </q-popup-proxy>
            <q-icon name="analytics" size="16px" class="q-mr-xs text-white" />
            <template v-if="matchesReplayPending">
              <span class="replay-rating-value">
                <q-skeleton
                  type="text"
                  style="width: 2.6rem; height: 1rem"
                />
              </span>
              <span class="replay-rating-label">
                <q-skeleton
                  type="text"
                  style="width: 4.5rem; height: 0.7rem"
                />
              </span>
            </template>
            <template v-else>
              <span class="replay-rating-value">{{
                replayRating !== null ? ratingChipText(replayRating) : 'NR'
              }}</span>
              <span class="replay-rating-label">{{
                replayReliable
                  ? replayRatingCategory
                  : replayRating !== null
                    ? `Provisional · ${replayGames}/${CLUB_RANKING_CONFIG.provisionalThreshold}`
                    : 'Not Rated'
              }}</span>
            </template>
          </q-btn>

          <div class="row" style="width: 240px; gap: 8px">
            <q-btn
              flat
              color="accent"
              icon="emoji_events"
              label="Leaderboard"
              size="sm"
              dense
              rounded
              no-caps
              align="center"
              style="flex: 1; border-radius: 12px"
              @click="showLeaderboardDialog = true"
            />
            <q-btn
              flat
              color="primary"
              icon="analytics"
              label="Player Stats"
              size="sm"
              dense
              rounded
              no-caps
              align="center"
              style="flex: 1; border-radius: 12px"
              @click="showHistoryDialog = true"
            />
          </div>
        </div>
      </q-card-section>

      <q-card-section class="q-px-lg q-mt-sm text-center">
        <div
          class="column items-center"
          style="width: 240px; gap: 8px; margin: 0 auto"
        >
          <q-btn
            label="Browse Clubs"
            icon="groups"
            color="accent"
            rounded
            unelevated
            class="full-width"
            @click="router.push('/clubs')"
          />
          <q-btn
            label="Book a Court"
            icon="event_available"
            color="accent"
            rounded
            outline
            class="full-width"
            @click="router.push('/book')"
          />
          <q-btn
            label="Find a Coach"
            icon="sports_tennis"
            color="accent"
            rounded
            outline
            class="full-width"
            @click="router.push('/coaches')"
          />
          <q-btn
            v-if="venueStaffAccess"
            label="Manage Venue"
            icon="storefront"
            color="accent"
            rounded
            unelevated
            class="full-width"
            @click="router.push('/manage/today')"
          />
          <div class="row items-center full-width" style="gap: 8px">
            <q-btn
              label="Play 3D"
              icon="sports_esports"
              color="amber-8"
              rounded
              outline
              class="play-game-btn"
              style="flex: 1"
              @click="router.push('/play')"
            >
              <q-tooltip
                anchor="top middle"
                self="bottom middle"
                :offset="[0, 8]"
                >Play the 3D game</q-tooltip
              >
            </q-btn>
            <q-btn
              round
              outline
              color="accent"
              icon="qr_code"
              @click="openQrDialog"
            >
              <q-tooltip
                anchor="top middle"
                self="bottom middle"
                :offset="[0, 8]"
                >My QR Code</q-tooltip
              >
            </q-btn>
          </div>
        </div>

        <div
          v-if="displayClubs.length > 0"
          class="flex flex-center"
          style="
            flex-wrap: wrap;
            gap: 6px;
            max-width: 260px;
            margin: 12px auto 0;
          "
        >
          <q-chip
            v-for="club in displayClubs.slice(0, 3)"
            :key="club.id"
            clickable
            dense
            size="sm"
            class="q-ma-none recent-club-chip"
            @click="router.push(`/club/${club.clubId}`)"
          >
            <q-avatar v-if="club.logoUrl" size="20px" class="q-mr-xs shadow-1">
              <img :src="club.logoUrl" :alt="club.name" />
            </q-avatar>
            <q-avatar
              v-else
              size="20px"
              color="accent"
              text-color="white"
              class="q-mr-xs shadow-1"
            >
              <q-icon name="groups" size="14px" />
            </q-avatar>
            <span class="ellipsis">{{ club.name }}</span>
          </q-chip>
        </div>
      </q-card-section>

      <div style="flex-grow: 1"></div>

      <q-card-actions align="center" class="q-mt-sm q-gutter-sm">
        <q-btn
          outline
          color="accent"
          label="Edit Profile"
          icon="edit"
          size="sm"
          rounded
          @click="showEditProfileDialog = true"
        />
        <q-btn
          unelevated
          size="sm"
          outline
          color="grey-7"
          label="Logout"
          icon="logout"
          rounded
          @click="onLogout"
        />
      </q-card-actions>

      <!-- Player Stats Dialog -->
      <q-dialog v-model="showHistoryDialog" :maximized="$q.screen.lt.md">
        <q-card
          :style="
            $q.screen.lt.md
              ? 'width: 100vw; max-width: 100vw; max-height: 100vh'
              : 'width: 480px; max-width: 90vw; max-height: 95vh'
          "
        >
          <q-card-section class="row items-center q-pb-none">
            <div class="text-h6">Player Stats</div>
            <q-btn
              icon="info"
              flat
              round
              dense
              size="xs"
              class="q-ml-xs"
              text-color="grey-7"
              style="margin-top: -12px"
            >
              <q-popup-proxy>
                <q-card class="lb-tooltip" flat>
                  <q-card-section class="q-pb-md">
                    <div class="lb-tooltip-title row items-center">
                      <q-icon name="info" size="18px" class="q-mr-xs" />
                      <span v-if="activeTab === 'history'">{{
                        hideInternalRating ? 'Results history' : 'Rating history'
                      }}</span>
                      <span v-else-if="activeTab === 'matches'"
                        >Match history</span
                      >
                      <span v-else-if="activeTab === 'partners'"
                        >Partner stats</span
                      >
                      <span v-else-if="activeTab === 'rivals'"
                        >Rival stats</span
                      >
                      <span v-else>Clutch stats</span>
                    </div>
                  </q-card-section>
                  <q-card-section class="q-pt-none">
                    <div class="lb-tooltip-body">
                      <div v-if="activeTab === 'history'" class="lb-section">
                        <div class="lb-row">
                          <span class="lb-label">Daily events</span>
                          <span class="lb-desc"
                            >wins, losses, and end-of-day computed rating
                            (last 10 active days)</span
                          >
                        </div>
                        <div class="lb-row">
                          <span class="lb-label"
                            >Seed ({{ ratingChipText(1450) }})</span
                          >
                          <span class="lb-desc"
                            >dashed line — everyone starts here each
                            season</span
                          >
                        </div>
                        <div class="lb-row">
                          <span class="lb-label">Season reset</span>
                          <span class="lb-desc"
                            >divider marks when all ratings were reset to
                            {{ ratingChipText(1450) }}</span
                          >
                        </div>
                      </div>
                      <div
                        v-else-if="activeTab === 'matches'"
                        class="lb-section"
                      >
                        <p class="lb-line">
                          All completed matches, newest first.
                        </p>
                        <div class="lb-row">
                          <span class="lb-label">Season reset</span>
                          <span class="lb-desc"
                            >divider marks when all ratings were reset to
                            {{ ratingChipText(1450) }}</span
                          >
                        </div>
                      </div>
                      <div
                        v-else-if="activeTab === 'partners'"
                        class="lb-section"
                      >
                        <p class="lb-line">Teammates you win with most.</p>
                      </div>
                      <div
                        v-else-if="activeTab === 'rivals'"
                        class="lb-section"
                      >
                        <p class="lb-line">Opponents who beat you most.</p>
                      </div>
                      <div v-else class="lb-section">
                        <p class="lb-line">
                          Close games decided by 2 pts or fewer.
                        </p>
                      </div>
                      <div class="lb-divider"></div>
                      <p v-if="activeTab === 'history'" class="lb-line">
                        One event per day you played.
                      </p>
                      <p v-else-if="activeTab === 'matches'" class="lb-line">
                        All modes included.
                      </p>
                      <p v-else class="lb-line">Last 30 days of matches.</p>
                      <p v-if="activeTab === 'clutch'" class="lb-line">
                        Standard, Competitive, Pro Pick only.
                      </p>
                      <p class="lb-line lb-order">
                        <span v-if="activeTab === 'history'"
                          >Newest day at top</span
                        >
                        <span v-else-if="activeTab === 'matches'"
                          >Newest match at top</span
                        >
                        <span v-else-if="activeTab === 'partners'"
                          >Order: win rate → games played</span
                        >
                        <span v-else-if="activeTab === 'rivals'"
                          >Order: loss rate → games played</span
                        >
                        <span v-else>Top 10 closest games shown</span>
                      </p>
                    </div>
                  </q-card-section>
                </q-card>
              </q-popup-proxy>
            </q-btn>
            <q-space />
            <q-btn icon="close" flat round dense v-close-popup>
              <q-tooltip
                anchor="top middle"
                self="bottom middle"
                :offset="[8, 8]"
                >Close</q-tooltip
              >
            </q-btn>
          </q-card-section>

          <div :class="$q.screen.lt.md ? 'q-px-sm q-pt-sm' : 'q-px-md q-pt-md'">
            <q-btn-group dense spread>
              <q-btn
                flat
                color="accent"
                :class="activeTab === 'history' ? 'bg-accent text-white' : ''"
                icon="trending_up"
                :label="hideInternalRating ? 'Results' : 'Rating'"
                dense
                size="sm"
                @click="activeTab = 'history'"
              />
              <q-btn
                flat
                color="accent"
                :class="activeTab === 'matches' ? 'bg-accent text-white' : ''"
                icon="sports_tennis"
                label="Matches"
                dense
                size="sm"
                @click="activeTab = 'matches'"
              />
              <q-btn
                flat
                color="accent"
                :class="activeTab === 'partners' ? 'bg-accent text-white' : ''"
                icon="groups"
                label="Partners"
                dense
                size="sm"
                @click="activeTab = 'partners'"
              />
              <q-btn
                flat
                color="accent"
                :class="activeTab === 'rivals' ? 'bg-accent text-white' : ''"
                icon="sports_kabaddi"
                label="Rivals"
                dense
                size="sm"
                @click="activeTab = 'rivals'"
              />
              <q-btn
                flat
                color="accent"
                :class="activeTab === 'clutch' ? 'bg-accent text-white' : ''"
                icon="bolt"
                label="Clutch"
                dense
                size="sm"
                @click="activeTab = 'clutch'"
              />
            </q-btn-group>
          </div>

          <div
            v-if="activeTab === 'history'"
            :class="
              $q.screen.lt.md
                ? 'q-px-sm q-pt-sm q-pb-sm'
                : 'q-px-md q-pt-md q-pb-sm'
            "
            style="max-height: 78vh; overflow-y: auto; overflow-x: hidden"
          >
            <div
              v-if="ratingVelocity"
              class="row q-col-gutter-sm q-mb-md"
            >
              <template v-if="duprDoublesRating !== null || duprRatingPending">
                <div class="col-4">
                  <q-card flat bordered class="text-center q-pa-sm">
                    <template v-if="duprRatingPending">
                      <div class="text-h6 text-weight-bold">
                        <q-skeleton type="text" />
                      </div>
                      <div class="text-caption text-grey-8">
                        <q-skeleton type="text" style="width: 60%" />
                      </div>
                    </template>
                    <template v-else>
                      <div class="text-h6 text-weight-bold">
                        {{ duprDoublesRating?.toFixed(2) }}
                      </div>
                      <div class="text-caption text-grey-8 ellipsis">
                        DUPR<template v-if="duprSinglesRating !== null"
                          > · S {{ duprSinglesRating.toFixed(2) }}</template
                        >
                      </div>
                    </template>
                  </q-card>
                </div>
                <div class="col-4">
                  <q-card flat bordered class="text-center q-pa-sm">
                    <div class="text-h6 text-weight-bold">
                      <q-skeleton
                        v-if="matchesReplayPending"
                        type="text"
                      />
                      <template v-else>
                        {{
                          replayReliable
                            ? ratingChipText(
                                replayRating ?? ratingVelocity.current,
                              )
                            : 'NR'
                        }}
                      </template>
                    </div>
                    <div class="text-caption text-grey-8">Computed (30d)</div>
                  </q-card>
                </div>
                <div class="col-4">
                  <q-card flat bordered class="text-center q-pa-sm">
                    <div
                      class="text-h6 text-weight-bold"
                      :class="
                        ratingVelocity.change >= 0
                          ? 'text-positive'
                          : 'text-negative'
                      "
                    >
                      {{ ratingVelocity.change >= 0 ? '+' : ''
                      }}{{
                        hideInternalRating
                          ? (ratingVelocity.change / 220).toFixed(2)
                          : ratingVelocity.change
                      }}
                    </div>
                    <div class="text-caption text-grey-8">Change (30d)</div>
                  </q-card>
                </div>
              </template>
              <template v-else>
                <div class="col-6">
                  <q-card flat bordered class="text-center q-pa-sm">
                    <div class="text-h6 text-weight-bold">
                      {{ ratingChipText(ratingVelocity.current) }}
                    </div>
                    <div class="text-caption text-grey-8">Current Rating</div>
                  </q-card>
                </div>
                <div class="col-6">
                  <q-card flat bordered class="text-center q-pa-sm">
                    <div
                      class="text-h6 text-weight-bold"
                      :class="
                        ratingVelocity.change >= 0
                          ? 'text-positive'
                          : 'text-negative'
                      "
                    >
                      {{ ratingVelocity.change >= 0 ? '+' : ''
                      }}{{
                        hideInternalRating
                          ? (ratingVelocity.change / 220).toFixed(2)
                          : ratingVelocity.change
                      }}
                    </div>
                    <div class="text-caption text-grey-8">Rating Change</div>
                  </q-card>
                </div>
              </template>
            </div>
            <div
              ref="chartRef"
              class="chart-container"
              v-if="sortedEvents.length"
            ></div>
            <q-list separator v-if="sortedEvents.length">
              <template v-for="(event, idx) in sortedEvents" :key="event.day">
                <div
                  v-if="isSeasonReset(idx)"
                  class="season-reset-divider row items-center q-my-sm q-px-sm"
                >
                  <q-separator class="col" />
                  <span
                    class="text-caption text-weight-medium text-teal q-mx-sm"
                  >
                    <q-icon name="restart_alt" size="14px" class="q-mr-xs" />
                    Season reset
                  </span>
                  <q-separator class="col" />
                </div>
                <q-item class="q-px-sm">
                  <q-item-section>
                    <q-item-label caption class="text-grey">{{
                      formatDateOnly(event.day)
                    }}</q-item-label>
                    <q-item-label class="text-weight-medium">
                      <span class="text-positive">{{ event.wins }}W</span>
                      <span class="text-grey"> / </span>
                      <span class="text-negative">{{ event.losses }}L</span>
                    </q-item-label>
                  </q-item-section>
                  <q-item-section side>
                    <q-chip
                      class="history-rating text-weight-bold"
                      text-color="white"
                      size="md"
                    >
                      {{ ratingChipText(event.rating) }}
                      <q-tooltip v-if="duprDoublesRating !== null"
                        >Computed rating</q-tooltip
                      >
                    </q-chip>
                  </q-item-section>
                </q-item>
              </template>
            </q-list>
            <div v-else class="text-center text-grey q-py-md">
              No results yet.
            </div>
          </div>

          <div
            v-else-if="activeTab === 'matches'"
            :class="
              $q.screen.lt.md
                ? 'q-px-sm q-pt-sm q-pb-sm'
                : 'q-px-md q-pt-md q-pb-sm'
            "
            style="max-height: 78vh; overflow-y: auto; overflow-x: hidden"
          >
            <div
              ref="matchesChartRef"
              class="chart-container"
              v-if="matchChartData.length"
            ></div>
            <q-virtual-scroll
              v-if="sortedMatches.length"
              :items="sortedMatches"
              :virtual-scroll-item-size="80"
            >
              <template v-slot="{ item: match, index: idx }">
                <div
                  v-if="isMatchAtSeasonReset(idx)"
                  class="season-reset-divider row items-center q-my-sm q-px-sm"
                >
                  <q-separator class="col" />
                  <span
                    class="text-caption text-weight-medium text-teal q-mx-sm"
                  >
                    <q-icon name="restart_alt" size="14px" class="q-mr-xs" />
                    Season reset
                  </span>
                  <q-separator class="col" />
                </div>
                <q-item :class="['q-px-sm', getMatchRowClass(match)]">
                  <q-item-section>
                    <MatchResult
                      :teamA="match.team_a"
                      :teamB="match.team_b"
                      :teamAScore="match.team_a_score"
                      :teamBScore="match.team_b_score"
                      :winProbability="getMatchWinProbability(match)"
                      :completedAt="match.completed_at"
                      :startedAt="match.started_at"
                      :meta="match.meta"
                    />
                  </q-item-section>
                </q-item>
                <q-separator v-if="idx < sortedMatches.length - 1" />
              </template>
            </q-virtual-scroll>
            <div v-else class="text-center text-grey q-py-md">
              No completed matches available.
            </div>
          </div>

          <div
            v-else-if="activeTab === 'partners'"
            :class="
              $q.screen.lt.md
                ? 'q-px-sm q-pt-sm q-pb-sm'
                : 'q-px-md q-pt-md q-pb-sm'
            "
            style="max-height: 78vh; overflow-y: auto; overflow-x: hidden"
          >
            <PayBanner
              v-if="isPaymentExpired"
              message="Partner stats are a Pro feature."
              :loading="paymentLoading"
              @pay="callPayment({ playerId: username })"
            />
            <q-list separator v-if="partnerStats.length">
              <q-item
                v-for="(row, idx) in partnerStats"
                :key="row.username"
                :class="row.winRate >= 50 ? 'bg-green-1' : 'bg-red-1'"
              >
                <q-item-section
                  avatar
                  :class="{ 'stats-blur': isPaymentExpired && idx < 5 }"
                >
                  <PlayerAvatar
                    :name="row.name"
                    :username="row.username"
                    :color="ringColor(row.rating)"
                    :image-url="row.avatar"
                    :dupr-id="row.duprId"
                    size="32px"
                    :masked="isPaymentExpired && idx < 5"
                    :index="idx"
                  />
                </q-item-section>
                <q-item-section
                  class="col"
                  :class="{ 'stats-blur': isPaymentExpired && idx < 5 }"
                >
                  <q-item-label class="text-weight-medium ellipsis">
                    {{ maskText(row.name, isPaymentExpired && idx < 5) }}
                  </q-item-label>
                  <q-item-label caption class="ellipsis">
                    {{
                      '@' + maskText(row.username, isPaymentExpired && idx < 5)
                    }}
                  </q-item-label>
                </q-item-section>
                <q-item-section side class="text-right">
                  <q-chip
                    :color="row.winRate >= 50 ? 'positive' : 'negative'"
                    text-color="white"
                    size="sm"
                    dense
                    class="q-mb-xs"
                  >
                    {{ row.winRate.toFixed(0) }}%
                  </q-chip>
                  <div class="text-caption">
                    <span
                      :class="{ 'stats-blur': isPaymentExpired && idx < 3 }"
                      class="text-grey-10"
                      >{{
                        maskNum(row.games, isPaymentExpired && idx < 3)
                      }}G</span
                    >
                    <span
                      :class="{ 'stats-blur': isPaymentExpired && idx < 3 }"
                      class="text-green text-weight-bold q-ml-xs"
                      >{{
                        maskNum(row.wins, isPaymentExpired && idx < 3)
                      }}W</span
                    >
                    <span
                      :class="{ 'stats-blur': isPaymentExpired && idx < 3 }"
                      class="text-red-10 q-ml-xs"
                      >{{
                        maskNum(row.losses, isPaymentExpired && idx < 3)
                      }}L</span
                    >
                    <span
                      class="q-ml-xs"
                      :class="
                        row.avgDiff >= 0
                          ? 'text-green text-weight-bold'
                          : 'text-red-10'
                      "
                    >
                      {{ row.avgDiff >= 0 ? '+' : ''
                      }}{{ row.avgDiff.toFixed(1) }}
                    </span>
                  </div>
                </q-item-section>
              </q-item>
            </q-list>
            <div v-else class="text-center text-grey q-py-md">
              No partner data available.
            </div>
          </div>

          <div
            v-else-if="activeTab === 'rivals'"
            :class="
              $q.screen.lt.md
                ? 'q-px-sm q-pt-sm q-pb-sm'
                : 'q-px-md q-pt-md q-pb-sm'
            "
            style="max-height: 78vh; overflow-y: auto; overflow-x: hidden"
          >
            <PayBanner
              v-if="isPaymentExpired"
              message="Rival stats are a Pro feature."
              :loading="paymentLoading"
              @pay="callPayment({ playerId: username })"
            />
            <q-list separator v-if="nemesisStats.length">
              <q-item
                v-for="(row, idx) in nemesisStats"
                :key="row.username"
                :class="row.winRate >= 50 ? 'bg-green-1' : 'bg-red-1'"
              >
                <q-item-section
                  avatar
                  :class="{ 'stats-blur': isPaymentExpired && idx < 5 }"
                >
                  <PlayerAvatar
                    :name="row.name"
                    :username="row.username"
                    :color="ringColor(row.rating)"
                    :image-url="row.avatar"
                    :dupr-id="row.duprId"
                    size="32px"
                    :masked="isPaymentExpired && idx < 5"
                    :index="idx"
                  />
                </q-item-section>
                <q-item-section
                  class="col"
                  :class="{ 'stats-blur': isPaymentExpired && idx < 5 }"
                >
                  <q-item-label class="text-weight-medium ellipsis">
                    {{ maskText(row.name, isPaymentExpired && idx < 5) }}
                  </q-item-label>
                  <q-item-label caption class="ellipsis">
                    {{
                      '@' + maskText(row.username, isPaymentExpired && idx < 5)
                    }}
                  </q-item-label>
                </q-item-section>
                <q-item-section side class="text-right">
                  <q-chip
                    :color="row.winRate >= 50 ? 'positive' : 'negative'"
                    text-color="white"
                    size="sm"
                    dense
                    class="q-mb-xs"
                  >
                    {{ row.winRate.toFixed(0) }}%
                  </q-chip>
                  <div class="text-caption">
                    <span
                      :class="{ 'stats-blur': isPaymentExpired && idx < 3 }"
                      class="text-grey-10"
                      >{{
                        maskNum(row.games, isPaymentExpired && idx < 3)
                      }}G</span
                    >
                    <span
                      :class="{ 'stats-blur': isPaymentExpired && idx < 3 }"
                      class="text-green text-weight-bold q-ml-xs"
                      >{{
                        maskNum(row.wins, isPaymentExpired && idx < 3)
                      }}W</span
                    >
                    <span
                      :class="{ 'stats-blur': isPaymentExpired && idx < 3 }"
                      class="text-red-10 q-ml-xs"
                      >{{
                        maskNum(row.losses, isPaymentExpired && idx < 3)
                      }}L</span
                    >
                    <span
                      class="q-ml-xs"
                      :class="
                        row.avgDiff >= 0
                          ? 'text-green text-weight-bold'
                          : 'text-red-10'
                      "
                    >
                      {{ row.avgDiff >= 0 ? '+' : ''
                      }}{{ row.avgDiff.toFixed(1) }}
                    </span>
                  </div>
                </q-item-section>
              </q-item>
            </q-list>
            <div v-else class="text-center text-grey q-py-md">
              No rival data available.
            </div>
          </div>

          <div
            v-if="activeTab === 'clutch'"
            :class="
              $q.screen.lt.md
                ? 'q-px-sm q-pt-sm q-pb-sm'
                : 'q-px-md q-pt-md q-pb-sm'
            "
            style="max-height: 78vh; overflow-y: auto; overflow-x: hidden"
          >
            <PayBanner
              v-if="isPaymentExpired"
              message="Clutch stats are a Pro feature."
              :loading="paymentLoading"
              @pay="callPayment({ playerId: username })"
            />
            <div v-if="clutchStats.total > 0">
              <div class="row q-col-gutter-sm q-mb-md">
                <div class="col-4">
                  <q-card flat bordered class="text-center q-pa-sm">
                    <div class="text-h6 text-weight-bold">
                      {{ clutchStats.total }}
                    </div>
                    <div class="text-caption text-grey-8">Games</div>
                  </q-card>
                </div>
                <div class="col-4">
                  <q-card flat bordered class="text-center q-pa-sm">
                    <div
                      class="text-h6 text-weight-bold"
                      :class="
                        clutchStats.winRate >= 50
                          ? 'text-positive'
                          : 'text-negative'
                      "
                    >
                      {{ clutchStats.winRate.toFixed(1) }}%
                    </div>
                    <div class="text-caption text-grey-8">Win Rate</div>
                  </q-card>
                </div>
                <div class="col-4">
                  <q-card flat bordered class="text-center q-pa-sm">
                    <div class="text-h6 text-weight-bold text-positive">
                      {{ clutchStats.wins }}
                    </div>
                    <div class="text-caption text-grey-8">Wins</div>
                  </q-card>
                </div>
              </div>

              <q-list separator v-if="clutchStats.games.length">
                <q-item
                  v-for="(g, idx) in clutchStats.games.slice(0, 10)"
                  :key="g.match.match_key"
                  :class="['q-px-sm', getMatchRowClass(g.match)]"
                >
                  <q-item-section>
                    <MatchResult
                      :teamA="g.match.team_a"
                      :teamB="g.match.team_b"
                      :teamAScore="g.match.team_a_score"
                      :teamBScore="g.match.team_b_score"
                      :winProbability="getMatchWinProbability(g.match)"
                      :completedAt="g.match.completed_at"
                      :startedAt="g.match.started_at"
                      :blurDate="isPaymentExpired && idx < 5"
                      :blurExceptUsername="
                        isPaymentExpired && idx < 5 ? username : undefined
                      "
                      :meta="g.match.meta"
                    />
                  </q-item-section>
                </q-item>
              </q-list>
            </div>
            <div v-else class="text-center text-grey q-py-md">
              No clutch games yet (tight scores ≤ 2 pts).
            </div>
          </div>
        </q-card>
      </q-dialog>

      <!-- Leaderboard Dialog -->
      <q-dialog v-model="showLeaderboardDialog">
        <q-card style="width: 420px; max-width: 90vw; max-height: 95vh">
          <q-card-section class="row items-center q-pb-none">
            <div class="text-h6">Leaderboard</div>
            <q-btn
              icon="info"
              flat
              round
              dense
              size="xs"
              class="q-ml-xs"
              text-color="grey-7"
              style="margin-top: -12px"
            >
              <q-popup-proxy>
                <q-card class="lb-tooltip" flat>
                  <q-card-section class="q-pb-md">
                    <div class="lb-tooltip-title row items-center">
                      <q-icon name="info" size="18px" class="q-mr-xs" />
                      How leaderboard ranking works
                    </div>
                  </q-card-section>
                  <q-card-section class="q-pt-none">
                    <div class="lb-tooltip-body">
                      <div class="lb-section">
                        <div class="lb-row">
                          <span class="lb-label">Global</span>
                          <span class="lb-desc"
                            >top 30 everywhere (last 30 days, 12+ games)</span
                          >
                        </div>
                        <div class="lb-row">
                          <span class="lb-label">My Matches</span>
                          <span class="lb-desc"
                            >top 30 you've played with (last 30 days) — Pro
                            feature</span
                          >
                        </div>
                        <div class="lb-row">
                          <span class="lb-label">Best Duo</span>
                          <span class="lb-desc"
                            >top partnerships everywhere (last 30 days, 2+
                            games together)</span
                          >
                        </div>
                      </div>
                      <div class="lb-divider"></div>
                      <p class="lb-line">
                        Standard, Competitive, Pro Pick only.
                      </p>
                      <p class="lb-line">
                        Win → up. Lose → down. Beat a stronger opponent for more
                        points. Everyone starts with a seed rating.
                      </p>
                      <p class="lb-line lb-order">
                        Order: score → games → wins
                      </p>
                      <div class="lb-divider"></div>
                      <div class="lb-legend">
                        <div class="lb-row">
                          <span class="lb-label">Pulsing dot</span>
                          <span class="lb-desc"
                            >provisional — under 12 games, your seed still
                            outweighs your results</span
                          >
                        </div>
                        <div class="lb-row">
                          <span class="lb-label">Reliable %</span>
                          <span class="lb-desc"
                            >reliability — more games, more accurate</span
                          >
                        </div>
                      </div>
                    </div>
                  </q-card-section>
                </q-card>
              </q-popup-proxy>
            </q-btn>
            <q-space />
            <q-btn icon="close" flat round dense v-close-popup>
              <q-tooltip
                anchor="top middle"
                self="bottom middle"
                :offset="[8, 8]"
                >Close</q-tooltip
              >
            </q-btn>
          </q-card-section>

          <div class="row q-gutter-xs q-px-md q-pb-xs justify-center">
            <q-chip dense color="grey-6" text-color="white" size="xs">
              Novice
              <q-tooltip
                anchor="top middle"
                self="bottom middle"
                :offset="[8, 8]"
                >{{ hideInternalRating ? '< 3.00' : '< 1400' }}</q-tooltip
              >
            </q-chip>
            <q-chip dense color="blue-6" text-color="white" size="xs">
              Intermediate
              <q-tooltip
                anchor="top middle"
                self="bottom middle"
                :offset="[8, 8]"
                >{{
                  hideInternalRating ? '3.00–3.99' : '1400–1699'
                }}</q-tooltip
              >
            </q-chip>
            <q-chip dense color="green-6" text-color="white" size="xs">
              Advanced
              <q-tooltip
                anchor="top middle"
                self="bottom middle"
                :offset="[8, 8]"
                >{{
                  hideInternalRating ? '4.00–4.99' : '1700–1899'
                }}</q-tooltip
              >
            </q-chip>
            <q-chip dense color="amber-7" text-color="white" size="xs">
              Expert
              <q-tooltip
                anchor="top middle"
                self="bottom middle"
                :offset="[8, 8]"
                >{{
                  hideInternalRating ? '5.00–5.99' : '1900–2099'
                }}</q-tooltip
              >
            </q-chip>
            <q-chip dense color="red-7" text-color="white" size="xs">
              Pro
              <q-tooltip
                anchor="top middle"
                self="bottom middle"
                :offset="[8, 8]"
                >{{ hideInternalRating ? '6.00+' : '2100+' }}</q-tooltip
              >
            </q-chip>
          </div>
          <div class="q-px-md q-pt-xs">
            <q-btn-group spread class="full-width">
              <q-btn
                flat
                color="accent"
                :class="
                  leaderboardTab === 'global' ? 'bg-accent text-white' : ''
                "
                icon="public"
                label="Global"
                dense
                size="sm"
                @click="leaderboardTab = 'global'"
              />
              <q-btn
                flat
                color="accent"
                :class="
                  leaderboardTab === 'matches' ? 'bg-accent text-white' : ''
                "
                icon="sports_tennis"
                label="My Matches"
                dense
                size="sm"
                @click="leaderboardTab = 'matches'"
              />
              <q-btn
                flat
                color="accent"
                :class="leaderboardTab === 'duo' ? 'bg-accent text-white' : ''"
                icon="diversity_3"
                label="Best Duo"
                dense
                size="sm"
                @click="leaderboardTab = 'duo'"
              />
            </q-btn-group>
          </div>

          <q-card-section
            class="leaderboard-scroll q-px-md q-pt-xs q-pb-md"
            style="max-height: 78vh; overflow-y: auto; overflow-x: hidden"
          >
            <PayBanner
              v-if="leaderboardTab === 'matches' && isPaymentExpired"
              message="My Matches leaderboard is a Pro feature."
              :loading="paymentLoading"
              @pay="callPayment({ playerId: username })"
            />
            <div
              v-if="
                leaderboardLoading &&
                (leaderboardTab === 'duo'
                  ? !globalDuoLeaderboard.length
                  : !leaderboardData.length)
              "
              class="flex flex-center q-py-md"
            >
              <q-spinner color="accent" size="32px" />
            </div>
            <q-list
              separator
              v-else-if="leaderboardTab === 'duo' && globalDuoLeaderboard.length"
            >
              <q-item
                v-for="(duo, idx) in globalDuoLeaderboard"
                :key="duo.key"
                :class="duo.winRate >= 50 ? 'bg-green-1' : 'bg-red-1'"
              >
                <q-item-section avatar>
                  <div class="row items-center no-wrap" style="gap: 8px">
                    <div
                      class="text-h6 text-weight-bold text-grey-5 text-right"
                      style="min-width: 24px"
                    >
                      {{ idx + 1 }}
                    </div>
                    <PlayerAvatar
                      :name="duo.player1.firstName"
                      :username="duo.player1.username"
                      :color="ringColor(duo.player1.rating)"
                      :image-url="duo.player1.avatar"
                      size="26px"
                      :index="idx * 2"
                    />
                    <PlayerAvatar
                      :name="duo.player2.firstName"
                      :username="duo.player2.username"
                      :color="ringColor(duo.player2.rating)"
                      :image-url="duo.player2.avatar"
                      size="26px"
                      :index="idx * 2 + 1"
                    />
                  </div>
                </q-item-section>
                <q-item-section class="col">
                  <q-item-label class="text-weight-medium ellipsis">
                    {{ duo.player1.firstName }} &amp; {{ duo.player2.firstName }}
                  </q-item-label>
                  <q-item-label caption class="ellipsis">
                    {{ duo.games }}G ·
                    <span class="text-green text-weight-bold"
                      >{{ duo.wins }}W</span
                    >
                    · <span class="text-red-10">{{ duo.losses }}L</span> ·
                    {{ duo.winRate }}%
                    <span
                      :class="
                        duo.synergy >= 0 ? 'text-blue-6' : 'text-orange-8'
                      "
                    >
                      {{ duo.synergy >= 0 ? '+' : '' }}{{ duo.synergy }}%
                      synergy</span
                    >
                  </q-item-label>
                </q-item-section>
                <q-item-section side class="text-right">
                  <q-chip
                    :color="getRatingColor(duo.duoScore)"
                    text-color="white"
                    size="sm"
                    dense
                    class="text-weight-bold q-mb-xs"
                  >
                    {{ ratingChipText(duo.duoScore) }}
                    <q-tooltip
                      anchor="center left"
                      self="center right"
                      :offset="[8, 0]"
                      class="text-no-wrap"
                    >
                      Duo rating — team strength + chemistry + form
                    </q-tooltip>
                  </q-chip>
                  <div class="text-caption text-grey-6">
                    {{ duo.combinedRating }}
                    <q-tooltip
                      anchor="center left"
                      self="center right"
                      :offset="[8, 0]"
                      class="text-no-wrap"
                    >
                      Team rating — raw skill of both players
                    </q-tooltip>
                  </div>
                </q-item-section>
              </q-item>
            </q-list>
            <q-list
              separator
              v-else-if="leaderboardTab !== 'duo' && leaderboardData.length"
            >
              <q-item
                v-for="(player, idx) in leaderboardData"
                :key="player.username"
                :class="
                  player.winRate !== undefined
                    ? player.winRate >= 50
                      ? 'bg-green-1'
                      : 'bg-red-1'
                    : ''
                "
              >
                <q-item-section
                  avatar
                  :class="{
                    'stats-blur':
                      leaderboardTab === 'matches' &&
                      isPaymentExpired &&
                      idx < 5,
                  }"
                >
                  <div class="row items-center no-wrap" style="gap: 8px">
                    <div
                      class="text-h6 text-weight-bold text-grey-5 text-right"
                      style="min-width: 24px"
                    >
                      {{ idx + 1 }}
                    </div>
                    <PlayerAvatar
                      :name="player.firstName"
                      :username="player.username"
                      :color="ringColor(player.rating)"
                      :image-url="player.avatar"
                      size="32px"
                      :masked="
                        leaderboardTab === 'matches' &&
                        isPaymentExpired &&
                        idx < 5
                      "
                      :index="idx"
                    />
                  </div>
                </q-item-section>
                <q-item-section
                  class="col"
                  :class="{
                    'stats-blur':
                      leaderboardTab === 'matches' &&
                      isPaymentExpired &&
                      idx < 5,
                  }"
                >
                  <q-item-label class="text-weight-medium ellipsis">
                    {{
                      maskText(
                        player.firstName || player.username,
                        leaderboardTab === 'matches' &&
                          isPaymentExpired &&
                          idx < 5,
                      )
                    }}
                  </q-item-label>
                  <q-item-label caption class="ellipsis">
                    {{
                      '@' +
                      maskText(
                        player.username,
                        leaderboardTab === 'matches' &&
                          isPaymentExpired &&
                          idx < 5,
                      )
                    }}
                  </q-item-label>
                  <q-item-label
                    v-if="leaderboardTab === 'global' && player.lastClub"
                    caption
                    class="ellipsis text-accent"
                  >
                    {{ player.lastClub }}
                  </q-item-label>
                </q-item-section>
                <q-item-section side class="text-right">
                  <q-chip
                    v-if="showRatingChip(player)"
                    :color="getRatingColor(player.rating || 1450)"
                    text-color="white"
                    size="sm"
                    dense
                    class="text-weight-bold q-mb-xs"
                  >
                    {{ ratingChipText(player.score ?? (player.rating || 1450)) }}
                    <q-tooltip
                      anchor="center left"
                      self="center right"
                      :offset="[8, 0]"
                      class="text-no-wrap"
                    >
                      Rating
                    </q-tooltip>
                  </q-chip>
                  <div v-if="player.games !== undefined" class="text-caption">
                    <span
                      :class="{
                        'stats-blur':
                          leaderboardTab === 'matches' &&
                          isPaymentExpired &&
                          idx < 3,
                      }"
                      class="text-grey-10"
                      >{{
                        maskNum(
                          player.games,
                          leaderboardTab === 'matches' &&
                            isPaymentExpired &&
                            idx < 3,
                        )
                      }}G</span
                    >
                    <span
                      :class="{
                        'stats-blur':
                          leaderboardTab === 'matches' &&
                          isPaymentExpired &&
                          idx < 3,
                      }"
                      class="text-green text-weight-bold q-ml-xs"
                      >{{
                        maskNum(
                          player.wins || 0,
                          leaderboardTab === 'matches' &&
                            isPaymentExpired &&
                            idx < 3,
                        )
                      }}W</span
                    >
                    <span
                      :class="{
                        'stats-blur':
                          leaderboardTab === 'matches' &&
                          isPaymentExpired &&
                          idx < 3,
                      }"
                      class="text-red-10 q-ml-xs"
                      >{{
                        maskNum(
                          player.losses || 0,
                          leaderboardTab === 'matches' &&
                            isPaymentExpired &&
                            idx < 3,
                        )
                      }}L</span
                    >
                  </div>
                </q-item-section>
              </q-item>
            </q-list>
            <div v-else class="text-center text-grey q-py-md">
              No data available.
            </div>
          </q-card-section>
        </q-card>
      </q-dialog>

      <!-- QR Code Dialog -->
      <q-dialog v-model="showQrDialog">
        <q-card style="min-width: 280px; max-width: 90vw">
          <q-card-section class="row items-center q-pb-none">
            <div class="text-h6">My Check-in QR</div>
            <q-space />
            <q-btn icon="close" flat round dense v-close-popup />
          </q-card-section>
          <q-card-section class="flex flex-center q-pa-lg">
            <q-img
              v-if="qrCodeDataUrl"
              :src="qrCodeDataUrl"
              style="width: 240px; height: 240px"
              fit="contain"
            />
          </q-card-section>
          <q-card-section class="text-center q-pt-none">
            <div class="text-subtitle2 text-grey-7">
              Show this to an admin to check in
            </div>
          </q-card-section>
        </q-card>
      </q-dialog>

      <!-- Edit Profile Dialog -->
      <q-dialog v-model="showEditProfileDialog" persistent>
        <q-card style="min-width: 320px; max-width: 90vw">
          <q-card-section class="row items-center q-pb-none">
            <div class="text-h6">Edit Profile</div>
            <q-space />
            <q-btn icon="close" flat round dense v-close-popup>
              <q-tooltip
                anchor="top middle"
                self="bottom middle"
                :offset="[8, 8]"
                >Close</q-tooltip
              >
            </q-btn>
          </q-card-section>

          <q-card-section class="q-pt-md">
            <q-input
              v-model="editFirstName"
              filled
              label="First Name"
              dense
              class="q-mb-sm"
              :rules="[(val) => !!val?.trim() || 'First name is required']"
            />
            <q-input
              v-model="editPhone"
              filled
              label="Mobile Number"
              dense
              class="q-mb-xs"
              type="tel"
              hint="Walk-in bookings at venues link to your account automatically when the number matches — no need to re-book through the app"
            />
            <!-- DUPR Connection Section -->
            <div class="q-mb-sm">
              <div class="text-subtitle2 text-grey-8 q-mb-xs">DUPR Account</div>

              <!-- Connected state -->
              <div v-if="duprConnected" class="column q-gutter-xs">
                <q-banner dense class="bg-blue-1 text-blue-9 rounded-borders">
                  <template v-slot:avatar>
                    <q-icon name="verified" color="blue" />
                  </template>
                  <div class="text-caption">
                    <div>DUPR ID: {{ duprId }}</div>
                    <div v-if="duprSinglesRating !== null">
                      Singles: {{ duprSinglesRating }}
                    </div>
                    <div v-if="duprDoublesRating !== null">
                      Doubles: {{ duprDoublesRating }}
                    </div>
                  </div>
                </q-banner>
                <div class="row justify-between q-mt-md">
                  <q-btn
                    color="primary"
                    icon="open_in_new"
                    label="Open DUPR"
                    size="sm"
                    outline
                    rounded
                    no-caps
                    @click="openDuprApp"
                  />
                  <q-btn
                    color="negative"
                    icon="link_off"
                    label="Disconnect DUPR"
                    size="sm"
                    outline
                    rounded
                    no-caps
                    :loading="Dupr.state.connecting"
                    @click="handleDisconnectDupr"
                  />
                </div>
              </div>

              <!-- Not connected state -->
              <div v-else class="column q-gutter-xs">
                <q-banner
                  v-if="PlayerProfile.state.duprId"
                  dense
                  class="bg-orange-1 text-orange-8 rounded-borders"
                >
                  <template v-slot:avatar>
                    <q-icon name="warning" color="orange" />
                  </template>
                  <div class="text-caption">
                    Manual DUPR ID detected: {{ PlayerProfile.state.duprId }}
                    <br />
                    Connect to verify your DUPR account.
                  </div>
                </q-banner>
                <q-btn
                  color="primary"
                  icon="link"
                  :label="
                    PlayerProfile.state.duprId
                      ? 'Connect to Verify'
                      : 'Connect DUPR'
                  "
                  size="sm"
                  dense
                  unelevated
                  rounded
                  no-caps
                  :loading="Dupr.state.connecting"
                  @click="handleConnectDupr"
                />
                <div class="text-caption text-grey-6 text-center">
                  Login with your DUPR account to link ratings
                </div>
              </div>
            </div>
            <template v-if="!isSsoUser">
              <q-separator class="q-my-sm" />
              <div class="text-subtitle2 text-grey-8 q-mb-xs">
                Change Password
              </div>
              <q-input
                v-model="newPassword"
                filled
                type="password"
                label="New Password (optional)"
                dense
                class="q-mb-sm"
                hint="Leave blank to keep current password"
              />
              <q-input
                v-if="newPassword"
                v-model="currentPassword"
                filled
                type="password"
                label="Current Password"
                dense
                class="q-mb-sm"
                hint="Enter your current password for verification"
              />
              <q-input
                v-if="newPassword"
                v-model="confirmNewPassword"
                filled
                type="password"
                label="Confirm New Password"
                dense
                :rules="[
                  (val) => val === newPassword || 'Passwords do not match',
                ]"
              />
            </template>
          </q-card-section>

          <q-card-actions align="right">
            <q-btn flat label="Cancel" color="primary" v-close-popup />
            <q-btn
              flat
              label="Update"
              color="primary"
              :loading="editProfileLoading"
              :disable="isEditProfileDisabled"
              @click="editProfile"
            />
          </q-card-actions>
        </q-card>
      </q-dialog>
    </q-card>
  </q-page>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, nextTick, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useQuasar, LocalStorage } from 'quasar';
import { useNotify } from 'src/composables/useNotify';
import { likhaClient } from 'src/services/likhaClient';
import PlayerFeedbackButton from 'src/components/PlayerFeedbackButton.vue';
import {
  readItems,
  readMe,
  uploadFiles,
  updateUser,
  updateMe,
} from '@likha-erp/likha-sdk';
import {
  PlayerProfile,
  RatingEvent,
  type DirectusCompletedMatch,
} from 'src/services/playerProfile';
import { computeWinProbability } from 'src/services/matchmaking';
import type { Player } from 'src/services/matchmaking';
import { useAuth } from 'src/composables/useAuth';
import { usePayment } from 'src/composables/usePayment';
import { useProFeatures } from 'src/composables/useProFeatures';
import MatchResult from 'src/components/MatchResult.vue';
import PlayerAvatar from 'src/components/PlayerAvatar.vue';
import PayBanner from 'src/components/PayBanner.vue';
import * as echarts from 'echarts/core';
import { BarChart, LineChart } from 'echarts/charts';
import {
  GridComponent,
  LegendComponent,
  MarkLineComponent,
  TooltipComponent,
} from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import QRCode from 'qrcode';
import {
  resolveAvatarUrl,
  getRatingColor,
  formatDate,
  formatDateOnly,
  wilsonLowerBound,
  showRatingChip,
  ratingChipText,
  ratingChipCategory,
  toDuprScale,
} from 'src/utils/playerHelpers';
import { rankClubPlayers, CLUB_RANKING_CONFIG } from 'src/utils/ratingReplay';
import {
  runClubRanking,
  runDuoRanking,
  runMatchesReplay,
} from 'src/utils/runLeaderboard';
import { fetchLeaderboardMatches } from 'src/utils/leaderboardFetch';
import type { DuoLeaderboardEntry } from 'src/composables/useDuoLeaderboard';
import { useRecentClubs } from 'src/composables/useRecentClubs';
import { useDupr } from 'src/composables/useDupr';
import { hasVenueStaffAccess } from 'src/composables/useVenueAdmin';

echarts.use([
  BarChart,
  LineChart,
  CanvasRenderer,
  GridComponent,
  LegendComponent,
  MarkLineComponent,
  TooltipComponent,
]);

const router = useRouter();
const $q = useQuasar();
const { notify } = useNotify();
const { logout, handleAuthError } = useAuth();
const { paymentLoading, fetchPaymentSettings, callPayment } = usePayment();

const firstName = computed(() => PlayerProfile.state.firstName);
const playerRating = computed(() => PlayerProfile.state.rating);
const ratingColor = computed(() => getRatingColor(playerRating.value));
const username = computed(() => PlayerProfile.state.username);
const currentUserId = computed(() => PlayerProfile.state.id);
const isSsoUser = computed(() => PlayerProfile.state.provider === 'google');
const { isPaymentExpired, maskNum, maskText } = useProFeatures();
const Dupr = useDupr();
const venueStaffAccess = ref(false);

// DUPR compliance — when the partner workspace sets
// dupr_settings.hide_internal_rating, internal ratings and the tier colors
// that leak them must not render anywhere on this page.
const hideInternalRating = computed(() => Dupr.hideInternalRating);
const ringColor = (rating?: number) =>
  hideInternalRating.value ? 'grey-6' : getRatingColor(rating ?? 1450);


// Primary indicator: directus_users.dupr_id (survives refresh via fetchProfile)
// Detailed state: dupr_connection (ratings, status, tokens)
const duprConnected = computed(
  () =>
    !!PlayerProfile.state.duprId ||
    Dupr.state.connection?.status === 'connected',
);
const duprId = computed(() => {
  const conn = Dupr.state.connection;
  return (
    (conn?.status === 'connected' ? conn.dupr_id : undefined) ||
    PlayerProfile.state.duprId ||
    ''
  );
});
const duprSinglesRating = computed(
  () =>
    Dupr.state.connection?.singles_rating ?? Dupr.duprSinglesOf(duprId.value),
);
const duprDoublesRating = computed(
  () =>
    Dupr.state.connection?.doubles_rating ?? Dupr.duprDoublesOf(duprId.value),
);
// Skeleton while own rating is expected but unresolved — covers the live
// DUPR pull in flight AND the window before ensureRatings starts (settings/
// connection fetches). Resolved-NR players (DUPR returned nothing) still
// see 'NR'; skipped when the connection row already carries a rating.
const duprRatingPending = computed(
  () =>
    !!duprId.value &&
    Dupr.state.connection?.doubles_rating == null &&
    (Dupr.isRatingPending(duprId.value) ||
      !Dupr.isRatingResolved(duprId.value)),
);

const getRatingGradient = (color: string): string => {
  const gradients: Record<string, string> = {
    'grey-6': 'linear-gradient(135deg, #757575 0%, #9e9e9e 100%)',
    'blue-6': 'linear-gradient(135deg, #1e88e5 0%, #42a5f5 100%)',
    'green-6': 'linear-gradient(135deg, #43a047 0%, #66bb6a 100%)',
    'amber-7': 'linear-gradient(135deg, #ffa000 0%, #ffb74d 100%)',
    'red-7': 'linear-gradient(135deg, #d32f2f 0%, #ef5350 100%)',
  };
  return gradients[color] || gradients['grey-6'];
};

const avatarUrl = computed(() => {
  const avatar = PlayerProfile.state.avatar;
  if (!avatar) return '';
  if (avatar.startsWith('http://') || avatar.startsWith('https://')) {
    return avatar;
  }
  return `https://api.dinkmatch.club/assets/${avatar}`;
});

const LEADERBOARD_CACHE_KEY = 'leaderboard_cache';

const loadLeaderboardCache = () => {
  const cached = LocalStorage.getItem(LEADERBOARD_CACHE_KEY) as
    | {
        playerId?: string;
        global?: LeaderboardEntry[];
        matches?: LeaderboardEntry[];
        duos?: DuoLeaderboardEntry[];
      }
    | string
    | null;
  if (!cached) return false;
  try {
    const data = typeof cached === 'string' ? JSON.parse(cached) : cached;
    if (data?.playerId !== PlayerProfile.state.id) {
      matchesLeaderboardCache.value = [];
      return false;
    }
    if (data?.global) globalLeaderboard.value = data.global;
    if (data?.matches) matchesLeaderboardCache.value = data.matches;
    if (data?.duos) globalDuoLeaderboard.value = data.duos;
    return true;
  } catch {
    return false;
  }
};

const saveLeaderboardCache = () => {
  LocalStorage.set(LEADERBOARD_CACHE_KEY, {
    playerId: PlayerProfile.state.id,
    global: globalLeaderboard.value,
    matches: matchesLeaderboard.value,
    duos: globalDuoLeaderboard.value,
  });
};
const dataFetchBar = ref<{ start: () => void; stop: () => void } | null>(null);
const avatarInput = ref<HTMLInputElement | null>(null);

const showEditProfileDialog = ref(false);
const editFirstName = ref(firstName.value);
const editPhone = ref('');
const currentPassword = ref('');
const newPassword = ref('');
const confirmNewPassword = ref('');
const editProfileLoading = ref(false);

watch(firstName, (newVal) => {
  editFirstName.value = newVal;
});

watch(showEditProfileDialog, async (open) => {
  if (!open) return;
  try {
    const me = (await likhaClient.request(readMe({ fields: ['phone'] }))) as { phone?: string | null };
    editPhone.value = me?.phone || '';
  } catch {
    editPhone.value = '';
  }
});

const isEditProfileDisabled = computed(() => {
  const hasNoFirstName = !editFirstName.value?.trim();
  const passwordTooShort = !!newPassword.value && newPassword.value.length < 8;
  const passwordMismatch =
    !!newPassword.value && newPassword.value !== confirmNewPassword.value;
  return hasNoFirstName || passwordTooShort || passwordMismatch;
});

const showHistoryDialog = ref(false);
// Default to 'matches' (not 'history') when the flag is already on at mount —
// the history tab is hidden under hide_internal_rating, so a cached-true flag
// would otherwise leave the panel blank until another tab is tapped.
const activeTab = ref<'history' | 'matches' | 'partners' | 'rivals' | 'clutch'>(
  'history',
);

const showLeaderboardDialog = ref(false);
const showQrDialog = ref(false);
const qrCodeDataUrl = ref('');

const { recentClubs, loadRecentClubs, loadCachedClubs } = useRecentClubs(
  currentUserId,
);

// Paint cached clubs the moment currentUserId becomes available — same
// trigger the old dedicated fetch used, minus the network call.
watch(
  currentUserId,
  (id) => {
    if (id) loadCachedClubs();
  },
  { immediate: true },
);

// Recent clubs are derived from the profile's completed_matches payload:
// PlayerProfile.fetchProfile already queries this user's matches (same
// players.directus_users_id filter, limit 500 vs the old dedicated
// limit-250 read), so watching the stored matches avoids a second
// completed_match request on mount. Any reassignment — including an empty
// array after a failed/empty fetch — refreshes the list.
watch(
  () => PlayerProfile.state.completedMatches,
  (matches) => {
    if (matches && currentUserId.value) void loadRecentClubs(matches);
  },
);

const displayClubs = computed(() => [...recentClubs.value].reverse());

const openQrDialog = async () => {
  if (!username.value) return;
  try {
    qrCodeDataUrl.value = await QRCode.toDataURL(username.value, {
      width: 280,
      margin: 2,
    });
    showQrDialog.value = true;
  } catch {
    notify({ type: 'negative', message: 'Failed to generate QR code' });
  }
};
type LeaderboardEntry = {
  firstName: string;
  lastName: string;
  username: string;
  rating: number;
  avatar?: string;
  duprId?: string;
  score?: number;
  wins?: number;
  losses?: number;
  games?: number;
  winRate?: number;
  lastClub?: string;
  lastClubId?: string;
};

const leaderboardTab = ref<'global' | 'matches' | 'duo'>('global');
const leaderboardLoading = ref(false);
const globalLeaderboard = ref<LeaderboardEntry[]>([]);
const globalDuoLeaderboard = ref<DuoLeaderboardEntry[]>([]);
const matchesLeaderboardCache = ref<LeaderboardEntry[]>([]);
// "My Matches" replay runs off the main thread in the leaderboard worker
// (runMatchesReplay → computeMatchesReplay: legacy username keyspace, flat
// 1450 seed, fixed-duo skips, competitive modes only, newest-first input
// reversed internally — identical to the old [...matches].reverse() call).
// This used to be a computed that replayed synchronously on every profile
// load; the ref holds the last computed board so an in-flight refresh
// doesn't blank the tab (leaderboardData falls back to the persisted cache
// only while this is empty, same as before).
const matchesLeaderboard = ref<LeaderboardEntry[]>([]);
// True while the worker replay is in flight — lets the computed-rating chip
// and stats card skeleton instead of flashing 'NR' before matches load.
const matchesReplayPending = ref(false);
let matchesReplaySeq = 0;

const refreshMatchesLeaderboard = async () => {
  const seq = ++matchesReplaySeq;
  matchesReplayPending.value = true;
  const allMatches = PlayerProfile.state.completedMatches || [];
  if (allMatches.length === 0) {
    matchesLeaderboard.value = [];
    matchesReplayPending.value = false;
    return;
  }

  // Filter to last 30 days for My Matches tab
  const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
  const matches = allMatches.filter(
    (m) => new Date(m.completed_at).getTime() >= thirtyDaysAgo,
  );
  if (matches.length === 0) {
    matchesLeaderboard.value = [];
    matchesReplayPending.value = false;
    return;
  }

  // Replay matches chronologically using the same algorithm as the rating
  // script — in the worker when available, inline fallback otherwise.
  const replayed = await runMatchesReplay(matches).catch((err) => {
    console.warn('[matchesLeaderboard] replay failed:', err);
    return null;
  });
  // A newer refresh started while the worker ran — its result wins.
  if (seq !== matchesReplaySeq) return;
  matchesReplayPending.value = false;
  if (!replayed) return;

  // Build registered-user info map from the players junction.
  const userMap = new Map<
    string,
    {
      firstName: string;
      lastName: string;
      rating: number;
      avatar?: string;
    }
  >();
  for (const m of matches) {
    for (const jp of m.players || []) {
      const user = jp.directus_users_id;
      if (!user?.username) continue;
      userMap.set(user.username, {
        firstName: user.first_name || user.username,
        lastName: user.last_name || '',
        rating: user.rating ?? 1450,
        avatar: resolveAvatarUrl(user.avatar),
      });
    }
  }

  const list = Object.values(replayed)
    .filter((p) => userMap.has(p.username))
    .map((p) => {
      const user = userMap.get(p.username);
      return {
        firstName: user?.firstName || p.firstName,
        lastName: user?.lastName || p.lastName,
        username: p.username,
        rating: p.rating,
        score: Math.round(p.rating),
        avatar: user?.avatar || p.avatar,
        wins: p.wins,
        losses: p.losses,
        games: p.matchesPlayed,
        winRate: p.matchesPlayed > 0 ? (p.wins / p.matchesPlayed) * 100 : 0,
      };
    });

  const sorted = list.sort(
    (a, b) => b.score - a.score || (b.rating || 1450) - (a.rating || 1450),
  );

  const top30 = sorted.slice(0, 30);
  const currentUsername = PlayerProfile.state.username;
  console.log(
    '[matchesLeaderboard] matches:',
    matches.length,
    'players:',
    sorted.length,
    'top30:',
    top30,
  );
  if (!currentUsername || top30.some((p) => p.username === currentUsername)) {
    matchesLeaderboard.value = top30;
    return;
  }
  const currentEntry = sorted.find((p) => p.username === currentUsername);
  matchesLeaderboard.value = currentEntry ? [...top30, currentEntry] : top30;
};

// Same reactive inputs the old computed tracked: the match list (reassigned
// by fetchProfile/cache restore) and the username used for the
// append-current-player step. immediate covers the cached-matches case —
// the worker job starts during setup instead of freezing first render.
watch(
  [
    () => PlayerProfile.state.completedMatches,
    () => PlayerProfile.state.username,
  ],
  () => void refreshMatchesLeaderboard(),
  { immediate: true },
);

const leaderboardData = computed(() => {
  if (leaderboardTab.value === 'global') return globalLeaderboard.value;
  return matchesLeaderboard.value.length > 0
    ? matchesLeaderboard.value
    : matchesLeaderboardCache.value;
});

// Replay rating from the user's last 30 days of matches (500-match fetch
// cap, same pool as the "My Matches" leaderboard tab). Single-pass flat-1450
// replay — may differ from the saved DB rating because of the window.
const replayRating = computed(() => {
  const currentUsername = PlayerProfile.state.username;
  if (!currentUsername) return null;
  const entry = matchesLeaderboard.value.find(
    (p) => p.username === currentUsername,
  );
  return entry?.score ?? null;
});
const replayRatingColor = computed(() =>
  replayRating.value !== null ? getRatingColor(replayRating.value) : '',
);
// Provisional rule mirrors the leaderboard: <12 matches in the window = NR.
// With a real DUPR rating the chip is hidden below threshold (DUPR is the
// identity); past the threshold the computed chip shows regardless of DUPR.
const replayGames = computed(() => {
  const u = PlayerProfile.state.username;
  if (!u) return 0;
  return (
    matchesLeaderboard.value.find((p) => p.username === u)?.games ?? 0
  );
});

const replayReliable = computed(
  () => replayGames.value >= CLUB_RANKING_CONFIG.provisionalThreshold,
);
const showReplayChip = computed(() =>
  replayReliable.value
    ? replayRating.value !== null
    : duprDoublesRating.value === null,
);
const replayRatingCategory = computed(() =>
  replayRating.value !== null ? ratingChipCategory(replayRating.value) : '',
);

const playerEvents = computed(() => PlayerProfile.state.events || []);

const sortedEvents = computed<RatingEvent[]>(() => {
  return [...playerEvents.value].sort((a, b) => {
    const dateA = new Date(a.day).getTime();
    const dateB = new Date(b.day).getTime();
    return dateB - dateA;
  });
});

const SEED_RATING = 1450;
const RATING_K = 20; // approx. rating change per game

/**
 * Detect seasonal reset between two consecutive daily events.
 * Events are sorted newest-first, so idx-1 is the NEWER (post-reset) event.
 *
 * Primary: server-side reset_at timestamp from the rating_reset singleton.
 *   Shows divider when older.day < reset_at <= newer.day.
 *   This catches ALL players (including those near 1450).
 *
 * Fallback (R11 heuristic): if no server reset date is available,
 *   toward = |older - 1450| - |newer - 1450|  (movement toward seed)
 *   resid  = (newer.rating - older.rating) - (newer.wins - newer.losses) * K
 *   reset  ⇔  toward >= 50  &&  |resid| >= 60
 *   Measured: 16/30 resets caught, 3 false positives in 1,348 normal pairs.
 */
const isSeasonReset = (idx: number): boolean => {
  if (idx <= 0 || idx >= sortedEvents.value.length) return false;
  const newer = sortedEvents.value[idx - 1];
  const older = sortedEvents.value[idx];

  // Primary: server-side reset date
  const resetAt = PlayerProfile.state.ratingResetAt;
  if (resetAt) {
    const resetDate = new Date(resetAt).getTime();
    const olderDay = new Date(older.day).getTime();
    const newerDay = new Date(newer.day).getTime();
    if (olderDay < resetDate && resetDate <= newerDay) return true;
  }

  // Fallback: R11 heuristic
  const delta = newer.rating - older.rating;
  const toward =
    Math.abs(older.rating - SEED_RATING) - Math.abs(newer.rating - SEED_RATING);
  const resid = delta - (newer.wins - newer.losses) * RATING_K;
  return toward >= 50 && Math.abs(resid) >= 60;
};

/**
 * Detect seasonal reset boundary in the matches list.
 * Matches are sorted newest-first by completed_at.
 * Shows the divider before the first PRE-reset match — i.e. between
 * the last post-reset match (above) and the first pre-reset match (below).
 */
const isMatchAtSeasonReset = (idx: number): boolean => {
  const resetAt = PlayerProfile.state.ratingResetAt;
  if (!resetAt) return false;
  const resetDate = new Date(resetAt).getTime();
  const match = sortedMatches.value[idx];
  const matchTime = new Date(match.completed_at).getTime();
  // This match must be BEFORE the reset
  if (matchTime >= resetDate) return false;
  // The next newer match (idx-1) must be AT or AFTER the reset
  if (idx === 0) return false;
  const newerMatch = sortedMatches.value[idx - 1];
  return new Date(newerMatch.completed_at).getTime() >= resetDate;
};

const sortedMatches = computed(() => {
  const matches = PlayerProfile.state.completedMatches || [];
  console.log('[PlayerPage] raw completedMatches from state:', matches);
  const sorted = [...matches].sort((a, b) => {
    const dateA = new Date(a.completed_at).getTime();
    const dateB = new Date(b.completed_at).getTime();
    return dateB - dateA;
  });
  console.log('[PlayerPage] sortedMatches count:', sorted.length);
  return sorted;
});

// All matches from the last 30 days (all modes — Casual, Social, Standard,
// Competitive, Pro Pick). Used by partner and rival stats so you see everyone
// you've played with regardless of mode.
const recentMatches = computed(() => {
  const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
  return sortedMatches.value.filter(
    (m) => new Date(m.completed_at).getTime() >= thirtyDaysAgo,
  );
});

// Competitive modes only (Standard, Competitive, Pro Pick) — excludes Casual
// and Social, matching the leaderboard filter. Also limited to the last 30
// days. Used by clutch stats.
const competitiveMatches = computed(() => {
  const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
  return sortedMatches.value.filter((m) => {
    const mode = m.meta?.matchmakingMode;
    if (mode === 'fair_balance' || mode === 'variety_first') return false;
    return new Date(m.completed_at).getTime() >= thirtyDaysAgo;
  });
});

const getMatchRowClass = (match: DirectusCompletedMatch): string => {
  const username = PlayerProfile.state.username;
  const inTeamA = match.team_a?.some(
    (p: { username?: string }) => p.username === username,
  );
  const inTeamB = match.team_b?.some(
    (p: { username?: string }) => p.username === username,
  );
  if (inTeamA) {
    return match.team_a_score >= match.team_b_score ? 'bg-green-1' : 'bg-red-1';
  }
  if (inTeamB) {
    return match.team_b_score >= match.team_a_score ? 'bg-green-1' : 'bg-red-1';
  }
  return '';
};

const getMatchWinProbability = (
  match: DirectusCompletedMatch,
): number | undefined => {
  if (!match.team_a?.length || !match.team_b?.length) return undefined;
  const stats = computeWinProbability(
    match.team_a as unknown as Player[],
    match.team_b as unknown as Player[],
  );
  return stats.teamA;
};

const matchChartData = computed(() => {
  const username = PlayerProfile.state.username;
  return sortedMatches.value.map((match) => {
    const inTeamA = match.team_a?.some(
      (p: { username?: string }) => p.username === username,
    );
    const inTeamB = match.team_b?.some(
      (p: { username?: string }) => p.username === username,
    );
    let diff = 0;
    let opponents: { firstName?: string; username?: string }[] = [];
    if (inTeamA) {
      diff = match.team_a_score - match.team_b_score;
      opponents = match.team_b || [];
    } else if (inTeamB) {
      diff = match.team_b_score - match.team_a_score;
      opponents = match.team_a || [];
    }
    const teamALabel = (match.team_a || [])
      .map(
        (p: { firstName?: string; username?: string }) =>
          p.firstName || p.username || '?',
      )
      .join(' & ');
    const teamBLabel = (match.team_b || [])
      .map(
        (p: { firstName?: string; username?: string }) =>
          p.firstName || p.username || '?',
      )
      .join(' & ');
    return { diff, opponents, match, teamALabel, teamBLabel };
  });
});

interface SynergyStat {
  username: string;
  name: string;
  games: number;
  wins: number;
  losses: number;
  winRate: number;
  avgDiff: number;
  avatar?: string;
  rating?: number;
  duprId?: string;
}

const partnerStats = computed<SynergyStat[]>(() => {
  const username = PlayerProfile.state.username;
  const map = new Map<
    string,
    {
      name: string;
      games: number;
      wins: number;
      losses: number;
      diffSum: number;
      avatar?: string;
      rating?: number;
      duprId?: string;
    }
  >();

  for (const match of recentMatches.value) {
    const inTeamA = match.team_a?.some((p) => p.username === username);
    const inTeamB = match.team_b?.some((p) => p.username === username);

    let myTeam: typeof match.team_a = [];
    let myScore = 0;
    let oppScore = 0;

    if (inTeamA) {
      myTeam = match.team_a || [];
      myScore = match.team_a_score;
      oppScore = match.team_b_score;
    } else if (inTeamB) {
      myTeam = match.team_b || [];
      myScore = match.team_b_score;
      oppScore = match.team_a_score;
    } else {
      continue;
    }

    const won = myScore > oppScore;
    const diff = myScore - oppScore;

    for (const p of myTeam) {
      if (p.username === username) continue;
      const existing = map.get(p.username) || {
        name: p.firstName || p.name || p.username || '?',
        games: 0,
        wins: 0,
        losses: 0,
        diffSum: 0,
        avatar: p.avatar,
        rating: p.rating,
        duprId: p.duprId,
      };
      existing.games++;
      if (won) existing.wins++;
      else existing.losses++;
      existing.diffSum += diff;
      map.set(p.username, existing);
    }
  }

  return Array.from(map.entries())
    .map(([uname, data]) => ({
      username: uname,
      name: data.name,
      games: data.games,
      wins: data.wins,
      losses: data.losses,
      winRate: data.games > 0 ? (data.wins / data.games) * 100 : 0,
      avgDiff: data.games > 0 ? data.diffSum / data.games : 0,
      avatar: data.avatar
        ? data.avatar.startsWith('http://') ||
          data.avatar.startsWith('https://')
          ? data.avatar
          : `https://api.dinkmatch.club/assets/${data.avatar}`
        : undefined,
      rating: data.rating,
      duprId: data.duprId,
    }))
    .sort(
      (a, b) =>
        wilsonLowerBound(b.wins, b.games) - wilsonLowerBound(a.wins, a.games) ||
        b.games - a.games,
    );
});

const nemesisStats = computed<SynergyStat[]>(() => {
  const username = PlayerProfile.state.username;
  const map = new Map<
    string,
    {
      name: string;
      games: number;
      wins: number;
      losses: number;
      diffSum: number;
      avatar?: string;
      rating?: number;
      duprId?: string;
    }
  >();

  for (const match of recentMatches.value) {
    const inTeamA = match.team_a?.some((p) => p.username === username);
    const inTeamB = match.team_b?.some((p) => p.username === username);

    let opps: typeof match.team_a = [];
    let myScore = 0;
    let oppScore = 0;

    if (inTeamA) {
      opps = match.team_b || [];
      myScore = match.team_a_score;
      oppScore = match.team_b_score;
    } else if (inTeamB) {
      opps = match.team_a || [];
      myScore = match.team_b_score;
      oppScore = match.team_a_score;
    } else {
      continue;
    }

    const won = myScore > oppScore;
    const diff = myScore - oppScore;

    for (const p of opps) {
      const existing = map.get(p.username) || {
        name: p.firstName || p.name || p.username || '?',
        games: 0,
        wins: 0,
        losses: 0,
        diffSum: 0,
        avatar: p.avatar,
        rating: p.rating,
        duprId: p.duprId,
      };
      existing.games++;
      if (won) existing.wins++;
      else existing.losses++;
      existing.diffSum += diff;
      map.set(p.username, existing);
    }
  }

  return Array.from(map.entries())
    .map(([uname, data]) => ({
      username: uname,
      name: data.name,
      games: data.games,
      wins: data.wins,
      losses: data.losses,
      winRate: data.games > 0 ? (data.wins / data.games) * 100 : 0,
      avgDiff: data.games > 0 ? data.diffSum / data.games : 0,
      avatar: data.avatar
        ? data.avatar.startsWith('http://') ||
          data.avatar.startsWith('https://')
          ? data.avatar
          : `https://api.dinkmatch.club/assets/${data.avatar}`
        : undefined,
      rating: data.rating,
      duprId: data.duprId,
    }))
    .sort(
      (a, b) =>
        wilsonLowerBound(b.losses, b.games) -
          wilsonLowerBound(a.losses, a.games) || b.games - a.games,
    );
});

interface ClutchMatch {
  match: DirectusCompletedMatch;
  myScore: number;
  oppScore: number;
  diff: number;
  won: boolean;
  opponents: string;
}

const clutchStats = computed(() => {
  const username = PlayerProfile.state.username;
  const clutchGames: ClutchMatch[] = [];
  let clutchWins = 0;
  let clutchLosses = 0;

  for (const match of competitiveMatches.value) {
    const inTeamA = match.team_a?.some(
      (p: { username?: string }) => p.username === username,
    );
    const inTeamB = match.team_b?.some(
      (p: { username?: string }) => p.username === username,
    );

    let myScore = 0;
    let oppScore = 0;
    let opps: typeof match.team_a = [];

    if (inTeamA) {
      myScore = match.team_a_score;
      oppScore = match.team_b_score;
      opps = match.team_b || [];
    } else if (inTeamB) {
      myScore = match.team_b_score;
      oppScore = match.team_a_score;
      opps = match.team_a || [];
    } else {
      continue;
    }

    const diff = Math.abs(myScore - oppScore);
    if (diff <= 2) {
      const won = myScore > oppScore;
      if (won) clutchWins++;
      else clutchLosses++;

      const opponentNames = opps
        .map(
          (p: { firstName?: string; username?: string }) =>
            p.firstName || p.username || '?',
        )
        .join(' & ');

      clutchGames.push({
        match,
        myScore,
        oppScore,
        diff,
        won,
        opponents: opponentNames,
      });
    }
  }

  const total = clutchWins + clutchLosses;
  return {
    total,
    wins: clutchWins,
    losses: clutchLosses,
    winRate: total > 0 ? (clutchWins / total) * 100 : 0,
    games: clutchGames,
  };
});

const ratingVelocity = computed(() => {
  const events = sortedEvents.value;
  if (events.length < 2) return null;
  const current = events[0]?.rating ?? playerRating.value;
  const oldest = events[events.length - 1]?.rating ?? current;
  const change = current - oldest;
  return { current, oldest, change };
});

const chartRef = ref<HTMLDivElement | null>(null);
let chartInstance: echarts.ECharts | null = null;

const matchesChartRef = ref<HTMLDivElement | null>(null);
let matchesChartInstance: echarts.ECharts | null = null;

const initChart = () => {
  if (!chartRef.value || sortedEvents.value.length === 0) return;

  if (chartInstance) {
    chartInstance.dispose();
    chartInstance = null;
  }

  const fmtDate = (iso: string): string => {
    const d = new Date(iso);
    const months = [
      'Jan',
      'Feb',
      'Mar',
      'Apr',
      'May',
      'Jun',
      'Jul',
      'Aug',
      'Sep',
      'Oct',
      'Nov',
      'Dec',
    ];
    return `${months[d.getMonth()]} ${d.getDate()}`;
  };
  const chronological = [...sortedEvents.value].reverse();
  const days = chronological.map((e) => fmtDate(e.day));
  const wins = chronological.map((e) => e.wins);
  const losses = chronological.map((e) => e.losses);
  const ratings = chronological.map((e) => e.rating);

  // The rating line stays in the chart even when hideInternalRating hides
  // the chip — the tab is still labeled "Results" for DUPR compliance.
  // When hidden, display the internal rating on a DUPR-like scale aligned
  // to the skill tiers: beginner seed 1400 -> 3.0, ~220 Dink Points per
  // rating point, clamped to 2.0-8.0.
  const hidden = hideInternalRating.value;
  const chartRatings = hidden
    ? ratings.map((r) => (r == null ? r : +toDuprScale(r).toFixed(2)))
    : ratings;
  const seedLine = hidden ? toDuprScale(1450) : 1450;
  // When the player has a real DUPR rating, the line is our engine's estimate,
  // not their rating — label it "Computed" to match the stat cards.
  const ratingName =
    duprDoublesRating.value !== null ? 'Computed' : 'Rating';

  chartInstance = echarts.init(chartRef.value);
  chartInstance.setOption({
    tooltip: { trigger: 'axis' },
    legend: {
      data: ['Wins', 'Losses', ratingName],
      bottom: 0,
      itemWidth: 12,
      itemHeight: 8,
      textStyle: { fontSize: 11 },
    },
    grid: {
      left: '3%',
      right: '4%',
      bottom: '15%',
      top: '10%',
      containLabel: true,
    },
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: days,
      axisLabel: { fontSize: 10 },
    },
    yAxis: [
      {
        type: 'value',
        name: 'W/L',
        position: 'left',
        nameTextStyle: { fontSize: 10 },
      },
      {
        type: 'value',
        name: ratingName,
        position: 'right',
        nameTextStyle: { fontSize: 10 },
        splitLine: { show: false },
      },
    ],
    series: [
      {
        name: 'Wins',
        type: 'line',
        smooth: true,
        itemStyle: { color: '#21ba45' },
        emphasis: { focus: 'series' },
        data: wins,
      },
      {
        name: 'Losses',
        type: 'line',
        smooth: true,
        itemStyle: { color: '#c10015' },
        emphasis: { focus: 'series' },
        data: losses,
      },
      {
        name: ratingName,
        type: 'line' as const,
        smooth: true,
        yAxisIndex: 1,
        itemStyle: { color: '#9f7aea' },
        lineStyle: { width: 3 },
        emphasis: { focus: 'series' as const },
        data: chartRatings,
        markLine: {
          silent: true,
          symbol: 'none',
          label: {
            formatter: hidden ? 'Seed (3.23)' : 'Seed (1450)',
            position: 'insideStartTop' as const,
            fontSize: 10,
            color: '#aaa',
          },
          lineStyle: {
            type: 'dashed' as const,
            color: '#ccc',
            width: 1,
          },
          data: [{ yAxis: seedLine }],
        },
      },
    ],
  });
};

const initMatchesChart = () => {
  if (!matchesChartRef.value || matchChartData.value.length === 0) return;

  if (matchesChartInstance) {
    matchesChartInstance.dispose();
    matchesChartInstance = null;
  }

  const data = [...matchChartData.value].reverse();
  const labels = data.map((d) => {
    const date = new Date(d.match.completed_at);
    return `${date.getMonth() + 1}/${date.getDate()}`;
  });

  matchesChartInstance = echarts.init(matchesChartRef.value);
  matchesChartInstance.setOption({
    tooltip: {
      trigger: 'axis',
      formatter: (params: unknown) => {
        const p = (params as Array<{ dataIndex: number; value: number }>)[0];
        const idx = p.dataIndex;
        const d = data[idx];
        const dateStr = formatDate(d.match.completed_at);
        return `${dateStr}<br/>${d.match.team_a_score} - ${d.teamALabel}<br/>${d.match.team_b_score} - ${d.teamBLabel}`;
      },
    },
    xAxis: {
      type: 'category',
      data: labels,
      axisLabel: { show: false },
    },
    yAxis: {
      type: 'value',
      name: 'Pt Diff',
      nameTextStyle: { fontSize: 10 },
    },
    legend: {
      data: ['Win', 'Loss'],
      bottom: 0,
      itemWidth: 12,
      itemHeight: 8,
      textStyle: { fontSize: 11 },
    },
    series: [
      {
        name: 'Win',
        type: 'bar',
        data: data.map((d) => (d.diff >= 0 ? d.diff : null)),
        itemStyle: { color: '#21ba45' },
        barWidth: '60%',
      },
      {
        name: 'Loss',
        type: 'bar',
        data: data.map((d) => (d.diff < 0 ? d.diff : null)),
        itemStyle: { color: '#c10015' },
        barWidth: '60%',
      },
    ],
    grid: {
      left: '3%',
      right: '4%',
      bottom: '15%',
      top: '10%',
      containLabel: true,
    },
  });
};

// Defer chart init until the browser is idle so tab-switch paint isn't
// blocked by synchronous echarts.init + setOption on mobile CPUs.
const whenIdle = (fn: () => void) => {
  const w = window as Window & {
    requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number;
  };
  // Call with window as receiver — a detached reference can throw
  // "Illegal invocation" in strict browsers.
  if (typeof w.requestIdleCallback === 'function')
    w.requestIdleCallback(fn, { timeout: 500 });
  else setTimeout(fn, 0);
};

watch(
  [showHistoryDialog, activeTab, hideInternalRating],
  ([dialogOpen, tab]) => {
  console.log(
    '[PlayerPage] Dialog:',
    dialogOpen,
    '| Tab:',
    tab,
    '| completedMatches count:',
    PlayerProfile.state.completedMatches?.length ?? 0,
  );
  if (dialogOpen) {
    void fetchPaymentSettings();
  }
  if (dialogOpen && tab === 'history') {
    nextTick(() => whenIdle(initChart));
  } else if (dialogOpen && tab === 'matches') {
    nextTick(() => whenIdle(initMatchesChart));
  } else {
    if (chartInstance) {
      chartInstance.dispose();
      chartInstance = null;
    }
    if (matchesChartInstance) {
      matchesChartInstance.dispose();
      matchesChartInstance = null;
    }
  }
});

const triggerAvatarUpload = () => {
  avatarInput.value?.click();
};

const onAvatarSelected = async (event: Event) => {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file || !currentUserId.value) return;

  try {
    const formData = new FormData();
    formData.append('file', file);
    const uploadResult = await likhaClient.request(uploadFiles(formData));
    const uploaded = Array.isArray(uploadResult)
      ? uploadResult[0]
      : uploadResult;
    const avatarId = uploaded?.id;

    if (avatarId) {
      await likhaClient.request(
        updateUser(currentUserId.value, { avatar: avatarId }),
      );
      PlayerProfile.state.avatar = avatarId;
      PlayerProfile.saveState();
      notify({ color: 'positive', message: 'Avatar updated!' });
    }
  } catch (err) {
    console.error('Avatar upload failed:', err);
    notify({ color: 'negative', message: 'Failed to upload avatar' });
  } finally {
    input.value = '';
  }
};

const handleConnectDupr = async () => {
  // Ensure settings are loaded — retry if needed
  if (!Dupr.state.settings) {
    console.log('[DUPR] Settings not loaded, retrying...');
    await Dupr.fetchSettings();
  }
  if (!Dupr.state.settings) {
    console.warn('[DUPR] Settings still not loaded');
    notify({ color: 'negative', message: 'DUPR settings not loaded' });
    return;
  }
  console.log('[DUPR] Starting SSO iframe flow');
  Dupr.openSsoIframe(
    async (ssoData) => {
      console.log('[DUPR] SSO success, sending to backend:', {
        duprId: ssoData.duprId,
        userId: ssoData.userId,
      });
      // SSO login succeeded — send tokens to backend for verification
      const success = await Dupr.connect(ssoData, currentUserId.value);
      if (success) {
        notify({ color: 'positive', message: 'DUPR account connected!' });
      } else {
        notify({
          color: 'negative',
          message: Dupr.state.error || 'Failed to connect DUPR',
        });
      }
    },
    (err) => {
      console.error('[DUPR] SSO error:', err);
      notify({ color: 'negative', message: err });
    },
  );
};

const openDuprApp = () => {
  window.open(Dupr.duprAppUrl, '_blank', 'noopener,noreferrer');
};

const handleDisconnectDupr = async () => {
  $q.dialog({
    title: 'Disconnect DUPR',
    message: 'Are you sure you want to disconnect your DUPR account?',
    cancel: true,
    persistent: true,
  }).onOk(async () => {
    const success = await Dupr.disconnectViaFlow();
    if (success) {
      notify({ color: 'positive', message: 'DUPR account disconnected' });
    } else {
      notify({ color: 'negative', message: 'Failed to disconnect' });
    }
  });
};

const editProfile = async () => {
  if (!currentUserId.value || !editFirstName.value.trim()) return;
  editProfileLoading.value = true;
  try {
    // 1. If email/password user provided current password, verify it
    if (!isSsoUser.value && currentPassword.value && newPassword.value) {
      await likhaClient.login({
        email: PlayerProfile.state.email,
        password: currentPassword.value,
      });
    }

    // 2. Update first name + phone (DUPR connection handled separately)
    await likhaClient.request(
      updateUser(currentUserId.value, {
        first_name: editFirstName.value.trim(),
        phone: editPhone.value.trim() || null,
      } as Record<string, unknown>),
    );
    PlayerProfile.state.firstName = editFirstName.value.trim();
    PlayerProfile.saveState();

    // 3. Update password if provided
    if (newPassword.value) {
      await likhaClient.request(updateMe({ password: newPassword.value }));
    }

    notify({ color: 'positive', message: 'Profile updated successfully!' });
    showEditProfileDialog.value = false;
    editFirstName.value = '';
    currentPassword.value = '';
    newPassword.value = '';
    confirmNewPassword.value = '';
  } catch (err) {
    const error = err as { errors?: { message?: string }[] };
    const msg = error?.errors?.[0]?.message?.toLowerCase() || '';
    if (
      msg.includes('credentials') ||
      msg.includes('password') ||
      msg.includes('invalid')
    ) {
      notify({
        color: 'negative',
        message: 'Current password is incorrect',
      });
    } else {
      notify({ color: 'negative', message: 'Failed to update profile' });
    }
    console.error('Profile update failed:', err);
  } finally {
    editProfileLoading.value = false;
  }
};

onMounted(async () => {
  // If we have cached profile, show it immediately and fetch in background
  const hasCache = PlayerProfile.hasCachedProfile();
  if (!hasCache) {
    PlayerProfile.loading.value = true;
  } else {
    dataFetchBar.value?.start();
  }

  // Invalidate own rating up-front — on SPA revisits ratingsMap still holds
  // the previous pull, and without this the hero flashes that stale value
  // while connection/settings fetches resolve. Re-invalidated below in case
  // the connection row resolves a different dupr_id.
  if (duprId.value) Dupr.invalidateRating(duprId.value);

  void hasVenueStaffAccess().then((hasAccess) => {
    venueStaffAccess.value = hasAccess;
  });

  // Attempt server fetch; silently falls back to cache when offline.
  // A 401 (invalid/expired session) is re-thrown here and triggers logout.
  let fetched = false;
  try {
    fetched = await PlayerProfile.fetchProfile();
  } catch (err) {
    if (await handleAuthError(err, router)) return;
    console.warn('Profile fetch failed:', err);
  } finally {
    if (hasCache) dataFetchBar.value?.stop();
  }

  if (!fetched && !PlayerProfile.hasCachedProfile()) {
    notify({
      color: 'negative',
      message: 'No cached profile available',
    });
  } else if (!fetched && PlayerProfile.error.value) {
    notify({
      color: 'warning',
      message: PlayerProfile.error.value,
    });
  }

  // Fetch DUPR settings and connection status
  await Dupr.fetchSettings();
  await Dupr.fetchConnection();
  // Backfill own DUPR rating into the display map — invalidate first so a
  // value fetched before DUPR's latest rating update can't go stale
  // for the whole session (ratingsMap is in-memory, fetch-once)
  if (duprId.value) {
    Dupr.invalidateRating(duprId.value);
    void Dupr.ensureRatings([duprId.value]);
  }
});

const fetchLeaderboard = async () => {
  if (leaderboardLoading.value) return;

  // 1. Load from cache instantly for offline / fast startup
  const hasCache = loadLeaderboardCache();
  if (!hasCache) {
    leaderboardLoading.value = true;
  }

  try {
    // Fetch completed matches from the last 30 days (global leaderboard)
    // and replay them through the same rating engine as the club leaderboard.
    const matches = await fetchLeaderboardMatches();

    // Filter to competitive modes only (exclude Casual and Social)
    const competitiveMatches = matches.filter((m) => {
      const mode = m.meta?.matchmakingMode;
      if (mode === 'fair_balance' || mode === 'variety_first') return false;
      // Global board replays only fully-registered matches — the same set
      // the backend officially rates (mixed/guest matches never write
      // directus_users ratings, so they must not move replayed ones).
      return [...(m.team_a || []), ...(m.team_b || [])].every(
        (p) => !!p.userId,
      );
    });

    // Global Best Duos — worker-side replay + duo aggregation alongside
    // the main replay. Includes all pairs (declared, detected, guests):
    // the tab is informational, not a rating board.
    const duoPromise = runDuoRanking(matches, false).catch(() => []);

    // Heavy replay runs off the main thread (Web Worker with inline
    // fallback in runLeaderboard.ts). The 'club' job is the same ranking
    // pipeline the club tab uses — the algorithm is club-agnostic, only
    // the match set and post-filters differ. toRankedInputs inside the
    // worker is a superset of the old inline mapping (adds `name`, which
    // the userId identity key never reads — every match here is already
    // all-registered), and non-competitive modes are already excluded
    // above, so the includeNonCompetitive flag cannot change the result
    // either way. This page has no non-competitive toggle, so false
    // matches the old replayMatchesForRanking default argument.
    const replayed = await runClubRanking(competitiveMatches, false);

    const ranked = rankClubPlayers(replayed);

    // Registered accounts only — guests never appear in the players
    // junction (it links directus_users), so this is the authoritative set.
    const registeredUsernames = new Set<string>();
    for (const m of matches) {
      for (const jp of m.players || []) {
        const u = jp.directus_users_id;
        if (u?.username) registeredUsernames.add(u.username);
      }
    }

    const resolveAvatar = (avatar: unknown): string => {
      const a = (avatar as string) || '';
      if (!a) return '';
      if (a.startsWith('http://') || a.startsWith('https://')) return a;
      return `https://api.dinkmatch.club/assets/${a}`;
    };

    // Last club each player competed at — matches are sorted newest-first,
    // so the first club seen per username is their most recent one.
    const lastClubByUsername = new Map<string, string>();
    for (const m of competitiveMatches) {
      const clubId =
        typeof m.club === 'string' ? m.club : (m.club as { id?: string })?.id;
      if (!clubId) continue;
      for (const p of [...(m.team_a ?? []), ...(m.team_b ?? [])]) {
        if (p.username && !lastClubByUsername.has(p.username)) {
          lastClubByUsername.set(p.username, clubId);
        }
      }
    }

    // Resolve club UUIDs to names; long names collapse to an acronym.
    // If the role can't read other clubs, entries fall back to the raw ID.
    const abbreviateClubName = (name: string) => {
      if (name.length <= 22) return name;
      const acronym = name
        .split(/\s+/)
        .filter((w) => /[A-Za-z0-9]/.test(w[0] ?? ''))
        .map((w) => w[0]!.toUpperCase())
        .join('');
      return acronym.length >= 2 ? acronym : name;
    };
    const clubNames = new Map<string, string>();
    const clubIds = new Map<string, string>();
    try {
      const clubs = (await likhaClient.request(
        readItems('club', {
          filter: { id: { _in: [...new Set(lastClubByUsername.values())] } },
          fields: ['id', 'name', 'clubId'],
          limit: -1,
        }),
      )) as Array<{ id: string; name?: string; clubId?: string }>;
      for (const c of clubs || []) {
        if (c?.id) {
          clubNames.set(c.id, abbreviateClubName(c.name || c.clubId || c.id));
          if (c.clubId) clubIds.set(c.id, c.clubId);
        }
      }
    } catch {
      /* club names not readable for this role — IDs still shown */
    }

    // Hide players with fewer than 12 rated games, take top 30
    globalLeaderboard.value = ranked
      .filter(
        (p) =>
          p.ratedMatchesPlayed >= 12 &&
          !!p.username &&
          registeredUsernames.has(p.username),
      )
      .slice(0, 30)
      .map((p) => {
        const lastClubUuid = p.username
          ? lastClubByUsername.get(p.username)
          : undefined;
        const lastClubId = lastClubUuid
          ? (clubIds.get(lastClubUuid) ?? lastClubUuid)
          : undefined;
        const lastClubName = lastClubUuid
          ? clubNames.get(lastClubUuid)
          : undefined;
        return {
          firstName: p.firstName || '',
          lastName: p.lastName || '',
          username: p.username,
          rating: p.rating,
          avatar: resolveAvatar(p.avatar),
          score: p.rating,
          wins: p.wins,
          losses: p.losses,
          games: p.matchesPlayed,
          winRate: p.matchesPlayed > 0 ? (p.wins / p.matchesPlayed) * 100 : 0,
          lastClubId,
          lastClub: lastClubUuid ? (lastClubName ?? lastClubId) : undefined,
        };
      });

    const duoEntries = await duoPromise;
    globalDuoLeaderboard.value = duoEntries.slice(0, 50).map((e) => ({
      ...e,
      player1: {
        username: e.player1.username || '',
        firstName: e.player1.firstName || e.player1.username || '',
        lastName: e.player1.lastName,
        avatar: resolveAvatar(e.player1.avatar),
        rating: e.player1.rating,
      },
      player2: {
        username: e.player2.username || '',
        firstName: e.player2.firstName || e.player2.username || '',
        lastName: e.player2.lastName,
        avatar: resolveAvatar(e.player2.avatar),
        rating: e.player2.rating,
      },
    }));

    saveLeaderboardCache();
  } catch (err) {
    if (!hasCache) {
      console.error('Failed to fetch leaderboard:', err);
    }
  } finally {
    leaderboardLoading.value = false;
  }
};

watch(showLeaderboardDialog, (open) => {
  if (open) {
    // Load cache instantly for offline / fast display
    loadLeaderboardCache();
    // Always attempt a refresh in background
    fetchLeaderboard();
  }
});

const onLogout = () => {
  $q.dialog({
    title: 'Logout',
    message: 'Are you sure you want to log out?',
    cancel: { label: 'Cancel', flat: true, color: 'primary' },
    ok: { label: 'Logout', unelevated: true, color: 'negative', rounded: true },
    persistent: true,
  }).onOk(async () => {
    await logout(router);
  });
};
</script>

<style scoped>
.lb-tooltip {
  max-width: 340px;
  background: #fff;
  border-radius: 12px;
  border: 1px solid #f0f0f0;
}
.lb-tooltip-title {
  font-size: 13px;
  font-weight: 600;
  color: #333;
}
.lb-tooltip-body {
  font-size: 12px;
  line-height: 1.6;
  color: #666;
}
.lb-section {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.lb-row {
  display: flex;
  align-items: baseline;
  gap: 8px;
}
.lb-label {
  font-weight: 600;
  color: #333;
  white-space: nowrap;
  flex-shrink: 0;
}
.lb-desc {
  color: #777;
}
.lb-line {
  margin: 8px 0 0 0;
}
.lb-order {
  color: #aaa;
  font-size: 11px;
  letter-spacing: 0.3px;
  margin-top: 10px;
}
.lb-divider {
  height: 1px;
  background: #f0f0f0;
  margin: 12px 0;
}
.lb-legend {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.player-page {
  background: linear-gradient(135deg, #f5f7fa 0%, #c3cfe2 100%);
  min-height: 100dvh;
}

/* Allow q-item-section to shrink below intrinsic content width
   (prevents horizontal scrollbar in match results list) */
.q-item__section {
  min-width: 0;
}
.brand-title {
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  background-clip: text;
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
}
.player-card {
  width: 100%;
  max-width: 450px;
  min-height: 80vh;
  border-radius: 16px;
  background-color: rgba(255, 255, 255, 0.95);
  backdrop-filter: blur(10px);
  border: 1px solid rgba(255, 255, 255, 0.5);
  box-shadow:
    0 10px 25px -5px rgba(0, 0, 0, 0.1),
    0 8px 10px -6px rgba(0, 0, 0, 0.05);
  transition:
    transform 0.2s ease,
    box-shadow 0.2s ease;
}

@media (max-width: 768px) {
  .player-card {
    min-height: 100dvh;
    border-radius: 0;
  }
}
.player-card:hover {
  transform: translateY(-2px);
  box-shadow:
    0 20px 35px -5px rgba(0, 0, 0, 0.15),
    0 12px 15px -8px rgba(0, 0, 0, 0.08);
}
.rating-chip {
  background: linear-gradient(135deg, #764ba2 0%, #9f7aea 100%) !important;
}
.join-btn {
  background: linear-gradient(135deg, #667eea 0%, #5a67d8 100%) !important;
  color: white;
  font-weight: bold;
}
.edit-btn {
  color: #5a67d8 !important;
  border-color: #5a67d8 !important;
}
.chart-container {
  width: 100%;
  height: 280px;
  margin-bottom: 16px;
}
.season-reset-divider {
  user-select: none;
}
.season-reset-divider .q-separator {
  background: #009688 !important;
  opacity: 0.4;
}
.history-rating {
  background: linear-gradient(135deg, #764ba2 0%, #9f7aea 100%) !important;
}

.rating-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 8px 16px;
  border-radius: 12px;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
  min-width: 180px;
}

.replay-rating-btn {
  font-size: 14px;
  justify-content: center;
}
.replay-rating-value {
  font-weight: 600;
  color: white;
  font-size: 14px;
}
.replay-rating-label {
  font-size: 10px;
  color: rgba(255, 255, 255, 0.85);
  margin-left: 6px;
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.dupr-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 6px 12px;
  border-radius: 12px;
  background: linear-gradient(135deg, #1e88e5 0%, #42a5f5 100%);
  box-shadow: 0 2px 8px rgba(30, 136, 229, 0.3);
  min-width: 180px;
}

.ellipsis {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
}

.recent-club-chip {
  max-width: 100px;
}

.recent-club-chip .q-chip__content {
  overflow: hidden;
  display: flex;
  align-items: center;
}

.recent-club-chip .q-avatar {
  flex-shrink: 0;
}

.recent-club-chip .ellipsis {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
}

@media (max-width: 768px) {
  .player-page {
    min-height: 100dvh;
    display: flex;
    align-items: center;
  }

  .player-card {
    padding: 16px !important;
  }

  .player-card > .q-card-section {
    padding: 20px 0 !important;
  }

  .player-card > .q-card-actions {
    margin-top: 24px !important;
  }
}

.play-game-btn :deep(.q-icon) {
  animation: icon-bounce 1.5s ease-in-out infinite;
}

@keyframes icon-bounce {
  0%,
  100% {
    transform: translateY(0);
  }
  30% {
    transform: translateY(-3px);
  }
  50% {
    transform: translateY(0);
  }
  70% {
    transform: translateY(-2px);
  }
}

@media (prefers-reduced-motion: reduce) {
  .play-game-btn :deep(.q-icon) {
    animation: none;
  }
}
</style>
