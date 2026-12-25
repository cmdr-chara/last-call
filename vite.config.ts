import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => ({
  plugins: [svelte()],
  server: {
    port: 5199,
    host: "127.0.0.1",
    allowedHosts: [".preview.devinapps.com"],
    proxy: { "/api": { target: loadEnv(mode, ".").VITE_CONVEX_URL, changeOrigin: true, ws: true } },
  },
}));
