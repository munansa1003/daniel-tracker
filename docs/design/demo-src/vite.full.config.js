import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
const SRC = path.resolve("src"); const MOCK = path.resolve("pv/mock");
const swap = { [path.join(SRC, "auth.js")]: path.join(MOCK, "auth.js"), [path.join(SRC, "store.js")]: path.join(MOCK, "store.js") };
const mockPlugin = { name: "demo-mock", enforce: "pre", async resolveId(source, importer) {
  if (!importer || !source.startsWith(".")) return null;
  const abs = path.resolve(path.dirname(importer.split("?")[0]), source);
  return swap[abs] || null;
} };
export default defineConfig({
  plugins: [mockPlugin, react()], publicDir: false, define: { "process.env.NODE_ENV": '"production"' },
  build: { outDir: "pv/out", emptyOutDir: true, lib: { entry: "pv/full.jsx", formats: ["iife"], name: "BPDemo", fileName: () => "demo.js" } },
});
