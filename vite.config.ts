import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const API_PORT = process.env.MAILPET_API_PORT ?? "8788";

export default defineConfig({
  plugins: [react()],
  server: {
    port: Number(process.env.MAILPET_WEB_PORT ?? 3000),
    strictPort: true,
    proxy: {
      "/api": {
        target: `http://127.0.0.1:${API_PORT}`,
        changeOrigin: false,
      },
    },
  },
  build: {
    outDir: "dist",
    sourcemap: false,
    target: "es2022",
  },
});
