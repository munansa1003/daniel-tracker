// 시연 묶음 빌드 설정(병합 금지 브랜치 전용). 저장소 루트에서: npx vite build -c pv/vite.config.js
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
const MOCK = path.resolve("pv/mock");
const SRCS = [path.resolve("src"), path.resolve("pv/before/src")];
const swap = {};
for (const s of SRCS) { swap[path.join(s, "auth.js")] = path.join(MOCK, "auth.js"); swap[path.join(s, "store.js")] = path.join(MOCK, "store.js"); }
const mockPlugin = { name: "demo-mock", enforce: "pre", async resolveId(source, importer) {
  if (!importer || !source.startsWith(".")) return null;
  const abs = path.resolve(path.dirname(importer.split("?")[0]), source);
  return swap[abs] || null;
} };
export default defineConfig({
  plugins: [mockPlugin, react()], publicDir: false, define: { "process.env.NODE_ENV": '"production"' },
  build: { outDir: "pv/out", emptyOutDir: true, lib: { entry: "pv/full.jsx", formats: ["iife"], name: "BPDemoR1", fileName: () => "demo.js" } },
});
