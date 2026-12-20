<template>
  <section class="section dupr-section">
    <div class="container">
      <div class="row q-col-gutter-xl items-center">
        <div class="col-12 col-md-6">
          <div class="dupr-badge row items-center q-mb-md">
            <q-icon name="verified" size="20px" color="accent" class="q-mr-xs" />
            Official DUPR partner
          </div>
          <h2 class="section-title text-left">
            Your rating, on the record.
          </h2>
          <p class="dupr-copy">
            DinkMatch connects directly with DUPR — the rating system
            pickleball runs on. Link your account once, and your official
            rating travels with you in-app.
          </p>
          <ul class="dupr-list">
            <li v-for="point in points" :key="point">
              <q-icon name="check_circle" size="18px" color="accent" class="q-mr-sm" />
              {{ point }}
            </li>
          </ul>
        </div>
        <div class="col-12 col-md-6 text-center">
          <div class="dupr-card">
            <img :src="duprLogo" alt="DUPR" class="dupr-mark q-mb-md" />
            <div class="dupr-card-row">
              <span class="dupr-label">Your DUPR</span>
              <span class="dupr-value">4.25</span>
            </div>
            <div class="dupr-card-row">
              <span class="dupr-label">Match reported</span>
              <span class="dupr-status">Sent to DUPR — no typing</span>
            </div>
            <div class="dupr-card-row">
              <span class="dupr-label">Bulk export</span>
              <span class="dupr-status">DUPR-ready CSV</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import duprLogo from 'src/assets/dupr-logo.png';

const points = [
  'Connect your DUPR account and see your official rating next to your name',
  'Clubs submit completed matches straight to DUPR — results count immediately',
  'Export a DUPR-ready CSV for bulk upload when you need it',
  'Ratings stay honest: verified scores, real opponents, one source of truth',
];
</script>

<style lang="scss" scoped>
$brand-gradient: linear-gradient(135deg, #667eea 0%, #764ba2 100%);

.container {
  max-width: 1200px;
  margin: 0 auto;
  padding: 0 1.5rem;
  width: 100%;
}

.dupr-section {
  padding: 4rem 1.5rem;
  background: white;
}

.section-title {
  font-size: clamp(1.6rem, 4vw, 2.25rem);
  font-weight: 800;
  color: #2d2d3a;
  margin: 0 0 0.75rem;
}

.dupr-badge {
  display: inline-flex;
  font-size: 0.8rem;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: #2d2d3a;
}

.dupr-copy {
  font-size: 1.05rem;
  color: #6b7280;
  max-width: 520px;
}

.dupr-list {
  list-style: none;
  padding: 0;
  margin: 1.25rem 0 0;

  li {
    display: flex;
    align-items: flex-start;
    margin-bottom: 0.65rem;
    color: #4b5563;
    font-size: 0.98rem;
  }
}

.dupr-card {
  max-width: 360px;
  margin: 0 auto;
  background: #f8f9fc;
  border: 1px solid #e6e8f0;
  border-radius: 18px;
  padding: 28px 24px;
  box-shadow: 0 14px 34px rgba(45, 45, 58, 0.1);
}

.dupr-mark {
  height: 44px;
  object-fit: contain;
}

.dupr-card-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 10px 0;
  border-top: 1px solid #e6e8f0;
  font-size: 0.92rem;
}

.dupr-label {
  color: #6b7280;
}

.dupr-value {
  font-weight: 800;
  font-size: 1.2rem;
  color: #2d2d3a;
}

.dupr-status {
  color: #0f9d58;
  font-weight: 600;
}
</style>
