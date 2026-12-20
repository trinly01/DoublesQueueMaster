import { route } from 'quasar/wrappers';
import {
  createMemoryHistory,
  createRouter,
  createWebHashHistory,
  createWebHistory,
} from 'vue-router';
import routes from './routes';
import { isAuthenticated } from 'src/services/likhaClient';

/*
 * If not building with SSR mode, you can
 * directly export the Router instantiation;
 *
 * The function below can be async too; either use
 * async/await or return a Promise which resolves
 * with the Router instance.
 */

export default route(function (/* { store, ssrContext } */) {
  const createHistory = process.env.SERVER
    ? createMemoryHistory
    : process.env.VUE_ROUTER_MODE === 'history'
      ? createWebHistory
      : createWebHashHistory;

  const Router = createRouter({
    scrollBehavior: () => ({ left: 0, top: 0 }),
    routes,

    // Leave this as is and make changes in quasar.conf.js instead!
    // quasar.conf.js -> build -> vueRouterMode
    // quasar.conf.js -> build -> publicPath
    history: createHistory(process.env.VUE_ROUTER_BASE),
  });

  // Legacy deep-link compatibility — client-side redirect, no page reload.
  // Links shared before the move from hash routing (#/path) to clean paths
  // must keep working, and reload-based redirects can ping-pong against
  // older service-worker-cached app versions. Runs before every other guard.
  Router.beforeEach((to, from, next) => {
    // 1. hash-routed links: /#/book/v/x?foo=1 arrives as path '/' + hash
    if (to.hash.startsWith('#/')) {
      const body = to.hash.slice(1); // "/book/v/x?foo=1"
      const qIndex = body.indexOf('?');
      const path = qIndex >= 0 ? body.slice(0, qIndex) : body;
      const hashQuery = qIndex >= 0 ? body.slice(qIndex + 1) : '';
      const query: Record<string, string> = {};
      for (const [k, v] of Object.entries(to.query)) {
        if (typeof v === 'string') query[k] = v;
      }
      for (const [k, v] of new URLSearchParams(hashQuery)) {
        if (!(k in query)) query[k] = v;
      }
      next({ path, query, replace: true });
      return;
    }
    // 2. ?r=/path deep links (shared club/venue links before clean URLs)
    const r = to.query.r;
    if (typeof r === 'string' && r.startsWith('/')) {
      const query: Record<string, string> = {};
      for (const [k, v] of Object.entries(to.query)) {
        if (k !== 'r' && typeof v === 'string') query[k] = v;
      }
      next({ path: r, query, replace: true });
      return;
    }
    next();
  });

  Router.beforeEach((to, from, next) => {
    const hasSession = isAuthenticated();

    if (to.matched.some((record) => record.meta.requiresAuth)) {
      if (!hasSession) {
        next({ path: '/login', query: { redirect: to.fullPath } });
      } else {
        next();
      }
    } else if (to.matched.some((record) => record.meta.requiresUnauth)) {
      if (hasSession) {
        next({ path: '/profile' });
      } else {
        next();
      }
    } else if (to.path === '/' && hasSession) {
      next({ path: '/profile' });
    } else {
      next();
    }
  });

  return Router;
});
