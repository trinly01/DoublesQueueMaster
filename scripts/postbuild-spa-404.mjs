// GitHub Pages SPA fallback for history-mode routing: serve the app shell at
// any unknown path so deep links like /book/v/venue-slug boot directly with
// the correct pathname — no redirect chain, no hash fragment (Facebook-proof).
import { copyFileSync } from 'node:fs';

copyFileSync('docs/index.html', 'docs/404.html');
console.log('+ docs/404.html ← copy of index.html (SPA fallback)');
