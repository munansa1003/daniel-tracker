// @vitest-environment happy-dom
// 감사에서 미룬 화면 흠(R8) — 감사 #123 F1·F2·F4 + 새 발견(가로 568 홈 "오늘의 기록" 칸이 좁음).
// 겹침·잘림 자체는 단위 시험으로 못 재므로(브라우저 측정은 PR 본문·unslop/r8 그림), 그 모양을 만드는 스타일 값을 고정한다.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { StatsTab, segBtn, weekDot } from "../components/StatsTab.jsx";
import { AppHeader, CalendarSheet, calDay, cellLabel, TITLE_FS_PORTRAIT } from "../components/CalendarSheet.jsx";
import { HomeTab, HOME_NARROW_QUERY } from "../components/HomeTab.jsx";
import { calcTargets, restTargets } from "../utils.js";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

describe("통계 — 작은 폰 가로에서 주차 점·탭 글자 겹침 (감사 #123 F1)", () => {
  it("주차 점은 '칸 + 양쪽 틈 2px'보다 커지지 않는다(이웃 점과 안 겹침), 보통은 18px", () => {
    expect(weekDot.width).toBe("min(18px, calc(100% + 4px))");
    expect(weekDot.aspectRatio).toBe("1 / 1");
  });
  it("바꾸기 탭 글자는 넘치면 '…'로 줄인다(옆 칸 침범 금지)", () => {
    const s = segBtn(false);
    expect(s).toMatchObject({ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", minWidth: 0, padding: 0 });
  });
  it("실제 화면: 주차 점 8개가 그 모양으로 그려지고, 탭 버튼에 전체 이름(title)", () => {
    const days = {};
    for (let i = 1; i <= 14; i++) days[`2026-07-${String(i).padStart(2, "0")}`] = { meals: [{ n: "밥", p: 20, c: 60, f: 5, k: 400, serving: 1, hour: 12 }], exercises: [], mode: "cut" };
    const t = { p: 170, c: 120, f: 46, k: 1570, weight: 77 };
    const h = renderToStaticMarkup(<StatsTab bodyLog={[]} allDays={days} goals={{ mode: "cut" }} onSaveGoals={() => {}} appTargets={t}
      targetsByMode={{ cut: t, maintain: t }} mode="cut" appAdjust={0} tdeeHistory={[]} />);
    expect(h.match(/data-week-dot="true"/g) || []).toHaveLength(8);
    expect(h).toContain("width:min(18px, calc(100% + 4px))");
    expect(h).toContain('title="나의 인사이트"');
    expect(h).toContain("text-overflow:ellipsis");
  });
});

describe("머리줄 — 세로 320 폭 긴 날짜 잘림 (감사 #123 F4)", () => {
  const el = (landscape) => renderToStaticMarkup(
    <AppHeader appName="Body Plan" mode="cut" targetFat={15} userName="Tester" date="2025-12-31" todayStr="2025-12-31" calOpen={false} onToggleCal={() => {}} landscape={landscape} />);
  it("세로: 20px 상한, 좁은 폭에서만 화면 폭 6%(최소 18px)로 줄어든다", () => {
    expect(TITLE_FS_PORTRAIT).toBe("clamp(18px, 6vw, 20px)");
    expect(el(false)).toContain("font-size:clamp(18px, 6vw, 20px)");
  });
  it("가로: 예전 16px 그대로", () => {
    expect(el(true)).toContain("font-size:16px");
    expect(el(true)).not.toContain("clamp(");
  });
});

describe("달력 — 0 kcal 음식만 적은 날 (감사 #123 F2)", () => {
  const T = { cut: calcTargets(73, 175, 35, "cut"), maintain: calcTargets(73, 175, 35, "maintain"), rest: restTargets(73) };
  const dayTargetK = (m) => T[m].k;
  const DAYS = {
    "2026-12-01": { meals: [{ n: "물 500ml", k: 0, p: 0, c: 0, f: 0, serving: 1, hour: 9 }] },            // 물만
    "2026-12-02": { meals: [], exercises: [{ n: "run", kcal: 300, duration: 30 }] },                    // 운동만
    "2026-12-03": { meals: [{ n: "밥", k: 500, p: 20, c: 80, f: 5, serving: 1, hour: 12 }] },             // 보통 날
  };
  const get = (ds) => calDay({ ds, dd: DAYS[ds], todayStr: "2026-12-10", targetsByMode: T, dayTargetK, healthEvents: [] });

  it("물만 적은 날: '기록 있음'(밝은 숫자)이지만 적정·초과 판정은 안 한다", () => {
    const d = get("2026-12-01");
    expect(d.has).toBe(false);      // 판정·탄단지 점의 기준(kcal 합 > 0)은 그대로
    expect(d.logged).toBe(true);
    expect(cellLabel(d)).toBe("1일");
  });
  it("운동만 한 날은 여전히 빈 칸, 보통 날은 그대로", () => {
    expect(get("2026-12-02").logged).toBe(false);
    expect(get("2026-12-03")).toMatchObject({ has: true, logged: true });
  });
  it("칸 모양: 물만 = has, 운동만 = empty, 보통 날 = ok", async () => {
    const div = document.createElement("div");
    document.body.appendChild(div);
    await act(async () => {
      createRoot(div).render(<CalendarSheet open onClose={() => {}} calMonth="2026-12" setCalMonth={() => {}} date="2026-12-10" todayStr="2026-12-10"
        getDay={get} onPick={() => {}} onToday={() => {}} maintain={false} />);
    });
    const st = (ds) => document.querySelector(`[data-day="${ds}"]`).dataset.state;
    expect(st("2026-12-01")).toBe("has");
    expect(st("2026-12-02")).toBe("empty");
    expect(st("2026-12-03")).toBe("ok");
    document.body.innerHTML = "";
  });
});

describe("홈 — 좁은 가로(640px 미만)는 한 줄로 쌓기 (감사 #123 새 발견)", () => {
  let narrow = false;
  beforeEach(() => {
    document.body.innerHTML = "";
    vi.stubGlobal("matchMedia", (q) => ({ matches: q === HOME_NARROW_QUERY ? narrow : false, media: q, addEventListener() {}, removeEventListener() {} }));
  });
  afterEach(() => { vi.unstubAllGlobals(); });
  const props = (landscape) => ({
    landscape, date: "2026-12-03", todayStr: "2026-12-03", mode: "cut", targetFat: 15, allDays: {},
    restStamped: false, restReverted: false, onToggleRest: vi.fn(), activeHealth: [], onOpenHealth: vi.fn(),
    pendingRmd: [], onGoTab: vi.fn(), justBacked: false, showBackupBanner: false, lastBackup: null, backupDaysAgo: 0, onBackup: vi.fn(),
    totals: { p: 18, c: 67, f: 12, k: 450 }, exTotal: 0, effectiveTargetK: 1570, homeMode: "cut",
    homeTargets: { p: 150, c: 160, f: 10, k: 1570 }, adjustedC: 160, carbBonus: 0,
    meals: [{ n: "현미밥", k: 300, p: 6, c: 65, f: 2, serving: 1, hour: 12 }], exercises: [],
  });
  const show = async (p) => { const div = document.createElement("div"); document.body.appendChild(div); await act(async () => { createRoot(div).render(<HomeTab {...p} />); }); return div; };
  const grid = (div) => [...div.querySelectorAll("div")].find((el) => el.style.display === "grid");

  it("기준 쿼리는 640px 미만", () => { expect(HOME_NARROW_QUERY).toBe("(max-width: 639px)"); });
  it("넓은 가로(예 844px): 요약 | 기록 2열 그대로", async () => {
    narrow = false;
    const div = await show(props(true));
    expect(grid(div).style.gridTemplateColumns).toBe("1fr 1fr");
  });
  it("좁은 가로(예 568px): 2열 없이 요약 위·기록 아래, 폭 480 가운데", async () => {
    narrow = true;
    const div = await show(props(true));
    expect(grid(div)).toBeUndefined();
    expect(div.firstChild.style.maxWidth).toBe("480px");
    expect(div.textContent).toContain("오늘의 기록");
  });
  it("세로는 쿼리와 무관하게 예전 그대로(2열 없음, 폭 제한 없음)", async () => {
    narrow = true;
    const div = await show(props(false));
    expect(grid(div)).toBeUndefined();
    expect(div.firstChild.style.maxWidth).toBe("");
  });
});
