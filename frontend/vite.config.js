import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Modo demostración local: Vite solo escucha en esta laptop.
// Tailscale Serve publica HTTPS exclusivamente a los dispositivos de tu tailnet.
export default defineConfig({
  plugins: [react()],
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    allowedHosts: ["emanuel.tailffb844.ts.net"],
    proxy: {
      "/api": {
        target: "http://127.0.0.1:3002",
        changeOrigin: true,
      },
    },
  },
});
