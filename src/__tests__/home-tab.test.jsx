// @vitest-environment happy-dom
// 홈 탭 "H 둥근 링"(2026-12 R1) — 모양이 바뀌어도 예전 홈의 기능이 하나도 빠지지 않았는지 고정한다.
// 예전 홈: 날짜·모드 뱃지(감량↔휴식)·컨디션 뱃지·리마인더/백업 배너·휴식일 복귀 안내·
// 섭취·운동 반영·탄단지 남음/초과(+탄수 운동 보충)·보정 섭취 판정·시간대별 식사/운동 기록.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { HomeTab, buildTimeline, homeTitle } from "../components/HomeTab.jsx";
import { ringFraction } from "../components/ui/Ring.jsx";
import { dialAngle } from "../components/ui/Dial.jsx";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const meals = [
  { n: "현미밥", k: 300, p: 6, c: 65, f: 2, serving: 1, hour: 12 },
  { n: "달걀", k: 75, p: 6, c: 1, f: 5, serving: 2, hour: 7 },
];
const exercises = [{ n: "걷기", kcal: 140, duration: 35, m: 4, hour: 20, source: "watch" }];

function base(over = {}) {
  return {
    landscape: false, date: "2026-12-03", todayStr: "2026-12-03", mode: "cut", targetFat: 15, allDays: {},
    restStamped: false, restReverted: false, onToggleRest: vi.fn(), activeHealth: [], onOpenHealth: vi.fn(),
    pendingRmd: [], onGoTab: vi.fn(), justBacked: false, showBackupBanner: false, lastBackup: null, backupDaysAgo: 0, onBackup: vi.fn(),
    totals: { p: 18, c: 67, f: 12, k: 450 }, exTotal: 140, effectiveTargetK: 1640, homeMode: "cut",
    homeTargets: { p: 150, c: 160, f: 10, k: 1570 }, adjustedC: 178, carbBonus: 18,
    meals, exercises, ...over,
  };
}

async function show(props) {
  const div = document.createElement("div");
  document.body.appendChild(div);
  await act(async () => { createRoot(div).render(<HomeTab {...props} />); });
  return div;
}
const btn = (div, text) => [...div.querySelectorAll("button")].find((b) => b.textContent === text);

describe("HomeTab — 기존 기능 자리", () => {
  beforeEach(() => { document.body.innerHTML = ""; });

  it("제목은 선택한 날짜, 그 아래 모드와 목표 체지방", async () => {
    const div = await show(base());
    expect(homeTitle("2026-12-03")).toBe("12월 3일 목요일");
    // 날짜는 맨 위 머리줄이 보여 준다 — 홈의 제목은 화면 낭독용으로만 남는다(눈에 안 보임, 감사 #120 알려진 점: 날짜 두 번)
    expect(div.querySelector("h2").textContent).toBe("12월 3일 목요일");
    expect(div.querySelector("h2").style.position).toBe("absolute");
    expect(div.querySelector("h2").style.width).toBe("1px");
    expect(div.textContent).toContain("목표 체지방 15%");
    expect(div.textContent).not.toContain("오늘의 요약");
  });

  it("보정 섭취 판정: 섭취 450 − 운동 140의 50%(70) = 380, 기준 1570 → 너무 적음, 1,190 남음", async () => {
    const div = await show(base());
    expect(div.textContent).toContain("380");
    expect(div.textContent).toContain("1,190 남음");
    expect(div.textContent).toContain("너무 적음");
    expect(div.textContent).toContain("목표 1,570");
    // 다이얼 구간 표시 = NetCalCard와 같은 경계(75%·90%·100%)
    expect(div.textContent).toContain("1,178");
    expect(div.textContent).toContain("1,413");
  });

  it("넘으면 'N 초과'", async () => {
    const div = await show(base({ totals: { p: 18, c: 67, f: 12, k: 1700 } }));
    expect(div.textContent).toContain("60 초과");
    expect(div.textContent).toContain("초과");
  });

  it("섭취·운동 반영 타일", async () => {
    const div = await show(base());
    expect(div.textContent).toContain("섭취");
    expect(div.textContent).toContain("운동 포함 목표 1,640");
    expect(div.textContent).toContain("운동 반영");
    expect(div.textContent).toContain("−70");
    expect(div.textContent).toContain("소모 140의 50% · 35분");
  });

  it("탄단지 링: 남음/초과, 목표, 탄수 운동 보충", async () => {
    const div = await show(base());
    expect(div.textContent).toContain("132g 남음"); // 단백질 150-18
    expect(div.textContent).toContain("111g 남음"); // 탄수 178-67
    expect(div.textContent).toContain("2g 초과");   // 지방 12/10
    expect(div.textContent).toContain("/ 178g");
    expect(div.textContent).toContain("운동 보충 +18g");
  });

  it("모드 뱃지를 누르면 감량↔휴식 토글", async () => {
    const p = base();
    const div = await show(p);
    await act(async () => { btn(div, "감량").click(); });
    expect(p.onToggleRest).toHaveBeenCalledTimes(1);
    document.body.innerHTML = "";
    const div2 = await show(base({ restStamped: true }));
    expect(btn(div2, "휴식").getAttribute("aria-pressed")).toBe("true");
  });

  it("유지 모드는 정적 뱃지(버튼 아님)", async () => {
    const div = await show(base({ mode: "maintain" }));
    expect(div.textContent).toContain("유지");
    expect(btn(div, "유지")).toBeUndefined();
  });

  it("휴식일 복귀 안내(운동 300 초과)", async () => {
    const div = await show(base({ restStamped: true, restReverted: true }));
    expect(div.textContent).toContain("운동 300kcal 초과 — 오늘은 훈련일 기준으로 판정돼요.");
  });

  it("컨디션 뱃지: 이모지 유지, 누르면 컨디션 기록 열기", async () => {
    const p = base({ activeHealth: [{ type: "injury", label: "무릎" }] });
    const div = await show(p);
    const b = [...div.querySelectorAll("button")].find((x) => x.textContent.includes("무릎"));
    expect(b.textContent).toContain("🤕");
    await act(async () => { b.click(); });
    expect(p.onOpenHealth).toHaveBeenCalledTimes(1);
  });

  it("리마인더·백업 배너: 문구와 누르면 이동/백업", async () => {
    const p = base({ pendingRmd: [{ key: "record" }, { key: "weight", days: 4 }], showBackupBanner: true, lastBackup: "x", backupDaysAgo: 20 });
    const div = await show(p);
    expect(div.textContent).toContain("오늘 기록을 안 했어요");
    expect(div.textContent).toContain("마지막 측정: 4일 전");
    expect(div.textContent).toContain("마지막 백업: 20일 전");
    const tiles = [...div.querySelectorAll('[role="button"]')];
    await act(async () => { tiles.find((t) => t.textContent.includes("오늘 기록")).click(); });
    await act(async () => { tiles.find((t) => t.textContent.includes("체중을")).click(); });
    await act(async () => { tiles.find((t) => t.textContent.includes("백업을")).click(); });
    expect(p.onGoTab.mock.calls).toEqual([["diet"], ["body"]]);
    expect(p.onBackup).toHaveBeenCalledTimes(1);
  });

  it("백업 직후엔 완료 표시", async () => {
    const div = await show(base({ justBacked: true }));
    expect(div.textContent).toContain("백업 완료");
  });

  it("시간순 기록: 식사·운동이 시간 순서로 한 목록, 시간대 이모지 없음, 워치 표시", async () => {
    const div = await show(base());
    const t = div.textContent;
    expect(t.indexOf("달걀")).toBeLessThan(t.indexOf("현미밥"));
    expect(t.indexOf("현미밥")).toBeLessThan(t.indexOf("걷기"));
    expect(t).toContain("×2");
    expect(t).toContain("· 35분");
    expect(t).toContain("−140");
    expect(div.querySelector('[title="워치 자동 기록"]')).toBeTruthy();
    for (const e of ["🌅", "🌞", "🌆", "🌌", "🌃"]) expect(t).not.toContain(e);
    expect(t).toContain("오늘의 기록");
    expect(t).toContain("식사 2건 · 운동 1건");
  });

  it("빈 날: 식단·운동 탭 안내", async () => {
    const div = await show(base({ meals: [], exercises: [], totals: { p: 0, c: 0, f: 0, k: 0 }, exTotal: 0 }));
    expect(div.textContent).toContain("식단 탭에서 기록 추가");
    expect(div.textContent).toContain("운동 탭에서 기록 추가");
    expect(div.textContent).toContain("운동 기록 없음");
  });

  it("지난 날짜는 '이날의 기록'", async () => {
    const div = await show(base({ date: "2026-12-01" }));
    expect(div.textContent).toContain("이날의 기록");
  });

  it("금색 연속 도장: 운동 연속 일수(운동 탭과 같은 계산)", async () => {
    const ex = { meals: [], exercises: [{ n: "x", kcal: 100, duration: 10, m: 4 }] };
    const div = await show(base({ allDays: { "2026-12-02": ex, "2026-12-03": ex } }));
    expect(div.querySelector('[aria-label="운동 연속 2일"]')).toBeTruthy();
  });

  it("가로모드: 요약 | 기록 2열", async () => {
    const div = await show(base({ landscape: true }));
    const grid = [...div.querySelectorAll("div")].find((el) => el.style.display === "grid" && el.style.gridTemplateColumns === "1fr 1fr");
    expect(grid).toBeTruthy();
    expect(grid.children).toHaveLength(2);
    expect(grid.children[0].textContent).toContain("보정 섭취");
    expect(grid.children[1].textContent).toContain("오늘의 기록");
  });

  it("숫자에 monospace를 쓰지 않는다", async () => {
    const div = await show(base());
    expect(div.innerHTML).not.toContain("monospace");
  });
});

// 2026-12-03 PR #113 감사(F1·F2·F4) — 변이(누가 줄을 잘못 고침)를 게이트가 잡도록 빈틈을 채운다.
const statValue = (div, label) => {
  const lab = [...div.querySelectorAll("span")].find((el) => el.textContent === label && el.nextSibling);
  return lab && lab.nextSibling.textContent;
};
const needle = (div) => [...div.querySelectorAll("svg line")].find((l) => l.getAttribute("stroke-width") === "2");

describe("HomeTab — 감사 보강(2026-12-03)", () => {
  beforeEach(() => { document.body.innerHTML = ""; });

  it("F4·M1: 섭취 타일 값은 원 섭취(450) — 보정 섭취(380)가 아니다", async () => {
    const div = await show(base());
    expect(statValue(div, "섭취")).toBe("450");
    expect(statValue(div, "운동 반영")).toBe("−70");
  });

  it("F4·M2: 시간대 머리줄 합계(탄단지·kcal, 운동 분·kcal)", async () => {
    const div = await show(base());
    expect(div.textContent).toContain("P12 C2 F10 · 150"); // 아침 달걀×2
    expect(div.textContent).toContain("P6 C65 F2 · 300");  // 점심 현미밥
    expect(div.textContent).toContain("35분 −140");        // 저녁 걷기
  });

  it("F4·M4: 다이얼 바늘 위치 = 주의 경계 아래·목표 위로 같은 여유를 둔 눈금 범위", async () => {
    // 섭취 1450 − 되먹기 70 = 보정 1380. 기준 t 1570, 주의 z1 1178 → 여유 (1570−1178)×0.7 = 274.4
    // 눈금 903.6 ~ 1844.4 → 바늘 각도 π × (1 − (1380−903.6)/940.8)
    const div = await show(base({ totals: { p: 18, c: 67, f: 12, k: 1450 } }));
    const a = Math.PI * (1 - (1380 - 903.6) / 940.8);
    const n = needle(div);
    expect(n).toBeTruthy();
    expect(Number(n.getAttribute("x2"))).toBeCloseTo(160 + 132 * Math.cos(a), 1);
    expect(Number(n.getAttribute("y2"))).toBeCloseTo(152 - 132 * Math.sin(a), 1);
  });

  it("F4·M12: 금색 도장은 지금 연속(2일)이지 최장 연속(3일)이 아니다", async () => {
    const ex = { meals: [], exercises: [{ n: "x", kcal: 100, duration: 10, m: 4 }] };
    const allDays = { "2026-11-25": ex, "2026-11-26": ex, "2026-11-27": ex, "2026-12-02": ex, "2026-12-03": ex };
    const div = await show(base({ allDays }));
    const stamp = div.querySelector('[aria-label="운동 연속 2일"]');
    expect(stamp).toBeTruthy();
    expect(stamp.textContent).toContain("2일");
    expect(div.querySelector('[aria-label="운동 연속 3일"]')).toBeNull();
  });

  it("F1: 운동이 있는데 kcal 합이 0이면 '운동 기록 없음'이 아니라 '소모 0 · 분'", async () => {
    const div = await show(base({ exTotal: 0, effectiveTargetK: 1570, carbBonus: 0, adjustedC: 160,
      exercises: [{ n: "스트레칭", kcal: 0, duration: 20, hour: 9 }] }));
    expect(div.textContent).not.toContain("운동 기록 없음");
    expect(div.textContent).toContain("소모 0 · 20분");
  });

  it("F2: 시간대 머리줄 건수는 식사·운동을 나눠 적는다", async () => {
    const div = await show(base({
      meals: [{ n: "달걀", k: 75, p: 6, c: 1, f: 5, serving: 1, hour: 7 }, { n: "빵", k: 100, p: 3, c: 20, f: 1, serving: 1, hour: 8 }],
      exercises: [{ n: "걷기", kcal: 140, duration: 35, hour: 7 }],
    }));
    expect(div.textContent).toContain("아침 · 식사 2 · 운동 1");
    expect(div.textContent).not.toContain("3건");
    const only = await show(base());
    expect(only.textContent).toContain("아침 · 식사 1");
    expect(only.textContent).toContain("저녁 · 운동 1");
  });
});

describe("buildTimeline · 부품 계산", () => {
  it("시간대가 바뀌는 자리에 묶음, 묶음 합계", () => {
    const g = buildTimeline(meals, exercises);
    expect(g.map((x) => x.name)).toEqual(["아침", "점심", "저녁"]);
    expect(g[0]).toMatchObject({ mealCount: 1, p: 12, c: 2, f: 10, k: 150 });
    expect(g[2]).toMatchObject({ exCount: 1, exMin: 35, exKcal: 140 });
  });
  it("감사 #113 F3: 범위 밖 hour(24)가 섞여도 '새벽' 묶음은 하나, 묶음 key 가 겹치지 않는다", () => {
    const ms = [
      { n: "a", k: 100, p: 1, c: 1, f: 1, serving: 1, hour: 2 },
      { n: "b", k: 100, p: 1, c: 1, f: 1, serving: 1, hour: 12 },
      { n: "c", k: 100, p: 1, c: 1, f: 1, serving: 1, hour: 24 },
    ];
    const g = buildTimeline(ms, []);
    expect(g.map((x) => x.key)).toEqual(["dawn", "lunch"]);
    expect(g[0].mealCount).toBe(2);
    expect(new Set(g.map((x) => x.key)).size).toBe(g.length);
  });
  it("ringFraction은 0~1로 자른다", () => {
    expect(ringFraction(50, 100)).toBe(0.5);
    expect(ringFraction(150, 100)).toBe(1);
    expect(ringFraction(-5, 100)).toBe(0);
    expect(ringFraction(5, 0)).toBe(1);
  });
  it("dialAngle: 왼쪽 끝 π, 오른쪽 끝 0, 범위 밖은 끝에 고정", () => {
    expect(dialAngle(0, 0, 100)).toBeCloseTo(Math.PI);
    expect(dialAngle(100, 0, 100)).toBeCloseTo(0);
    expect(dialAngle(500, 0, 100)).toBeCloseTo(0);
    expect(dialAngle(50, 0, 100)).toBeCloseTo(Math.PI / 2);
  });
});
