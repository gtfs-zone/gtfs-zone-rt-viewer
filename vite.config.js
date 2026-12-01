import { defineConfig, searchForWorkspaceRoot } from 'vite';
import { resolve } from 'path';
import { readFileSync, realpathSync } from 'fs';
import { execSync } from 'child_process';

let version;
try {
  // Exactly on a tag: use the clean tag name (e.g. "0.3.1").
  version = execSync('git describe --tags --exact-match')
    .toString()
    .trim()
    .replace(/^v/, '');
} catch {
  try {
    // Between tags: tag + commit count + hash (e.g. "0.3.1-2-gabc1234").
    version = execSync('git describe --tags --long --always')
      .toString()
      .trim()
      .replace(/^v/, '');
  } catch {
    version = '0.0.0-development';
  }
}

// Real path of gtfs-zone-web-common: the pnpm store copy, or the sibling
// checkout while `pnpm common:local` links it.
const webCommonDir = realpathSync(
  resolve(__dirname, 'node_modules/gtfs-zone-web-common')
);
const webCommonPeers = Object.keys(
  JSON.parse(readFileSync(resolve(webCommonDir, 'package.json'), 'utf-8'))
    .peerDependencies
);

// Inlines src/intro.html at `<!-- @intro -->`, so the copy the status page
// shows when no feed is loaded is also in the static HTML.
const inlineIntro = {
  name: 'inline-intro',
  transformIndexHtml: (html) =>
    html.replace(
      '<!-- @intro -->',
      readFileSync(resolve(__dirname, 'src/intro.html'), 'utf-8')
    ),
};

// Restarts the dev server when pnpm-lock.yaml changes. A dependency bump moves
// gtfs-zone-web-common to a new store path, and cached transforms (mainly the
// shared stylesheet's CSS @import) keep serving the old copy until a restart.
const restartOnLockfile = {
  name: 'restart-on-lockfile',
  apply: 'serve',
  configureServer(server) {
    const lockfile = resolve(__dirname, 'pnpm-lock.yaml');
    server.watcher.add(lockfile);
    server.watcher.on('change', (file) => {
      if (file === lockfile) {
        server.config.logger.info(
          '[restart-on-lockfile] pnpm-lock.yaml changed, restarting'
        );
        void server.restart();
      }
    });
  },
};

export default defineConfig({
  plugins: [inlineIntro, restartOnLockfile],
  define: {
    __APP_VERSION__: JSON.stringify(version),
  },
  root: 'src',
  publicDir: '../public',
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    rollupOptions: {
      input: resolve(__dirname, 'src/index.html'),
    },
  },
  server: {
    // The local gtfs-zone-rt-api is fetched directly rather than through a dev proxy
    // (see RT_BASE in src/modules/feed-url-resolve.ts), so this origin has to be
    // one gtfs-zone-dev-stack's CORS_ALLOWED_ORIGINS names. It allows 8080-8089, which
    // covers the range vite falls through to when a port is taken.
    port: 8080,
    open: true,
    host: true,
    fs: {
      allow: [searchForWorkspaceRoot(__dirname), webCommonDir],
    },
  },
  css: {
    postcss: './postcss.config.js',
  },
  resolve: {
    alias: {
      // The real path, so the app's imports and web-common's relative ones get
      // the same module URL (a path through node_modules gets a ?v= query)
      'gtfs-zone-web-common': resolve(webCommonDir, 'src'),
    },
    // Resolves web-common's peers from this app, not from a linked checkout's
    // own node_modules, so the page holds one copy of each
    dedupe: webCommonPeers,
  },
  optimizeDeps: {
    // Deps imported only from gtfs-zone-web-common, which the scan skips.
    // gtfs-realtime-bindings is CommonJS and fails unbundled.
    include: [
      'maplibre-gl',
      '@maplibre/geojson-vt',
      '@maplibre/vt-pbf',
      'jszip',
      'papaparse',
      'gtfs-realtime-bindings',
    ],
    // gtfs-zone-web-common ships raw .ts; let vite transform it as source
    exclude: ['gtfs-zone-web-common'],
  },
});
