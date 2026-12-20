import { boot } from 'quasar/wrappers';

/**
 * URL hygiene: strip Facebook/tracking query params from the URL bar.
 *
 * The app uses history-mode routing (clean paths — Facebook and Messenger
 * strip or mishandle # fragments). Legacy hash and ?r= links already shared
 * keep working via the router guard in src/router/index.ts.
 */
export default boot(() => {
  // Legacy-link compatibility (hash routes, ?r= deep links) is handled
  // client-side by a router guard in src/router/index.ts — deliberately NOT
  // here via location.replace: reload-based redirects ping-pong when a
  // service worker serves a older app version with opposite logic.
  const loc = window.location;
  const params = new URLSearchParams(loc.search);
  if (hasTrackingParam(params)) {
    const clean = stripTrackingParams(params).toString();
    window.history.replaceState(
      {},
      '',
      loc.origin + loc.pathname + (clean ? `?${clean}` : '') + loc.hash,
    );
  }
});

const TRACKING = ['fbclid', 'gclid', 'ttclid', 'wbraid'];

function isTracking(key: string): boolean {
  return TRACKING.includes(key) || key.startsWith('utm_');
}

function hasTrackingParam(params: URLSearchParams): boolean {
  for (const key of params.keys()) {
    if (isTracking(key)) return true;
  }
  return false;
}

function stripTrackingParams(params: URLSearchParams): URLSearchParams {
  const cleaned = new URLSearchParams();
  params.forEach((value, key) => {
    if (!isTracking(key)) cleaned.append(key, value);
  });
  return cleaned;
}
