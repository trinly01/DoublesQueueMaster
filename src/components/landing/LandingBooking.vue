<template>
  <section class="section booking-section">
    <div class="container">
      <div class="text-center q-mb-xl">
        <div class="booking-badge q-mb-md">For venues</div>
        <h2 class="section-title">Your courts, bookable online.</h2>
        <p class="section-subtitle">
          DinkMatch also runs court reservations for venues — one link your
          customers book from, one console your staff work in.
        </p>
      </div>

      <div class="row q-col-gutter-lg items-center q-mb-xl">
        <div class="col-12 col-md-5">
          <div class="booking-phone">
            <div class="phone-screen">
              <div class="phone-venue">Paddle Ground SF</div>
              <div class="phone-sub">Pick a date, court &amp; time</div>
              <div class="phone-chips row q-gutter-xs">
                <span class="phone-chip active">Court 1<br /><b>₱200–350/hr</b></span>
                <span class="phone-chip">Court 2<br /><b>₱200–350/hr</b></span>
              </div>
              <div class="phone-slots">
                <span class="slot past">07–08<br />₱200</span>
                <span class="slot past">08–09<br />₱200</span>
                <span class="slot free">09–10<br />₱200</span>
                <span class="slot picked">10–11<br />₱200</span>
                <span class="slot picked">11–12<br />₱200</span>
                <span class="slot free">15–16<br />₱350</span>
                <span class="slot free">16–17<br />₱350</span>
                <span class="slot free">17–18<br />₱350</span>
              </div>
              <div class="phone-total">2 hrs · <b>₱400</b></div>
              <div class="phone-pay">Pay with GCash → upload receipt → play</div>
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
              <div class="booking-feature">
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
        <p class="booking-proof">
          Already live at venues in Pangasinan — customers book, pay, and play
          with no phone calls and no walk-in gambles.
        </p>
        <q-btn
          unelevated
          rounded
          no-caps
          color="accent"
          icon-right="arrow_forward"
          label="Book a court"
          @click="goVenues"
        />
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { useRouter } from 'vue-router';

const router = useRouter();
const goVenues = () => router.push('/book/venues');

const features = [
  {
    icon: 'link',
    title: 'One booking link',
    desc: 'Share it on Facebook — customers pick a court and time in seconds, no account needed to browse.',
  },
  {
    icon: 'schedule',
    title: 'Time-based pricing',
    desc: 'Cheaper mornings when no lights are needed, prime-time evenings — rates set per court, priced exactly.',
  },
  {
    icon: 'payments',
    title: 'GCash & bank payments',
    desc: 'Customers pay your account directly and upload the receipt. Staff verify in one tap — no middleman.',
  },
  {
    icon: 'storefront',
    title: 'Walk-in front desk',
    desc: 'Phone and walk-up bookings enter the same grid, so the court is never double-booked.',
  },
  {
    icon: 'event_busy',
    title: 'Closures & maintenance',
    desc: 'Block courts for events or repairs — customers see availability as it really is.',
  },
  {
    icon: 'badge',
    title: 'Staff roles',
    desc: 'Owners manage pricing and courts, front desk runs the day — everyone sees what they need.',
  },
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

.section {
  padding: 4rem 1.5rem;
}

.booking-section {
  background: linear-gradient(180deg, #ffffff 0%, #f4f6fb 100%);
}

.booking-badge {
  display: inline-block;
  font-size: 0.8rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: #764ba2;
  background: #f0e9f7;
  border: 1px solid #ddcdf0;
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

.booking-feature {
  display: flex;
  align-items: flex-start;
  padding: 14px 12px;
  background: white;
  border: 1px solid #e6e8f0;
  border-radius: 12px;
  height: 100%;
}

.booking-phone {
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

.phone-venue {
  font-weight: 800;
  color: #5b5bd6;
  font-size: 15px;
}

.phone-sub {
  color: #6b7280;
  margin-bottom: 8px;
}

.phone-chips {
  margin-bottom: 10px;
}

.phone-chip {
  background: white;
  border: 1px solid #e2e6f0;
  border-radius: 8px;
  padding: 4px 8px;
  line-height: 1.3;
  color: #6b7280;

  &.active {
    background: $brand-gradient;
    color: white;
    border-color: transparent;
  }
}

.phone-slots {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 5px;
  margin-bottom: 10px;
}

.slot {
  text-align: center;
  border-radius: 6px;
  padding: 5px 2px;
  line-height: 1.3;
  font-size: 10px;

  &.past {
    background: #e5e7eb;
    color: #9ca3af;
  }
  &.free {
    background: white;
    border: 1px solid #e2e6f0;
    color: #374151;
  }
  &.picked {
    background: #5b5bd6;
    color: white;
  }
}

.phone-total {
  font-size: 13px;
  color: #2d2d3a;
  margin-bottom: 6px;
}

.phone-pay {
  color: #0f9d58;
  font-weight: 600;
  font-size: 11px;
}

.booking-proof {
  color: #6b7280;
  max-width: 560px;
  margin: 0 auto 1rem;
}
</style>
