<template>
  <q-page class="flex flex-center login-page">
    <q-card class="q-pa-lg login-card shadow-4" bordered>
      <q-card-section class="text-center q-pt-none">
        <img
          :src="logoUrl"
          alt="Logo"
          class="brand-logo"
          style="height: 64px; margin-bottom: 8px"
        />
        <div class="text-h4 text-weight-bold text-primary brand-title q-mb-xs">
          DinkMatch
        </div>
        <div class="text-subtitle1 text-grey-7 q-mb-md">
          {{ venueStaffRedirect ? 'Sign in to manage your venue' : 'Sign in to your player account' }}
        </div>
      </q-card-section>

      <q-card-section v-if="venueStaffRedirect" class="q-pt-none q-pb-xs">
        <q-banner class="bg-purple-1 text-purple-9 rounded-borders" dense>
          <template v-slot:avatar>
            <q-icon name="storefront" color="accent" />
          </template>
          Venue staff use the same DinkMatch login. You will continue to venue and court management after signing in.
        </q-banner>
      </q-card-section>

      <!-- Email verification banner -->
      <q-card-section v-if="verifyStatus !== 'idle'" class="q-pt-none q-pb-xs">
        <q-banner
          v-if="verifyStatus === 'loading'"
          class="bg-blue-1 text-blue-9 rounded-borders"
          dense
        >
          <template v-slot:avatar>
            <q-spinner color="primary" size="20px" />
          </template>
          Verifying your email…
        </q-banner>

        <q-banner
          v-else-if="verifyStatus === 'success'"
          class="bg-green-1 text-green-9 rounded-borders"
          dense
        >
          <template v-slot:avatar>
            <q-icon name="check_circle" color="positive" />
          </template>
          Email verified! You can now sign in.
        </q-banner>

        <q-banner
          v-else-if="verifyStatus === 'error'"
          class="bg-red-1 text-red-9 rounded-borders"
          dense
        >
          <template v-slot:avatar>
            <q-icon name="error" color="negative" />
          </template>
          {{ verifyError }}
        </q-banner>
      </q-card-section>

      <q-card-section>
        <q-form @submit="onSubmit">
          <div class="row q-col-gutter-xs">
            <div class="col-12">
              <q-input
                filled
                v-model="email"
                type="email"
                label="Email Address"
                lazy-rules
                autocomplete="username"
                autocapitalize="off"
                autocorrect="off"
                :rules="[
                  (val) => (val && val.length > 0) || 'Please enter your email',
                ]"
                color="primary"
                dense
                hide-bottom-space
                :disable="loading"
              >
                <template v-slot:prepend>
                  <q-icon name="email" color="primary" />
                </template>
              </q-input>
            </div>

            <div class="col-12">
              <q-input
                filled
                v-model="password"
                :type="showPassword ? 'text' : 'password'"
                label="Password"
                lazy-rules
                autocomplete="current-password"
                :rules="[
                  (val) =>
                    (val && val.length > 0) || 'Please enter your password',
                ]"
                color="primary"
                dense
                hide-bottom-space
                :disable="loading"
              >
                <template v-slot:prepend>
                  <q-icon name="lock" color="primary" />
                </template>
                <template v-slot:append>
                  <q-icon
                    :name="showPassword ? 'visibility_off' : 'visibility'"
                    class="cursor-pointer"
                    color="grey-6"
                    @click="showPassword = !showPassword"
                  />
                </template>
              </q-input>
            </div>
          </div>

          <div class="row items-center justify-between q-mt-sm q-mb-sm">
            <q-checkbox
              v-model="rememberMe"
              label="Remember me"
              color="primary"
              size="sm"
              dense
            />
            <router-link
              to="/forgot-password"
              class="text-primary text-caption text-weight-medium text-decoration-none"
              >Forgot password?</router-link
            >
          </div>

          <div>
            <q-btn
              label="Login"
              type="submit"
              color="primary"
              size="lg"
              class="full-width login-btn"
              :loading="loading"
              :disable="!email || !password"
              unelevated
              rounded
            />
          </div>

          <q-space />

          <div class="text-center q-mt-md">
            <q-btn
              color="white"
              text-color="grey-9"
              size="md"
              class="full-width google-btn"
              :loading="googleLoading"
              no-caps
              outline
              rounded
              @click="onGoogleLogin"
            >
              <img :src="googleIconUrl" alt="Google" class="google-icon" />
              <span class="q-ml-sm">Continue with Google</span>
            </q-btn>
          </div>

          <!-- In-app browser warning banner (iOS WKWebView) -->
          <q-banner
            v-if="isIOSWebview"
            class="bg-orange-1 text-orange-9 rounded-borders q-mt-md"
            dense
          >
            <template v-slot:avatar>
              <q-icon name="open_in_browser" color="orange" />
            </template>
            Google login may not work in this in-app browser.
            <template v-slot:action>
              <q-btn
                flat
                dense
                no-caps
                color="orange-9"
                label="Open in Browser"
                @click="openInExternalBrowser"
              />
            </template>
          </q-banner>

          <div class="text-center q-mt-md">
            <span class="text-grey-7">Don't have an account? </span>
            <router-link
              to="/register"
              class="text-primary text-weight-bold text-decoration-none"
              >Sign Up</router-link
            >
          </div>

          <div class="text-center q-mt-sm">
            <router-link
              to="/openplay"
              class="text-primary text-weight-medium text-decoration-none"
              >Start without account</router-link
            >
          </div>

          <div class="text-center q-mt-sm">
            <q-btn
              flat
              dense
              no-caps
              color="grey-6"
              icon="arrow_back"
              label="Back to home"
              to="/"
            />
          </div>
        </q-form>
      </q-card-section>
    </q-card>
  </q-page>
</template>

<script setup lang="ts">
import logoUrl from 'src/assets/queue master logo.png';
import googleIconUrl from 'src/assets/google-icon.svg';
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import { LocalStorage } from 'quasar';
import { useNotify } from 'src/composables/useNotify';
import { likhaClient, LIKHA_URL, AUTH_FLAG_KEY } from 'src/services/likhaClient';
import { registerUserVerify } from '@likha-erp/likha-sdk';
import { PlayerProfile } from 'src/services/playerProfile';

// Google blocks OAuth inside iOS WKWebView (e.g. Messenger/Instagram in-app
// browsers) with 403 disallowed_useragent. iOS Chrome (CriOS) and Firefox
// (FxiOS) are allowed by Google, so we only warn for raw WKWebView.
// iOS PWAs in standalone mode also lack "Safari" in the UA, but Google OAuth
// works fine there, so we exclude them via display-mode / navigator.standalone.
const isIOSWebview = (() => {
  const ua = navigator.userAgent;
  const isIOS = /iPhone|iPad|iPod/i.test(ua);
  const isStandalonePWA =
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as unknown as Record<string, unknown>).standalone === true;
  const forced =
    new URLSearchParams(window.location.search).get('webview') === '1' ||
    new URLSearchParams(window.location.hash.split('?')[1] ?? '').get(
      'webview',
    ) === '1';
  return (
    forced ||
    (isIOS &&
      !/Safari/i.test(ua) &&
      !/CriOS/i.test(ua) &&
      !/FxiOS/i.test(ua) &&
      !isStandalonePWA)
  );
})();

const email = ref('');
const password = ref('');
const showPassword = ref(false);
const rememberMe = ref(false);
const loading = ref(false);
const googleLoading = ref(false);

type VerifyStatus = 'idle' | 'loading' | 'success' | 'error';
const verifyStatus = ref<VerifyStatus>('idle');
const verifyError = ref('');

const router = useRouter();
const route = useRoute();
const { notify } = useNotify();
const venueStaffRedirect = computed(() =>
  typeof route.query.redirect === 'string' && route.query.redirect.startsWith('/manage'),
);

const resetGoogleLoading = () => {
  googleLoading.value = false;
};

onMounted(async () => {
  // Defensive reset: if the user came back via the browser back button after
  // cancelling the Google consent screen, the page might be restored from
  // bfcache and still hold the old `googleLoading = true` state.
  googleLoading.value = false;
  window.addEventListener('pageshow', resetGoogleLoading);

  // In hash mode, Directus may append ?token= BEFORE the # (e.g. /?token=xxx#/login)
  // which means route.query won't see it — fall back to window.location.search
  const token =
    (route.query['token'] as string | undefined) ||
    new URLSearchParams(window.location.search).get('token') ||
    undefined;

  console.log('Token is: ', token);

  if (token) {
    verifyStatus.value = 'loading';
    try {
      await likhaClient.request(registerUserVerify(token));
      verifyStatus.value = 'success';
    } catch (err) {
      const error = err as { errors?: { message?: string }[] };
      verifyError.value =
        error?.errors?.[0]?.message ??
        'Email verification failed. The link may have expired.';
      verifyStatus.value = 'error';
    }
    return;
  }

  // Google SSO return handling
  const sso =
    (route.query['sso'] as string | undefined) ||
    new URLSearchParams(window.location.search).get('sso') ||
    undefined;
  const ssoReason =
    (route.query['reason'] as string | undefined) ||
    new URLSearchParams(window.location.search).get('reason') ||
    undefined;
  // Directus signals an SSO failure by redirecting back with a `reason`
  // query param (and it may NOT preserve our `sso=google` flag). Handle this
  // first so the user always sees an error instead of a silent failure.
  if (ssoReason) {
    const reasonMessages: Record<string, string> = {
      INVALID_PROVIDER:
        'This account is not registered with Google. Please log in with your email and password.',
      INVALID_CREDENTIALS:
        'Google login failed. This email may belong to a different login method.',
      INVALID_TOKEN: 'Google login failed. Please try again.',
      SERVICE_UNAVAILABLE:
        'Google login is temporarily unavailable. Please try again later.',
    };
    notify({
      color: 'negative',
      textColor: 'white',
      icon: 'warning',
      message:
        reasonMessages[ssoReason] ??
        `Google login failed (${ssoReason}). Please try logging in with your email and password.`,
    });
    googleLoading.value = false;
    return;
  }

  if (sso === 'google') {
    googleLoading.value = true;
    try {
      // After Google SSO, Directus sets a refresh token cookie. Exchange it
      // for JSON tokens via the SDK. On localhost (HTTPS), cross-site cookies
      // work because Directus is configured with SameSite=None; Secure.
      // On production, cookies are same-site (*.dinkmatch.club).
      try {
        await likhaClient.refresh({ mode: 'cookie' });
      } catch (refreshErr) {
        console.warn('[SSO] token exchange failed:', refreshErr);
      }

      // fetchProfile() calls readMe() internally, which confirms auth and
      // also handles the Directus provisioning race for new SSO users via
      // retry logic. A 401 here means the session is invalid.
      await PlayerProfile.fetchProfile();
      LocalStorage.set(AUTH_FLAG_KEY, true);

      notify({
        color: 'positive',
        textColor: 'white',
        icon: 'check_circle',
        message: 'Login with Google successful',
      });
      const redirect = route.query.redirect;
      router.push(typeof redirect === 'string' ? redirect : '/profile');
    } catch (err) {
      const error = err as { errors?: { message?: string }[] };
      const errorMessage =
        error?.errors?.[0]?.message ??
        ssoReason ??
        'Google login failed. Please try again.';
      notify({
        color: 'negative',
        textColor: 'white',
        icon: 'warning',
        message: errorMessage,
      });
      googleLoading.value = false;
    }
    return;
  }
});

onUnmounted(() => {
  window.removeEventListener('pageshow', resetGoogleLoading);
});

const onSubmit = async () => {
  loading.value = true;
  try {
    await likhaClient.login({ email: email.value, password: password.value });
    LocalStorage.set(AUTH_FLAG_KEY, true);

    notify({
      color: 'positive',
      textColor: 'white',
      icon: 'check_circle',
      message: 'Login successful',
    });

    const redirect = route.query.redirect;
    router.push(typeof redirect === 'string' ? redirect : '/profile');
  } catch (err) {
    const error = err as { errors?: { message?: string }[] };
    let errorMessage = 'An error occurred during login.';
    if (error?.errors?.[0]?.message) {
      errorMessage = error.errors[0].message;
    }

    notify({
      color: 'negative',
      textColor: 'white',
      icon: 'warning',
      message: errorMessage,
    });
  } finally {
    loading.value = false;
  }
};

const openInExternalBrowser = () => {
  window.open(window.location.href, '_blank');
};

const onGoogleLogin = () => {
  if (isIOSWebview) {
    notify({
      color: 'warning',
      textColor: 'white',
      icon: 'open_in_browser',
      message:
        'Google login is not available in this in-app browser. Open this page in Safari, Chrome, or your preferred browser and try again.',
      timeout: 10000,
    });
    return;
  }
  googleLoading.value = true;
  // Force https on real domains: iOS Safari may serve the page over http,
  // making window.location.origin "http://..." which fails to match the
  // Directus redirect allow-list (which contains the https variant).
  const { hostname, origin } = window.location;
  const isLocalhost = hostname === 'localhost' || hostname === '127.0.0.1';
  const safeOrigin =
    !isLocalhost && origin.startsWith('http://')
      ? origin.replace(/^http:\/\//, 'https://')
      : origin;
  // Preserve the original ?redirect= target through the SSO round-trip so
  // users who came from a club link land back on that club after login.
  const redirectTarget = route.query.redirect;
  const redirectParam =
    typeof redirectTarget === 'string'
      ? `&redirect=${encodeURIComponent(redirectTarget)}`
      : '';
  const redirect = `${safeOrigin}/#/login?sso=google${redirectParam}`;
  const authUrl = `${LIKHA_URL}/auth/login/google?redirect=${encodeURIComponent(
    redirect,
  )}`;
  window.location.href = authUrl;
};
</script>

<style scoped>
.login-page {
  background: linear-gradient(135deg, #f5f7fa 0%, #c3cfe2 100%);
  min-height: 100vh;
}
.brand-logo {
  font-size: 3.5rem;
  line-height: 1;
}
.brand-title {
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
}
.login-card {
  width: 100%;
  max-width: 450px;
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
.login-card:hover {
  transform: translateY(-2px);
  box-shadow:
    0 20px 35px -5px rgba(0, 0, 0, 0.15),
    0 12px 15px -8px rgba(0, 0, 0, 0.08);
}
.login-btn {
  background: linear-gradient(135deg, #667eea 0%, #5a67d8 100%) !important;
  color: white;
  font-weight: bold;
}
.google-btn {
  border: 1px solid #dadce0 !important;
  font-weight: 500;
}
.google-icon {
  width: 18px;
  height: 18px;
}
.text-decoration-none {
  text-decoration: none;
}
.text-primary {
  color: #5a67d8 !important;
}
@media (max-width: 480px) {
  .login-card {
    padding: 24px !important;
    padding-bottom: 64px !important;
    max-width: none;
    border-radius: 0;
    background-color: #ffffff;
    backdrop-filter: none;
    border: none;
    box-shadow: none;
    min-height: 100vh;
    margin-top: 5vh;
    display: flex;
    flex-direction: column;
    justify-content: center;
  }
  .login-card:hover {
    transform: none;
    box-shadow: none;
  }
}
</style>
