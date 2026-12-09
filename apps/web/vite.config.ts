import { existsSync, readFileSync } from 'node:fs';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

/**
 * HTTPS for testing from a phone on the same Wi-Fi (the camera API requires a secure context).
 * Run scripts/dev-certs.ps1 once to create a locally trusted certificate in apps/web/certs/;
 * without it the dev server stays on plain HTTP (fine for http://localhost on the PC).
 */
const certFile = new URL('./certs/dev-cert.pem', import.meta.url);
const keyFile = new URL('./certs/dev-key.pem', import.meta.url);
const https =
  existsSync(certFile) && existsSync(keyFile)
    ? { cert: readFileSync(certFile), key: readFileSync(keyFile) }
    : undefined;

export default defineConfig({
  resolve: {
    // Use @netstock/shared straight from its TypeScript sources (no rebuild needed while developing).
    conditions: ['source'],
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon-180x180.png'],
      manifest: {
        name: 'NetStock — Inventario de equipos',
        short_name: 'NetStock',
        description: 'Registro de ONUs y MikroTik del taller de recuperación',
        lang: 'es-MX',
        theme_color: '#0f172a',
        background_color: '#0f172a',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // The barcode decoder (zxing WASM) is precached so scanning works without signal.
        globPatterns: ['**/*.{js,css,html,svg,png,ico,wasm,woff2}'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        navigateFallbackDenylist: [/^\/api\//],
      },
    }),
  ],
  server: {
    https,
    host: true,
    // Cloudflare quick tunnels (npm run tunnel) for phones that cannot reach the PC directly,
    // e.g. hotspot/guest Wi-Fi with client isolation.
    allowedHosts: ['.trycloudflare.com'],
    port: 5173,
    proxy: {
      '/api': { target: 'http://localhost:3000', changeOrigin: false },
    },
  },
  preview: {
    https,
    host: true,
    port: 4173,
    proxy: {
      '/api': { target: 'http://localhost:3000', changeOrigin: false },
    },
  },
});
