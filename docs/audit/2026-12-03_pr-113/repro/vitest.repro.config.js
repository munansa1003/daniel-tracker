// 감사 재현 전용 설정 — 프로젝트 검사(npx vitest run)가 이 폴더를 집지 않도록 이름을 *.repro.jsx 로 둔다.
// 실행(저장소 루트에서): npx vitest run --config docs/audit/2026-12-03_pr-113/repro/vitest.repro.config.js
import { defineConfig } from "vitest/config";
export default defineConfig({ test: { environment: "node", include: ["docs/audit/2026-12-03_pr-113/repro/*.repro.jsx"] } });
