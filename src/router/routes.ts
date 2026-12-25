import { RouteRecordRaw } from 'vue-router';
import MainLayout from 'layouts/MainLayout.vue';

const routes: RouteRecordRaw[] = [
  {
    path: '/',
    component: MainLayout,
    children: [
      {
        path: '',
        component: () => import('pages/LandingPage.vue'),
      },
      {
        path: 'profile',
        component: () => import('pages/PlayerPage.vue'),
        meta: { requiresAuth: true },
      },
      {
        path: 'clubs',
        component: () => import('pages/ClubsPage.vue'),
        meta: { requiresAuth: true },
      },
      {
        path: 'login',
        component: () => import('pages/LoginPage.vue'),
        meta: { requiresUnauth: true },
      },
      {
        path: 'register',
        component: () => import('pages/RegisterPage.vue'),
        meta: { requiresUnauth: true },
      },
      {
        path: 'forgot-password',
        component: () => import('pages/ForgotPasswordPage.vue'),
        meta: { requiresUnauth: true },
      },
      {
        path: 'reset-password',
        component: () => import('pages/ResetPasswordPage.vue'),
        meta: { requiresUnauth: true },
      },
      {
        path: 'delete-account',
        component: () => import('pages/DeleteAccountPage.vue'),
      },
      {
        path: 'club/:clubId',
        component: () => import('pages/ClubPage.vue'),
        meta: { requiresAuth: true },
      },
      {
        path: 'openplay',
        component: () => import('pages/ClubPage.vue'),
      },
      {
        path: 'play',
        component: () => import('pages/PlayPage.vue'),
      },
      // ── Coach directory (/coaches) — public, contacts login-gated ─────
      {
        path: 'coaches',
        component: () => import('pages/coaches/CoachesPage.vue'),
      },
      {
        path: 'coaches/:slug',
        component: () => import('pages/coaches/CoachDetailPage.vue'),
      },
      {
        path: 'coach/edit',
        component: () => import('pages/coaches/CoachEditPage.vue'),
        meta: { requiresAuth: true },
      },
      // ── Court booking (/book) ──────────────────────────────
      {
        path: 'book',
        component: () => import('pages/book/BookVenuesPage.vue'),
      },
      {
        // wrong-guess safety: the venues list is /book, not /book/venues
        path: 'book/venues',
        redirect: '/book',
      },
      {
        // self-service venue onboarding — 1-month trial, one court, defaults
        path: 'book/register',
        component: () => import('pages/book/BookRegisterVenuePage.vue'),
        meta: { requiresAuth: true },
      },
      {
        path: 'book/v/:slug',
        component: () => import('pages/book/BookVenuePage.vue'),
      },
      {
        path: 'book/v/:slug/book',
        component: () => import('pages/book/BookSlotsPage.vue'),
      },
      {
        path: 'book/checkout',
        component: () => import('pages/book/BookCheckoutPage.vue'),
        meta: { requiresAuth: true },
      },
      {
        path: 'book/confirmation/:id',
        component: () => import('pages/book/BookConfirmationPage.vue'),
        meta: { requiresAuth: true },
      },
      {
        path: 'book/my',
        component: () => import('pages/book/BookMyPage.vue'),
        meta: { requiresAuth: true },
      },
      {
        path: 'book/my/:id',
        component: () => import('pages/book/BookBookingPage.vue'),
        meta: { requiresAuth: true },
      },
      // ── Venue staff/admin console (/manage) ─────────────────────────────
      {
        path: 'manage',
        component: () => import('pages/manage/VenueAdminLayout.vue'),
        meta: { requiresAuth: true },
        children: [
          { path: '', redirect: '/manage/today' },
          {
            path: 'today',
            component: () => import('pages/manage/ManageTodayPage.vue'),
            meta: { requiresAuth: true },
          },
          {
            path: 'payments',
            component: () => import('pages/manage/ManagePaymentsPage.vue'),
            meta: { requiresAuth: true },
          },
          {
            path: 'bookings',
            component: () => import('pages/manage/ManageBookingsPage.vue'),
            meta: { requiresAuth: true },
          },
          {
            path: 'bookings/:id',
            component: () => import('pages/manage/ManageBookingDetailPage.vue'),
            meta: { requiresAuth: true },
          },
          {
            path: 'customers',
            component: () => import('pages/manage/ManageCustomersPage.vue'),
            meta: { requiresAuth: true },
          },
          {
            path: 'walkin',
            component: () => import('pages/manage/ManageWalkInPage.vue'),
            meta: { requiresAuth: true },
          },
          {
            path: 'facility',
            component: () => import('pages/manage/ManageFacilityPage.vue'),
            meta: { requiresAuth: true },
          },
          {
            path: 'settings',
            component: () => import('pages/manage/ManageSettingsPage.vue'),
            meta: { requiresAuth: true },
          },
        ],
      },
    ],
  },

  // Always leave this as last one,
  // but you can also remove it
  {
    path: '/:catchAll(.*)*',
    component: () => import('pages/ErrorNotFound.vue'),
  },
];

export default routes;
