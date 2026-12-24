/* ───── 디자인 시스템: Modern Library + Soft Card + Subtle Fade ───── */
export const THEME = {
  bg: "#141414", card: "#1e1e1e", inner: "#252525", surface: "#2a2a2a",
  text: "#f5f5f0", sub: "#707070", hint: "#4a4a4a", muted: "#8a8a8a",
  gold: "#d4af37", goldDim: "rgba(212,175,55,0.12)",
  border: "rgba(255,255,255,0.06)", borderLight: "rgba(255,255,255,0.08)",
  shadow: "0 4px 24px rgba(0,0,0,0.4), 0 1px 6px rgba(0,0,0,0.2)",
  // 글꼴 파일(pretendardvariable)이 등록하는 이름은 "Pretendard Variable" — 예전엔 "Pretendard"만 찾아
  // 그 글꼴이 따로 설치되지 않은 기기는 기본 글꼴로 보였다(코드 검수 — 글꼴). 옛 이름은 뒤에 남김.
  font: "'Pretendard Variable', 'Pretendard', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
};

const UI_FOCUS = "#d4af37";

export function GlobalStyles() {
  return (
    <style>{`
      * { font-family: ${THEME.font}; box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
      body { margin: 0; background: ${THEME.bg}; }
      input, select, button { font-family: ${THEME.font}; }
      /* 키보드로 고를 때 보이는 테두리(코드 검수 #18) */
      [role="button"]:focus-visible, [role="switch"]:focus-visible, button:focus-visible { outline: 2px solid ${UI_FOCUS}; outline-offset: 2px; }
      @keyframes dbp-fadeUp { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: translateY(0); } }
      @keyframes dbp-fadeIn { from { opacity: 0; } to { opacity: 1; } }
      .dbp-fade { animation: dbp-fadeUp 0.25s ease-out both; }
      .dbp-fade-d1 { animation: dbp-fadeUp 0.25s ease-out 0.04s both; }
      .dbp-fade-d2 { animation: dbp-fadeUp 0.25s ease-out 0.08s both; }
      .dbp-fade-in { animation: dbp-fadeIn 0.2s ease-out both; }
      .dbp-btn { transition: all 0.15s ease; }
      .dbp-btn:hover { box-shadow: 0 0 12px rgba(212,175,55,0.2); }
      .dbp-btn:active { transform: scale(0.97); }
      .dbp-card { transition: opacity 0.2s ease; }
      @keyframes dbp-actionBar { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: translateY(0); } }
      .dbp-lp-selected { background: rgba(212,175,55,0.06) !important; border-left: 3px solid #d4af37 !important; }
      .dbp-lp-bar { animation: dbp-actionBar 0.2s ease-out both; }
      .dbp-lp-item { transition: background 0.15s ease; -webkit-user-select: none; user-select: none; }
      /* 운동 카드 — 칸이 300 보다 좁으면(가로 화면의 왼쪽 단) 그림 동그라미를 숨겨 글자 자리를 남긴다 */
      .bp-exlist { container-type: inline-size; }
      @container (max-width: 299px) { .bp-exicon { display: none !important; } .bp-exroute { width: 96px !important; } }
      input:focus, select:focus { outline: none; border-color: rgba(212,175,55,0.3) !important; }
      ::-webkit-scrollbar { width: 4px; }
      ::-webkit-scrollbar-track { background: transparent; }
      ::-webkit-scrollbar-thumb { background: #2a2a2a; border-radius: 2px; }
      ${UI_KEYFRAMES}
    `}</style>
  );
}

// 프로필 색상 팔레트
export const PROFILE_COLORS = ["#4a8fc9", "#d4af37", "#5a9e6f", "#9b7dc9", "#e05252", "#d4c43a", "#4ac9a8", "#c94a7d"];

/* ───── 화면 다듬기(unslop) 새 토큰 — 2026-12 R1부터 ─────
   문서 docs/design/unslop-audit-2026-12.md §4 D3·D4·D5 값. 기존 THEME은 다른 탭이 아직 쓰므로
   지우거나 바꾸지 않고, 새 화면은 UI를 쓴다. 숫자는 monospace 대신 본문 글꼴 + 폭 고정(NUM). */
export const UI = {
  // 따뜻한 먹색 줄기(D5)
  bg: "#161513", tile: "#211f1c", chip: "#2e2b27", fill: "#4a453d", track: "#2a2824",
  text: "#efe9de", sub: "#b0a99b", muted: "#857f73",
  line: "rgba(239,233,222,0.12)",
  gold: "#d4af37", goldSoft: "rgba(212,175,55,0.14)", warn: "#e5484d",
  font: THEME.font,
  // 글자 크기 계단(D3) — 최소 11, 링 안 단위만 10
  fs: { xs: 11, sm: 12, md: 13, base: 14, lg: 16, xl: 20, h2: 24, h1: 32, hero: 56, mega: 64 },
  // 간격·모서리(D4)
  sp: [0, 4, 8, 12, 16, 20, 24, 32],
  radius: { tile: 24, inner: 16, pill: 999 },
  hit: 44,
  ease: "cubic-bezier(0.22, 1, 0.36, 1)",
};
// 숫자 폭 고정 — 값이 바뀌어도 자릿수가 좌우로 흔들리지 않게(D7)
export const NUM = { fontVariantNumeric: "tabular-nums", fontFeatureSettings: '"tnum"' };
// 들어올 때 한 번: 짧은 fade + 살짝 올라오기, 묶음 사이 50ms(번짐·transition: all 없음)
export const UI_KEYFRAMES = `@keyframes bp-rise { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) { .bp-rise { animation: none !important; } }`;
export const rise = (i = 0) => ({ animation: `bp-rise 420ms ${UI.ease} ${i * 50}ms both` });
