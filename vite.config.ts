import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The config runs in Node, but @types/node is not a dependency: declare only what is read here.
declare const process: { env: Record<string, string | undefined> };

/**
 * Public base path of the built site. Empty or unset means the domain root ('/'), which is what
 * `npm run dev` uses. The Pages workflow sets BASE_PATH from actions/configure-pages, which gives
 * "/repo" or "" (no trailing slash): normalise so the value always starts and ends with '/'.
 */
function basePath(raw: string | undefined): string {
  const trimmed = (raw ?? '/').trim().replace(/^\/+|\/+$/g, '');
  return trimmed === '' ? '/' : `/${trimmed}/`;
}

export default defineConfig({
  base: basePath(process.env.BASE_PATH),
  plugins: [react()],
  server: {
    host: true,
    port: 5173,
    strictPort: true,
    // The project is bind-mounted from Windows: file events do not cross, so poll.
    watch: { usePolling: true, interval: 300 },
  },
});
