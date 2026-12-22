<template>
  <section class="section coaches-section">
    <div class="container">
      <div class="text-center q-mb-xl">
        <div class="coaches-badge q-mb-md">Coach directory</div>
        <h2 class="section-title">Find a coach. Level up faster.</h2>
        <p class="section-subtitle">
          Search pickleball coaches by city, check their ratings and student
          reviews, and contact them directly — no middleman.
        </p>
      </div>

      <div class="row q-col-gutter-lg items-center q-mb-xl">
        <div class="col-12 col-md-5">
          <div class="coach-phone">
            <div class="phone-screen">
              <div class="phone-search">
                <q-icon name="search" size="14px" color="grey-6" />
                coach in makati…
              </div>
              <div class="mini-coach-card">
                <div class="mini-avatar">R</div>
                <div class="col">
                  <div class="mini-name row items-center q-gutter-xs">
                    Coach Ria
                    <span class="mini-verified">
                      <q-icon name="verified" size="12px" color="blue-7" /> Verified
                    </span>
                  </div>
                  <div class="mini-headline">Beginner-friendly — drills that stick</div>
                  <div class="mini-pills row q-gutter-xs">
                    <span class="mini-pill dupr">DUPR 4.25</span>
                    <span class="mini-pill accepting">Accepting students</span>
                  </div>
                  <div class="mini-stars">
                    <q-icon name="star" size="11px" color="amber-7" v-for="n in 4" :key="n" />
                    <q-icon name="star" size="11px" color="grey-4" />
                    <span class="mini-avg">4.8 · 12 reviews</span>
                  </div>
                  <div class="mini-areas">
                    <q-icon name="place" size="11px" color="grey-6" />
                    Makati City · Taguig City
                  </div>
                </div>
              </div>
              <div class="mini-coach-card faded">
                <div class="mini-avatar alt">J</div>
                <div class="col">
                  <div class="mini-name">Coach Jasper</div>
                  <div class="mini-headline">Tournament prep &amp; strategy</div>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div class="col-12 col-md-7">
          <div class="row q-col-gutter-md">
            <div
              v-for="f in features"
              :key="f.title"
              class="col-12 col-sm-6"
            >
              <div class="coach-feature">
                <q-icon :name="f.icon" size="24px" color="accent" class="q-mr-sm" />
                <div>
                  <div class="text-subtitle1 text-weight-bold">{{ f.title }}</div>
                  <div class="text-body2 text-grey-7">{{ f.desc }}</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="text-center">
        <p class="coaches-proof">
          Are you a coach? List yourself for free — your profile, your areas,
          your students. No commission, ever.
        </p>
        <q-btn
          unelevated
          rounded
          no-caps
          color="accent"
          icon-right="arrow_forward"
          label="Find a coach"
          @click="goCoaches"
        />
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { useRouter } from 'vue-router';

const router = useRouter();
const goCoaches = () => router.push('/coaches');

const features = [
  {
    icon: 'search',
    title: 'Search by city',
    desc: 'Filter by province or city/municipality — coverage across the Philippines, powered by official PSGC data.',
  },
  {
    icon: 'verified',
    title: 'Verified coaches',
    desc: 'Coaches with an active DinkMatch Pro subscription carry a Verified badge on their profile and cards.',
  },
  {
    icon: 'star',
    title: 'Ratings & reviews',
    desc: 'DUPR or in-app skill ratings plus honest student reviews — one per player, no ballot-stuffing.',
  },
  {
    icon: 'lock',
    title: 'Contacts stay private',
    desc: 'Coach phone numbers and emails are only visible to logged-in players — never exposed to the open web.',
  },
  {
    icon: 'phone',
    title: 'Direct contact',
    desc: 'Call or email the coach yourself and arrange lessons directly. DinkMatch takes no cut.',
  },
  {
    icon: 'school',
    title: 'Free coach listings',
    desc: 'Coaches publish their own profile in minutes — areas, bio, credentials — live the moment they publish.',
  },
];
</script>

<style lang="scss" scoped>
.container {
  max-width: 1200px;
  margin: 0 auto;
  padding: 0 1.5rem;
  width: 100%;
}

.section {
  padding: 4rem 1.5rem;
}

.coaches-section {
  background: linear-gradient(180deg, #f4f6fb 0%, #ffffff 100%);
}

.coaches-badge {
  display: inline-block;
  font-size: 0.8rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: #1d4ed8;
  background: #e3edfb;
  border: 1px solid #c3d9f5;
  border-radius: 999px;
  padding: 4px 14px;
}

.section-title {
  font-size: clamp(1.6rem, 4vw, 2.25rem);
  font-weight: 800;
  color: #2d2d3a;
  margin: 0 0 0.75rem;
}

.section-subtitle {
  font-size: 1.05rem;
  color: #6b7280;
  max-width: 640px;
  margin: 0 auto;
}

.coach-feature {
  display: flex;
  align-items: flex-start;
  padding: 14px 12px;
  background: white;
  border: 1px solid #e6e8f0;
  border-radius: 12px;
  height: 100%;
}

.coach-phone {
  max-width: 320px;
  margin: 0 auto;
  background: #1e1e2e;
  border-radius: 28px;
  padding: 12px;
  box-shadow: 0 18px 40px rgba(45, 45, 58, 0.18);
}

.phone-screen {
  background: #f5f7fa;
  border-radius: 18px;
  padding: 16px 14px;
  font-size: 12px;
}

.phone-search {
  background: white;
  border: 1px solid #e2e6f0;
  border-radius: 999px;
  padding: 6px 12px;
  color: #9ca3af;
  margin-bottom: 12px;
  display: flex;
  align-items: center;
  gap: 6px;
}

.mini-coach-card {
  background: white;
  border: 1px solid #e6e8f0;
  border-radius: 12px;
  padding: 10px;
  display: flex;
  gap: 10px;
  margin-bottom: 8px;

  &.faded {
    opacity: 0.55;
    margin-bottom: 0;
  }
}

.mini-avatar {
  width: 40px;
  height: 40px;
  border-radius: 50%;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  color: white;
  font-weight: 800;
  font-size: 16px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;

  &.alt {
    background: linear-gradient(135deg, #0ea5e9 0%, #6366f1 100%);
  }
}

.mini-name {
  font-weight: 800;
  color: #2d2d3a;
  font-size: 13px;
}

.mini-verified {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  font-size: 9px;
  font-weight: 700;
  color: #1d4ed8;
  background: #dbeafe;
  border-radius: 999px;
  padding: 1px 6px;
}

.mini-headline {
  color: #6b7280;
  font-size: 11px;
  margin-bottom: 5px;
}

.mini-pills {
  margin-bottom: 5px;
}

.mini-pill {
  font-size: 9px;
  font-weight: 700;
  border-radius: 999px;
  padding: 2px 7px;

  &.dupr {
    background: #dbeafe;
    color: #1e40af;
  }

  &.accepting {
    background: #dcfce7;
    color: #15803d;
  }
}

.mini-stars {
  display: flex;
  align-items: center;
  gap: 1px;
  margin-bottom: 4px;
}

.mini-avg {
  font-size: 10px;
  color: #6b7280;
  margin-left: 4px;
}

.mini-areas {
  font-size: 10px;
  color: #6b7280;
  display: flex;
  align-items: center;
  gap: 2px;
}

.coaches-proof {
  color: #6b7280;
  max-width: 560px;
  margin: 0 auto 1rem;
}
</style>
