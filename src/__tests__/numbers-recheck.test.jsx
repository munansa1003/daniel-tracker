// @vitest-environment happy-dom
// #133 교차 검수 지적 — 1 운동만 한 날 칼로리 달성 · 3 챌린지 반올림 · 9 체성분 고치는 중 다른 날 덮음
import { describe, it, expect, vi, afterEach } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";

vi.mock("../store.js", () => ({
  default: { getLocalAll: () => ({}), get: async () => null, set: async () => {}, getAllData: async () => ({}), flushPendingSync: async () => 0 },
  getCurrentUserId: () => "uid-1",
  listProgressPhotos: async () => [], saveProgressPhoto: async () => ({}), deleteProgressPhoto: async () => {},
}));

import { BodyTab } from "../components/BodyTab.jsx";
import { StatsTab } from "../components/StatsTab.jsx";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => { vi.useRealTimers(); });
const click = async (el) => { await act(async () => { el.dispatchEvent(new MouseEvent("click", { bubbles: true })); }); };
const meal = (k, p) => ({ n: "밥", k, p, c: 100, f: 30, serving: 1, hour: 12 });
const FIXED = { p: 176, k: 2000, c: 200, f: 60 };

async function mountStats(allDays) {
  const div = document.createElement("div");
  document.body.innerHTML = ""; document.body.appendChild(div);
  await act(async () => {
    createRoot(div).render(<StatsTab bodyLog={[{ date: "2026-12-01", weight: 73, muscle: 34, fatPct: 18 }]} allDays={allDays} goals={{ mode: "cut" }}
      onSaveGoals={() => {}} user={{ height: 178, age: 42 }} appTargets={FIXED} targetsByMode={{ cut: FIXED, maintain: FIXED, rest: FIXED }}
      dayTargets={() => FIXED} mode="cut" />);
  });
  return div;
}

describe("#133 검수 3 — 챌린지도 성적표처럼 반올림해서 판정", () => {
  it("단백질 175.6g · 목표 176g → 챌린지 달성(100%)", async () => {
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(2026, 11, 17, 12)); // 수요일 — 월·화가 완료된 날
    const div = await mountStats({
      "2026-12-14": { meals: [meal(1800, 175.6)], exercises: [] },
      "2026-12-15": { meals: [meal(1800, 175.6)], exercises: [] },
    });
    await click([...div.querySelectorAll("button, [role=tab], [role=radio]")].find((b) => b.textContent === "커뮤니티"));
    expect(div.textContent).toContain("100% (2/2일)");
  });
});

describe("#133 검수 1 — 운동만 한 날은 칼로리 달성으로 세지 않는다(주간 푸시와 같음)", () => {
  it("지난주: 식단 1일(달성) + 운동만 1일 → 섭취 목표 달성 1일", async () => {
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(2026, 11, 17, 12));
    const div = await mountStats({
      "2026-12-08": { meals: [meal(1500, 180)], exercises: [] },
      "2026-12-09": { meals: [], exercises: [{ n: "걷기", kcal: 200, duration: 30, hour: 7 }] },
    });
    const prev = [...div.querySelectorAll("button")].find((b) => /지난 주|이전/.test(b.getAttribute("aria-label") || b.textContent));
    if (prev) await click(prev);
    const row = [...div.querySelectorAll("*")].find((el) => el.textContent.startsWith("섭취 목표 달성") && el.children.length < 3);
    expect(row).toBeTruthy();
    const rowBox = row.closest("div").parentElement;
    expect(rowBox.textContent).not.toMatch(/2\s*\/\s*2/);
  });
});

describe("#133 검수 9 — 고치는 사이 새 기록이 들어와도 고치던 날짜에 저장", () => {
  it("12-02를 여는 중 12-03 기록이 동기화 → 저장은 12-02(인덱스 1)로", async () => {
    const a = { date: "2026-12-01", weight: 74, muscle: 34, fatPct: 18, score: 80 };
    const b = { date: "2026-12-02", weight: 73.5, muscle: 34, fatPct: 18, score: 80 };
    const c = { date: "2026-12-03", weight: 73, muscle: 34, fatPct: 18, score: 80 };
    const onEditBody = vi.fn();
    const div = document.createElement("div");
    document.body.innerHTML = ""; document.body.appendChild(div);
    const root = createRoot(div);
    const props = { addBody: () => {}, onEditBody, onDeleteBody: () => {}, user: { height: 175, age: 35 }, goals: { mode: "cut" }, onSaveGoals: () => {}, allDays: {}, date: "2026-12-03" };
    await act(async () => { root.render(<BodyTab {...props} bodyLog={[a, b]} />); });
    await click(div.querySelector(".dbp-lp-item")); // 맨 위 = 최신 12-02
    await act(async () => { root.render(<BodyTab {...props} bodyLog={[a, b, c]} />); }); // 다른 기기 기록 도착
    expect(document.body.textContent).toContain("2026-12-02 수정");
    await click([...document.body.querySelectorAll("button")].find((x) => x.textContent === "저장"));
    expect(onEditBody).toHaveBeenCalledTimes(1);
    expect(onEditBody.mock.calls[0][0]).toBe(1); // 예전: 2(12-03)를 덮음
  });
});

describe("#133 재검수 2차 8 — 주말에 운동만 적은 날은 '주말 칼로리 초과'가 아니다", () => {
  it("이번 주 평일 식단 + 토요일 운동만 → 어느 화면에도 '주말 칼로리 초과'가 없다", async () => {
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(2026, 11, 20, 21)); // 일요일 밤
    const days = {};
    for (const d of ["14", "15", "16", "17", "18"]) days[`2026-12-${d}`] = { meals: [meal(1500, 180)], exercises: [] };
    days["2026-12-19"] = { meals: [], exercises: [{ n: "걷기", kcal: 200, duration: 30, hour: 7 }] };
    const div = await mountStats(days);
    let seen = div.textContent;
    for (const b of [...div.querySelectorAll("button, [role=tab]")]) {
      if (/나의 인사이트|주간 성적표/.test(b.textContent)) { await click(b); seen += div.textContent; }
    }
    expect(seen).not.toContain("주말 칼로리 초과");
  });
});
