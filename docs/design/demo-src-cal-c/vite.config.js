// 시연 묶음 빌드 설정(병합 금지 브랜치 전용). 저장소 루트에서:
//   npx vite build -c docs/design/demo-src-cal-c/vite.config.js
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({
  plugins: [react()], publicDir: false, define: { "process.env.NODE_ENV": '"production"' },
  build: { outDir: "public/demo", emptyOutDir: false, lib: { entry: "docs/design/demo-src-cal-c/cal.jsx", formats: ["iife"], name: "BPDemoCalC", fileName: () => "demo.js" } },
});
