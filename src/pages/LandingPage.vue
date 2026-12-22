<template>
  <q-page class="landing-page">
    <LandingNav />
    <LandingHero />
    <LandingProblem />
    <LandingPaddleStack />
    <LandingSolution />
    <LandingHowItWorks />
    <LandingBooking />
    <LandingCoaches />
    <LandingAudience />
    <LandingModes />
    <LandingFeatures />
    <LandingDupr />
    <LandingFAQ />
    <LandingCTA />
    <LandingFooter />
  </q-page>
</template>

<script setup lang="ts">
import LandingNav from 'src/components/landing/LandingNav.vue';
import LandingHero from 'src/components/landing/LandingHero.vue';
import LandingProblem from 'src/components/landing/LandingProblem.vue';
import LandingPaddleStack from 'src/components/landing/LandingPaddleStack.vue';
import LandingSolution from 'src/components/landing/LandingSolution.vue';
import LandingModes from 'src/components/landing/LandingModes.vue';
import LandingAudience from 'src/components/landing/LandingAudience.vue';
import LandingFeatures from 'src/components/landing/LandingFeatures.vue';
import LandingHowItWorks from 'src/components/landing/LandingHowItWorks.vue';
import LandingBooking from 'src/components/landing/LandingBooking.vue';
import LandingCoaches from 'src/components/landing/LandingCoaches.vue';
import LandingDupr from 'src/components/landing/LandingDupr.vue';
import LandingFAQ from 'src/components/landing/LandingFAQ.vue';
import LandingCTA from 'src/components/landing/LandingCTA.vue';
import LandingFooter from 'src/components/landing/LandingFooter.vue';

defineOptions({ name: 'LandingPage' });
</script>

<style lang="scss" scoped>
.landing-page {
  background: linear-gradient(135deg, #f5f7fa 0%, #c3cfe2 100%);
}
</style>
