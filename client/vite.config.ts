import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Dev: the website runs on :5173 and forwards /api and live (socket) traffic to the server on :5000.
// NOTE: do not add build.rollupOptions.manualChunks. Splitting React into its own file breaks the production build.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/api": { target: "http://localhost:5000", changeOrigin: true },
      "/socket.io": { target: "http://localhost:5000", ws: true, changeOrigin: true },
    },
  },
  build: { target: "es2020", chunkSizeWarningLimit: 1200 },
});
