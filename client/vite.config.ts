import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

/**
 * Each portal is a separate localhost origin so the three roles can never share
 * a browser session:
 *
 *   student     :5173
 *   admin       :5174
 *   instructor  :5175
 *
 * Ports are fixed per mode (not picked from a range) because the API's CORS
 * allow-list, the login "portal" claim and the Instructor's OP check-in link
 * all hard-code these origins. strictPort makes Vite fail loudly instead of
 * silently walking to :5176 — a drifted port would look like a broken login.
 */
const PORTAL_PORTS: Record<string, number> = {
  student: 5173,
  admin: 5174,
  instructor: 5175,
};

export default defineConfig(({ mode }) => {
  const isPortal = mode in PORTAL_PORTS;

  return {
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: false,
      /*
       * No service worker in `vite dev`. It caches the compiled bundle, which
       * makes edits appear not to take effect and hides real fixes behind a
       * stale page. Offline support is still built and tested in `vite build`.
       */
      devOptions: { enabled: false },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg}'],
      },
    }),
  ],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          'react-vendor': ['react', 'react-dom', 'react-router-dom'],
          'qr-vendor': ['html5-qrcode', 'qrcode.react'],
        },
      },
    },
  },
  server: {
    port: isPortal ? PORTAL_PORTS[mode] : 5173,
    // Never drift to the next free port: a portal on the wrong origin breaks
    // CORS and the server-side portal role check.
    strictPort: isPortal,
    proxy: {
      '/api': {
        target: 'http://localhost:4000',
        changeOrigin: true,
      },
    },
  },
  };
});
