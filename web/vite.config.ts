/// <reference types="vitest/config" />
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { isolationHeaders } from "./isolation-headers.ts";

const llama = {
  "/llama": {
    target: process.env.LLAMA_URL ?? "http://127.0.0.1:8080",
    rewrite: (path: string) => path.replace(/^\/llama/, ""),
  },
};

export default defineConfig({
  base: process.env.BASE_PATH ?? "/",
  plugins: [react(), tailwindcss()],
  optimizeDeps: { include: ["@wllama/wllama"] },
  server: {
    headers: isolationHeaders,
    port: 5173,
    strictPort: true,
    fs: { allow: [".", "../shared"] },
    proxy: llama,
  },
  preview: { headers: isolationHeaders, port: 4173, strictPort: true, proxy: llama },
  test: {
    include: ["src/**/*.test.ts", "src/**/*.test.tsx", "eval/**/*.test.ts", "*.test.ts"],
    environment: "node",
  },
});
