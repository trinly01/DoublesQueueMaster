<template>
  <q-page class="doubles-queue-page">
    <!-- Loading State -->
    <div
      v-if="clubLoadingState === 'loading'"
      class="flex flex-center"
      style="min-height: 90vh"
    >
      <q-spinner-gears size="60px" color="primary" />
    </div>

    <!-- Club Not Found State -->
    <div
      v-else-if="clubLoadingState === 'not-found'"
      class="flex flex-center column q-pa-lg"
      style="min-height: 90vh"
    >
      <q-icon name="search_off" size="120px" color="grey-5" />
      <div class="text-h4 text-weight-bold q-mt-md">Club Not Found</div>
      <div
        class="text-body1 text-grey-9 q-mt-sm text-center"
        style="max-width: 420px"
        v-html="clubErrorMessage"
      ></div>
      <div class="row q-gutter-sm q-mt-lg justify-center">
        <q-btn
          color="primary"
          label="Back to Home"
          icon="arrow_back"
          size="md"
          @click="goHome"
          unelevated
          rounded
        />
      </div>
    </div>

    <!-- Club Not Activated State -->
    <div
      v-else-if="clubLoadingState === 'unpublished'"
      class="flex flex-center column q-pa-lg"
      style="min-height: 90vh"
    >
      <q-icon name="lock_clock" size="120px" color="grey-5" />
      <div class="text-h4 text-weight-bold q-mt-md">Not Yet Activated</div>
      <div
        class="text-body1 text-grey-9 q-mt-sm text-center"
        style="max-width: 420px"
        v-html="clubErrorMessage"
      ></div>
      <div class="row q-gutter-sm q-mt-lg justify-center">
        <q-btn
          color="primary"
          label="Back to Home"
          icon="arrow_back"
          size="md"
          @click="goHome"
          unelevated
          rounded
        />
        <q-btn
          color="accent"
          label="Pay"
          icon="payment"
          size="md"
          @click="() => callPayment({ clubId: currentClubId })"
          :loading="paymentLoading"
          unelevated
          rounded
        />
      </div>
    </div>

    <!-- Main App Content -->
    <template v-else>
      <!-- Header Section -->
      <ClubHeader
        :club-name="clubName"
        :club-logo-url="getClubLogoUrl"
        :is-current-user-admin="isCurrentUserAdmin"
        :can-manage-session="canManageSession"
        :user-role="userRole"
        :tts-enabled="ttsEnabled"
        :is-speaking="isSpeaking"
        :unread-club-feedback-count="unreadClubFeedbackCount"
        @show-leaderboard="showLeaderboardDialog = true"
        @show-settings="showSettingsDialog = true"
        @show-qr="openClubQrDialog"
        @toggle-tts="
          ttsEnabled
            ? ((ttsEnabled = false), clearSpeechQueue())
            : (ttsEnabled = true)
        "
      />
      <q-ajax-bar
        v-if="canManageSession"
        ref="syncAjaxBar"
        position="top"
        color="amber-4"
        size="3px"
      />
      <q-ajax-bar
        ref="dataFetchBar"
        position="top"
        color="amber-4"
        size="3px"
      />

      <LeaderboardDialog
        v-model="showLeaderboardDialog"
        :leaderboard="clubLeaderboard"
        :loading="clubLeaderboardLoading"
        :global-leaderboard="globalLeaderboard"
        :global-loading="globalLeaderboardLoading"
        :my-matches-leaderboard="myMatchesLeaderboard"
        :my-matches-loading="myMatchesLoading"
        :duo-leaderboard="duoLeaderboard"
        :duo-loading="duoLeaderboardLoading"
        :is-payment-expired="isPaymentExpired"
        :payment-loading="paymentLoading"
        :player-username="PlayerProfile.state.username"
        v-model:include-non-competitive="includeNonCompetitive"
        @pay="callPayment({ playerId: PlayerProfile.state.username })"
      />

      <!-- Club QR Code Dialog -->
      <q-dialog v-model="showClubQrDialog">
        <q-card style="min-width: 300px; max-width: 90vw">
          <q-card-section class="row items-center q-pb-none">
            <div class="text-h6">Club QR Code</div>
            <q-space />
            <q-btn icon="close" flat round dense v-close-popup />
          </q-card-section>
          <q-card-section class="flex flex-center q-px-lg q-pt-none q-pb-none">
            <div class="column items-center">
              <q-avatar v-if="getClubLogoUrl" size="48px" class="q-mb-xs">
                <img :src="getClubLogoUrl" :alt="clubName" />
              </q-avatar>
              <div
                class="text-subtitle1 text-weight-bold text-center"
                style="margin-bottom: 0; line-height: 1.1"
              >
                {{ clubName }}
              </div>
              <q-img
                v-if="clubQrCodeDataUrl"
                :src="clubQrCodeDataUrl"
                style="width: 240px; height: 240px"
                fit="contain"
              />
            </div>
          </q-card-section>
          <q-card-section class="text-center q-pt-none">
            <div class="text-subtitle2 text-grey-7 q-mb-sm">
              Scan to join this club
            </div>
            <div class="row justify-center q-gutter-sm">
              <q-btn
                flat
                size="sm"
                color="primary"
                icon="content_copy"
                label="Copy link"
                class="col-5"
                @click="copyClubLinkToClipboard"
              />
              <q-btn
                flat
                size="sm"
                color="primary"
                icon="share"
                label="Share"
                class="col-5"
                @click="copyClubLink"
              />
            </div>
          </q-card-section>
        </q-card>
      </q-dialog>

      <!-- DUPR Score Correction Dialog -->
      <q-dialog v-model="showDuprCorrectDialog" persistent>
        <q-card style="min-width: 320px; max-width: 92vw">
          <q-card-section>
            <div class="text-h6">Correct score on DUPR</div>
            <div class="text-caption text-grey-7 q-mt-xs">
              Sends the corrected score to DUPR. This update is audited — use
              for genuine corrections only.
            </div>
          </q-card-section>
          <q-card-section class="q-pt-none">
            <div class="row q-col-gutter-md items-center">
              <div class="col">
                <div class="text-caption text-grey-7 ellipsis">
                  {{ duprCorrectNames.a }}
                </div>
                <q-input
                  v-model.number="duprCorrectA"
                  type="number"
                  outlined
                  dense
                  min="0"
                  input-style="font-size: 1.4rem; text-align: center"
                />
              </div>
              <div class="col-auto text-h6 text-grey-5">–</div>
              <div class="col">
                <div class="text-caption text-grey-7 ellipsis">
                  {{ duprCorrectNames.b }}
                </div>
                <q-input
                  v-model.number="duprCorrectB"
                  type="number"
                  outlined
                  dense
                  min="0"
                  input-style="font-size: 1.4rem; text-align: center"
                />
              </div>
            </div>
          </q-card-section>
          <q-card-actions align="right">
            <q-btn
              flat
              label="Cancel"
              color="grey"
              @click="showDuprCorrectDialog = false"
            />
            <q-btn
              color="primary"
              label="Update on DUPR"
              icon="cloud_upload"
              :loading="duprCorrectLoading"
              :disable="
                duprCorrectA === duprCorrectB ||
                duprCorrectA == null ||
                duprCorrectB == null
              "
              @click="handleCorrectDuprScore"
            />
          </q-card-actions>
        </q-card>
      </q-dialog>

      <ClubLayout
        v-model="activeMobileTab"
        :players-count="players.length"
        :busy-players="busyPlayers"
        :queue-count="queue.length"
        :matches-count="filteredMatches.length"
        :tab-shake-states="tabShakeStates"
        :is-online="isOnline"
        :club-loading-state="clubLoadingState"
        :club-error-message="clubErrorMessage"
        :is-current-user-member="isCurrentUserMember"
        :is-open-play="isOpenPlay"
        :show-players-column="canManageSession"
        :waiting-count="waitingMatches.length"
        @dismiss-error="clubLoadingState = 'loaded'"
        @join-club="handleJoinClub"
      >
        <!-- Desktop Players Column -->
        <template #players-desktop>
          <q-card class="players-card" flat bordered>
            <q-card-section class="players-header text-white q-pa-none">
              <q-toolbar class="q-pa-md">
                <q-toolbar-title>
                  <q-icon name="people" class="q-mr-sm" />
                  ({{ busyPlayersCount }}/{{ players.length }})
                  <q-tooltip>
                    {{ busyPlayers.playing }} playing ·
                    {{ busyPlayers.queued }} in queue ·
                    {{ players.length - busyPlayersCount }} checked out
                  </q-tooltip>
                </q-toolbar-title>
                <q-select
                  v-model="sortBy"
                  :options="sortOptions"
                  dense
                  outlined
                  dark
                  color="white"
                  emit-value
                  map-options
                  style="min-width: 170px"
                >
                  <template v-slot:prepend>
                    <q-icon name="sort" />
                  </template>
                </q-select>
                <q-btn
                  v-if="canManageSession"
                  color="white"
                  @click="showAddPlayerDialog = true"
                  icon="person_add"
                  flat
                  round
                  dense
                >
                  <q-tooltip
                    anchor="top middle"
                    self="bottom middle"
                    :offset="[8, 8]"
                    >Add player</q-tooltip
                  >
                </q-btn>
                <q-btn
                  v-if="canManageSession"
                  color="white"
                  @click="addAllPlayersToQueue"
                  :disable="allPlayersInQueue"
                  icon="group_add"
                  flat
                  round
                  dense
                >
                  <q-tooltip
                    anchor="top middle"
                    self="bottom middle"
                    :offset="[8, 8]"
                    >Add all</q-tooltip
                  >
                </q-btn>
              </q-toolbar>
            </q-card-section>
            <q-card-section class="q-pa-none">
              <div class="card-content">
                <!-- Search bar -->
                <div class="q-pa-sm players-search">
                  <q-input
                    v-model="searchPlayers"
                    dense
                    outlined
                    placeholder="Search players..."
                    clearable
                  >
                    <template v-slot:prepend>
                      <q-icon name="search" />
                    </template>
                  </q-input>
                </div>
                <PlayerList
                  :players="displayPlayers"
                  :current-user-id="currentUserId"
                  :sort-by="sortBy"
                  :show-actions="canManageSession"
                  :show-requeue-button="canManageSession"
                  :show-feedback-button="!canManageSession"
                  :can-delete="isCurrentUserAdmin"
                  :can-pair-avoid="isCurrentUserAdmin"
                  :pair-avoid-locked="isClubSubscriptionExpired"
                  :empty-icon="'people'"
                  :empty-title="
                    searchPlayers
                      ? 'No matching players'
                      : 'No players added yet'
                  "
                  :empty-subtitle="
                    searchPlayers
                      ? 'Try a different search'
                      : 'Click the + button to add your first player'
                  "
                  :empty-action="!searchPlayers"
                  @player-edit="openEditPlayerDialog"
                  @player-avatar-click="onQueueAvatarClick"
                  @player-commend="(p) => openPlayerReportDialog(p, 'commend')"
                  @player-report="(p) => openPlayerReportDialog(p, 'report')"
                  @player-remove="handlePlayerRemove"
                  @player-requeue="requeuePlayer"
                  @player-avoid-manage="managePlayerAvoids"
                  @empty-action="showAddPlayerDialog = true"
                />
              </div>
            </q-card-section>
          </q-card>
        </template>

        <!-- Desktop Queue Column -->
        <template #queue-desktop>
          <q-card class="queue-card" flat bordered>
            <q-card-section class="queue-header text-white q-pa-none">
              <q-toolbar class="q-pa-md">
                <q-toolbar-title>
                  <q-icon name="queue" class="q-mr-sm" />
                  Queue ({{ queue.length }})
                </q-toolbar-title>
                <div v-if="!hideInternalRating" class="queue-stats">
                  <q-chip
                    v-for="cat in queueStats.categories"
                    :key="cat.label"
                    :label="cat.count.toString()"
                    :color="cat.color"
                    text-color="white"
                    size="sm"
                  >
                    <q-tooltip
                      anchor="top middle"
                      self="bottom middle"
                      :offset="[0, 4]"
                      >{{ cat.label }}</q-tooltip
                    >
                  </q-chip>
                </div>
              </q-toolbar>
            </q-card-section>
            <q-card-section class="q-pa-none">
              <div class="card-content">
                <PlayerList
                  :players="queue"
                  :current-user-id="currentUserId"
                  :show-position="true"
                  :show-queue-time="true"
                  :is-in-queue="true"
                  :show-actions="canManageSession"
                  :show-requeue-button="false"
                  :show-feedback-button="!canManageSession"
                  :remove-label="'Check out'"
                  :remove-icon="'remove_circle'"
                  :remove-color="'warning'"
                  :link-source-username="pendingLinkUsername"
                  :avoid-source-username="pendingAvoidUsername"
                  :can-pair-avoid="isCurrentUserAdmin"
                  :pair-avoid-locked="isClubSubscriptionExpired"
                  :empty-icon="'queue'"
                  :empty-title="'Queue is empty'"
                  :empty-subtitle="'Add players to start generating matches'"
                  @player-avatar-click="onQueueAvatarClick"
                  @player-commend="(p) => openPlayerReportDialog(p, 'commend')"
                  @player-report="(p) => openPlayerReportDialog(p, 'report')"
                  @player-click="onQueuePlayerClick"
                  @player-remove="removeFromQueue"
                  @player-lock-toggle="toggleQueueLock"
                  @player-link-toggle="togglePlayerLink"
                  @player-avoid-toggle="togglePlayerAvoid"
                  @player-avoid-manage="managePlayerAvoids"
                />
              </div>
            </q-card-section>
            <q-card-section v-if="canManageSession">
              <!-- Match Type Selector -->
              <div class="q-mb-sm">
                <q-select
                  v-model="matchType"
                  :options="matchTypeOptions"
                  label="Match Type"
                  dense
                  outlined
                  emit-value
                  map-options
                  color="accent"
                >
                  <template v-slot:prepend>
                    <q-icon
                      :name="matchType === 'singles' ? 'person' : 'people'"
                    />
                  </template>
                </q-select>
              </div>

              <div v-if="canManageSession" class="q-mb-sm">
                <q-select
                  v-model="matchmakingMode"
                  :options="matchmakingModeOptions"
                  label="Matchmaking mode"
                  dense
                  outlined
                  emit-value
                  map-options
                  color="accent"
                >
                  <template v-slot:prepend>
                    <q-icon name="balance" />
                  </template>
                  <template v-slot:option="scope">
                    <q-item
                      v-bind="scope.itemProps"
                      :disable="scope.opt.disable"
                      :class="scope.opt.disable ? 'text-grey-5' : ''"
                    >
                      <q-item-section>
                        <q-item-label>
                          {{ scope.opt.label }}
                          <q-badge
                            v-if="scope.opt.disable"
                            color="amber"
                            text-color="white"
                            label="Pro"
                            class="q-ml-xs"
                            dense
                          />
                        </q-item-label>
                        <q-item-label
                          v-if="scope.opt.description"
                          caption
                          class="text-grey-7"
                        >
                          {{ scope.opt.description }}
                        </q-item-label>
                      </q-item-section>
                    </q-item>
                  </template>
                </q-select>
              </div>
              <div v-if="canManageSession" class="row q-gutter-sm">
                <!-- Left: dropdown (Pro Pick) or Auto (other modes) -->
                <div class="col" style="min-width: 0">
                  <q-btn-dropdown
                    v-if="matchmakingMode === 'strict_balance'"
                    class="allstar-draft-dropdown full-width"
                    color="accent"
                    size="md"
                    split
                    stack
                    content-class="no-scrollbar"
                    :icon="
                      allStarSortDirection === 'desc'
                        ? 'trending_up'
                        : 'trending_down'
                    "
                    :label="
                      allStarSortDirection === 'desc'
                        ? 'Top First'
                        : 'Bottom First'
                    "
                    :disable-main-btn="
                      !canGenerateMatches() || !isCurrentUserAdmin
                    "
                    no-caps
                    @click="generateNewMatches"
                  >
                    <q-tooltip
                      anchor="top middle"
                      self="bottom middle"
                      :offset="[8, 8]"
                      v-if="!canGenerateMatches() || !isCurrentUserAdmin"
                    >
                      {{
                        !isCurrentUserAdmin
                          ? 'Admin only'
                          : matchType === 'singles'
                            ? 'Need at least 2 players'
                            : 'Need at least 4 players'
                      }}
                    </q-tooltip>
                    <q-list>
                      <q-item
                        clickable
                        v-close-popup
                        @click="allStarSortDirection = 'desc'"
                      >
                        <q-item-section>
                          <q-item-label>Top Rated First</q-item-label>
                          <q-item-label caption
                            >Higher-rated players draft first</q-item-label
                          >
                        </q-item-section>
                      </q-item>
                      <q-item
                        clickable
                        v-close-popup
                        @click="allStarSortDirection = 'asc'"
                      >
                        <q-item-section>
                          <q-item-label>Bottom Rated First</q-item-label>
                          <q-item-label caption
                            >Lower-rated players draft first</q-item-label
                          >
                        </q-item-section>
                      </q-item>
                    </q-list>
                  </q-btn-dropdown>
                  <!-- Other modes: plain Auto button -->
                  <q-btn
                    v-else
                    class="full-width"
                    color="accent"
                    @click="generateNewMatches"
                    size="md"
                    icon="auto_awesome"
                    :disable="!canGenerateMatches()"
                    stack
                    no-caps
                  >
                    <span class="gt-xs">Auto</span>
                    <span class="lt-sm">Auto</span>
                    <q-tooltip
                      anchor="top middle"
                      self="bottom middle"
                      :offset="[8, 8]"
                      v-if="!canGenerateMatches()"
                    >
                      {{
                        matchType === 'singles'
                          ? 'Need at least 2 players'
                          : 'Need at least 4 players'
                      }}
                    </q-tooltip>
                  </q-btn>
                </div>
                <!-- Right: Manual -->
                <div class="col" style="min-width: 0">
                  <q-btn
                    class="full-width"
                    color="accent"
                    @click="startManualSelection"
                    size="md"
                    icon="touch_app"
                    :disable="
                      queue.length < (matchType === 'singles' ? 2 : 4) ||
                      !isCurrentUserAdmin
                    "
                    outline
                    stack
                    no-caps
                  >
                    <span class="gt-xs">Manual</span>
                    <span class="lt-sm">Manual</span>
                    <q-tooltip
                      anchor="top middle"
                      self="bottom middle"
                      :offset="[8, 8]"
                      v-if="
                        queue.length < (matchType === 'singles' ? 2 : 4) ||
                        !isCurrentUserAdmin
                      "
                    >
                      {{
                        !isCurrentUserAdmin
                          ? 'Admin only'
                          : matchType === 'singles'
                            ? 'Need 2+ players'
                            : 'Need 4+ players'
                      }}
                    </q-tooltip>
                  </q-btn>
                </div>
              </div>
              <PayBanner
                v-if="isClubSubscriptionExpired"
                class="q-mt-sm"
                message="Competitive & Pro Pick are Pro features."
                :loading="paymentLoading"
                @pay="callPayment({ clubId: currentClubId })"
              />
              <div class="text-caption text-grey-6 q-mt-sm text-center">
                {{ getMatchGenerationHint() }}
              </div>

              <!-- Waiting Players Info -->
              <div
                v-if="
                  unlockedQueueCount > 0 &&
                  unlockedQueueCount % (matchType === 'singles' ? 2 : 4) !== 0
                "
                class="q-mt-md"
              >
                <q-separator />
                <div class="text-caption text-orange q-mt-sm">
                  <q-icon name="schedule" size="xs" class="q-mr-xs" />
                  {{ getWaitingPlayersInfo() }}
                </div>
              </div>
            </q-card-section>
          </q-card>
        </template>

        <!-- Desktop Matches Column -->
        <!-- Desktop Waiting Column (non-managers only — hidden by layout
             for admins, who keep waiting matches inside Matches) -->
        <template #waiting-desktop>
          <q-card class="waiting-card" flat bordered>
            <q-card-section class="waiting-header text-white q-pa-none">
              <q-toolbar class="q-pa-md">
                <q-toolbar-title>
                  <q-icon name="queue_play_next" class="q-mr-sm" />
                  Up Next ({{ waitingMatches.length }})
                </q-toolbar-title>
              </q-toolbar>
            </q-card-section>
            <q-card-section class="q-pa-none">
              <div class="card-content">
                <q-list separator>
                  <MatchCard
                    v-for="match in waitingMatches"
                    :key="match.id"
                    :match="match"
                    :can-start="hasAvailableSlot"
                    :show-actions="false"
                    :allow-edit-cancel="false"
                    :current-user-id="currentUserId"
                    @completeMatch="
                      openMatchResultDialog(filteredMatches.indexOf(match))
                    "
                    @editMatch="editMatch(filteredMatches.indexOf(match))"
                    @startMatch="startMatch(filteredMatches.indexOf(match))"
                    @cancelMatch="cancelMatch(filteredMatches.indexOf(match))"
                    @custom-announce="handleCustomAnnounce"
                  />
                </q-list>
              </div>
            </q-card-section>
          </q-card>
        </template>

        <template #matches-desktop>
          <q-card class="matches-card" flat bordered>
            <q-card-section class="matches-header text-white q-pa-none">
              <q-toolbar class="q-pa-md">
                <q-toolbar-title>
                  <q-icon name="sports_tennis" class="q-mr-sm" />
                  Matches ({{ desktopMatches.length }})
                </q-toolbar-title>
                <q-select
                  v-model="matchesFilterBy"
                  :options="matchesFilterOptionsWithCounts"
                  dense
                  outlined
                  dark
                  color="white"
                  emit-value
                  map-options
                  style="min-width: 150px"
                >
                  <template v-slot:prepend>
                    <q-icon name="filter_list" />
                  </template>
                </q-select>
                <q-btn
                  v-if="
                    matchesFilterBy === 'completed' &&
                    isCurrentUserAdmin &&
                    duprExportableMatches.length > 0
                  "
                  flat
                  dense
                  :loading="Dupr.state.submitting"
                  @click="handleSubmitAllDupr"
                  class="q-ml-sm"
                >
                  <DuprLogo :size="20" />
                  <q-tooltip
                    anchor="center right"
                    self="center left"
                    style="white-space: nowrap"
                    >Submit all to DUPR</q-tooltip
                  >
                </q-btn>
              </q-toolbar>
            </q-card-section>
            <q-card-section class="q-pa-none">
              <div class="card-content">
                <q-list separator v-if="filteredMatches.length > 0">
                  <template v-if="matchesFilterBy === 'completed'">
                    <q-item
                      v-for="match in filteredMatches"
                      :key="match.id"
                      class="q-px-sm bg-green-1"
                    >
                      <q-item-section>
                        <MatchResult
                          :teamA="match.teamA"
                          :teamB="match.teamB"
                          :teamAScore="match.teamAScore"
                          :teamBScore="match.teamBScore"
                          :winProbability="match.winProbability"
                          :startedAt="match.startedAt?.toString()"
                          :completedAt="match.completedAt"
                          :meta="match.meta"
                        />
                      </q-item-section>
                      <q-item-section side v-if="isCurrentUserAdmin">
                        <q-btn
                          color="grey-7"
                          icon="more_vert"
                          flat
                          round
                          size="sm"
                          :ripple="{ early: true }"
                          @click.stop
                        >
                          <q-tooltip v-if="!$q.platform.is.mobile"
                            >Options</q-tooltip
                          >
                          <q-menu auto-close transition-duration="100">
                            <q-list style="min-width: 180px">
                              <q-item
                                v-if="
                                  getDuprStatus(match.id) !== 'submitted' &&
                                  getDuprStatus(match.id) !== 'deleted'
                                "
                                clickable
                                @click="handleSubmitSingleDupr(match.id)"
                                :disable="
                                  !getMatchKey(match.id) ||
                                  Dupr.state.submitting ||
                                  !isMatchDuprReady(match)
                                "
                              >
                                <q-item-section avatar>
                                  <DuprLogo :size="20" />
                                </q-item-section>
                                <q-item-section style="white-space: nowrap">{{
                                  getDuprStatus(match.id)
                                    ? 'Retry DUPR submission'
                                    : 'Submit to DUPR'
                                }}</q-item-section>
                                <q-item-section
                                  v-if="!isMatchDuprReady(match)"
                                  side
                                >
                                  <q-tooltip
                                    >Not all players have connected
                                    DUPR</q-tooltip
                                  >
                                  <q-icon name="lock" color="grey" size="xs" />
                                </q-item-section>
                              </q-item>
                              <q-item
                                v-if="getDuprStatus(match.id) === 'deleted'"
                                clickable
                                @click="handleReactivateDupr(match.id)"
                              >
                                <q-item-section avatar>
                                  <q-icon
                                    name="restore"
                                    size="xs"
                                    color="primary"
                                  />
                                </q-item-section>
                                <q-item-section style="white-space: nowrap"
                                  >Restore on DUPR</q-item-section
                                >
                                <q-item-section side>
                                  <q-tooltip
                                    >Reactivate the deleted match on DUPR —
                                    deleted identifiers can't be
                                    resubmitted</q-tooltip
                                  >
                                  <q-icon
                                    name="info_outline"
                                    color="grey"
                                    size="xs"
                                  />
                                </q-item-section>
                              </q-item>
                              <template
                                v-if="getDuprStatus(match.id) === 'submitted'"
                              >
                                <q-item
                                  clickable
                                  @click="openDuprCorrect(match)"
                                >
                                  <q-item-section avatar>
                                    <q-icon name="edit" size="xs" />
                                  </q-item-section>
                                  <q-item-section style="white-space: nowrap"
                                    >Correct score on DUPR</q-item-section
                                  >
                                </q-item>
                                <q-item
                                  clickable
                                  @click="handleDeleteDupr(match.id)"
                                >
                                  <q-item-section avatar>
                                    <q-icon
                                      name="delete"
                                      size="xs"
                                      color="negative"
                                    />
                                  </q-item-section>
                                  <q-item-section style="white-space: nowrap"
                                    >Remove from DUPR</q-item-section
                                  >
                                </q-item>
                              </template>
                            </q-list>
                          </q-menu>
                        </q-btn>
                      </q-item-section>
                    </q-item>
                  </template>
                  <template v-else>
                    <MatchCard
                      v-for="match in desktopMatches"
                      :key="match.id"
                      :match="match"
                      :can-start="hasAvailableSlot"
                      :show-actions="
                        canManageSession &&
                        ['all', 'in-progress', 'waiting'].includes(
                          matchesFilterBy,
                        )
                      "
                      :show-date="
                        ['edited', 'completed', 'cancelled'].includes(
                          matchesFilterBy,
                        )
                      "
                      :allow-edit-cancel="isCurrentUserAdmin"
                      :current-user-id="currentUserId"
                      @completeMatch="
                        openMatchResultDialog(filteredMatches.indexOf(match))
                      "
                      @editMatch="editMatch(filteredMatches.indexOf(match))"
                      @startMatch="startMatch(filteredMatches.indexOf(match))"
                      @cancelMatch="cancelMatch(filteredMatches.indexOf(match))"
                      @custom-announce="handleCustomAnnounce"
                    />
                  </template>
                </q-list>
                <EmptyState
                  v-else
                  icon="sports_tennis"
                  title="No active matches"
                  subtitle="Generate matches from the queue to get started"
                />
              </div>
            </q-card-section>
          </q-card>
        </template>

        <!-- Mobile Players Tab -->
        <template #players-mobile>
          <q-card class="players-card mobile-card" flat bordered>
            <q-card-section class="q-pa-none">
              <div class="card-content mobile-card-content">
                <!-- Mobile controls in a compact header -->
                <div class="q-pa-sm q-pb-sm">
                  <div class="row items-center justify-between">
                    <q-select
                      v-model="sortBy"
                      :options="sortOptions"
                      dense
                      outlined
                      emit-value
                      map-options
                      style="min-width: 120px"
                      class="q-mr-sm"
                    >
                      <template v-slot:prepend>
                        <q-icon name="sort" />
                      </template>
                    </q-select>
                    <q-btn
                      v-if="canManageSession"
                      color="accent"
                      @click="showAddPlayerDialog = true"
                      icon="person_add"
                      flat
                      round
                      dense
                    >
                      <q-tooltip
                        anchor="top middle"
                        self="bottom middle"
                        :offset="[8, 8]"
                        >Add player</q-tooltip
                      >
                    </q-btn>
                    <q-btn
                      v-if="canManageSession"
                      color="accent"
                      @click="addAllPlayersToQueue"
                      :disable="allPlayersInQueue"
                      icon="group_add"
                      flat
                      round
                      dense
                    >
                      <q-tooltip
                        anchor="top middle"
                        self="bottom middle"
                        :offset="[8, 8]"
                        >Add all</q-tooltip
                      >
                    </q-btn>
                  </div>
                </div>
                <!-- Search bar -->
                <div class="q-pa-sm players-search">
                  <q-input
                    v-model="searchPlayers"
                    dense
                    outlined
                    placeholder="Search players..."
                    clearable
                  >
                    <template v-slot:prepend>
                      <q-icon name="search" />
                    </template>
                  </q-input>
                </div>
                <PlayerList
                  :players="displayPlayers"
                  :current-user-id="currentUserId"
                  :sort-by="sortBy"
                  :show-actions="canManageSession"
                  :show-requeue-button="canManageSession"
                  :show-feedback-button="!canManageSession"
                  :can-delete="isCurrentUserAdmin"
                  :can-pair-avoid="isCurrentUserAdmin"
                  :pair-avoid-locked="isClubSubscriptionExpired"
                  :empty-icon="'people'"
                  :empty-title="
                    searchPlayers
                      ? 'No matching players'
                      : 'No players added yet'
                  "
                  :empty-subtitle="
                    searchPlayers
                      ? 'Try a different search'
                      : 'Click the + button to add your first player'
                  "
                  :empty-action="!searchPlayers"
                  @player-edit="openEditPlayerDialog"
                  @player-avatar-click="onQueueAvatarClick"
                  @player-commend="(p) => openPlayerReportDialog(p, 'commend')"
                  @player-report="(p) => openPlayerReportDialog(p, 'report')"
                  @player-remove="handlePlayerRemove"
                  @player-requeue="requeuePlayer"
                  @player-avoid-manage="managePlayerAvoids"
                  @empty-action="showAddPlayerDialog = true"
                />
              </div>
            </q-card-section>
          </q-card>
        </template>

        <!-- Mobile Queue Tab -->
        <template #queue-mobile>
          <q-card class="queue-card mobile-card" flat bordered>
            <q-card-section class="q-pa-none">
              <div class="card-content mobile-card-content">
                <!-- Mobile queue stats -->
                <div v-if="!hideInternalRating" class="q-pa-md q-pb-sm">
                  <div class="row items-center justify-between">
                    <div class="queue-stats">
                      <q-chip
                        v-for="cat in queueStats.categories"
                        :key="cat.label"
                        :label="cat.count.toString()"
                        :color="cat.color"
                        text-color="white"
                        size="sm"
                      >
                        <q-tooltip
                          anchor="top middle"
                          self="bottom middle"
                          :offset="[0, 4]"
                          >{{ cat.label }}</q-tooltip
                        >
                      </q-chip>
                    </div>
                  </div>
                </div>
                <PlayerList
                  :players="queue"
                  :current-user-id="currentUserId"
                  :show-position="true"
                  :show-queue-time="true"
                  :is-in-queue="true"
                  :show-actions="canManageSession"
                  :show-requeue-button="false"
                  :show-feedback-button="!canManageSession"
                  :remove-label="'Check out'"
                  :remove-icon="'remove_circle'"
                  :remove-color="'warning'"
                  :link-source-username="pendingLinkUsername"
                  :avoid-source-username="pendingAvoidUsername"
                  :can-pair-avoid="isCurrentUserAdmin"
                  :pair-avoid-locked="isClubSubscriptionExpired"
                  :empty-icon="'queue'"
                  :empty-title="'Queue is empty'"
                  :empty-subtitle="'Add players to start generating matches'"
                  @player-avatar-click="onQueueAvatarClick"
                  @player-commend="(p) => openPlayerReportDialog(p, 'commend')"
                  @player-report="(p) => openPlayerReportDialog(p, 'report')"
                  @player-click="onQueuePlayerClick"
                  @player-remove="removeFromQueue"
                  @player-lock-toggle="toggleQueueLock"
                  @player-link-toggle="togglePlayerLink"
                  @player-avoid-toggle="togglePlayerAvoid"
                  @player-avoid-manage="managePlayerAvoids"
                />
              </div>
            </q-card-section>
            <q-card-section v-if="canManageSession">
              <!-- Match Type Selector -->
              <div class="q-mb-sm">
                <q-select
                  v-model="matchType"
                  :options="matchTypeOptions"
                  label="Match Type"
                  dense
                  outlined
                  emit-value
                  map-options
                  color="accent"
                >
                  <template v-slot:prepend>
                    <q-icon
                      :name="matchType === 'singles' ? 'person' : 'people'"
                    />
                  </template>
                </q-select>
              </div>

              <div v-if="canManageSession" class="q-mb-sm">
                <q-select
                  v-model="matchmakingMode"
                  :options="matchmakingModeOptions"
                  label="Matchmaking mode"
                  dense
                  outlined
                  emit-value
                  map-options
                  color="accent"
                >
                  <template v-slot:prepend>
                    <q-icon name="balance" />
                  </template>
                  <template v-slot:option="scope">
                    <q-item
                      v-bind="scope.itemProps"
                      :disable="scope.opt.disable"
                      :class="scope.opt.disable ? 'text-grey-5' : ''"
                    >
                      <q-item-section>
                        <q-item-label>
                          {{ scope.opt.label }}
                          <q-badge
                            v-if="scope.opt.disable"
                            color="amber"
                            text-color="white"
                            label="Pro"
                            class="q-ml-xs"
                            dense
                          />
                        </q-item-label>
                        <q-item-label
                          v-if="scope.opt.description"
                          caption
                          class="text-grey-7"
                        >
                          {{ scope.opt.description }}
                        </q-item-label>
                      </q-item-section>
                    </q-item>
                  </template>
                </q-select>
              </div>
              <div v-if="canManageSession" class="row q-gutter-sm">
                <!-- Left: dropdown (Pro Pick) or Auto (other modes) -->
                <div class="col" style="min-width: 0">
                  <q-btn-dropdown
                    v-if="matchmakingMode === 'strict_balance'"
                    class="allstar-draft-dropdown full-width"
                    color="accent"
                    size="md"
                    split
                    stack
                    content-class="no-scrollbar"
                    :icon="
                      allStarSortDirection === 'desc'
                        ? 'trending_up'
                        : 'trending_down'
                    "
                    :label="
                      allStarSortDirection === 'desc'
                        ? 'Top First'
                        : 'Bottom First'
                    "
                    :disable-main-btn="
                      !canGenerateMatches() || !isCurrentUserAdmin
                    "
                    no-caps
                    @click="generateNewMatches"
                  >
                    <q-tooltip
                      anchor="top middle"
                      self="bottom middle"
                      :offset="[8, 8]"
                      v-if="!canGenerateMatches() || !isCurrentUserAdmin"
                    >
                      {{
                        !isCurrentUserAdmin
                          ? 'Admin only'
                          : matchType === 'singles'
                            ? 'Need at least 2 players'
                            : 'Need at least 4 players'
                      }}
                    </q-tooltip>
                    <q-list>
                      <q-item
                        clickable
                        v-close-popup
                        @click="allStarSortDirection = 'desc'"
                      >
                        <q-item-section>
                          <q-item-label>Top Rated First</q-item-label>
                          <q-item-label caption
                            >Higher-rated players draft first</q-item-label
                          >
                        </q-item-section>
                      </q-item>
                      <q-item
                        clickable
                        v-close-popup
                        @click="allStarSortDirection = 'asc'"
                      >
                        <q-item-section>
                          <q-item-label>Bottom Rated First</q-item-label>
                          <q-item-label caption
                            >Lower-rated players draft first</q-item-label
                          >
                        </q-item-section>
                      </q-item>
                    </q-list>
                  </q-btn-dropdown>
                  <!-- Other modes: plain Auto button -->
                  <q-btn
                    v-else
                    class="full-width"
                    color="accent"
                    @click="generateNewMatches"
                    size="md"
                    icon="auto_awesome"
                    :disable="!canGenerateMatches()"
                    stack
                    no-caps
                  >
                    <span class="gt-xs">Auto</span>
                    <span class="lt-sm">Auto</span>
                    <q-tooltip
                      anchor="top middle"
                      self="bottom middle"
                      :offset="[8, 8]"
                      v-if="!canGenerateMatches()"
                    >
                      {{
                        matchType === 'singles'
                          ? 'Need at least 2 players'
                          : 'Need at least 4 players'
                      }}
                    </q-tooltip>
                  </q-btn>
                </div>
                <!-- Right: Manual -->
                <div class="col" style="min-width: 0">
                  <q-btn
                    class="full-width"
                    color="accent"
                    @click="startManualSelection"
                    size="md"
                    icon="touch_app"
                    :disable="
                      queue.length < (matchType === 'singles' ? 2 : 4) ||
                      !isCurrentUserAdmin
                    "
                    outline
                    stack
                    no-caps
                  >
                    <span class="gt-xs">Manual</span>
                    <span class="lt-sm">Manual</span>
                    <q-tooltip
                      anchor="top middle"
                      self="bottom middle"
                      :offset="[8, 8]"
                      v-if="
                        queue.length < (matchType === 'singles' ? 2 : 4) ||
                        !isCurrentUserAdmin
                      "
                    >
                      {{
                        !isCurrentUserAdmin
                          ? 'Admin only'
                          : matchType === 'singles'
                            ? 'Need 2+ players'
                            : 'Need 4+ players'
                      }}
                    </q-tooltip>
                  </q-btn>
                </div>
              </div>
              <PayBanner
                v-if="isClubSubscriptionExpired"
                class="q-mt-sm"
                message="Competitive & Pro Pick are Pro features."
                :loading="paymentLoading"
                @pay="callPayment({ clubId: currentClubId })"
              />
              <div class="text-caption text-grey-6 q-mt-sm text-center">
                {{ getMatchGenerationHint() }}
              </div>

              <!-- Waiting Players Info -->
              <div
                v-if="
                  unlockedQueueCount > 0 &&
                  unlockedQueueCount % (matchType === 'singles' ? 2 : 4) !== 0
                "
                class="q-mt-md"
              >
                <q-separator />
                <div class="text-caption text-orange q-mt-sm">
                  <q-icon name="schedule" size="xs" class="q-mr-xs" />
                  {{ getWaitingPlayersInfo() }}
                </div>
              </div>
            </q-card-section>
          </q-card>
        </template>

        <!-- Mobile Matches Tab -->
        <template #matches-mobile>
          <q-card class="matches-card mobile-card" flat bordered>
            <q-card-section class="q-pa-none">
              <div class="card-content mobile-card-content">
                <!-- Mobile filter control -->
                <div class="q-pa-md q-pb-sm row items-center justify-between">
                  <q-select
                    v-model="matchesFilterBy"
                    :options="matchesFilterOptionsWithCounts"
                    dense
                    outlined
                    emit-value
                    map-options
                    class="col"
                    style="min-width: 120px; max-width: 200px"
                  >
                    <template v-slot:prepend>
                      <q-icon name="filter_list" />
                    </template>
                  </q-select>
                  <q-btn
                    v-if="
                      matchesFilterBy === 'completed' &&
                      isCurrentUserAdmin &&
                      duprExportableMatches.length > 0
                    "
                    flat
                    dense
                    :loading="Dupr.state.submitting"
                    @click="handleSubmitAllDupr"
                  >
                    <DuprLogo :size="20" />
                    <q-tooltip
                      anchor="center right"
                      self="center left"
                      style="white-space: nowrap"
                      >Submit all to DUPR</q-tooltip
                    >
                  </q-btn>
                </div>
                <q-list separator v-if="filteredMatches.length > 0">
                  <template v-if="matchesFilterBy === 'completed'">
                    <q-item
                      v-for="match in filteredMatches"
                      :key="match.id"
                      class="q-px-sm bg-green-1"
                    >
                      <q-item-section>
                        <MatchResult
                          :teamA="match.teamA"
                          :teamB="match.teamB"
                          :teamAScore="match.teamAScore"
                          :teamBScore="match.teamBScore"
                          :winProbability="match.winProbability"
                          :startedAt="match.startedAt?.toString()"
                          :completedAt="match.completedAt"
                          :meta="match.meta"
                        />
                      </q-item-section>
                      <q-item-section side v-if="isCurrentUserAdmin">
                        <q-btn
                          color="grey-7"
                          icon="more_vert"
                          flat
                          round
                          size="sm"
                          :ripple="{ early: true }"
                          @click.stop
                        >
                          <q-tooltip v-if="!$q.platform.is.mobile"
                            >Options</q-tooltip
                          >
                          <q-menu auto-close transition-duration="100">
                            <q-list style="min-width: 180px">
                              <q-item
                                v-if="
                                  getDuprStatus(match.id) !== 'submitted' &&
                                  getDuprStatus(match.id) !== 'deleted'
                                "
                                clickable
                                @click="handleSubmitSingleDupr(match.id)"
                                :disable="
                                  !getMatchKey(match.id) ||
                                  Dupr.state.submitting ||
                                  !isMatchDuprReady(match)
                                "
                              >
                                <q-item-section avatar>
                                  <DuprLogo :size="20" />
                                </q-item-section>
                                <q-item-section style="white-space: nowrap">{{
                                  getDuprStatus(match.id)
                                    ? 'Retry DUPR submission'
                                    : 'Submit to DUPR'
                                }}</q-item-section>
                                <q-item-section
                                  v-if="!isMatchDuprReady(match)"
                                  side
                                >
                                  <q-tooltip
                                    >Not all players have connected
                                    DUPR</q-tooltip
                                  >
                                  <q-icon name="lock" color="grey" size="xs" />
                                </q-item-section>
                              </q-item>
                              <q-item
                                v-if="getDuprStatus(match.id) === 'deleted'"
                                clickable
                                @click="handleReactivateDupr(match.id)"
                              >
                                <q-item-section avatar>
                                  <q-icon
                                    name="restore"
                                    size="xs"
                                    color="primary"
                                  />
                                </q-item-section>
                                <q-item-section style="white-space: nowrap"
                                  >Restore on DUPR</q-item-section
                                >
                                <q-item-section side>
                                  <q-tooltip
                                    >Reactivate the deleted match on DUPR —
                                    deleted identifiers can't be
                                    resubmitted</q-tooltip
                                  >
                                  <q-icon
                                    name="info_outline"
                                    color="grey"
                                    size="xs"
                                  />
                                </q-item-section>
                              </q-item>
                              <template
                                v-if="getDuprStatus(match.id) === 'submitted'"
                              >
                                <q-item
                                  clickable
                                  @click="openDuprCorrect(match)"
                                >
                                  <q-item-section avatar>
                                    <q-icon name="edit" size="xs" />
                                  </q-item-section>
                                  <q-item-section style="white-space: nowrap"
                                    >Correct score on DUPR</q-item-section
                                  >
                                </q-item>
                                <q-item
                                  clickable
                                  @click="handleDeleteDupr(match.id)"
                                >
                                  <q-item-section avatar>
                                    <q-icon
                                      name="delete"
                                      size="xs"
                                      color="negative"
                                    />
                                  </q-item-section>
                                  <q-item-section style="white-space: nowrap"
                                    >Remove from DUPR</q-item-section
                                  >
                                </q-item>
                              </template>
                            </q-list>
                          </q-menu>
                        </q-btn>
                      </q-item-section>
                    </q-item>
                  </template>
                  <template v-else>
                    <MatchCard
                      v-for="(match, index) in filteredMatches"
                      :key="match.id"
                      :match="match"
                      :can-start="hasAvailableSlot"
                      :show-actions="
                        canManageSession &&
                        ['all', 'in-progress', 'waiting'].includes(
                          matchesFilterBy,
                        )
                      "
                      :show-date="
                        ['edited', 'completed', 'cancelled'].includes(
                          matchesFilterBy,
                        )
                      "
                      :allow-edit-cancel="isCurrentUserAdmin"
                      :current-user-id="currentUserId"
                      @completeMatch="openMatchResultDialog(index)"
                      @editMatch="editMatch(index)"
                      @startMatch="startMatch(index)"
                      @cancelMatch="cancelMatch(index)"
                      @custom-announce="handleCustomAnnounce"
                    />
                  </template>
                </q-list>
                <EmptyState
                  v-else
                  icon="sports_tennis"
                  title="No active matches"
                  subtitle="Generate matches from the queue to get started"
                />
              </div>
            </q-card-section>
          </q-card>
        </template>
      </ClubLayout>

      <!-- Add Player Dialog -->
      <AddPlayerDialog
        v-model="showAddPlayerDialog"
        :club-members="clubMembers"
        :is-current-user-admin="canManageSession"
        :level-options="levelOptions"
        :players="players"
        :current-club-id="currentClubId"
        :likha-url="likhaUrl"
        :refresh-club-members="refreshClubMembers"
        ref="addPlayerDialogRef"
      />

      <!-- Edit Player Dialog -->
      <EditPlayerDialog
        v-model="showEditPlayerDialog"
        :editing-player="editingPlayer"
        v-model:editPlayerName="editPlayerName"
        v-model:editPlayerLevel="editPlayerLevel"
        :has-name-conflict="hasNameConflict"
        :level-options="levelOptions"
        @save="savePlayerEdit"
      />

      <!-- Match Result Dialog -->
      <MatchResultDialog
        v-model="showMatchResultDialog"
        :current-match="currentMatch"
        v-model:teamAScore="teamAScore"
        v-model:teamBScore="teamBScore"
        :can-complete-match="canCompleteMatch"
        @complete="completeMatch"
      />

      <!-- Settings Dialog -->
      <SettingsDialog
        v-model="showSettingsDialog"
        v-model:settingsTab="settingsTab"
        v-model:queueReturnMethod="queueReturnMethod"
        v-model:autoSortQueue="autoSortQueue"
        v-model:queuePriorityMode="queuePriorityMode"
        v-model:matchmakingMode="matchmakingMode"
        v-model:availableCourts="availableCourts"
        v-model:autoAdvanceMatches="autoAdvanceMatches"
        v-model:ttsEnabled="ttsEnabled"
        v-model:duprOnly="duprOnly"
        v-model:duprPlusOnly="duprPlusOnly"
        v-model:scoreType="scoreType"
        v-model:editClubName="editClubName"
        v-model:editClubId="editClubId"
        v-model:clubSettingsSearch="clubSettingsSearch"
        v-model:clubSettingsSort="clubSettingsSort"
        :unread-club-feedback-count="unreadClubFeedbackCount"
        :is-current-user-admin="isCurrentUserAdmin"
        :queue-return-options="queueReturnOptions"
        :queue-priority-options="queuePriorityOptions"
        :matchmaking-mode-options="matchmakingModeOptions"
        :score-type-options="scoreTypeOptions"
        :dupr-exportable-matches="duprExportableMatches"
        :get-club-logo-url="getClubLogoUrl"
        :club-name="clubName"
        :edit-club-loading="editClubLoading"
        :admin-members="adminMembers"
        :moderator-members="moderatorMembers"
        :regular-members="regularMembers"
        :busy-member-ops="busyMemberOps"
        :admin-match-stats="adminMatchStats"
        :action-logs="MatchmakingApp.state.actionLogs"
        :club-feedback-loading="clubFeedbackLoading"
        :club-feedback="clubFeedback"
        @reset-games-played="resetGamesPlayed"
        @clear-matches="clearMatches"
        @clear-queue="clearQueue"
        @reset-session-data="resetSessionData"
        @export-dupr-csv="exportDuprCsv"
        @reset-all-data="resetAllData"
        @on-logo-selected="onLogoSelected"
        @save-club-details="saveClubDetails"
        @confirm-demote-admin="confirmDemoteAdmin"
        @confirm-promote-to-admin="confirmPromoteToAdmin"
        @confirm-demote-moderator="confirmDemoteModerator"
        @confirm-promote-to-moderator="confirmPromoteToModerator"
        @confirm-promote-moderator-to-admin="confirmPromoteModeratorToAdmin"
        @confirm-remove-member="confirmRemoveMember"
      />

      <!-- Player Report/Commend Dialog -->
      <PlayerReportDialog
        v-model="showPlayerReportDialog"
        :target-player="reportTargetPlayer"
        :current-user-id="currentUserId"
        :club-id="currentClubUUID"
        :initial-type="reportInitialType"
      />

      <!-- Manual Match Selection Dialog -->
      <ManualSelectionDialog
        v-model="showManualSelectionDialog"
        :match-type="matchType"
        :manual-selection-step="manualSelectionStep"
        :selected-players="selectedPlayers"
        v-model:manualTeam1="manualTeam1"
        v-model:manualTeam2="manualTeam2"
        :queue="queue"
        :is-player-selected="isPlayerSelected"
        :create-balanced-match="createBalancedMatch"
        @toggle-player="togglePlayerSelection"
        @cancel="cancelManualSelection"
        @proceed="proceedToTeamArrangement"
        @create="createManualMatchWithCourt"
        @back="
          () => {
            manualSelectionStep = 1;
            selectedForSwap = null;
            selectedForSwapTeam = null;
          }
        "
      />

      <!-- Match Edit Dialog -->
      <MatchEditDialog
        v-model="showMatchEditDialog"
        :manual-selection-step="manualSelectionStep"
        :current-match-type="currentMatchType"
        :selected-players="selectedPlayers"
        :available-queue-players="availableQueuePlayers"
        v-model:manualTeam1="manualTeam1"
        v-model:manualTeam2="manualTeam2"
        :create-balanced-match="createBalancedMatch"
        @remove-player="removePlayerFromEdit"
        @replace-player="replacePlayerInEdit"
        @add-player="addPlayerToEdit"
        @proceed-to-team-arrangement="proceedToTeamArrangement"
        @save-match-edit="saveMatchEdit"
        @go-back-to-step1="
          () => {
            manualSelectionStep = 1;
            selectedForSwap = null;
            selectedForSwapTeam = null;
          }
        "
      />

      <!-- Replace Player Dialog -->
      <ReplacePlayerDialog
        v-model="showReplacePlayerDialog"
        :player-to-replace-in-edit="playerToReplaceInEdit"
        :available-queue-players="availableQueuePlayers"
        @select="selectReplacementPlayer"
      />
    </template>

    <q-page-sticky position="bottom-left" :offset="[18, 18]">
      <q-btn round icon="person" color="accent" @click="goHome">
        <q-tooltip anchor="top middle" self="bottom middle" :offset="[8, 8]"
          >Profile</q-tooltip
        >
      </q-btn>
    </q-page-sticky>

    <q-page-sticky position="bottom-right" :offset="[18, 18]">
      <q-btn round icon="sports_esports" color="primary" @click="goPlay">
        <q-tooltip anchor="top middle" self="bottom middle" :offset="[8, 8]"
          >Play 3D Game</q-tooltip
        >
      </q-btn>
    </q-page-sticky>
  </q-page>
</template>

<script setup lang="ts">
import {
  MatchmakingApp,
  levelSeedRating,
  hasPremiumL1,
} from '../services/matchmaking';
import type { Player, CompletedMatch } from '../services/matchmaking';
import type { MatchMeta } from '../types/matchMeta';
import { readItems, readMe } from '@likha-erp/likha-sdk';
import { likhaClient, LIKHA_URL } from 'src/services/likhaClient';
import { playerJunctionsMatchMembers } from 'src/services/clubMembersMapper';
import { useAuth } from 'src/composables/useAuth';
import { useCloudSync } from '../composables/useCloudSync';
import { useClubData } from '../composables/useClubData';
import { usePayment } from '../composables/usePayment';
import { useProFeatures } from '../composables/useProFeatures';
import { useDeviceSettings } from 'src/composables/useDeviceSettings';

import { ref, computed, watch, onMounted, onUnmounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useQuasar, LocalStorage, copyToClipboard } from 'quasar';
import { useNotify } from 'src/composables/useNotify';
import { useWakeLock } from 'src/composables/useWakeLock';
import PlayerList from '../components/PlayerList.vue';
import PlayerReportDialog from '../components/PlayerReportDialog.vue';
import PayBanner from '../components/PayBanner.vue';
import EmptyState from '../components/EmptyState.vue';
import {
  getClubFeedback,
  type ClubFeedbackEntry,
} from '../services/playerReport';
import MatchCard from '../components/MatchCard.vue';
import MatchResult from '../components/MatchResult.vue';
import DuprLogo from '../components/DuprLogo.vue';
import MatchResultDialog from '../components/club/MatchResultDialog.vue';
import EditPlayerDialog from '../components/club/EditPlayerDialog.vue';
import ReplacePlayerDialog from '../components/club/ReplacePlayerDialog.vue';
import LeaderboardDialog from '../components/club/LeaderboardDialog.vue';
import AddPlayerDialog from '../components/club/AddPlayerDialog.vue';
import MatchEditDialog from '../components/club/MatchEditDialog.vue';
import ManualSelectionDialog from '../components/club/ManualSelectionDialog.vue';
import ClubHeader from '../components/club/ClubHeader.vue';
import ClubLayout from '../components/club/ClubLayout.vue';
import SettingsDialog from '../components/club/SettingsDialog.vue';
import QRCode from 'qrcode';
import {
  getRatingColor,
  getRatingCategory,
  LINK_PAIR_COLORS,
} from '../utils/playerHelpers';
import { computeMatchFilterCounts } from '../utils/matchCounts';
import { computeWinProbability } from '../services/matchmaking';
import { useMatchSettings } from '../composables/useMatchSettings';
import { useDupr } from '../composables/useDupr';
import { useClubMembers } from '../composables/useClubMembers';
import { useLeaderboard } from '../composables/useLeaderboard';
import { useDuoLeaderboard } from '../composables/useDuoLeaderboard';
import { rankClubPlayers } from 'src/utils/ratingReplay';
import { runClubRanking, runMatchesReplay } from 'src/utils/runLeaderboard';
import { fetchLeaderboardMatches } from 'src/utils/leaderboardFetch';
import { resolveAvatarUrl } from 'src/utils/playerHelpers';
import { compareWaitingMatches } from 'src/utils/matchOrdering';
import { PlayerProfile } from 'src/services/playerProfile';
import type { DirectusCompletedMatch } from 'src/services/playerProfile';
import { useAnnouncer } from '../composables/useAnnouncer';
import { usePlayerActions } from '../composables/usePlayerActions';
import { useDataManagement } from '../composables/useDataManagement';
import { useManualSelection } from '../composables/useManualSelection';
import { useMatchActions } from '../composables/useMatchActions';
import {
  clearSpeechQueue,
  isSpeaking,
  setAdminMode,
} from '../services/announcer';

// Player type

// Quasar instance for notifications
const $q = useQuasar();
useWakeLock();
const { notify } = useNotify();

// DUPR composable instance
const Dupr = useDupr();
// DUPR compliance — hides internal rating UI (chips, tier colors, score
// columns) when dupr_settings.hide_internal_rating is set by the partner.
const hideInternalRating = computed(() => Dupr.hideInternalRating);

// Map of matchId → match_key for DUPR submission (fetched from completed_match collection)
const completedMatchKeyMap = ref<Record<string, string>>({});

// DUPR submission map: match_key → status + error message
const duprSubmissionMap = computed(() => {
  const map: Record<string, { status: string; error: string | null }> = {};
  for (const s of Dupr.state.submissions) {
    map[s.match_key] = { status: s.status, error: s.error_message };
  }
  return map;
});

// Lazy stub for handleCustomAnnounce (wired from useAnnouncer composable later)
let handleCustomAnnounce: (match: {
  id: string;
  teamA: { firstName?: string; username: string }[];
  teamB: { firstName?: string; username: string }[];
  court?: number;
  status?: string;
}) => void = () => {};

// Shared auth helpers (logout + 401 handling) from the useAuth composable
const { handleAuthError } = useAuth();

// State: Players, Queue, and Matches
const players = computed(() =>
  Object.values(MatchmakingApp.state.players)
    .filter((p) => !p.deletedAt)
    .map((p) => ({
      ...p,
      name: p.username,
      linkedPartnerName: p.linkedTo
        ? MatchmakingApp.state.players[p.linkedTo]?.firstName || p.linkedTo
        : undefined,
      linkedPairColor: p.linkedTo
        ? linkedPairColors.value.colors.get(
            linkedPairColors.value.pairKey(p.username, p.linkedTo),
          )
        : undefined,
    })),
);

// Backfill display-only DUPR ratings for rostered players — chips show the
// real DUPR rating when hide_internal_rating hides the internal one.
watch(
  () =>
    players.value
      .map((p) => p.duprId)
      .filter(Boolean)
      .join(','),
  (ids) => {
    if (ids) void Dupr.ensureRatings(ids.split(','));
  },
  { immediate: true },
);

// Players who are queued or in a live match (waiting or in-progress).
const busyPlayers = computed(() => {
  const queued = new Set<string>();
  for (const q of MatchmakingApp.state.queues) {
    if (!q.deletedAt) queued.add(q.username);
  }
  const playing = new Set<string>();
  for (const m of MatchmakingApp.state.activeMatches) {
    if (m.deletedAt) continue;
    for (const u of [...m.teamA, ...m.teamB]) playing.add(u);
  }
  const busy = new Set([...queued, ...playing]);
  return { busy: busy.size, queued: queued.size, playing: playing.size };
});
const busyPlayersCount = computed(() => busyPlayers.value.busy);

// Player actions composable — extracted removePlayer, removeFromQueue, requeuePlayer, addAllPlayersToQueue
const {
  removePlayer,
  removeFromQueue,
  toggleQueueLock,
  requeuePlayer,
  addAllPlayersToQueue,
  pendingLinkUsername,
  togglePlayerLink,
  pickLinkPartner,
  pendingAvoidUsername,
  togglePlayerAvoid,
  managePlayerAvoids,
  pickAvoidTarget,
} = usePlayerActions({
  players,
  // Pair/avoid is admin-only + Pro — refs read lazily, safe to reference
  // the computeds declared further down (evaluated on user interaction).
  canUsePairAvoid: computed(
    () => isCurrentUserAdmin.value && !isClubSubscriptionExpired.value,
  ),
});

// Queue-row taps are intercepted while link-mode is armed — pickLinkPartner
// returns false when inactive so the tap stays a no-op, as before.
const onQueuePlayerClick = (player: Player) => {
  if (pickLinkPartner(player.username)) return;
  pickAvoidTarget(player.username);
};

// Avatar taps also act as partner/avoid picks while those modes are armed;
// otherwise they open the player report dialog as usual.
const onQueueAvatarClick = (player: Player) => {
  if (pickLinkPartner(player.username)) return;
  if (pickAvoidTarget(player.username)) return;
  openPlayerReportDialog(player);
};

// In the player list, if a player is in queue, the button acts as
// "Check out" (remove from queue) instead of deleting the player.
const handlePlayerRemove = (username: string) => {
  const isInQueue = MatchmakingApp.state.queues.some(
    (q) => !q.deletedAt && q.username === username,
  );
  if (isInQueue) {
    removeFromQueue(username);
  } else {
    removePlayer(username);
  }
};

// Assign a distinct color per linked pair (in link-creation order) so each duo
// is visually distinguishable at a glance — guaranteed unique for up to
// LINK_PAIR_COLORS.length simultaneous pairs.
const linkedPairColors = computed(() => {
  const pairKey = (a: string, b?: string) => (b ? [a, b].sort().join('|') : '');
  const pairFirstAt = new Map<string, number>();
  for (const p of Object.values(MatchmakingApp.state.players)) {
    if (!p.linkedTo) continue;
    const key = pairKey(p.username, p.linkedTo);
    const at = p.linkedAt ?? 0;
    const existing = pairFirstAt.get(key);
    if (existing === undefined || at < existing) pairFirstAt.set(key, at);
  }
  const ordered = [...pairFirstAt.entries()].sort((x, y) => x[1] - y[1]);
  const colors = new Map<string, string>();
  ordered.forEach(([key], i) =>
    colors.set(key, LINK_PAIR_COLORS[i % LINK_PAIR_COLORS.length]),
  );
  return { colors, pairKey };
});

// Index: target username → display names of everyone who avoids them.
const avoidedByMap = computed(() => {
  const map: Record<string, string[]> = {};
  for (const p of Object.values(MatchmakingApp.state.players)) {
    if (!p.avoids || p.deletedAt) continue;
    for (const t of Object.keys(p.avoids)) {
      (map[t] ??= []).push(p.firstName || p.username);
    }
  }
  return map;
});

const queue = computed(() => {
  const mapped = MatchmakingApp.state.queues
    .filter((q) => !q.deletedAt)
    .map((q) => {
      const p = MatchmakingApp.state.players[q.username];
      if (!p || p.deletedAt) return null;
      return {
        ...p,
        username: p.username,
        enteredAt: q.enteredAt,
        queueType: q.queueType,
        lockedAt: q.lockedAt,
        avoidSummary: p.avoids
          ? Object.keys(p.avoids)
              .map((t) => MatchmakingApp.state.players[t]?.firstName || t)
              .join(', ')
          : undefined,
        avoidedBy: avoidedByMap.value[p.username]?.join(', '),
        linkedPartnerName: p.linkedTo
          ? MatchmakingApp.state.players[p.linkedTo]?.firstName || p.linkedTo
          : undefined,
        linkedPairColor: p.linkedTo
          ? linkedPairColors.value.colors.get(
              linkedPairColors.value.pairKey(p.username, p.linkedTo),
            )
          : undefined,
        isInMatch: false, // Players in queue are not in matches (enforced by constraint)
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  if (autoSortQueue.value) {
    // Mirror the draft pipeline: linked pairs are one unit claiming the later
    // partner's position (grouped under the earlier partner's bracket), and
    // undraftable rows (locked / waiting-for-partner) sink to a dimmed group.
    type QueueRow = (typeof mapped)[number];
    interface QueueUnit {
      members: QueueRow[];
      queueType: string;
      enteredAt: number;
      maxPlayed: number;
      stalled: boolean;
    }

    const byName = new Map(mapped.map((m) => [m.username, m]));
    const inMatch = new Set(
      MatchmakingApp.state.activeMatches
        .filter((m) => !m.deletedAt)
        .flatMap((m) => [...m.teamA, ...m.teamB]),
    );
    const seen = new Set<string>();
    const units: QueueUnit[] = [];

    for (const m of mapped) {
      if (seen.has(m.username)) continue;
      const partner = m.linkedTo ? byName.get(m.linkedTo) : undefined;
      const mutual = !!partner && partner.linkedTo === m.username;
      const pairDraftable =
        mutual && !partner.lockedAt && !inMatch.has(partner.username);

      if (mutual && pairDraftable && !m.lockedAt) {
        seen.add(m.username);
        seen.add(partner.username);
        const members = [m, partner].sort((x, y) => x.enteredAt - y.enteredAt);
        units.push({
          members,
          queueType: members[0].queueType || 'GENERAL',
          enteredAt: members[members.length - 1].enteredAt,
          maxPlayed: Math.max(...members.map((x) => x.matchesPlayed || 0)),
          stalled: false,
        });
      } else {
        seen.add(m.username);
        units.push({
          members: [m],
          queueType: m.queueType || 'GENERAL',
          enteredAt: m.enteredAt,
          maxPlayed: m.matchesPlayed || 0,
          // Locked, or linked but the pair can't draft (partner absent/locked/
          // in a match) — sinks to the stalled group at the bottom.
          stalled: !!m.lockedAt || (!!m.linkedTo && !pairDraftable),
        });
      }
    }

    const typeOrder: Record<string, number> = {
      GENERAL: 0,
      WINNERS: 1,
      LOSERS: 2,
    };
    const prioByGames = queuePriorityMode.value === 'gamesPlayed';
    const unitSort = (a: QueueUnit, b: QueueUnit) => {
      const t = (typeOrder[a.queueType] ?? 2) - (typeOrder[b.queueType] ?? 2);
      if (t !== 0) return t;
      if (prioByGames && a.maxPlayed !== b.maxPlayed) {
        return a.maxPlayed - b.maxPlayed;
      }
      return a.enteredAt - b.enteredAt;
    };

    return [
      // Stalled rows first — locked / waiting-for-partner are the ones the
      // admin needs to see and act on.
      ...units.filter((u) => u.stalled).sort(unitSort),
      ...units.filter((u) => !u.stalled).sort(unitSort),
    ].flatMap((u) => u.members.map((m) => ({ ...m, isStalled: u.stalled })));
  }

  return mapped;
});
// Locked players stay visible in the queue but are skipped by auto-draft —
// draftability counts must use the unlocked subset only. Linked players also
// count only while their mutually-linked partner is queued and unlocked.
const unlockedQueueCount = computed(() => {
  const liveUnlocked = new Set(
    queue.value.filter((p) => !p.lockedAt).map((p) => p.username),
  );
  return queue.value.filter((p) => {
    if (p.lockedAt) return false;
    const mutual = p.linkedTo
      ? MatchmakingApp.state.players[p.linkedTo]?.linkedTo === p.username
      : false;
    const partner = mutual ? p.linkedTo : undefined;
    return partner === undefined || liveUnlocked.has(partner);
  }).length;
});
const matches = computed(() => {
  return MatchmakingApp.state.activeMatches
    .filter((m) => !m.deletedAt)
    .map((m, index) => {
      const teamA = m.teamA.map((u) => ({
        ...MatchmakingApp.state.players[u],
        username: u,
      }));
      const teamB = m.teamB.map((u) => ({
        ...MatchmakingApp.state.players[u],
        username: u,
      }));
      const stats = computeWinProbability(teamA, teamB);
      const row = {
        id: m.matchId,
        teamA,
        teamB,
        players: [...teamA, ...teamB],
        expectedDifference: stats.expectedDifference,
        winProbability: stats.teamA,
        status: m.status || 'in-progress',
        court: m.court,
        order: index + 1,
        // Deterministic fallback — never Date.now(): every client must sort
        // timestamp-less matches identically.
        createdAt: new Date(m.createdAt || m.updatedAt || 0),
        startedAt: m.startedAt ? new Date(m.startedAt) : undefined,
        queueSource: m.queueSource,
        generatedBy: m.generatedBy,
        editedBy: m.editedBy,
        scoredBy: m.scoredBy,
        cancelledBy: m.cancelledBy,
        matchmakingMode: m.matchmakingMode,
        generationType: m.generationType,
        isEdited: m.isEdited,
        editedAt: m.editedAt,
        originalMatchup: m.originalMatchup,
        originalTeamA: m.originalTeamA,
        originalTeamB: m.originalTeamB,
        oldestQueueEntryAt: m.oldestQueueEntryAt,
        minGamesPlayed: m.minGamesPlayed,
        updatedAt: m.updatedAt,
        teamAScore: undefined as number | undefined,
        teamBScore: undefined as number | undefined,
        completedAt: undefined as string | undefined,
        ratingApplied: undefined as boolean | undefined,
        ratingSkippedReason: undefined as
          | 'unrated_mode'
          | 'favorite_win_suppressed'
          | 'unlinked_players'
          | undefined,
      };
      return { ...row, meta: buildMatchMeta(row) };
    });
});

const duprExportableMatches = computed(() => {
  const resetAt = MatchmakingApp.state.completedMatchesResetAt ?? 0;
  return MatchmakingApp.state.completedMatches.filter(
    (m) => m.completedAt > resetAt,
  );
});

/**
 * Completed matches that could still be submitted to DUPR: every player has
 * a DUPR ID and the match isn't already submitted/deleted. Used to warn
 * before destructive ops that would lose them.
 */
const duprPendingSubmitMatches = computed(() =>
  duprExportableMatches.value.filter(
    (m) =>
      isMatchDuprReady(m) &&
      getDuprStatus(m.matchId) !== 'submitted' &&
      getDuprStatus(m.matchId) !== 'deleted',
  ),
);

/**
 * Fetch completed_match records from Directus to map matchId → match_key.
 * Also fetches DUPR submission statuses for the current club.
 */
async function fetchCompletedMatchKeys() {
  if (!currentClubUUID.value) return;
  try {
    const matches = (await likhaClient.request(
      readItems('completed_match', {
        filter: { club: { _eq: currentClubUUID.value } },
        fields: ['match_key', 'match_id'],
        limit: 500,
        sort: ['-completed_at'],
      }),
    )) as { match_key: string; match_id: string }[];

    const map: Record<string, string> = {};
    for (const m of matches) {
      if (m.match_id) map[m.match_id] = m.match_key;
    }
    completedMatchKeyMap.value = map;
  } catch (err) {
    console.warn('[DUPR] Failed to fetch completed match keys:', err);
  }
}

/**
 * Get the match_key for a completed match by its matchId.
 */
function getMatchKey(matchId: string): string | null {
  return completedMatchKeyMap.value[matchId] || null;
}

/**
 * Check if all players in a completed match have DUPR IDs.
 * The snapshot duprId is captured at completion time; a player who connected
 * DUPR afterwards is still ready, so fall back to the live roster.
 */
function isMatchDuprReady(match: {
  teamA?: { username?: string; userId?: string; duprId?: string }[];
  teamB?: { username?: string; userId?: string; duprId?: string }[];
}): boolean {
  const all = [...(match.teamA || []), ...(match.teamB || [])];
  return (
    all.length > 0 &&
    all.every((p) => {
      if (p.duprId) return true;
      const roster = p.username
        ? MatchmakingApp.state.players[p.username]
        : undefined;
      const live =
        roster && (!p.userId || roster.userId === p.userId)
          ? roster
          : Object.values(MatchmakingApp.state.players).find(
              (r) => p.userId && r.userId === p.userId,
            );
      return !!live?.duprId;
    })
  );
}

/**
 * Get DUPR submission status for a completed match by its matchId.
 */
function getDuprStatus(matchId: string): string | null {
  const key = getMatchKey(matchId);
  if (!key) return null;
  return duprSubmissionMap.value[key]?.status || null;
}

/**
 * Get DUPR submission error for a completed match by its matchId.
 */
function getDuprError(matchId: string): string | null {
  const key = getMatchKey(matchId);
  if (!key) return null;
  return duprSubmissionMap.value[key]?.error || null;
}

/**
 * Builds the stable `meta` prop object consumed by MatchMetaChips (via
 * MatchCard / MatchResult). Called once per view-model row inside the list
 * computeds so the prop keeps identity across parent re-renders — the old
 * inline `:meta="{...}"` template literals allocated a fresh object every
 * render, forcing every visible row to re-render on any state mutation.
 * `duprMatchId` is only passed for completed matches (the only rows that can
 * carry DUPR submission state); omitting it keeps the active/cancelled VMs
 * free of completedMatchKeyMap/duprSubmissionMap dependencies.
 */
function buildMatchMeta(row: MatchMeta, duprMatchId?: string): MatchMeta {
  const meta: MatchMeta = {
    generatedBy: row.generatedBy,
    editedBy: row.editedBy,
    scoredBy: row.scoredBy,
    cancelledBy: row.cancelledBy,
    matchmakingMode: row.matchmakingMode,
    generationType: row.generationType,
    isEdited: row.isEdited,
    editedAt: row.editedAt,
    originalMatchup: row.originalMatchup,
    originalTeamA: row.originalTeamA,
    originalTeamB: row.originalTeamB,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    ratingApplied: row.ratingApplied,
    ratingSkippedReason: row.ratingSkippedReason,
  };
  if (duprMatchId) {
    meta.duprStatus = getDuprStatus(duprMatchId);
    meta.duprError = getDuprError(duprMatchId);
  }
  return meta;
}

/**
 * Submit a single completed match to DUPR.
 */
async function handleSubmitSingleDupr(matchId: string) {
  const matchKey = getMatchKey(matchId);
  if (!matchKey) {
    notify({ color: 'negative', message: 'Match not synced to server yet' });
    return;
  }
  if (!currentClubUUID.value || !currentUserId.value) {
    notify({ color: 'negative', message: 'Club or user not loaded' });
    return;
  }

  $q.dialog({
    title: 'Submit to DUPR',
    message:
      'Submit this match to DUPR?<br><br>' +
      'This will send the match results to DUPR for rating calculation.',
    html: true,
    prompt: {
      model: '',
      type: 'text',
      label: `Type "${currentClubId.value}" to confirm`,
      outlined: true,
      isValid: (val) => val.trim() === currentClubId.value,
    },
    cancel: { label: 'Cancel', color: 'grey', flat: true },
    ok: { label: 'Submit', color: 'primary', icon: 'cloud_upload' },
    persistent: true,
  }).onOk(async () => {
    const result = await Dupr.submitMatches(
      [matchKey],
      currentClubUUID.value!,
      currentUserId.value,
    );

    if (result) {
      const submittedCount = result.submitted ?? 0;
      const first = result.results?.[0];
      if (submittedCount > 0) {
        notify({ color: 'positive', message: 'Match submitted to DUPR' });
      } else {
        const err =
          first?.error || 'Submission failed — no result returned by DUPR';
        notify({ color: 'warning', message: err });
      }
    } else {
      notify({
        color: 'negative',
        message: Dupr.state.error || 'Failed to submit to DUPR',
      });
    }
  });
}

/**
 * Correct a submitted match's score on DUPR.
 * The corrected score is pushed via the update flow and the local completed
 * match record is updated so display and DUPR stay in sync.
 */
const showDuprCorrectDialog = ref(false);
const duprCorrectLoading = ref(false);
const duprCorrectMatchId = ref<string | null>(null);
const duprCorrectNames = ref({ a: 'Team A', b: 'Team B' });
const duprCorrectA = ref<number | null>(null);
const duprCorrectB = ref<number | null>(null);

function openDuprCorrect(match: {
  id: string;
  teamA?: { firstName?: string; username?: string }[];
  teamB?: { firstName?: string; username?: string }[];
  teamAScore?: number;
  teamBScore?: number;
}) {
  const teamName = (t?: { firstName?: string; username?: string }[]) =>
    (t || []).map((p) => p.firstName || p.username).join(' & ') || 'Team';
  duprCorrectMatchId.value = match.id;
  duprCorrectNames.value = {
    a: teamName(match.teamA),
    b: teamName(match.teamB),
  };
  duprCorrectA.value = match.teamAScore ?? 0;
  duprCorrectB.value = match.teamBScore ?? 0;
  showDuprCorrectDialog.value = true;
}

async function handleCorrectDuprScore() {
  const matchId = duprCorrectMatchId.value;
  if (!matchId) return;
  const scoreA = Number(duprCorrectA.value);
  const scoreB = Number(duprCorrectB.value);
  if (scoreA === scoreB) {
    notify({ color: 'warning', message: 'Tied scores are not allowed' });
    return;
  }
  const matchKey = getMatchKey(matchId);
  if (!matchKey || !currentClubUUID.value) {
    notify({ color: 'negative', message: 'Match not synced to server yet' });
    return;
  }

  duprCorrectLoading.value = true;
  try {
    // Pass the corrected match as an override so the flow doesn't depend on
    // the completed_match row having synced yet.
    const cm = MatchmakingApp.state.completedMatches.find(
      (m) => m.matchId === matchId,
    );
    const override = cm
      ? {
          teamA: cm.teamA,
          teamB: cm.teamB,
          teamAScore: scoreA,
          teamBScore: scoreB,
          completedAt: cm.completedAt,
          matchType: cm.matchType,
        }
      : { teamAScore: scoreA, teamBScore: scoreB };

    const res = await Dupr.updateMatch(
      matchKey,
      currentClubUUID.value!,
      override,
    );

    if (res && res.status === 'submitted') {
      if (cm) {
        cm.teamAScore = scoreA;
        cm.teamBScore = scoreB;
        cm.updatedAt = Date.now();
        MatchmakingApp.persist();
      }
      notify({ color: 'positive', message: 'Corrected score sent to DUPR' });
      showDuprCorrectDialog.value = false;
    } else {
      notify({
        color: 'negative',
        message: res?.error || 'DUPR update failed — please try again',
      });
    }
    await Dupr.fetchSubmissions(currentClubUUID.value);
  } finally {
    duprCorrectLoading.value = false;
  }
}

/**
 * Remove a submitted match from DUPR (e.g. the match was voided).
 */
async function handleDeleteDupr(matchId: string) {
  const matchKey = getMatchKey(matchId);
  if (!matchKey || !currentClubUUID.value) {
    notify({ color: 'negative', message: 'Match not synced to server yet' });
    return;
  }

  $q.dialog({
    title: 'Remove from DUPR',
    message:
      'Delete this match from DUPR? The submitted result and its rating ' +
      'impact will be removed. This cannot be undone.',
    cancel: { label: 'Cancel', color: 'grey', flat: true },
    ok: { label: 'Remove from DUPR', color: 'negative', icon: 'delete' },
    persistent: true,
  }).onOk(async () => {
    const res = await Dupr.deleteMatch(matchKey, currentClubUUID.value!);
    if (res && res.status === 'deleted') {
      notify({ color: 'positive', message: 'Match removed from DUPR' });
    } else if (res && res.status === 'not_submitted') {
      notify({ color: 'info', message: 'Match was never submitted to DUPR' });
    } else {
      notify({
        color: 'negative',
        message: res?.error || 'DUPR delete failed — please try again',
      });
    }
    await Dupr.fetchSubmissions(currentClubUUID.value!);
  });
}

/**
 * Reactivate a match that was deleted on DUPR (restores it — deleted
 * identifiers can't be resubmitted, they must be reactivated).
 */
async function handleReactivateDupr(matchId: string) {
  const matchKey = getMatchKey(matchId);
  if (!matchKey || !currentClubUUID.value) {
    notify({ color: 'negative', message: 'Match not synced to server yet' });
    return;
  }

  $q.dialog({
    title: 'Restore on DUPR',
    message:
      'Reactivate this match on DUPR? The previously deleted match will be ' +
      'restored along with its rating impact.',
    cancel: { label: 'Cancel', color: 'grey', flat: true },
    ok: { label: 'Restore', color: 'primary', icon: 'restore' },
    persistent: true,
  }).onOk(async () => {
    const res = await Dupr.reactivateMatch(matchKey, currentClubUUID.value!);
    if (res && res.status === 'submitted') {
      notify({ color: 'positive', message: 'Match restored on DUPR' });
    } else {
      notify({
        color: 'negative',
        message: res?.error || 'DUPR reactivate failed — please try again',
      });
    }
    await Dupr.fetchSubmissions(currentClubUUID.value!);
  });
}

/**
 * Submit all completed matches to DUPR in bulk.
 */
async function handleSubmitAllDupr() {
  const exportable = duprExportableMatches.value;
  if (exportable.length === 0) {
    notify({ color: 'info', message: 'No completed matches to submit' });
    return;
  }
  if (!currentClubUUID.value || !currentUserId.value) {
    notify({ color: 'negative', message: 'Club or user not loaded' });
    return;
  }

  const matchKeys: string[] = [];
  let skippedNotReady = 0;
  let skippedSubmitted = 0;
  for (const m of exportable) {
    const key = getMatchKey(m.matchId);
    if (!key) continue;
    const status = duprSubmissionMap.value[key]?.status;
    if (status === 'submitted' || status === 'deleted') {
      skippedSubmitted++;
      continue;
    }
    if (!isMatchDuprReady(m)) {
      skippedNotReady++;
      continue;
    }
    matchKeys.push(key);
  }

  if (matchKeys.length === 0) {
    const parts: string[] = [];
    if (skippedSubmitted) parts.push(`${skippedSubmitted} already submitted`);
    if (skippedNotReady)
      parts.push(`${skippedNotReady} missing DUPR-connected players`);
    notify({
      color: 'info',
      message:
        'Nothing to submit' +
        (parts.length ? ` (${parts.join(', ')})` : ' — no synced matches'),
    });
    return;
  }

  const skippedNote =
    skippedNotReady || skippedSubmitted
      ? `<br><br>${[
          skippedSubmitted ? `${skippedSubmitted} already submitted` : '',
          skippedNotReady ? `${skippedNotReady} missing DUPR players` : '',
        ]
          .filter(Boolean)
          .join(', ')} will be skipped.`
      : '';

  $q.dialog({
    title: 'Submit to DUPR',
    message:
      `Submit ${matchKeys.length} completed match(es) to DUPR?<br><br>` +
      'This will send all completed match results to DUPR for rating calculation.' +
      skippedNote,
    html: true,
    prompt: {
      model: '',
      type: 'text',
      label: `Type "${currentClubId.value}" to confirm`,
      outlined: true,
      isValid: (val) => val.trim() === currentClubId.value,
    },
    cancel: { label: 'Cancel', color: 'grey', flat: true },
    ok: { label: 'Submit All', color: 'primary', icon: 'cloud_upload' },
    persistent: true,
  }).onOk(async () => {
    const result = await Dupr.submitMatches(
      matchKeys,
      currentClubUUID.value!,
      currentUserId.value,
    );

    if (result) {
      const successCount = result.submitted ?? 0;
      const failedCount = result.failed ?? 0;
      if (successCount === 0 && failedCount === 0) {
        notify({
          color: 'warning',
          message: 'No result returned by DUPR — check submission status',
        });
      } else if (failedCount === 0) {
        notify({
          color: 'positive',
          message: `Submitted ${successCount} match(es) to DUPR`,
        });
      } else {
        notify({
          color: 'warning',
          message: `Submitted ${successCount}, failed ${failedCount}`,
        });
      }
    } else {
      notify({
        color: 'negative',
        message: Dupr.state.error || 'Failed to submit to DUPR',
      });
    }
  });
}

const _adminMatchStats = ref<
  Record<
    string,
    {
      total: number;
      auto: number;
      manual: number;
      edited: number;
      scored: number;
      cancelled: number;
      checkIns: number;
      checkOuts: number;
      playerRemovals: number;
    }
  >
>({});
const adminMatchStats = computed(() => _adminMatchStats.value);

const teamAScore = ref<number>(0);
const teamBScore = ref<number>(0);

const canCompleteMatch = computed(() => {
  if (!currentMatchId.value) return false;
  const match = matches.value.find((m) => m.id === currentMatchId.value);
  if (!match || match.status !== 'in-progress') return false;
  const a = Number(teamAScore.value) || 0;
  const b = Number(teamBScore.value) || 0;
  if (Number.isNaN(a) || Number.isNaN(b)) return false;
  if (a < 0 || b < 0) return false;
  if (a === b) return false;
  return true;
});

// Per-device settings: personal preferences stored in LocalStorage only (not cloud-synced).
// Extracted to src/composables/useDeviceSettings.ts for shared access with announcer.ts.
const { deviceSettings, saveDeviceSettings } = useDeviceSettings();

// Lazy stubs for forward references needed by useMatchSettings
// (real implementations are assigned later in the script)
let _isCourtAvailable: (court: number) => boolean = () => true;
let _autoAdvanceNextMatchForCourt: (court?: number) => void = () => {};
const _isClubSubscriptionExpired = ref(false);

// Match settings composable — extracted from inline computed get/set proxies
const {
  availableCourts,
  autoAdvanceMatches,
  ttsEnabled,
  matchType,
  queueReturnMethod,
  queuePriorityMode,
  matchmakingMode,
  allStarSortDirection,
  autoSortQueue,
  duprOnly,
  duprPlusOnly,
  scoreType,
  sortBy,
  matchesFilterBy,
  levelOptions,
  matchTypeOptions,
  scoreTypeOptions,
  sortOptions,
  matchesFilterOptions,
  queueReturnOptions,
  queuePriorityOptions,
  matchmakingModeOptions,
} = useMatchSettings({
  deviceSettings,
  saveDeviceSettings,
  isClubSubscriptionExpired: computed(() => _isClubSubscriptionExpired.value),
  autoAdvanceMatchesRef: computed(() => autoAdvanceMatches.value),
  matches,
  isCourtAvailable: (c: number) => _isCourtAvailable(c),
  autoAdvanceNextMatchForCourt: (c?: number) =>
    _autoAdvanceNextMatchForCourt(c),
});

// Route and Club state
const route = useRoute();
const router = useRouter();
const isOpenPlay = computed(() => route.path === '/openplay');
const { paymentLoading, fetchPaymentSettings, callPayment } = usePayment();
const { isPaymentExpired } = useProFeatures();

// Current user and club membership
const currentUserId = ref<string>('');

const clubSettingsSearch = ref('');
const clubSettingsSort = ref<
  'nameAsc' | 'nameDesc' | 'ratingDesc' | 'ratingAsc'
>('nameAsc');

// isCurrentUserAdmin is declared after useClubData (needs clubMembers)

// Dynamic max-height for queue list: taller when match-type + buttons are hidden
const queueMaxHeightDesktop = computed(() =>
  canManageSession.value ? 'calc(100vh - 480px)' : 'calc(100vh - 340px)',
);
const queueMaxHeightMobile = computed(() =>
  canManageSession.value ? 'calc(100vh - 460px)' : 'calc(100vh - 300px)',
);

const goHome = () => {
  router.push('/');
};

const goPlay = () => {
  router.push('/play');
};

// Club QR Code dialog state
const showClubQrDialog = ref(false);
const clubQrCodeDataUrl = ref('');

const copyClubLink = async () => {
  const shareUrl = `${window.location.origin}?r=${encodeURIComponent(route.path)}`;
  if (navigator.share) {
    try {
      await navigator.share({
        title: clubName.value || 'DinkMatch Club',
        text: `Join ${clubName.value || 'our club'} on DinkMatch!`,
        url: shareUrl,
      });
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        console.warn('Share failed:', err);
      }
    }
    return;
  }
  copyToClipboard(shareUrl)
    .then(() => {
      $q.notify({
        color: 'positive',
        message: 'Club link copied!',
        icon: 'check_circle',
        timeout: 1500,
      });
    })
    .catch(() => {
      $q.notify({
        color: 'negative',
        message: 'Failed to copy link',
        icon: 'error',
        timeout: 1500,
      });
    });
};

const openClubQrDialog = async () => {
  const shareUrl = `${window.location.origin}?r=${encodeURIComponent(route.path)}`;
  try {
    clubQrCodeDataUrl.value = await QRCode.toDataURL(shareUrl, {
      width: 280,
      margin: 2,
    });
    showClubQrDialog.value = true;
  } catch {
    $q.notify({
      color: 'negative',
      message: 'Failed to generate QR code',
      icon: 'error',
      timeout: 1500,
    });
  }
};

const copyClubLinkToClipboard = () => {
  const shareUrl = `${window.location.origin}?r=${encodeURIComponent(route.path)}`;
  copyToClipboard(shareUrl)
    .then(() => {
      $q.notify({
        color: 'positive',
        message: 'Club link copied!',
        icon: 'check_circle',
        timeout: 1500,
      });
    })
    .catch(() => {
      $q.notify({
        color: 'negative',
        message: 'Failed to copy link',
        icon: 'error',
        timeout: 1500,
      });
    });
};

// Initialize Likha client from environment or localStorage
const likhaUrl = ref(localStorage.getItem('likhaUrl') || LIKHA_URL);
const likhaToken = ref(localStorage.getItem('likhaToken') || '');

// Cloud sync — timestamp helpers kept here (shared by loadClubData and composable)
const lastSyncedServerTimestamp = ref(0);
const getLastSyncedKey = (clubId: string) => `last_synced_ts_${clubId}`;
const loadLastSyncedTimestamp = (clubId: string) => {
  const saved = LocalStorage.getItem(getLastSyncedKey(clubId)) as number | null;
  return saved || 0;
};
const saveLastSyncedTimestamp = (clubId: string, ts: number) => {
  LocalStorage.set(getLastSyncedKey(clubId), ts);
};

// Commit-order token: server row's date_updated of the newest club commit
// whose appState this device has incorporated. Unlike lastModified (the
// writer's client clock), date_updated is stamped by Directus in commit
// order - the only trustworthy "latest wins" ordering key.
const lastAppliedCommitTs = ref(0);
const getLastAppliedKey = (clubId: string) =>
  `last_applied_commit_ts_${clubId}`;
const loadLastAppliedCommitTs = (clubId: string) => {
  const saved = LocalStorage.getItem(getLastAppliedKey(clubId)) as
    | number
    | null;
  return saved || 0;
};
const saveLastAppliedCommitTs = (clubId: string, ts: number) => {
  LocalStorage.set(getLastAppliedKey(clubId), ts);
};

// Lazy wrapper for refreshPlayerRatings — breaks circular dependency
// (composable needs refreshPlayerRatings, refreshPlayerRatings needs isOnline from composable)
let _refreshPlayerRatings: () => Promise<void> = async () => {};
const refreshPlayerRatingsLazy = () => _refreshPlayerRatings();

// Lazy wrapper for refreshClubMembers — useCloudSync is created before the
// members composable, but realtime events only fire after setup completes.
let _refreshClubMembers: () => Promise<void> = async () => {};
const refreshClubMembersLazy = () => _refreshClubMembers();

// Lazy getter for dataFetchBar — breaks useClubData/useCloudSync circular dependency
let getDataFetchBar: () =>
  | { start: () => void; stop: () => void }
  | undefined
  | null = () => undefined;

// Lazy setter for club switch guard — breaks useClubData/useCloudSync circular dependency
let setClubSwitchInProgressFn: (value: boolean) => void = () => {};

// Club data composable — manages club refs, loadClubData, cache, and club editing.
const {
  currentClubId,
  currentClubUUID,
  clubName,
  getClubLogoUrl,
  editClubName,
  editClubId,
  editClubLoading,
  clubLoadingState,
  clubStatus,
  clubErrorMessage,
  isCurrentUserMember,
  clubAdminIds,
  clubModeratorIds,
  clubMembers,
  loadClubData,
  populateEditClubFields,
  refreshClubInfo,
  onLogoSelected,
  saveClubDetails,
  handleJoinClub,
} = useClubData({
  likhaUrl,
  currentUserId,
  isOpenPlay,
  getDataFetchBar,
  lastSyncedServerTimestamp,
  saveLastSyncedTimestamp,
  lastAppliedCommitTs,
  saveLastAppliedCommitTs,
  setClubSwitchInProgress: (v: boolean) => setClubSwitchInProgressFn(v),
  stopRealtime: () => stopRealtimeFn(),
});

const currentUserName = computed(() => {
  const member = clubMembers.value.find((m) => m.id === currentUserId.value);
  return (
    member?.firstName || member?.username || currentUserId.value || 'Unknown'
  );
});

// Cloud sync composable — manages isOnline, hasPendingCloudSync, performCloudSync,
// realtime subscriptions, online/offline/visibility handlers, and onStateChange wiring.
const {
  isOnline,
  syncAjaxBar,
  dataFetchBar,
  setClubSwitchInProgress,
  performCloudSync,
  startRealtime,
  stopRealtime,
  doResumeSync,
} = useCloudSync({
  currentClubUUID,
  currentClubId,
  clubAdminIds,
  clubModeratorIds,
  clubMembers,
  currentUserId,
  isOpenPlay,
  likhaUrl,
  loadClubData: (clubId: string) => loadClubData(clubId),
  refreshClubMembers: refreshClubMembersLazy,
  refreshPlayerRatings: refreshPlayerRatingsLazy,
  router,
  lastSyncedServerTimestamp,
  saveLastSyncedTimestamp,
  lastAppliedCommitTs,
  saveLastAppliedCommitTs,
});

getDataFetchBar = () => dataFetchBar.value;
setClubSwitchInProgressFn = setClubSwitchInProgress;
let stopRealtimeFn: () => void = () => {};
stopRealtimeFn = stopRealtime;

const isCurrentUserAdmin = computed(() => {
  if (isOpenPlay.value) return true;
  return clubMembers.value.some(
    (m) => m.id === currentUserId.value && m.isAdmin,
  );
});
watch(isCurrentUserAdmin, (val) => setAdminMode(val), { immediate: true });

// Open Play has no club context. ClubPage is NOT remounted between
// /club/:id and /openplay (same component, no router-view key), so the
// singleton state would otherwise keep the previous club's identity and
// matches drafted/scored here would be stamped `club: <realClubUUID>` —
// which the cross-club guards then treat as legitimately belonging to
// that club. Clear the persisted identity (stamps new matches + picks the
// per-club LS key) and the live refs (sync/realtime/DUPR guards, plus the
// completeMatch clubUUID re-stamp in useMatchActions). Realtime is stopped
// first so its coalesced flush still lands under the old club's key.
watch(
  isOpenPlay,
  (open) => {
    if (!open) return;
    stopRealtimeFn();
    MatchmakingApp.state.clubId = '';
    MatchmakingApp.state.clubUUID = '';
    currentClubId.value = '';
    currentClubUUID.value = '';
  },
  { immediate: true },
);

// match_key rows are written server-side: debounced appState push → club
// PATCH → "Match" event flow → completed_match row. Fetching right after a
// completion races that pipeline, so retry until every completed match
// resolves to a key (or attempts run out — a genuinely failed flow row
// stops after ~24s instead of spinning forever).
let matchKeyRetryTimer: ReturnType<typeof setTimeout> | null = null;
async function fetchKeysUntilMapped(attemptsLeft = 6) {
  const hasPending = () =>
    MatchmakingApp.state.completedMatches.some(
      (m) => !completedMatchKeyMap.value[m.matchId],
    );
  // Skip the GET entirely when nothing is unmapped — previously this
  // fetched first and checked after, costing every client one
  // completed_match read per match completion for nothing.
  if (!hasPending()) return;
  await fetchCompletedMatchKeys();
  // The retry loop only pays off for DUPR submitters (admins) — members
  // keep the single best-effort fetch above for status chips.
  if (hasPending() && attemptsLeft > 0 && isCurrentUserAdmin.value) {
    if (matchKeyRetryTimer) clearTimeout(matchKeyRetryTimer);
    matchKeyRetryTimer = setTimeout(
      () => void fetchKeysUntilMapped(attemptsLeft - 1),
      4000,
    );
  }
}

// Refresh match_id → match_key map when new completed matches appear —
// otherwise submit stays disabled for matches finished this session.
// refreshPlayerRatings rehydrates roster duprId too, so a player who
// connected DUPR mid-session (on any device) is ready by the next match.
watch(
  () => MatchmakingApp.state.completedMatches.length,
  () => {
    leaderboardFetchedAt.value = {};
    void fetchKeysUntilMapped();
    void refreshPlayerRatings();
  },
);

// Devices coming back from sleep/offline may have missed realtime events —
// refetch server-owned DUPR data so every device converges to the same state.
watch(isOnline, (online, wasOnline) => {
  if (online && wasOnline === false && currentClubUUID.value) {
    void fetchKeysUntilMapped();
    void Dupr.fetchSubmissions(currentClubUUID.value);
    void Dupr.startSubmissionRealtime(currentClubUUID.value);
  }
});

// Clear per-club UI state when switching clubs to prevent data contamination
watch(currentClubId, () => {
  completedMatchKeyMap.value = {};
  Dupr.state.submissions = [];
  Dupr.stopSubmissionRealtime();
  clubSettingsSearch.value = '';
  showClubQrDialog.value = false;
  clubQrCodeDataUrl.value = '';
  _isClubSubscriptionExpired.value = false;
  _adminMatchStats.value = {};
  duoLeaderboard.value = [];
});

const isCurrentUserModerator = computed(() => {
  if (isOpenPlay.value) return false;
  return !!clubMembers.value.find(
    (m) => m.id === currentUserId.value && m.isModerator,
  );
});
const canManageSession = computed(
  () => isCurrentUserAdmin.value || isCurrentUserModerator.value,
);
const userRole = computed<'admin' | 'moderator' | null>(() => {
  if (isCurrentUserAdmin.value) return 'admin';
  if (isCurrentUserModerator.value) return 'moderator';
  return null;
});

const isClubSubscriptionExpired = computed(
  () => !isOpenPlay.value && clubStatus.value !== 'published',
);
watch(
  isClubSubscriptionExpired,
  (val) => {
    _isClubSubscriptionExpired.value = val;
  },
  { immediate: true },
);

// Club members composable — extracted member filtering, stats, and management
const {
  adminMembers,
  moderatorMembers,
  regularMembers,
  adminMatchStats: _adminMatchStatsComputed,
  confirmDemoteAdmin,
  confirmPromoteToAdmin,
  confirmDemoteModerator,
  confirmPromoteToModerator,
  confirmPromoteModeratorToAdmin,
  confirmRemoveMember,
  refreshClubMembers,
  busyMemberOps,
} = useClubMembers({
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
});
_refreshClubMembers = refreshClubMembers;

// Leaderboard composable — extracted fetch/cache logic
const {
  clubLeaderboard,
  clubLeaderboardLoading,
  fetchClubLeaderboard,
  includeNonCompetitive,
} = useLeaderboard({
  currentClubUUID,
  clubMembers,
});

// Duo leaderboard — Best Duo tab
const { duoLeaderboard, duoLeaderboardLoading, fetchDuoLeaderboard } =
  useDuoLeaderboard({
    currentClubUUID,
    includeNonCompetitive,
  });

// Global leaderboard — same replay engine but no club filter.
// Fetched lazily when the user switches to the Global tab.
const globalLeaderboard = ref<
  Array<{
    username?: string;
    firstName?: string;
    lastName?: string;
    avatar?: string;
    rating: number;
    score?: number;
    games?: number;
    wins?: number;
    losses?: number;
    winRate?: number;
    lastClub?: string;
    lastClubId?: string;
  }>
>([]);
const globalLeaderboardLoading = ref(false);
const globalLeaderboardFetched = ref(false);

const GLOBAL_LB_CACHE_KEY = 'global_leaderboard_v2';

const loadCachedGlobalLeaderboard = () => {
  try {
    const raw = LocalStorage.getItem(GLOBAL_LB_CACHE_KEY) as {
      data: typeof globalLeaderboard.value;
      timestamp: number;
    } | null;
    if (!raw?.data) return false;
    globalLeaderboard.value = raw.data;
    return true;
  } catch {
    return false;
  }
};

const saveCachedGlobalLeaderboard = () => {
  LocalStorage.set(GLOBAL_LB_CACHE_KEY, {
    data: globalLeaderboard.value,
    timestamp: Date.now(),
  });
};

const fetchGlobalLeaderboard = async () => {
  if (globalLeaderboardLoading.value) return;
  const hasCache = loadCachedGlobalLeaderboard();
  if (globalLeaderboardFetched.value) return;
  // Only show loading spinner if no cached data to show
  globalLeaderboardLoading.value = !hasCache;
  try {
    // Global leaderboard — last 30 days across all clubs
    const matches = await fetchLeaderboardMatches();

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

    // Heavy replay runs off the main thread (Web Worker with inline
    // fallback in runLeaderboard.ts). The 'club' job is the same ranking
    // pipeline the club tab uses — the algorithm is club-agnostic, only
    // the match set and post-filters differ. toRankedInputs inside the
    // worker is a superset of the old inline mapping (adds `name`, which
    // neither the userId identity key nor the output map below reads), and
    // non-competitive modes are already excluded above, so the
    // includeNonCompetitive flag cannot change the result either way.
    const replayed = await runClubRanking(
      competitiveMatches,
      includeNonCompetitive.value,
    );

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

    // Resolve club UUIDs to names; if the role can't read other clubs,
    // entries fall back to the raw ID below. Long names collapse to an
    // acronym (initials) so the row caption stays compact.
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
          avatar: resolveAvatarUrl(p.avatar),
          score: p.rating,
          wins: p.wins,
          losses: p.losses,
          games: p.matchesPlayed,
          winRate: p.matchesPlayed > 0 ? (p.wins / p.matchesPlayed) * 100 : 0,
          lastClubId,
          // Club name (abbreviated when long); clubId or UUID as fallback.
          lastClub: lastClubUuid ? (lastClubName ?? lastClubId) : undefined,
        };
      });
    globalLeaderboardFetched.value = true;
    saveCachedGlobalLeaderboard();
  } catch (err) {
    console.error('Failed to fetch global leaderboard:', err);
  } finally {
    globalLeaderboardLoading.value = false;
  }
};

// My Matches leaderboard — replays the current user's matches within this
// club only. Shows top 10 + the current user (same as profile's "From
// Matches" tab, but filtered to the current club).
const myMatchesLeaderboard = ref<
  Array<{
    username?: string;
    firstName?: string;
    lastName?: string;
    avatar?: string;
    rating: number;
    score?: number;
    games?: number;
    wins?: number;
    losses?: number;
    winRate?: number;
  }>
>([]);
const myMatchesLoading = ref(false);
const myMatchesFetched = ref(false);

const getMyMatchesCacheKey = () =>
  `my_matches_leaderboard_v1_${currentClubUUID.value}_${currentUserId.value}`;

const loadCachedMyMatches = () => {
  try {
    const raw = LocalStorage.getItem(getMyMatchesCacheKey()) as {
      data: typeof myMatchesLeaderboard.value;
      timestamp: number;
    } | null;
    if (!raw?.data) return false;
    myMatchesLeaderboard.value = raw.data;
    return true;
  } catch {
    return false;
  }
};

const saveCachedMyMatches = () => {
  LocalStorage.set(getMyMatchesCacheKey(), {
    data: myMatchesLeaderboard.value,
    timestamp: Date.now(),
  });
};

const fetchMyMatchesLeaderboard = async () => {
  if (myMatchesLoading.value) return;
  const hasCache = loadCachedMyMatches();
  if (myMatchesFetched.value) return;
  if (!currentClubUUID.value || !currentUserId.value) return;

  // Only show loading spinner if no cached data to show
  myMatchesLoading.value = !hasCache;
  try {
    // Fetch the current user's completed matches in this club (last 30 days)
    const matches = (await likhaClient.request(
      readItems('completed_match', {
        filter: {
          _and: [
            { club: { _eq: currentClubUUID.value } },
            { players: { directus_users_id: { _eq: currentUserId.value } } },
            { completed_at: { _gte: '$NOW(-30 days)' } },
          ],
        },
        fields: ['*', 'players.directus_users_id.*'],
        sort: ['-completed_at'],
        limit: 500,
      }),
    )) as DirectusCompletedMatch[];

    if (matches.length === 0) {
      myMatchesLeaderboard.value = [];
      myMatchesFetched.value = true;
      return;
    }

    // Filter to competitive modes only
    const competitiveMatches = matches.filter((m) => {
      const mode = m.meta?.matchmakingMode;
      return mode !== 'fair_balance' && mode !== 'variety_first';
    });

    // Legacy replay (same engine as PlayerPage's "My Matches") off the main
    // thread; the compute fn reverses the newest-first fetch order to
    // chronological internally, matching the old [...matches].reverse().
    const replayed = await runMatchesReplay(competitiveMatches);

    // Build registered-user info map from the players junction
    const userMap = new Map<
      string,
      {
        firstName: string;
        lastName: string;
        rating: number;
        avatar?: string;
      }
    >();
    for (const m of competitiveMatches) {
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
      (a, b) =>
        (b.score || 0) - (a.score || 0) ||
        (b.rating || 1450) - (a.rating || 1450),
    );

    // Top 30 + current user (if not already in top 30)
    const top30 = sorted.slice(0, 30);
    const member = clubMembers.value.find((m) => m.id === currentUserId.value);
    const currentUsername = member?.username;
    if (currentUsername && !top30.some((p) => p.username === currentUsername)) {
      const currentEntry = sorted.find((p) => p.username === currentUsername);
      if (currentEntry) top30.push(currentEntry);
    }

    myMatchesLeaderboard.value = top30;
    myMatchesFetched.value = true;
    saveCachedMyMatches();
  } catch (err) {
    console.error('Failed to fetch my matches leaderboard:', err);
  } finally {
    myMatchesLoading.value = false;
  }
};

// Pull the latest player ratings from the club's M2M (club.players → directus_users).
// A manual change to directus_users.rating doesn't touch the club item, so the
// realtime appState subscription never sees it — we refresh ratings explicitly here.
const refreshPlayerRatings = async () => {
  if (!isOnline.value || !currentClubUUID.value) return;
  // Hidden tabs don't need fresh ratings — resume-sync re-pulls on return.
  if (typeof document !== 'undefined' && document.hidden) return;
  try {
    const result = await likhaClient.request(
      readItems('club', {
        filter: { id: { _eq: currentClubUUID.value } },
        fields: [
          'players.id',
          'players.directus_users_id.id',
          'players.directus_users_id.rating',
          'players.directus_users_id.rating_updated_at',
          'players.directus_users_id.dupr_id',
          'players.directus_users_id.dupr_entitlements',
          'players.directus_users_id.avatar',
          'players.directus_users_id.first_name',
          'players.directus_users_id.last_name',
        ] as unknown as string[],
        deep: {
          players: { _limit: -1 },
        },
      }),
    );

    const club = result?.[0] as unknown as
      | {
          players?: Array<{
            id?: string | number;
            directus_users_id?: {
              id: string;
              rating?: number;
              rating_updated_at?: number;
              avatar?: string;
              first_name?: string;
              last_name?: string;
              email?: string;
              dupr_id?: string;
              dupr_entitlements?: Record<string, unknown> | null;
            };
          }>;
        }
      | undefined;
    if (!club?.players) return;

    // This ratings poll already reads the complete players M2M. Use the
    // junction-row signature as a low-cost membership watchdog: when a member
    // was added/removed outside this client (or realtime was dropped), pull
    // the authoritative member list and rewrite club_meta_*.members instead
    // of leaving the stale LocalStorage-backed list visible.
    if (!playerJunctionsMatchMembers(club.players, clubMembers.value)) {
      // Membership drift can also mean a removed admin/moderator's cached
      // write privilege is stale. Match the realtime path: fail closed before
      // the authoritative refetch, which rewrites verified:true on success.
      const metaKey = `club_meta_${currentClubId.value}`;
      const meta = LocalStorage.getItem(metaKey) as Record<
        string,
        unknown
      > | null;
      if (meta && typeof meta === 'object') {
        LocalStorage.set(metaKey, { ...meta, verified: false });
      }
      await refreshClubMembers();
    }

    let changed = false;
    // Precompute userId → player once — Object.values().find() per member was
    // O(members × players) every 60s poll.
    const localByUserId = new Map(
      Object.values(MatchmakingApp.state.players)
        .filter((pl) => pl.userId)
        .map((pl) => [pl.userId as string, pl]),
    );
    club.players.forEach((p) => {
      const u = p.directus_users_id;
      if (!u?.id) return;

      const local = localByUserId.get(u.id);
      if (!local) return;

      // Update avatar if present
      if (typeof u.avatar === 'string') {
        const avatarUrl = `${likhaUrl.value}/assets/${u.avatar}`;
        if (local.avatar !== avatarUrl) {
          local.avatar = avatarUrl;
          local.updatedAt = Date.now();
          changed = true;
        }
      }

      // Update firstName if present
      if (typeof u.first_name === 'string') {
        if (local.firstName !== u.first_name) {
          local.firstName = u.first_name;
          local.updatedAt = Date.now();
          changed = true;
        }
      }

      // Update lastName if present
      if (typeof u.last_name === 'string') {
        if (local.lastName !== u.last_name) {
          local.lastName = u.last_name;
          local.updatedAt = Date.now();
          changed = true;
        }
      }

      // Update DUPR ID — including clearing it on disconnect (a null server
      // value must propagate, or a disconnected member keeps the stale id
      // and still passes the DUPR gate).
      if (u.dupr_id !== undefined) {
        const next = typeof u.dupr_id === 'string' ? u.dupr_id : undefined;
        if (local.duprId !== next) {
          local.duprId = next;
          local.updatedAt = Date.now();
          changed = true;
        }
      }

      // Update DUPR+ entitlement flag if present
      if (u.dupr_entitlements !== undefined) {
        const plus = hasPremiumL1(u.dupr_entitlements);
        if (local.duprPlus !== plus) {
          local.duprPlus = plus;
          local.updatedAt = Date.now();
          changed = true;
        }
      }

      // Update rating if present
      if (typeof u.rating === 'number') {
        // LWW token: only adopt the cloud rating when it's a NEWER change than ours.
        // This stops the Flow's appState→users projection from looping back over a
        // local rating, while letting a genuinely newer manual edit win.
        const hasTs = typeof u.rating_updated_at === 'number';
        const incomingTs = hasTs ? (u.rating_updated_at as number) : 0;
        const shouldAdopt = hasTs
          ? incomingTs > (local.ratingUpdatedAt ?? 0)
          : local.rating !== u.rating; // legacy fallback until field exists

        if (shouldAdopt && local.rating !== u.rating) {
          local.rating = u.rating;
          if (hasTs) local.ratingUpdatedAt = incomingTs;
          local.updatedAt = Date.now();
          changed = true;

          // Keep the members list in sync with the adopted value.
          const member = clubMembers.value.find((m) => m.id === u.id);
          if (member) member.rating = u.rating;
        }
      }
    });

    if (changed) MatchmakingApp.persistSilently();
  } catch (err) {
    // Handle 401 Unauthorized errors
    if (await handleAuthError(err, router)) return;
    console.warn('Failed to refresh player ratings:', err);
  }
};

_refreshPlayerRatings = refreshPlayerRatings;

// Page visibility tracking (for scanner restart on resume)
let isTabVisible = true;

const addPlayerDialogRef = ref<InstanceType<typeof AddPlayerDialog> | null>(
  null,
);

const handleVisibilityChange = () => {
  const wasHidden = !isTabVisible;
  isTabVisible = !document.hidden;
  if (isTabVisible && wasHidden) {
    doResumeSync();
    addPlayerDialogRef.value?.restartScannerIfActive();
  }
};

const handleFocus = () => {
  doResumeSync();
  addPlayerDialogRef.value?.restartScannerIfActive();
};

const handlePageShow = () => {
  doResumeSync();
  addPlayerDialogRef.value?.restartScannerIfActive();
};

onMounted(async () => {
  document.addEventListener('visibilitychange', handleVisibilityChange);
  window.addEventListener('focus', handleFocus);
  window.addEventListener('pageshow', handlePageShow);
  document.addEventListener('resume', handlePageShow);

  // Restore cached user ID immediately so the page is usable before API calls
  const cachedUserId = LocalStorage.getItem('current_user_id') as string | null;
  if (cachedUserId) {
    currentUserId.value = cachedUserId;
  }

  if (!isOpenPlay.value) {
    // Fetch payment settings
    void fetchPaymentSettings();

    // Fetch current user in background (don't block page load)
    likhaClient
      .request(readMe())
      .then((me) => {
        currentUserId.value =
          ((me as Record<string, unknown>).id as string) || '';
        if (currentUserId.value) {
          LocalStorage.set('current_user_id', currentUserId.value);
        }
      })
      .catch(async (err) => {
        // If token is fully expired (no valid refresh), force re-login
        if (await handleAuthError(err, router)) return;
        // Already restored from cache above, nothing more to do
      });
  }

  // Load club from URL param — restoreFromCache will show cached data immediately
  const clubId = route.params['clubId'] as string;
  if (clubId) {
    // Restore optimistic-concurrency token before loadClubData so the sync guard
    // has the correct token from the start (loadClubData resets it on club switch).
    lastSyncedServerTimestamp.value = loadLastSyncedTimestamp(clubId);
    lastAppliedCommitTs.value = loadLastAppliedCommitTs(clubId);
    const serverPayloadApplied = await loadClubData(clubId);
    void loadClubFeedback();
    // Auto-join if not a member (lazy join: works offline if cached, joins when online).
    // trustFreshMembership is only passed when loadClubData actually applied
    // the server payload — its club.players list is the authoritative
    // membership, so joinClub can skip re-reading it to re-verify.
    if (
      !isCurrentUserMember.value &&
      !isOpenPlay.value &&
      currentUserId.value &&
      isOnline.value
    ) {
      await handleJoinClub({ trustFreshMembership: serverPayloadApplied });
    }
    // Rating adoption is handled by loadClubData (above) which now fetches
    // rating_updated_at and applies LWW. No separate refreshPlayerRatings needed.
    // Subscribe to live updates so other admins' changes arrive without refresh.
    void startRealtime();
    // Fetch completed match keys and DUPR submissions for DUPR integration
    void Dupr.fetchSettings();
    void fetchCompletedMatchKeys();
    if (currentClubUUID.value) {
      void Dupr.fetchSubmissions(currentClubUUID.value);
      void Dupr.startSubmissionRealtime(currentClubUUID.value);
    }
  } else {
    clubLoadingState.value = 'loaded';
    if (isOpenPlay.value) {
      clubName.value = 'Open Play';
    }
  }
});

onUnmounted(() => {
  document.removeEventListener('visibilitychange', handleVisibilityChange);
  window.removeEventListener('focus', handleFocus);
  window.removeEventListener('pageshow', handlePageShow);
  document.removeEventListener('resume', handlePageShow);
});

// Helper function to extract court count
const getCourtCount = (): number => {
  return availableCourts.value || 1;
};

// Dialog states
const showAddPlayerDialog = ref(false);
const showSettingsDialog = ref(false);
const showLeaderboardDialog = ref(false);
const settingsTab = ref<'matchmaking' | 'club' | 'feedback'>('matchmaking');

// Data management composable — extracted reset/clear/export functions
const routeParamsId = computed(() => route.params.id);
const {
  resetGamesPlayed,
  clearMatches,
  clearQueue,
  exportDuprCsv,
  resetSessionData,
  resetAllData,
} = useDataManagement({
  duprExportableMatches,
  duprPendingSubmitMatches,
  clubName,
  routeParamsId,
  showSettingsDialog,
  clubId: currentClubId,
  currentUserId,
  currentUserName,
});

// Log settings changes to action logs
const _settingsInitialized = ref(false);
const _settingsFields = [
  'queueReturnMethod',
  'autoSortQueue',
  'queuePriorityMode',
  'matchmakingMode',
  'matchType',
  'availableCourts',
  'autoAdvanceMatches',
  'ttsEnabled',
  'scoreType',
  'duprOnly',
  'duprPlusOnly',
] as const;

watch(
  () =>
    _settingsFields.map(
      (f) => (MatchmakingApp.state as unknown as Record<string, unknown>)[f],
    ),
  (newVals, oldVals) => {
    if (!_settingsInitialized.value) {
      _settingsInitialized.value = true;
      return;
    }
    if (!isCurrentUserAdmin.value && !isCurrentUserModerator.value) return;
    if (MatchmakingApp.suppressSettingsLog) return;
    newVals.forEach((val, i) => {
      if (val !== oldVals[i]) {
        MatchmakingApp.addActionLog(
          'settings_change',
          currentUserName.value,
          currentUserId.value,
          { field: _settingsFields[i], oldValue: oldVals[i], newValue: val },
        );
      }
    });
  },
  // flush: 'sync' so the watcher fires *during* the programmatic merge
  // (while MatchmakingApp.suppressSettingsLog is still true) instead of
  // on the next microtask (after the flag has already been cleared).
  // Without this, server-driven settings changes from other admins get
  // falsely logged as if the local user made them.
  { flush: 'sync' },
);

watch([showSettingsDialog, settingsTab], ([showDialog, tab]) => {
  if (showDialog && tab === 'club') {
    void refreshClubInfo().then(() => populateEditClubFields());
  }
});

// adminMatchStats scans completedMatches + activeMatches + actionLogs
// (O(700) entities). The getter short-circuits unless the Settings dialog
// is open on the Club tab — the only place MemberMatchStats renders — so
// the computed's deps stay unsubscribed and no scan runs while it's closed.
// (Declared here rather than next to useClubMembers because showSettingsDialog
// / settingsTab are defined above this point.)
watch(
  () =>
    showSettingsDialog.value && settingsTab.value === 'club'
      ? _adminMatchStatsComputed.value
      : undefined,
  (val) => {
    _adminMatchStats.value = val ?? {};
  },
  { immediate: true },
);

// Leaderboard fetches are heavy (club/duo tabs pull up to ~6.6k
// completed_match rows per open, duo paginates 10×500) — TTL-gate
// refetches and invalidate when new matches land so fresh results
// still appear. No hard guard: the dialog has no manual refresh.
const LEADERBOARD_TTL_MS = 120_000;
const leaderboardFetchedAt = ref<Record<string, number>>({});
const fetchLeaderboardTab = (tab: 'club' | 'duo' | 'global' | 'my') => {
  const key = `${tab}:${String(includeNonCompetitive.value)}`;
  if (
    Date.now() - (leaderboardFetchedAt.value[key] ?? 0) <
    LEADERBOARD_TTL_MS
  ) {
    return;
  }
  leaderboardFetchedAt.value = {
    ...leaderboardFetchedAt.value,
    [key]: Date.now(),
  };
  if (tab === 'club') void fetchClubLeaderboard();
  else if (tab === 'duo') void fetchDuoLeaderboard();
  else if (tab === 'global') void fetchGlobalLeaderboard();
  else void fetchMyMatchesLeaderboard();
};

watch(showLeaderboardDialog, (open) => {
  if (open) {
    fetchLeaderboardTab('club');
    fetchLeaderboardTab('global');
    fetchLeaderboardTab('my');
    fetchLeaderboardTab('duo');
  }
});

watch(includeNonCompetitive, () => {
  // The toggle switches datasets, not freshness — bypass the TTL gate or
  // the just-fetched opposite variant keeps rendering until expiry.
  // fetchClubLeaderboard still fingerprint-gates the compute, so a
  // toggle costs one match fetch, not a recompute.
  void fetchClubLeaderboard();
  void fetchDuoLeaderboard();
});

const clubFeedback = ref<ClubFeedbackEntry[]>([]);
const clubFeedbackLoading = ref(false);
const clubFeedbackReadKey = computed(
  () => `club_feedback_read_${currentClubUUID.value}`,
);

function getClubFeedbackReadIds(): string[] {
  const raw = LocalStorage.getItem(clubFeedbackReadKey.value);
  if (!raw) return [];
  try {
    return Array.isArray(raw) ? (raw as string[]) : [];
  } catch {
    return [];
  }
}

function saveClubFeedbackReadIds(ids: string[]) {
  LocalStorage.set(clubFeedbackReadKey.value, ids);
}

const unreadClubFeedbackCount = computed(() => {
  const readIds = new Set(getClubFeedbackReadIds());
  return clubFeedback.value.filter((item) => !readIds.has(item.id)).length;
});
const showMatchResultDialog = ref(false);
const showMatchEditDialog = ref(false);
const showReplacePlayerDialog = ref(false);
const playerToReplaceInEdit = ref<Player | null>(null);
const currentMatchId = ref<string | null>(null);

// Manual selection states — provided by useManualSelection composable (wired later)
// These lazy stubs are overwritten after the composable is initialized
const showManualSelectionDialog = ref(false);
const manualSelectionStep = ref<1 | 2>(1);
const selectedPlayers = ref<Player[]>([]);
const manualTeam1 = ref<Player[]>([]);
const manualTeam2 = ref<Player[]>([]);

// Tap-to-swap states
const selectedForSwap = ref<Player | null>(null);
const selectedForSwapTeam = ref<'team1' | 'team2' | null>(null);
// Mobile tabs state
const activeMobileTab = ref<'players' | 'queue' | 'matches'>('players');

// Restore saved tab
const savedTab = LocalStorage.getItem('active_tab') as
  | 'players'
  | 'queue'
  | 'matches'
  | null;
if (savedTab) activeMobileTab.value = savedTab;

// Persist tab changes
watch(activeMobileTab, (tab) => {
  LocalStorage.set('active_tab', tab);
});

// Non-admin/mod users don't get the Players column, and an empty Queue
// column hides too — bounce them off whichever tab just disappeared.
watch(
  [canManageSession, queue],
  () => {
    if (!canManageSession.value && activeMobileTab.value === 'players') {
      activeMobileTab.value = 'queue';
    }
    if (
      !canManageSession.value &&
      queue.value.length === 0 &&
      activeMobileTab.value === 'queue'
    ) {
      activeMobileTab.value = 'matches';
    }
  },
  { immediate: true, deep: true },
);

function getClubFeedbackCacheKey(): string {
  return `club_feedback_cache_${currentClubUUID.value}`;
}

function loadCachedClubFeedback(): ClubFeedbackEntry[] | null {
  const raw = LocalStorage.getItem(getClubFeedbackCacheKey());
  if (!raw) return null;
  try {
    return Array.isArray(raw) ? (raw as ClubFeedbackEntry[]) : null;
  } catch {
    return null;
  }
}

function saveCachedClubFeedback(items: ClubFeedbackEntry[]) {
  LocalStorage.set(getClubFeedbackCacheKey(), items);
}

// report_player read is unbounded — TTL-gate refetches per club so tab
// re-opens and remounts within 5 min don't re-pull the full list.
const FEEDBACK_TTL_MS = 5 * 60 * 1000;
const feedbackFetchedAt = ref<Record<string, number>>({});

async function loadClubFeedback() {
  if (!currentClubUUID.value) return;
  const key = currentClubUUID.value;
  if (
    Date.now() - (feedbackFetchedAt.value[key] ?? 0) <
    FEEDBACK_TTL_MS
  ) {
    return;
  }
  const cached = loadCachedClubFeedback();
  if (cached) {
    clubFeedback.value = cached;
    clubFeedbackLoading.value = false;
  } else {
    clubFeedbackLoading.value = true;
  }
  const fresh = await getClubFeedback(currentClubUUID.value);
  clubFeedback.value = fresh;
  saveCachedClubFeedback(fresh);
  clubFeedbackLoading.value = false;
  feedbackFetchedAt.value = {
    ...feedbackFetchedAt.value,
    [key]: Date.now(),
  };
}

// Fetch latest members/admins when opening the Club settings tab
watch(settingsTab, (tab) => {
  if (tab === 'club') {
    void refreshClubMembers();
  }
  if (tab === 'feedback') {
    void loadClubFeedback();
    const readIds = new Set(getClubFeedbackReadIds());
    clubFeedback.value.forEach((item) => readIds.add(item.id));
    saveClubFeedbackReadIds([...readIds]);
  }
});

// Search state for players
const searchPlayers = ref<string>('');

// Edit player state
const showEditPlayerDialog = ref(false);
const editingPlayer = ref<Player | null>(null);
const showPlayerReportDialog = ref(false);
const reportTargetPlayer = ref<Player | null>(null);
const reportInitialType = ref<'report' | 'commend'>('commend');
const editPlayerName = ref<string | null>(null);
const editPlayerLevel = ref<1 | 2 | 3 | null>(null);

// Announcer composable — extracted match announcement watcher and handleCustomAnnounce
const { handleCustomAnnounce: _handleCustomAnnounce } = useAnnouncer({
  matches,
});
handleCustomAnnounce = _handleCustomAnnounce;

const currentMatchIdForActions = ref<string | null>(null);

// Computed properties
const displayPlayers = computed(() => {
  let result = players.value;

  if (!searchPlayers.value?.trim()) {
    result = players.value;
  } else {
    // Simple includes search across firstName, lastName, username
    const searchTerm = searchPlayers.value.toLowerCase().trim();
    result = players.value.filter((p) => {
      const searchString =
        `${p.firstName || ''} ${p.lastName || ''} ${p.username || ''}`.toLowerCase();
      return searchString.includes(searchTerm);
    });
  }

  // Queue position info — mirrors the Queue column ordering
  const queueInfo = new Map(
    MatchmakingApp.state.queues
      .filter((q) => !q.deletedAt)
      .map((q) => [
        q.username,
        { enteredAt: q.enteredAt, queueType: q.queueType },
      ]),
  );
  // Match order — mirrors the Matches column ordering (by match index/court)
  const matchOrder = new Map<string, number>();
  MatchmakingApp.state.activeMatches
    .filter((m) => !m.deletedAt)
    .forEach((m, idx) => {
      const order = m.court ?? idx;
      for (const u of [...m.teamA, ...m.teamB]) {
        if (!matchOrder.has(u)) matchOrder.set(u, order);
      }
    });

  const withStatus = result.map((p) => ({
    ...p,
    isInMatch: matchOrder.has(p.username),
    isInQueue: queueInfo.has(p.username),
    enteredAt: queueInfo.get(p.username)?.enteredAt,
    queueType: queueInfo.get(p.username)?.queueType,
    matchOrder: matchOrder.get(p.username),
  }));

  return withStatus;
});

const queueStats = computed(() => {
  const total = queue.value.length;
  const categories = ['Novice', 'Intermediate', 'Advanced', 'Expert', 'Pro'];
  const counts = categories.map((cat) => ({
    label: cat,
    count: queue.value.filter(
      (p) => getRatingCategory(p.rating || 1450) === cat,
    ).length,
    color: getRatingColor(
      cat === 'Novice'
        ? 1300
        : cat === 'Intermediate'
          ? 1500
          : cat === 'Advanced'
            ? 1800
            : cat === 'Expert'
              ? 2000
              : 2200,
    ),
  }));

  return { total, categories: counts.filter((c) => c.count > 0) };
});

const allPlayersInQueue = computed(() => {
  if (players.value.length === 0) return true;
  const queuePlayerNames = new Set(queue.value.map((p) => p.username));
  return players.value.every((p) => queuePlayerNames.has(p.username));
});

const hasAvailableSlot = computed(() => {
  const cap = getCourtCount();
  const inProgress = matches.value.filter(
    (m) => m.status === 'in-progress',
  ).length;
  return inProgress < cap;
});

const cancelledMatches = computed(() => {
  // Include capped-out completions — their tombstones can outlive the entry.
  const completedIds = new Set([
    ...(MatchmakingApp.state.completedMatchIds ?? []),
    ...MatchmakingApp.state.completedMatches.map((m) => m.matchId),
  ]);
  return MatchmakingApp.state.activeMatches
    .filter((m) => m.deletedAt && !completedIds.has(m.matchId))
    .map((m, index) => {
      const teamA = m.teamA.map((u) => ({
        ...MatchmakingApp.state.players[u],
        username: u,
      }));
      const teamB = m.teamB.map((u) => ({
        ...MatchmakingApp.state.players[u],
        username: u,
      }));
      const stats = computeWinProbability(teamA, teamB);
      const row = {
        id: m.matchId,
        teamA,
        teamB,
        players: [...teamA, ...teamB],
        expectedDifference: stats.expectedDifference,
        winProbability: stats.teamA,
        status: 'cancelled' as const,
        court: m.court,
        order: index + 1,
        createdAt: new Date(m.createdAt || m.updatedAt || 0),
        startedAt: m.startedAt ? new Date(m.startedAt) : undefined,
        queueSource: m.queueSource,
        generatedBy: m.generatedBy,
        editedBy: m.editedBy,
        scoredBy: m.scoredBy,
        cancelledBy: m.cancelledBy,
        matchmakingMode: m.matchmakingMode,
        generationType: m.generationType,
        isEdited: m.isEdited,
        originalMatchup: m.originalMatchup,
        originalTeamA: m.originalTeamA,
        originalTeamB: m.originalTeamB,
        updatedAt: m.updatedAt,
      };
      return { ...row, meta: buildMatchMeta(row) };
    });
});

// Completed-match view models are the expensive rows (≤500 ×
// computeWinProbability + per-row meta lookups). As a plain computed they
// rebuilt synchronously on every completedMatches mutation while the
// Completed/Edited filter was active — a ~0.5-2s freeze at the cap. They are
// now rebuilt off the sync path in setTimeout chunks, and only while a
// filter that actually displays them is selected.
const buildCompletedMatchViewModel = (m: CompletedMatch, index: number) => {
  const teamA = m.teamA.map((p) => ({
    ...p,
    username: p.username,
  }));
  const teamB = m.teamB.map((p) => ({
    ...p,
    username: p.username,
  }));
  const stats = computeWinProbability(
    teamA as unknown as Player[],
    teamB as unknown as Player[],
  );
  const row = {
    id: m.matchId,
    teamA,
    teamB,
    players: [...teamA, ...teamB],
    expectedDifference: stats.expectedDifference,
    winProbability: stats.teamA,
    status: 'completed' as const,
    teamAScore: m.teamAScore,
    teamBScore: m.teamBScore,
    completedAt: new Date(m.completedAt).toISOString(),
    court: undefined,
    order: index + 1,
    createdAt: new Date(m.completedAt || m.updatedAt || 0),
    startedAt: m.startedAt ? new Date(m.startedAt).toISOString() : undefined,
    queueSource: undefined,
    generatedBy: m.meta?.generatedBy,
    editedBy: m.meta?.editedBy,
    scoredBy: m.meta?.scoredBy,
    cancelledBy: undefined,
    matchmakingMode: m.meta?.matchmakingMode,
    generationType: m.meta?.generationType,
    isEdited: m.meta?.isEdited,
    editedAt: m.meta?.editedAt,
    originalMatchup: m.meta?.originalMatchup,
    originalTeamA: m.meta?.originalTeamA,
    originalTeamB: m.meta?.originalTeamB,
    ratingApplied: m.meta?.ratingApplied,
    ratingSkippedReason: m.meta?.ratingSkippedReason,
  };
  return { ...row, meta: buildMatchMeta(row, m.matchId) };
};
type CompletedMatchViewModel = ReturnType<typeof buildCompletedMatchViewModel>;

const completedMatchViewModels = ref<CompletedMatchViewModel[]>([]);

const COMPLETED_VM_CHUNK = 100;
let completedVmBuilding = false;
let completedVmDirty = false;

function scheduleCompletedMatchViewModels() {
  if (completedVmBuilding) {
    // A rebuild is already running — flag it so the loop picks up the
    // newest source snapshot instead of dropping this change.
    completedVmDirty = true;
    return;
  }
  completedVmBuilding = true;
  void (async () => {
    try {
      let src = MatchmakingApp.state.completedMatches;
      let srcLen = src.length;
      for (;;) {
        completedVmDirty = false;
        const rows = new Array<CompletedMatchViewModel>(srcLen);
        for (let i = 0; i < srcLen; i += COMPLETED_VM_CHUNK) {
          const end = Math.min(i + COMPLETED_VM_CHUNK, srcLen);
          for (let j = i; j < end; j++) {
            rows[j] = buildCompletedMatchViewModel(src[j], j);
          }
          if (end < srcLen) {
            // Yield between chunks so a 500-row rebuild never blocks a frame.
            await new Promise<void>((resolve) => setTimeout(resolve, 0));
          }
        }
        // Atomic swap — the list never renders a half-built array.
        completedMatchViewModels.value = rows;
        const now = MatchmakingApp.state.completedMatches;
        if (!completedVmDirty && now === src && now.length === srcLen) break;
        src = now;
        srcLen = now.length;
      }
    } finally {
      completedVmBuilding = false;
    }
  })();
}

// Rebuild triggers: the completedMatches collection (array identity covers
// merge/reset replacement, length covers push), the DUPR key/submission maps
// feeding meta.duprStatus/duprError, and the filter itself — the intent
// gate keeps 'all'/'in-progress'/'waiting'/'cancelled' from ever paying
// for rows they don't display.
watch(
  () => [
    MatchmakingApp.state.completedMatches,
    MatchmakingApp.state.completedMatches.length,
    completedMatchKeyMap.value,
    duprSubmissionMap.value,
    matchesFilterBy.value,
  ],
  () => {
    if (
      matchesFilterBy.value === 'completed' ||
      matchesFilterBy.value === 'edited'
    ) {
      scheduleCompletedMatchViewModels();
    }
  },
  { immediate: true },
);

const waitingMatches = computed(() =>
  filteredMatches.value.filter((m) => m.status === 'waiting'),
);

// Desktop non-managers see Waiting as its own column — the main Matches
// column shows everything else. Admins keep the unified list.
const desktopMatches = computed(() =>
  canManageSession.value
    ? filteredMatches.value
    : filteredMatches.value.filter((m) => m.status !== 'waiting'),
);

// Epoch parsing for sort keys — replaces the comparator's per-comparison
// `new Date(v)` allocations. Date.parse matches new Date(str).getTime() for
// strings, numbers pass through, and NaN propagates exactly like before
// (?? fallbacks only trigger on null/undefined, never on NaN).
const epochOf = (v?: Date | string | number | null): number | undefined => {
  if (v == null) return undefined;
  if (v instanceof Date) return v.getTime();
  if (typeof v === 'number') return v;
  return Date.parse(v);
};

const MATCH_STATUS_ORDER: Record<string, number> = {
  'in-progress': 0,
  waiting: 1,
  cancelled: 2,
  completed: 3,
};

const filteredMatches = computed(() => {
  let filtered: typeof matches.value;

  if (matchesFilterBy.value === 'cancelled') {
    filtered = cancelledMatches.value as unknown as typeof matches.value;
  } else if (matchesFilterBy.value === 'completed') {
    filtered =
      completedMatchViewModels.value as unknown as typeof matches.value;
  } else if (matchesFilterBy.value === 'edited') {
    const editedActive = matches.value.filter((m) => m.isEdited);
    const editedCompleted = completedMatchViewModels.value.filter(
      (m) => m.isEdited,
    );
    filtered = [
      ...editedActive,
      ...editedCompleted,
    ] as unknown as typeof matches.value;
  } else if (matchesFilterBy.value === 'all') {
    filtered = matches.value;
  } else {
    filtered = matches.value.filter(
      (match) => match.status === matchesFilterBy.value,
    );
  }

  // Sort by status: in-progress first, then waiting, then cancelled, then completed.
  // Decorate-sort-undecorate: each row's sort timestamps are parsed once up
  // front — the old comparator allocated a Date per operand per comparison
  // (~4.5k allocs @ 500 completed rows) plus a fresh statusOrder map per call.
  const decorated = filtered.map((row) => ({
    row,
    created: epochOf(row.createdAt) ?? 0,
    edited: epochOf(row.editedAt),
    updated: epochOf(row.updatedAt),
    completed: epochOf(row.completedAt),
    started: epochOf(row.startedAt),
  }));
  decorated.sort((a, b) => {
    const statusDiff =
      (MATCH_STATUS_ORDER[a.row.status] ?? 99) -
      (MATCH_STATUS_ORDER[b.row.status] ?? 99);
    if (statusDiff !== 0) return statusDiff;

    // FIFO by each status's applicable date:
    //   in-progress → startedAt (first started on top)
    //   waiting → createdAt (first created = next in line)
    //   cancelled → updatedAt (cancel time), completed → completedAt,
    //   edited → editedAt — history views show newest first.
    // Queue-priority settings only affect who gets drafted into a match,
    // not the order of matches that already exist.
    let diff: number;
    if (matchesFilterBy.value === 'edited') {
      diff = (b.edited ?? b.created) - (a.edited ?? a.created);
    } else if ((a.row.status as string) === 'cancelled') {
      diff = (b.updated ?? b.created) - (a.updated ?? a.created);
    } else if ((a.row.status as string) === 'completed') {
      diff = (b.completed ?? b.created) - (a.completed ?? a.created);
    } else if ((a.row.status as string) === 'in-progress') {
      diff = (a.started ?? a.created) - (b.started ?? b.created);
    } else {
      // Waiting matches: canonical FIFO — createdAt asc, same-batch ties by
      // queue-priority fields, id last. Shared with merge/auto-advance so all
      // clients render the identical next-in-line order.
      return compareWaitingMatches(a.row, b.row, queuePriorityMode.value);
    }
    if (diff !== 0) return diff;
    return a.row.id < b.row.id ? -1 : a.row.id > b.row.id ? 1 : 0;
  });

  return decorated.map((d) => d.row);
});

// Filter options with per-status counts appended to the label.
// Zero-count options are hidden — except 'all' and the currently
// selected option (so the select never shows a raw value).
const matchesFilterOptionsWithCounts = computed(() => {
  // Count raw state instead of reading the cancelled/completed VM computeds —
  // identical numbers without rebuilding team objects + win probabilities, and
  // it lets those VMs stay lazy (only evaluated when their filter is selected).
  const counts = computeMatchFilterCounts(MatchmakingApp.state, matches.value);
  return matchesFilterOptions
    .filter(
      (o) =>
        o.value === 'all' ||
        (counts[o.value] ?? 0) > 0 ||
        o.value === matchesFilterBy.value,
    )
    .map((o) => ({
      ...o,
      // Non-managers see waiting matches in their own column — keep the
      // "All" count consistent with what the Matches column actually lists.
      label: `${o.label} (${
        o.value === 'all' && !canManageSession.value
          ? (counts.all ?? 0) - (counts.waiting ?? 0)
          : (counts[o.value] ?? 0)
      })`,
    }));
});

const currentMatch = computed(() => {
  if (!currentMatchId.value) return null;
  return matches.value.find((m) => m.id === currentMatchId.value) ?? null;
});

// Auto-close the score dialog if the match disappears (e.g. another admin
// completed/cancelled it while this dialog was open). Without this, the dialog
// goes blank with a disabled button and no explanation.
watch(currentMatch, (m) => {
  if (showMatchResultDialog.value && currentMatchId.value && !m) {
    showMatchResultDialog.value = false;
    currentMatchId.value = null;
    teamAScore.value = 0;
    teamBScore.value = 0;
    notify({
      type: 'info',
      message: 'This match was completed or cancelled by another admin.',
    });
  }
});

// Edit player computed
const hasNameConflict = computed(() => {
  if (!editPlayerName.value?.trim() || !editingPlayer.value) {
    return false;
  }
  const trimmedName = editPlayerName.value.trim();
  // Check if another player (excluding the current editing player) has the same name (case-insensitive)
  return players.value.some(
    (player) =>
      player.username.toLowerCase() === trimmedName.toLowerCase() &&
      player.username !== editingPlayer.value?.username,
  );
});

// Tab shake animation state
const tabShakeStates = ref({
  players: false,
  queue: false,
  matches: false,
});

// Watch for count changes and trigger shake animation
watch(
  () => players.value.length,
  (newCount, oldCount) => {
    if (newCount !== oldCount && activeMobileTab.value !== 'players') {
      tabShakeStates.value.players = true;
      setTimeout(() => {
        tabShakeStates.value.players = false;
      }, 600);
    }
  },
);

watch(
  () => queue.value.length,
  (newCount, oldCount) => {
    if (newCount !== oldCount && activeMobileTab.value !== 'queue') {
      tabShakeStates.value.queue = true;
      setTimeout(() => {
        tabShakeStates.value.queue = false;
      }, 600);
    }
  },
);

watch(
  () => filteredMatches.value.length,
  (newCount, oldCount) => {
    if (newCount !== oldCount && activeMobileTab.value !== 'matches') {
      tabShakeStates.value.matches = true;
      setTimeout(() => {
        tabShakeStates.value.matches = false;
      }, 600);
    }
  },
);

const canGenerateMatches = (): boolean => {
  const requiredPlayers = matchType.value === 'singles' ? 2 : 4;

  // We can generate matches if we have enough unlocked players
  return unlockedQueueCount.value >= requiredPlayers;
};

const getMatchGenerationHint = (): string => {
  const total = unlockedQueueCount.value;
  const lockedCount = queue.value.filter((p) => p.lockedAt).length;
  const waitingPartnerCount = queue.value.length - total - lockedCount;
  const unavailParts = [
    lockedCount > 0 ? `${lockedCount} locked` : '',
    waitingPartnerCount > 0 ? `${waitingPartnerCount} waiting for partner` : '',
  ].filter(Boolean);
  const lockedSuffix =
    unavailParts.length > 0 ? ` (${unavailParts.join(', ')})` : '';
  const requiredPlayers = matchType.value === 'singles' ? 2 : 4;

  if (total < requiredPlayers) {
    return `Need ${requiredPlayers - total} more player${requiredPlayers - total > 1 ? 's' : ''} to generate ${matchType.value} matches${lockedSuffix}`;
  }

  const maxMatches = Math.floor(total / requiredPlayers);
  const remainingPlayers = total % requiredPlayers;

  if (remainingPlayers === 0) {
    return `Can generate ${maxMatches} ${matchType.value} match${maxMatches > 1 ? 'es' : ''}`;
  } else if (matchType.value === 'singles') {
    return `Can generate ${maxMatches} singles match${maxMatches > 1 ? 'es' : ''} (1 player will wait)`;
  } else {
    // Doubles
    if (remainingPlayers === 1) {
      return `Can generate ${maxMatches} match${maxMatches > 1 ? 'es' : ''} (1 player will wait)`;
    } else if (remainingPlayers === 2) {
      return `Can generate ${maxMatches} match${maxMatches > 1 ? 'es' : ''} (2 players will wait)`;
    } else {
      return `Can generate ${maxMatches} match${maxMatches > 1 ? 'es' : ''} (3 players will wait)`;
    }
  }
};

const getWaitingPlayersInfo = (): string => {
  const total = unlockedQueueCount.value;
  const requiredPlayers = matchType.value === 'singles' ? 2 : 4;
  const remainingPlayers = total % requiredPlayers;

  if (remainingPlayers === 0) return '';

  if (matchType.value === 'singles') {
    return '1 player waiting - Practice serves or warm up';
  }

  // Doubles
  const suggestions = {
    1: 'Practice serves or warm up',
    2: 'Practice doubles positioning',
    3: 'Practice singles or wait for 1 more player',
  };

  return `${remainingPlayers} player${remainingPlayers > 1 ? 's' : ''} waiting - ${suggestions[remainingPlayers as keyof typeof suggestions]}`;
};

// Watch for cloud config changes and save to localStorage
watch([likhaUrl, likhaToken], () => {
  localStorage.setItem('likhaUrl', likhaUrl.value);
  localStorage.setItem('likhaToken', likhaToken.value);
  performCloudSync();
});

// Match actions composable — extracted match lifecycle functions
const {
  currentAdminName,
  isCourtAvailable,
  assignCourt,
  createBalancedMatch,
  generateNewMatches,
  openMatchResultDialog,
  completeMatch,
  autoAdvanceNextMatchForCourt,
  cancelMatch,
  startMatch,
  editMatch,
  saveMatchEdit,
  currentMatchType,
  availableQueuePlayers,
  removePlayerFromEdit,
  addPlayerToEdit,
  replacePlayerInEdit,
  selectReplacementPlayer,
} = useMatchActions({
  matches,
  queue,
  filteredMatches,
  matchType,
  queuePriorityMode,
  queueReturnMethod,
  queueReturnOptions,
  autoAdvanceMatches,
  availableCourts,
  currentClubUUID,
  clubMembers,
  currentUserId,
  selectedPlayers,
  manualTeam1,
  manualTeam2,
  manualSelectionStep,
  selectedForSwap,
  selectedForSwapTeam,
  currentMatchId,
  currentMatchIdForActions,
  teamAScore,
  teamBScore,
  showMatchResultDialog,
  showMatchEditDialog,
  showReplacePlayerDialog,
  playerToReplaceInEdit,
});

// Wire lazy stubs for useMatchSettings forward references
_isCourtAvailable = isCourtAvailable;
_autoAdvanceNextMatchForCourt = autoAdvanceNextMatchForCourt;

// Manual selection composable — extracted start/cancel/toggle/proceed/create functions
const {
  startManualSelection,
  cancelManualSelection,
  togglePlayerSelection,
  isPlayerSelected,
  proceedToTeamArrangement,
  createManualMatchWithCourt,
} = useManualSelection({
  matchType,
  matches,
  currentAdminName,
  createBalancedMatch,
  assignCourt,
  showManualSelectionDialog,
  manualSelectionStep,
  selectedPlayers,
  manualTeam1,
  manualTeam2,
  selectedForSwap,
  selectedForSwapTeam,
});

// Edit player functions
const openEditPlayerDialog = (player: Player) => {
  editingPlayer.value = player;
  editPlayerName.value = player.username;
  editPlayerLevel.value = player.level;
  showEditPlayerDialog.value = true;
};

const openPlayerReportDialog = (
  player: Player,
  type: 'report' | 'commend' = 'commend',
) => {
  reportTargetPlayer.value = player;
  reportInitialType.value = type;
  showPlayerReportDialog.value = true;
};

const savePlayerEdit = () => {
  if (
    !editingPlayer.value ||
    !editPlayerName.value?.trim() ||
    editPlayerLevel.value === null
  ) {
    return;
  }

  const trimmedName = editPlayerName.value.trim();
  const originalName = editingPlayer.value.username;
  const newLevel = editPlayerLevel.value;

  // Double check for name conflicts
  if (hasNameConflict.value) {
    notify({
      type: 'negative',
      message: `Player "${trimmedName}" already exists`,
    });
    return;
  }

  // Update in MatchmakingApp state directly
  const playerState = MatchmakingApp.state.players[originalName];
  if (!playerState || playerState.deletedAt) {
    notify({
      type: 'negative',
      message: 'Player not found or was removed by another admin',
    });
    return;
  }

  if (originalName !== trimmedName && !playerState.userId) {
    MatchmakingApp.state.players[trimmedName] = {
      ...playerState,
      username: trimmedName,
      level: newLevel,
      updatedAt: Date.now(),
    };
    delete MatchmakingApp.state.players[originalName];

    // Update queue
    MatchmakingApp.state.queues.forEach((q) => {
      if (q.username === originalName) {
        q.username = trimmedName;
      }
    });

    // Update active matches
    MatchmakingApp.state.activeMatches.forEach((m) => {
      const idxA = m.teamA.indexOf(originalName);
      if (idxA !== -1) m.teamA[idxA] = trimmedName;

      const idxB = m.teamB.indexOf(originalName);
      if (idxB !== -1) m.teamB[idxB] = trimmedName;
    });

    // Update fixed-duo links pointing at the old name
    Object.values(MatchmakingApp.state.players).forEach((p) => {
      if (p.linkedTo === originalName) {
        p.linkedTo = trimmedName;
        p.updatedAt = Date.now();
      }
      // Remap avoid targets pointing at the old name
      if (p.avoids && originalName in p.avoids) {
        p.avoids[trimmedName] = p.avoids[originalName];
        delete p.avoids[originalName];
        p.avoidUpdatedAt = Date.now();
      }
    });

    // Update history records for all players
    Object.values(MatchmakingApp.state.players).forEach((p) => {
      if (p.history) {
        if (p.history.playedWith[originalName] !== undefined) {
          p.history.playedWith[trimmedName] =
            p.history.playedWith[originalName];
          delete p.history.playedWith[originalName];
        }
        if (p.history.playedAgainst[originalName] !== undefined) {
          p.history.playedAgainst[trimmedName] =
            p.history.playedAgainst[originalName];
          delete p.history.playedAgainst[originalName];
        }
      }
    });
  } else {
    playerState.level = newLevel;
    playerState.updatedAt = Date.now();

    // For non-registered (guest) players, also update the rating based on the new level
    if (!playerState.userId) {
      playerState.rating = levelSeedRating(newLevel);
      playerState.ratingUpdatedAt = Date.now();
    }
  }

  MatchmakingApp.persist();

  notify({
    type: 'positive',
    message: `Player updated to "${trimmedName}" (Level ${newLevel})`,
  });

  // Reset and close dialog
  showEditPlayerDialog.value = false;
  editingPlayer.value = null;
  editPlayerName.value = null;
  editPlayerLevel.value = null;
};
</script>

<style lang="scss">
.no-scrollbar {
  overflow: visible !important;
  max-height: none !important;
}
.allstar-draft-dropdown {
  display: flex;
  .q-btn-dropdown--current {
    flex: 1 1 0;
    min-width: 0;
  }
}
@media (max-width: 599px) {
  .club-sort-col {
    margin-top: 8px;
  }
}
.doubles-queue-page {
  background: linear-gradient(135deg, #f5f7fa 0%, #c3cfe2 100%);
  min-height: 100vh;
  padding-bottom: 2rem;
}

.header-section {
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  color: white;
  padding: 1rem 0;
  margin-bottom: 1.5rem;
  position: relative;
}

.club-sync-bar {
  position: absolute !important;
  top: auto !important;
  bottom: 0 !important;
  left: 0 !important;
  right: 0 !important;
  z-index: 10;
}

// Column header gradients matching the header theme
.players-header,
.queue-header,
.waiting-header,
.matches-header {
  min-height: 60px !important;
  border-radius: 12px 12px 0 0;
}

.players-header {
  background: linear-gradient(135deg, #667eea 0%, #5a67d8 100%) !important;
}

.queue-header {
  background: linear-gradient(135deg, #764ba2 0%, #9f7aea 100%) !important;
}

.matches-header {
  background: linear-gradient(135deg, #5a67d8 0%, #667eea 100%) !important;
}

.waiting-header {
  background: linear-gradient(135deg, #d97706 0%, #f59e0b 100%) !important;
}

// Toolbar styling for headers
.players-header .q-toolbar,
.queue-header .q-toolbar,
.waiting-header .q-toolbar,
.matches-header .q-toolbar {
  min-height: 60px;
  padding: 16px;
}

.container {
  max-width: 1400px;
  margin: 0 auto;
  padding: 0 1rem;
}

.players-card,
.queue-card,
.waiting-card,
.matches-card {
  border-radius: 12px;
  box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);
  transition:
    transform 0.2s ease,
    box-shadow 0.2s ease;

  &:hover {
    transform: translateY(-2px);
    box-shadow: 0 8px 15px rgba(0, 0, 0, 0.15);
  }
}

// Desktop (gt-sm) - equal height cards with viewport-based scroll areas
@media (min-width: 768px) {
  .players-card,
  .queue-card,
  .waiting-card,
  .matches-card {
    height: 100%;
    display: flex;
    flex-direction: column;
  }

  // Make all cards equal height by stretching flex containers
  .players-card > .q-card-section:first-child,
  .queue-card > .q-card-section:first-child,
  .waiting-card > .q-card-section:first-child,
  .matches-card > .q-card-section:first-child {
    flex: 0 0 auto; // Header section stays at natural height
    display: flex;
    flex-direction: column;
  }

  .players-card > .q-card-section:nth-child(2),
  .matches-card > .q-card-section:nth-child(2),
  .waiting-card > .q-card-section:nth-child(2),
  .queue-card > .q-card-section:nth-child(2) {
    flex: 1 1 auto; // Fill remaining space
    display: flex;
    flex-direction: column;
    min-height: 0; // Critical: allow this flex container to shrink properly
  }

  .card-content {
    display: flex;
    flex-direction: column;
    min-height: 0; // Critical for proper flex shrinking

    // Fixed header elements (stats, filters) should not be part of scrolling
    > *:not(.player-list):not(.q-list) {
      flex: 0 0 auto;
    }
  }

  // Players card: PlayerList with capped scrollable height
  .players-card .player-list {
    flex: 1 1 auto;
    min-height: 0;
    max-height: calc(100vh - 380px);
    overflow-y: auto;
  }

  // Queue card: PlayerList with dynamic max-height based on admin controls visibility
  .queue-card .player-list {
    flex: 1 1 auto;
    min-height: 0;
    max-height: v-bind(queueMaxHeightDesktop);
    overflow-y: auto;
  }

  // Matches + waiting cards: q-list with capped scrollable height
  .waiting-card .q-list,
  .matches-card .q-list {
    flex: 1 1 auto;
    min-height: 0;
    max-height: calc(100vh - 280px);
    overflow-y: auto;
  }

  // Queue card buttons section stays at natural height (auto)
  .queue-card > .q-card-section:nth-child(3) {
    flex: 0 0 auto;
  }
}

.empty-state {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 2rem;
  text-align: center;
}

.player-item,
.queue-item,
.match-item {
  transition: background-color 0.2s ease;

  &:hover {
    background-color: rgba(0, 0, 0, 0.02);
  }
}

.queue-stats {
  display: flex;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.match-teams {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  justify-content: space-between;
}

.team {
  display: flex;
  flex-direction: column;
  gap: 0.02rem;
  flex: 1;
  align-items: center;
}

.vs-divider {
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 40px;
}

.team-1 {
  justify-content: flex-end;
}

.team-2 {
  justify-content: flex-start;
}

.team-card {
  transition: all 0.2s ease;
  border: 2px solid transparent;

  &:hover {
    transform: translateY(-2px);
    box-shadow: 0 4px 8px rgba(0, 0, 0, 0.1);
  }
}

.winner-selected {
  border-color: #21ba45;
  background-color: rgba(33, 186, 69, 0.1);
}

// sort-select now uses default Quasar styling

// Responsive design
@media (max-width: 768px) {
  .container {
    padding: 0 0.5rem;
  }

  .header-section {
    padding: 0.75rem 0;
  }

  .match-item {
    padding: 0.75rem 0.5rem !important;
  }

  .player-name {
    color: #1976d2;
    font-size: 0.9rem;
  }

  .player-level {
    font-size: 0.7rem;
    margin-top: 0px;
  }

  .sort-select {
    min-width: 100px !important;
  }
}

// Custom scrollbar - always visible for better UX
.q-list {
  flex: 1;
  overflow-y: auto;

  // Firefox
  scrollbar-width: auto;
  -ms-overflow-style: auto;
}

// Manual Selection Dialog Styles
.manual-selection-container {
  max-width: 1200px;
  margin: 0 auto;
}

.player-selection-item {
  transition: all 0.2s ease;

  &.selected-player {
    background-color: rgba(156, 39, 176, 0.1);
    border-left: 4px solid #9c27b0;
  }

  &:hover {
    background-color: rgba(0, 0, 0, 0.03);
  }
}

.balance-indicator {
  background: #f5f5f5;
  padding: 1rem;
  border-radius: 8px;
  border: 2px solid #e0e0e0;
}

.team-player-item {
  transition: background-color 0.2s ease;

  &:hover {
    background-color: rgba(0, 0, 0, 0.02);
  }
}

// Drag and Drop / Tap-to-Swap Styles
// Swappable player styles (Simplified - Click/Tap to swap)
.swappable-player {
  cursor: pointer;
  transition: all 0.3s ease;
  user-select: none;
  position: relative;
  touch-action: manipulation;

  &:active {
    background-color: rgba(0, 0, 0, 0.08);
  }

  &.selected-for-swap {
    background: linear-gradient(90deg, rgba(33, 186, 69, 0.2), transparent);
    border-left: 4px solid #21ba45;
    box-shadow: 0 4px 12px rgba(33, 186, 69, 0.3);
    animation: pulse-green 1.5s ease-in-out infinite;
  }

  &.can-swap-with:hover {
    background-color: rgba(33, 186, 69, 0.1);
    border: 2px dashed #21ba45;
    transform: translateX(4px);
  }

  &:hover:not(.selected-for-swap) {
    background-color: rgba(0, 0, 0, 0.04);
    transform: translateX(4px);
  }
}

.team-drop-area {
  min-height: 200px;
  position: relative;
}

.empty-team-drop {
  opacity: 0.6;
}

// Animations
@keyframes pulse {
  0%,
  100% {
    opacity: 1;
  }

  50% {
    opacity: 0.5;
  }
}

@keyframes pulse-green {
  0%,
  100% {
    box-shadow: 0 4px 12px rgba(33, 186, 69, 0.3);
    border-left-width: 4px;
  }

  50% {
    box-shadow: 0 6px 20px rgba(33, 186, 69, 0.6);
    border-left-width: 6px;
  }
}

// Swap icon animations
.swap-icon-pulse {
  animation: icon-bounce 0.8s ease-in-out infinite;
}

@keyframes icon-bounce {
  0%,
  100% {
    transform: scale(1);
  }

  50% {
    transform: scale(1.2);
  }
}

// Avatar pulse animation
.swap-pulse {
  animation: avatar-pulse 1s ease-in-out infinite;
}

@keyframes avatar-pulse {
  0%,
  100% {
    transform: scale(1);
    box-shadow: 0 0 0 0 rgba(255, 255, 255, 0.7);
  }

  50% {
    transform: scale(1.1);
    box-shadow: 0 0 0 10px rgba(255, 255, 255, 0);
  }
}

// Speaking pulse animation for mute/unmute button
.speaking-pulse {
  animation: speaking-pulse 1.2s ease-in-out infinite;
}

@keyframes speaking-pulse {
  0%,
  100% {
    transform: scale(1);
    box-shadow: 0 0 0 0 rgba(33, 186, 69, 0.5);
  }

  50% {
    transform: scale(1.15);
    box-shadow: 0 0 0 8px rgba(33, 186, 69, 0);
  }
}

// Mobile dialog improvements
@media (max-width: 599px) {
  .q-dialog__inner {
    padding: 8px;
  }

  .q-dialog {
    .q-layout,
    .q-card {
      border-radius: 12px;
      box-shadow:
        0 15px 20px -5px rgba(0, 0, 0, 0.1),
        0 8px 8px -5px rgba(0, 0, 0, 0.04);
    }
  }

  // Override universal rule for mobile
  .q-dialog__inner > * {
    border-radius: 12px !important;
    box-shadow:
      0 15px 20px -5px rgba(0, 0, 0, 0.1),
      0 8px 8px -5px rgba(0, 0, 0, 0.04) !important;
  }

  .q-card {
    margin: 0 !important;
  }

  .q-card-section {
    padding: 16px !important;

    // Tighter padding for headers on mobile
    &.players-header,
    &.queue-header,
    &.matches-header {
      padding: 12px 16px !important;

      .text-h6 {
        font-size: 1rem;
      }
    }
  }

  .q-card-actions {
    flex-wrap: wrap;
    gap: 8px;
    padding: 12px 16px !important;

    .q-btn {
      flex: 1 1 auto;
      min-width: 100px;
    }
  }

  .team-card {
    margin-bottom: 12px;
  }

  // Improve text readability
  .text-h6 {
    font-size: 1.15rem;
  }

  .text-subtitle1 {
    font-size: 1rem;
  }

  // Make dialog buttons stack on very small screens
  @media (max-width: 360px) {
    .q-card-actions {
      flex-direction: column;

      .q-btn {
        width: 100%;
        min-width: unset;
      }
    }
  }
}

// Match Edit Dialog Styles
.player-edit-item {
  transition: all 0.2s ease;

  &:hover {
    background-color: rgba(0, 0, 0, 0.02);
  }
}

// Enhanced Sticky Header Effects
.q-header[reveal] {
  transition:
    transform 0.3s ease,
    box-shadow 0.3s ease;

  &.q-header--hidden {
    transform: translateY(-100%);
  }

  &.q-header--revealed {
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.15);
  }
}

// Sticky Footer Effects
.q-footer {
  transition: box-shadow 0.3s ease;

  &.q-footer--revealed {
    box-shadow: 0 -2px 8px rgba(0, 0, 0, 0.15);
  }
}

// Page Sticky Enhancements
.q-page-sticky {
  z-index: 1000;

  .q-btn {
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
    transition:
      transform 0.2s ease,
      box-shadow 0.2s ease;

    &:hover {
      transform: scale(1.05);
      box-shadow: 0 6px 20px rgba(0, 0, 0, 0.25);
    }
  }
}

// Ensure footer buttons are properly positioned
.q-footer {
  position: relative !important;
  z-index: 100;

  .q-toolbar {
    position: relative !important;
    background: inherit;
  }

  .q-btn {
    position: relative !important;
    z-index: 101;
  }
}

// Prevent floating appearance of dialog buttons
.q-dialog .q-layout {
  display: flex;
  flex-direction: column;
  height: 100%;

  .q-page-container {
    flex: 1;
    overflow: hidden;
    display: flex;
    flex-direction: column;
  }

  .q-page {
    flex: 1;
    overflow-y: auto;
    padding-bottom: 0;
  }

  .q-footer {
    flex-shrink: 0;
    position: relative;
    bottom: 0;
    margin-top: auto;
  }
}

// Modern dialog styling with consistent border radius
.q-dialog {
  .q-layout {
    max-height: 90vh;
    overflow: hidden;
    border-radius: 16px;
    box-shadow:
      0 20px 25px -5px rgba(0, 0, 0, 0.1),
      0 10px 10px -5px rgba(0, 0, 0, 0.04);
  }

  .q-page {
    max-height: calc(90vh - 120px);
    overflow-y: auto;
  }

  .q-card {
    border-radius: 16px;
    box-shadow:
      0 20px 25px -5px rgba(0, 0, 0, 0.1),
      0 10px 10px -5px rgba(0, 0, 0, 0.04);
  }

  // Ensure all dialog containers have consistent styling
  .q-dialog__inner {
    .q-layout,
    .q-card {
      border-radius: 16px;
      box-shadow:
        0 20px 25px -5px rgba(0, 0, 0, 0.1),
        0 10px 10px -5px rgba(0, 0, 0, 0.04);
    }
  }
}

// Universal dialog styling - applies to ALL dialogs
.q-dialog__inner > * {
  border-radius: 16px !important;
  box-shadow:
    0 20px 25px -5px rgba(0, 0, 0, 0.1),
    0 10px 10px -5px rgba(0, 0, 0, 0.04) !important;
}

// More specific targeting for q-card dialogs
.q-dialog .q-card {
  border-radius: 16px !important;
  box-shadow:
    0 20px 25px -5px rgba(0, 0, 0, 0.1),
    0 10px 10px -5px rgba(0, 0, 0, 0.04) !important;
}

// Even more specific targeting for dialog cards
.q-dialog__inner .q-card {
  border-radius: 16px !important;
  box-shadow:
    0 20px 25px -5px rgba(0, 0, 0, 0.1),
    0 10px 10px -5px rgba(0, 0, 0, 0.04) !important;
}

// Consistent Mobile Dialog Sizing
@media (max-width: 768px) {
  .q-dialog {
    .q-layout {
      margin: 8px;
      max-height: calc(100vh - 16px);
      width: 95vw !important;
      min-width: unset !important;
      border-radius: 12px;
      box-shadow:
        0 15px 20px -5px rgba(0, 0, 0, 0.1),
        0 8px 8px -5px rgba(0, 0, 0, 0.04);
    }

    .q-card {
      border-radius: 12px;
      box-shadow:
        0 15px 20px -5px rgba(0, 0, 0, 0.1),
        0 8px 8px -5px rgba(0, 0, 0, 0.04);
    }

    .q-page {
      padding: 12px;
    }
  }

  // Override universal rule for tablet
  .q-dialog__inner > * {
    border-radius: 12px !important;
    box-shadow:
      0 15px 20px -5px rgba(0, 0, 0, 0.1),
      0 8px 8px -5px rgba(0, 0, 0, 0.04) !important;
  }

  // Override q-card rule for tablet
  .q-dialog .q-card {
    border-radius: 12px !important;
    box-shadow:
      0 15px 20px -5px rgba(0, 0, 0, 0.1),
      0 8px 8px -5px rgba(0, 0, 0, 0.04) !important;
  }

  // Override dialog inner q-card rule for tablet
  .q-dialog__inner .q-card {
    border-radius: 12px !important;
    box-shadow:
      0 15px 20px -5px rgba(0, 0, 0, 0.1),
      0 8px 8px -5px rgba(0, 0, 0, 0.04) !important;
  }
}

@media (max-width: 480px) {
  .q-dialog {
    .q-layout {
      width: 98vw !important;
      margin: 4px;
      border-radius: 8px;
      box-shadow:
        0 10px 15px -5px rgba(0, 0, 0, 0.1),
        0 6px 6px -5px rgba(0, 0, 0, 0.04);
    }

    .q-card {
      border-radius: 8px;
      box-shadow:
        0 10px 15px -5px rgba(0, 0, 0, 0.1),
        0 6px 6px -5px rgba(0, 0, 0, 0.04);
    }
  }

  // Override universal rule for small mobile
  .q-dialog__inner > * {
    border-radius: 8px !important;
    box-shadow:
      0 10px 15px -5px rgba(0, 0, 0, 0.1),
      0 6px 6px -5px rgba(0, 0, 0, 0.04) !important;
  }

  // Override q-card rule for small mobile
  .q-dialog .q-card {
    border-radius: 8px !important;
    box-shadow:
      0 10px 15px -5px rgba(0, 0, 0, 0.1),
      0 6px 6px -5px rgba(0, 0, 0, 0.04) !important;
  }

  // Override dialog inner q-card rule for small mobile
  .q-dialog__inner .q-card {
    border-radius: 8px !important;
    box-shadow:
      0 10px 15px -5px rgba(0, 0, 0, 0.1),
      0 6px 6px -5px rgba(0, 0, 0, 0.04) !important;
  }
}

// Mobile Tabs Styling
.mobile-card {
  border-radius: 12px;
  margin-top: 0.5rem;
  height: 100%;
  display: flex;
  flex-direction: column;
}

.mobile-card > .q-card-section:first-child {
  flex: 1 1 auto;
  display: flex;
  flex-direction: column;
  min-height: 0; // Critical for proper flex shrinking
}

.mobile-card-content {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 0; // Critical: allow flex item to shrink below content size
  padding-bottom: 1rem; // Add spacing at bottom for scroll visibility

  // Ensure the PlayerList component takes remaining space and scrolls
  .player-list {
    flex: 1;
    overflow-y: auto;
    min-height: 0; // Allow proper flex shrinking
  }

  // Fixed header elements (stats, filters) should not be part of scrolling
  > *:not(.player-list) {
    flex: 0 0 auto;
  }
}

// Adjust mobile card content for different screen sizes
@media (max-width: 480px) {
  .mobile-card-content {
    min-height: 300px;
  }
}

@media (max-height: 600px) {
  .mobile-card-content {
    min-height: 250px;
  }
}

// For very small screens
@media (max-width: 360px) {
  .mobile-card-content {
    min-height: 280px;
  }
}

// Tab styling for mobile
.q-tabs {
  background: white;
  border-radius: 12px 12px 0 0;

  .q-tab {
    border-radius: 8px 8px 0 0;
    margin: 0 2px;
    min-height: 56px;
    transition: transform 0.1s ease;

    &.q-tab--active {
      background: linear-gradient(135deg, #667eea 0%, #5a67d8 100%);
      color: white !important;
    }

    // Shake animation for tab updates
    &.shake {
      animation: tabShake 0.6s ease-in-out;
    }

    .q-icon {
      font-size: 1.2rem;
    }
  }
}

// Ensure mobile tab panels have proper height for scrolling
.lt-md {
  .q-tab-panels {
    height: 100%;
  }

  .q-tab-panel {
    height: 100%;
    min-height: 500px; // Ensure enough height for all tabs
    padding: 0;

    .mobile-card {
      height: 100%;
    }
  }

  // All cards: let flex layout determine height dynamically based on visible controls
  .queue-card .mobile-card-content,
  .players-card .mobile-card-content,
  .matches-card .mobile-card-content {
    flex: 1;
    min-height: 0; // Allow shrinking to fit available space
  }

  // Mobile queue list: shorter max-height when admin controls are visible
  .queue-card .player-list {
    max-height: v-bind(queueMaxHeightMobile);
  }

  // Mobile players list: capped scrollable height
  .players-card .player-list {
    max-height: calc(100vh - 280px);
  }

  // Mobile matches list: capped scrollable height
  .matches-card .q-list {
    max-height: calc(100vh - 280px);
  }
}

// Tab shake animation keyframes
@keyframes tabShake {
  0%,
  100% {
    transform: translateX(0);
  }

  10%,
  30%,
  50%,
  70%,
  90% {
    transform: translateX(-2px);
  }

  20%,
  40%,
  60%,
  80% {
    transform: translateX(2px);
  }
}

.q-tab-panels {
  background: white;
  border-radius: 0 0 12px 12px;

  .q-tab-panel {
    padding: 0.5rem;
  }
}

// Responsive tab adjustments
@media (max-width: 480px) {
  .q-tabs {
    .q-tab {
      min-height: 52px;
      font-size: 0.75rem;

      .q-tab__content {
        min-width: unset;
        padding: 0 8px;
      }

      .q-icon {
        font-size: 1.1rem;
      }
    }
  }

  // All cards: keep reasonable minimum height on very small screens
  .queue-card .mobile-card-content,
  .players-card .mobile-card-content,
  .matches-card .mobile-card-content {
    min-height: 280px;
  }
}

// Feedback list ellipsis styling
.feedback-list {
  .q-item__section--main {
    min-width: 0;
  }

  .q-item__label.text-weight-medium,
  .q-item__label.text-grey-7,
  .q-item__label.text-grey-8 {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}
</style>
