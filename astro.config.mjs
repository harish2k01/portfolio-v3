import { defineConfig } from "astro/config";

export default defineConfig({
  site: process.env.SITE_URL || "https://harish2k01.xyz",
  output: "static",
  trailingSlash: "always",
  // Pages load as soon as a link is pointed at, so they open at once.
  prefetch: { prefetchAll: true },
  devToolbar: { enabled: false },
  vite: {
    // three.js is one deliberate chunk, loaded only by the Olympus page.
    build: { chunkSizeWarningLimit: 800 },
    server: {
      proxy: {
        // Mirrors what NGINX does in the cluster. See README, "Live rack".
        "/api/rack.json": {
          target: process.env.RACK_DEV_UPSTREAM || "http://127.0.0.1:8081",
          rewrite: () => "/rack",
        },
        "/api/contact": {
          target: process.env.CONTACT_DEV_UPSTREAM || "http://127.0.0.1:8082",
          rewrite: () => "/contact",
        },
      },
    },
  },
});
