<template>
  <q-page class="book-page">
    <div class="book-container">
      <div class="book-header">
        <q-btn flat dense round icon="arrow_back" @click="$router.push('/coaches')" />
        <div class="col">
          <div class="book-title">Coach Profile</div>
        </div>
        <q-btn flat dense round icon="share" aria-label="Copy link" @click="copyLink" />
      </div>

      <q-inner-loading :showing="loading" />

      <div v-if="!loading && !coach" class="coach-empty">
        <q-icon name="person_off" size="56px" color="grey-4" class="q-mb-sm" />
        <div class="text-subtitle1 text-weight-medium">Coach not found</div>
        <div class="text-caption q-mt-xs">This profile may have been unpublished.</div>
        <q-btn flat dense color="accent" label="Browse coaches" class="q-mt-sm" to="/coaches" />
      </div>

      <template v-if="!loading && coach">
        <q-card class="book-card q-mb-md">
          <q-card-section class="q-pa-md">
            <div class="coach-detail-hero">
              <div class="coach-card-avatar coach-card-avatar--lg">
                <img v-if="avatarUrl" :src="avatarUrl" alt="" />
                <template v-else>{{ initialOf(coach.display_name) }}</template>
              </div>
              <div class="col">
                <div class="row items-center q-gutter-xs">
                  <span class="text-h6 text-weight-bold">{{ coach.display_name }}</span>
                  <CoachVerifiedBadge v-if="coachIsPro" />
                </div>
                <div v-if="coach.headline" class="text-body2 text-grey-8 q-mt-xs">{{ coach.headline }}</div>
                <div class="coach-chip-row q-mt-sm">
                  <span v-if="rating" class="coach-rating-chip" :class="`coach-rating-chip--${rating.kind}`">
                    {{ rating.label }} {{ rating.value }}
                  </span>
                  <span v-if="coach.accepting_students" class="coach-accepting-pill">Accepting students</span>
                </div>
                <div
                  class="coach-stars-row coach-stars-clickable q-mt-xs"
                  title="Read reviews"
                  @click="scrollToReviews"
                >
                  <q-rating
                    :model-value="Number(coach.rating_avg) || 0" size="16px" readonly
                    color="amber-7" color-selected="amber-7" icon="star" :max="5"
                  />
                  <span class="text-weight-medium">{{ formatRatingAvg(coach.rating_avg) }}</span>
                  <span>· {{ formatReviewCount(coach.review_count) }}</span>
                </div>
              </div>
            </div>

            <div v-if="coach.areas?.length" class="q-mt-sm">
              <div class="coach-section-title">Coaching areas</div>
              <div class="coach-area-chips">
                <q-chip
                  v-for="a in coach.areas" :key="a.code" dense unelevated
                  color="purple-1" text-color="purple-9" icon="place" size="sm"
                >{{ coachAreaLabel(a) }}</q-chip>
              </div>
            </div>
          </q-card-section>
        </q-card>

        <!-- contact: login-gated. guests never receive the fields server-side -->
        <q-card class="book-card q-mb-md">
          <q-card-section class="q-pa-md">
            <div class="coach-section-title">Contact</div>
            <template v-if="authed">
              <q-inner-loading :showing="contactLoading" />
              <template v-if="contact">
                <div v-if="contact.contact_phone" class="coach-contact-row">
                  <q-icon name="phone" color="accent" size="20px" />
                  <span class="col text-body2">{{ contact.contact_phone }}</span>
                  <q-btn flat dense no-caps color="accent" size="sm" icon="call" label="Call"
                    :href="`tel:${contact.contact_phone}`" />
                  <q-btn flat dense round color="grey-7" size="sm" icon="content_copy"
                    aria-label="Copy phone" @click="copyText(contact.contact_phone!, 'Phone copied')" />
                </div>
                <div v-if="contact.contact_email" class="coach-contact-row">
                  <q-icon name="mail" color="accent" size="20px" />
                  <span class="col text-body2 ellipsis">{{ contact.contact_email }}</span>
                  <q-btn flat dense no-caps color="accent" size="sm" icon="mail" label="Email"
                    :href="`mailto:${contact.contact_email}`" />
                  <q-btn flat dense round color="grey-7" size="sm" icon="content_copy"
                    aria-label="Copy email" @click="copyText(contact.contact_email!, 'Email copied')" />
                </div>
                <div v-if="!contact.contact_phone && !contact.contact_email" class="text-caption text-grey-7">
                  This coach hasn't shared contact details.
                </div>
              </template>
            </template>
            <template v-else>
              <div class="row items-center q-gutter-sm">
                <q-icon name="lock" color="grey-6" size="20px" />
                <span class="col text-body2 text-grey-7">Log in to view this coach's contact details</span>
              </div>
              <div class="row q-gutter-sm q-mt-sm">
                <q-btn unelevated rounded color="accent" no-caps dense label="Log in" @click="goLogin" />
                <q-btn outline rounded color="accent" no-caps dense label="Create account" @click="goSignup" />
              </div>
            </template>
          </q-card-section>
        </q-card>

        <q-card v-if="coach.bio" class="book-card q-mb-md">
          <q-card-section class="q-pa-md">
            <div class="coach-section-title">About</div>
            <div class="text-body2 text-grey-8" style="white-space: pre-line">{{ coach.bio }}</div>
          </q-card-section>
        </q-card>

        <q-card v-if="credentialsList.length" class="book-card q-mb-md">
          <q-card-section class="q-pa-md">
            <div class="coach-section-title">Credentials</div>
            <ul class="coach-credentials-list">
              <li v-for="(cred, i) in credentialsList" :key="i">{{ cred }}</li>
            </ul>
            <div class="text-caption text-grey-6 q-mt-xs">Provided by the coach</div>
          </q-card-section>
        </q-card>

        <!-- reviews -->
        <q-card id="reviews" ref="reviewsCard" class="book-card q-mb-md">
          <q-card-section class="q-pa-md">
            <div class="row items-center">
              <div class="coach-section-title col" style="margin-bottom: 0">Reviews</div>
              <q-btn
                v-if="authed && !isOwnProfile && !editingReview"
                outline rounded dense no-caps color="accent" size="sm"
                :label="myReview ? 'Edit your review' : 'Write a review'"
                icon="rate_review"
                @click="startReview"
              />
            </div>

            <!-- write/edit form -->
            <div v-if="editingReview" class="q-mt-md">
              <div class="text-caption text-grey-7 q-mb-xs">Your rating</div>
              <q-rating
                v-model="formRating" size="28px" color="amber-7" color-selected="amber-7"
                icon="star" :max="5" class="coach-star-input"
              />
              <q-input
                v-model="formComment" type="textarea" outlined dense autogrow
                label="Your review (optional)" class="q-mt-sm"
                maxlength="500" counter
              />
              <div class="row q-gutter-sm q-mt-sm">
                <q-btn
                  unelevated rounded color="accent" no-caps dense
                  :label="myReview ? 'Update review' : 'Submit review'"
                  :loading="submittingReview" :disable="formRating < 1"
                  @click="submitReview"
                />
                <q-btn flat dense no-caps color="grey-7" label="Cancel" @click="editingReview = false" />
                <q-space />
                <q-btn
                  v-if="myReview" flat dense no-caps color="negative" size="sm" label="Delete"
                  :loading="submittingReview" @click="removeReview"
                />
              </div>
              <div v-if="reviewError" class="text-caption text-negative q-mt-xs">{{ reviewError }}</div>
            </div>

            <div v-if="!authed" class="text-caption text-grey-7 q-mt-sm">
              <a href="#" class="text-accent" @click.prevent="goLogin">Log in</a> to write a review.
            </div>

            <div v-if="!reviews.length" class="text-caption text-grey-6 q-mt-md">
              {{ formatReviewCount(0) }} — be the first to share your experience.
            </div>

            <div v-for="r in reviews" :key="r.id" class="coach-review-card q-mt-sm">
              <div class="row items-center q-gutter-xs">
                <span class="text-weight-medium text-body2">{{ r.reviewer_name }}</span>
                <q-rating
                  :model-value="r.rating" size="13px" readonly
                  color="amber-7" color-selected="amber-7" icon="star" :max="5"
                />
                <q-space />
                <span class="text-caption text-grey-6">{{ reviewDateLabel(r.date_created) }}</span>
              </div>
              <div v-if="r.comment" class="text-body2 text-grey-8 q-mt-xs">{{ r.comment }}</div>
              <div v-if="myReview && r.id === myReview.id" class="text-caption text-accent q-mt-xs">Your review</div>
            </div>
          </q-card-section>
        </q-card>
      </template>
    </div>
  </q-page>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useQuasar } from 'quasar';
import { likhaClient, isAuthenticated } from 'src/services/likhaClient';
import { readMe } from '@likha-erp/likha-sdk';
import {
  fetchCoachBySlug,
  fetchCoachContact,
  fetchCoachReviews,
  fetchPublicDuprSettings,
  fetchLiveDuprRatings,
  submitCoachReview,
  deleteCoachReview,
  type CoachProfileRow,
  type CoachUserPublic,
  type CoachReviewRow,
} from 'src/composables/useCoaches';
import {
  coachAreaLabel,
  coachRatingDisplay,
  formatRatingAvg,
  formatReviewCount,
  parseCredentials,
  reviewDateLabel,
  type CoachRatingDisplay,
} from 'src/utils/coachHelpers';
import { toDuprScale } from 'src/utils/playerHelpers';
import { fileUrl } from 'src/composables/useBooking';
import { isProActive } from 'src/composables/useProFeatures';
import CoachVerifiedBadge from 'src/components/coach/CoachVerifiedBadge.vue';

defineOptions({ name: 'CoachDetailPage' });

const route = useRoute();
const router = useRouter();
const $q = useQuasar();

const loading = ref(true);
const coach = ref<CoachProfileRow | null>(null);
const reviews = ref<CoachReviewRow[]>([]);
const authed = ref(isAuthenticated());
const meId = ref<string | null>(null);
const contact = ref<{ contact_phone: string | null; contact_email: string | null } | null>(null);
const contactLoading = ref(false);
const rating = ref<CoachRatingDisplay | null>(null);
const hideInternal = ref(true);

const reviewsCard = ref<{ $el: HTMLElement } | null>(null);

function scrollToReviews() {
  reviewsCard.value?.$el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

const editingReview = ref(false);
const formRating = ref(0);
const formComment = ref('');
const submittingReview = ref(false);
const reviewError = ref('');

const slug = computed(() => String(route.params.slug ?? ''));

const avatarUrl = computed(() => {
  const u = coach.value && typeof coach.value.user === 'object' ? (coach.value.user as CoachUserPublic) : null;
  return u?.avatar ? fileUrl(u.avatar) : null;
});

const credentialsList = computed(() => parseCredentials(coach.value?.credentials));

const myReview = computed(() => {
  if (!meId.value) return null;
  return reviews.value.find((r) => r.user === meId.value) ?? null;
});

const coachIsPro = computed(() => {
  const u = coach.value?.user;
  return typeof u === 'object' && u !== null ? isProActive(u.last_payment) : false;
});

const isOwnProfile = computed(() => {
  if (!meId.value || !coach.value) return false;
  const u = coach.value.user;
  return typeof u === 'object' && u !== null && u.id === meId.value;
});

function initialOf(name: string | null): string {
  return (name ?? '?').trim().charAt(0).toUpperCase() || '?';
}

function copyText(text: string, message: string) {
  void navigator.clipboard?.writeText(text).then(() => {
    $q.notify({ type: 'positive', message, timeout: 1200 });
  });
}

function copyLink() {
  copyText(window.location.href, 'Link copied');
}

function goLogin() {
  void router.push({ path: '/login', query: { redirect: route.fullPath } });
}

function goSignup() {
  void router.push({ path: '/register', query: { redirect: route.fullPath } });
}

function startReview() {
  formRating.value = myReview.value?.rating ?? 0;
  formComment.value = myReview.value?.comment ?? '';
  reviewError.value = '';
  editingReview.value = true;
}

async function reloadReviewsAndAggregates() {
  if (!coach.value) return;
  const [freshReviews, freshProfile] = await Promise.all([
    fetchCoachReviews(coach.value.id, authed.value),
    fetchCoachBySlug(slug.value),
  ]);
  reviews.value = freshReviews;
  if (freshProfile) {
    coach.value.review_count = freshProfile.review_count;
    coach.value.rating_avg = freshProfile.rating_avg;
  }
}

async function submitReview() {
  if (!coach.value || formRating.value < 1) return;
  submittingReview.value = true;
  reviewError.value = '';
  // contract: flows always return HTTP 200 — check body.ok, never status
  const res = await submitCoachReview(coach.value.id, formRating.value, formComment.value.trim());
  submittingReview.value = false;
  if (!res.ok) {
    reviewError.value = res.error ?? 'Could not save review — please try again';
    return;
  }
  editingReview.value = false;
  $q.notify({ type: 'positive', message: 'Review published', timeout: 1500 });
  await reloadReviewsAndAggregates();
}

async function removeReview() {
  if (!coach.value) return;
  submittingReview.value = true;
  reviewError.value = '';
  const res = await deleteCoachReview(coach.value.id);
  submittingReview.value = false;
  if (!res.ok) {
    reviewError.value = res.error ?? 'Could not delete review — please try again';
    return;
  }
  editingReview.value = false;
  $q.notify({ type: 'positive', message: 'Review deleted', timeout: 1500 });
  await reloadReviewsAndAggregates();
}

async function resolveRating(c: CoachProfileRow) {
  const u = typeof c.user === 'object' && c.user !== null ? c.user : null;
  if (!u) return;
  let doubles = u.dupr_doubles_rating;
  if (u.dupr_id) {
    const live = await fetchLiveDuprRatings([u.dupr_id]);
    doubles = live[u.dupr_id]?.doubles ?? doubles;
  }
  rating.value = coachRatingDisplay(
    { duprDoubles: doubles, internalRating: u.rating, hideInternalRating: hideInternal.value },
    toDuprScale,
  );
  if (rating.value.kind === 'none') rating.value = null;
}

onMounted(async () => {
  const settingsPromise = fetchPublicDuprSettings().then((s) => {
    if (s) hideInternal.value = !!s.hide_internal_rating;
  });

  const profile = await fetchCoachBySlug(slug.value);
  coach.value = profile;
  loading.value = false;
  if (!profile) return;

  const jobs: Promise<unknown>[] = [settingsPromise];

  // reviews — guests get the privacy shape (no user ids); authed users get
  // user ids solely for own-review detection
  jobs.push(fetchCoachReviews(profile.id, authed.value).then((r) => { reviews.value = r; }));

  if (authed.value) {
    contactLoading.value = true;
    jobs.push(
      fetchCoachContact(profile.id).then((c) => {
        contact.value = c;
        contactLoading.value = false;
      }),
    );
    jobs.push(
      likhaClient.request(readMe() as never).then((me) => {
        meId.value = (me as { id?: string })?.id ?? null;
      }).catch(() => { /* own-review detection degrades, server still enforces */ }),
    );
  }

  await Promise.allSettled(jobs);
  void resolveRating(profile);
  // deep-linked from directory cards: /coaches/:slug#reviews
  if (route.hash === '#reviews') {
    setTimeout(scrollToReviews, 150);
  }
});
</script>
