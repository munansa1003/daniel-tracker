// @vitest-environment happy-dom
// 코드 검수 2026-12-17 묶음 3 "숫자 맞추기" — #10 화면마다 같은 날 판정 · #11 운동만 있는 날 · #12 초과 일수 · #13 전체 보기
import { describe, it, expect, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";

vi.mock("../store.js", () => ({
  default: { getLocalAll: () => ({}), get: async () => null, set: async () => {}, getAllData: async () => ({}), flushPendingSync: async () => 0 },
  getCurrentUserId: () => "uid-1",
  listProgressPhotos: async () => [], saveProgressPhoto: async () => ({}), deleteProgressPhoto: async () => {},
}));

import { buildCalorieSeries } from "../components/CalorieBandChart.jsx";
import { calDay } from "../components/CalendarSheet.jsx";
import { BodyTab } from "../components/BodyTab.jsx";
import { calcTargets, makeDayTargets } from "../utils.js";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const meal = (k, p = 100) => ({ n: "밥", k, p, c: 100, f: 30, serving: 1, hour: 12 });

describe("#10 같은 날 판정 — 그 날짜(그 달 체중) 목표", () => {
  // 11월 평균 80kg, 12월 평균 72kg → 11월의 날은 11월 목표로 판정해야 한다
  const bodyLog = [{ date: "2026-11-10", weight: 80 }, { date: "2026-12-10", weight: 72 }];
  const dayTargets = makeDayTargets({ bodyLog, height: 178, age: 42, fallbackWeight: 75, tdeeHistory: [] });
  const nowT = { cut: calcTargets(72, 178, 42, "cut"), maintain: calcTargets(72, 178, 42, "maintain"), rest: calcTargets(72, 178, 42, "cut") };
  const novK = dayTargets("cut", "2026-11-15").k;
  const decK = nowT.cut.k;
  const k = Math.round((novK + decK) / 2); // 11월 목표로는 적정, 지금 목표로는 초과
  const allDays = { "2026-11-15": { meals: [meal(k)], exercises: [] } };

  it("섭취 차트: dayTargets 를 주면 그 달 목표로 판정(달력과 같음), 안 주면 예전처럼 지금 목표", () => {
    expect(novK).toBeGreaterThan(decK);
    const before = buildCalorieSeries(allDays, nowT, "cut", "all", "2026-12-18");
    const after = buildCalorieSeries(allDays, nowT, "cut", "all", "2026-12-18", dayTargets);
    expect(before.overCount).toBe(1);
    expect(after.overCount).toBe(0);
    const cal = calDay({ ds: "2026-11-15", dd: allDays["2026-11-15"], todayStr: "2026-12-18", targetsByMode: nowT, dayTargetK: (m, ds) => dayTargets(m, ds).k, dayTargets, healthEvents: [] });
    expect(cal.calOk).toBe(true);
  });

  it("달력 탄단지 점도 그 달 목표 기준", () => {
    const p11 = dayTargets("cut", "2026-11-15").p; // 80×2.2 = 176
    const dd = { meals: [meal(1500, Math.round(p11 * 0.92))], exercises: [] }; // 11월 목표 92%
    const args = { ds: "2026-11-15", dd, todayStr: "2026-12-18", targetsByMode: nowT, dayTargetK: (m, ds) => dayTargets(m, ds).k, healthEvents: [] };
    expect(calDay({ ...args, dayTargets }).pP).toBeCloseTo(0.92, 2);
    expect(calDay(args).pP).toBe(1); // 예전: 지금(72kg) 목표로 보면 100% 넘음
  });
});

describe("#12 초과 일수는 기간 전체로 센다", () => {
  it("40일 중 초과 10일 → 그림 점은 30개, 글자는 '10일 / 40일'", () => {
    const T = { cut: { k: 1600 }, maintain: { k: 2000 }, rest: { k: 1675 } };
    const days = {};
    for (let i = 0; i < 40; i++) {
      const d = new Date(Date.UTC(2026, 9, 1 + i)).toISOString().slice(0, 10);
      days[d] = { meals: [meal(i < 10 ? 2500 : 1500)], exercises: [] };
    }
    const s = buildCalorieSeries(days, T, "cut", "all", "2026-12-18");
    expect(s.points).toHaveLength(30);
    expect(s.n).toBe(40);
    expect(s.overCount).toBe(10);
  });
});

async function mountBody(props) {
  const div = document.createElement("div");
  document.body.innerHTML = ""; document.body.appendChild(div);
  await act(async () => {
    createRoot(div).render(<BodyTab addBody={() => {}} onEditBody={() => {}} onDeleteBody={() => {}} user={{ height: 175, age: 35 }}
      goals={{ mode: "cut" }} onSaveGoals={() => {}} {...props} />);
  });
  return div;
}
const btnStarts = (div, t) => [...div.querySelectorAll("button")].find((b) => b.textContent.startsWith(t));

describe("#13 체성분 전체 보기 — 30건에서 멈추지 않는다", () => {
  it("75건: 전체 보기 30 → 더 보기 60 → 더 보기 75, 그 뒤 버튼 없음", async () => {
    const log = Array.from({ length: 75 }, (_, i) => ({ date: new Date(Date.UTC(2026, 6, 1 + i)).toISOString().slice(0, 10), weight: 75 - i * 0.01, muscle: 34, fatPct: 18, score: 80 }));
    const div = await mountBody({ bodyLog: log, date: log[74].date, allDays: {} });
    await act(async () => { btnStarts(div, "전체 보기").click(); });
    const rows = () => div.querySelectorAll(".dbp-lp-item").length;
    const first = rows();
    expect(first).toBe(30);
    expect(btnStarts(div, "30건 더 보기").textContent).toContain("남은 45건");
    await act(async () => { btnStarts(div, "30건 더 보기").click(); });
    expect(rows()).toBe(60);
    await act(async () => { btnStarts(div, "15건 더 보기").click(); });
    expect(btnStarts(div, "15건 더 보기")).toBeUndefined();
    expect(rows()).toBe(75);
    expect(div.textContent).toContain(log[0].date.slice(5).replace("-", "."));
  });
});

describe("#11 운동만 있는 날은 섭취 평균에서 뺀다 (측정 사이 요약)", () => {
  it("식단 2일(2000kcal) + 운동만 2일 → 평균 섭취 2,000 (예전 1,000)", async () => {
    const log = [
      { date: "2026-12-01", weight: 73, muscle: 34, fatPct: 18, score: 80 },
      { date: "2026-12-06", weight: 72.8, muscle: 34, fatPct: 17.9, score: 80 },
    ];
    const ex = { n: "걷기", kcal: 200, duration: 30, hour: 7 };
    const allDays = {
      "2026-12-02": { meals: [meal(2000, 150)], exercises: [] },
      "2026-12-03": { meals: [], exercises: [ex] },
      "2026-12-04": { meals: [meal(2000, 150)], exercises: [] },
      "2026-12-05": { meals: [], exercises: [ex] },
    };
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(2026, 11, 18, 12));
    try {
      const div = await mountBody({ bodyLog: log, date: "2026-12-06", allDays });
      expect(div.textContent).toContain("식단 2일 평균");
      expect(div.textContent).toContain("2,000");
      expect(div.textContent).not.toContain("1,000kcal");
    } finally { vi.useRealTimers(); }
  });
});
