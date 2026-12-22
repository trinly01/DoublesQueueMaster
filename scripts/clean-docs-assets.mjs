// Removes docs/assets before a PWA build. Quasar does not empty custom
// distDirs, so content-hashed chunks accumulate across builds — and because
// the workbox precache manifest is generated from whatever sits in the
// output directory, every stale copy ends up precached on users' devices.
// Only docs/assets is touched: docs/ root contains handwritten files
// (CNAME, static SEO pages, .well-known) that are not build output.
import { rmSync, existsSync } from 'node:fs';

if (existsSync('docs/assets')) {
  rmSync('docs/assets', { recursive: true, force: true });
  console.log('clean-docs-assets: removed docs/assets');
}
