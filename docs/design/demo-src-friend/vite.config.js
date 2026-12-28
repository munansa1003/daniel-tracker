// 시연 묶음 빌드 설정(병합 금지 브랜치 전용). 저장소 루트에서:
//   npx vite build -c docs/design/demo-src-friend/vite.config.js
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
const here = (f) => fileURLToPath(new URL(f, import.meta.url));
// 로그인·저장소·알림 모듈만 가짜로 바꿔 끼운다. 나머지는 PR #143 의 src 그대로다.
const swap = { "src/firebase.js": "./fake-firebase.js", "src/auth.js": "./fake-auth.js", "src/push.js": "./fake-push.js", "src/appCheckToken.js": "./fake-app-check.js" };
export default defineConfig({
  plugins: [{
    name: "demo-swap", enforce: "pre",
    async resolveId(id, from) {
      if (id === "firebase/firestore") return here("./fake-firestore.js");
      if (/^(@?firebase)(\/|$)/.test(id)) throw new Error("시연 묶음에 진짜 Firebase 가 들어가려 함: " + id);
      const r = await this.resolve(id, from, { skipSelf: true });
      const hit = r && Object.keys(swap).find((k) => r.id === here("../../../" + k));
      return hit ? here(swap[hit]) : null;
    },
  }, react()],
  publicDir: false, envDir: here("."),
  define: { "process.env.NODE_ENV": '"production"', localStorage: "globalThis.__bpDemoStorage" },
  build: { outDir: "public/demo", emptyOutDir: false, lib: { entry: here("./main.jsx"), formats: ["iife"], name: "BPDemoFriend", fileName: () => "demo.js" } },
});
