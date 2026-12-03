// @vitest-environment happy-dom
// PR #113 감사 재현 (끝 해시 eb6ecf3). 각 검사는 "발견이 실제로 나타난다"를 보여 준다(통과 = 재현됨).
import { describe, it, expect, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { HomeTab, buildTimeline } from "../../../../src/components/HomeTab.jsx";
import { netCalStatus } from "../../../../src/netCal.js";
import { exFeedback } from "../../../../src/utils.js";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
function base(over = {}) {
  return {
    landscape: false, date: "2026-12-03", todayStr: "2026-12-03", mode: "cut", targetFat: 15, allDays: {},
    restStamped: false, restReverted: false, onToggleRest: vi.fn(), activeHealth: [], onOpenHealth: vi.fn(),
    pendingRmd: [], onGoTab: vi.fn(), justBacked: false, showBackupBanner: false, lastBackup: null, backupDaysAgo: 0, onBackup: vi.fn(),
    totals: { p: 18, c: 67, f: 12, k: 450 }, exTotal: 140, effectiveTargetK: 1640, homeMode: "cut",
    homeTargets: { p: 150, c: 160, f: 10, k: 1570 }, adjustedC: 178, carbBonus: 18,
    meals: [{ n: "현미밥", k: 300, p: 6, c: 65, f: 2, serving: 1, hour: 12 }],
    exercises: [{ n: "걷기", kcal: 140, duration: 35, hour: 20 }], ...over,
  };
}
async function show(props) {
  const div = document.createElement("div"); document.body.appendChild(div);
  await act(async () => { createRoot(div).render(<HomeTab {...props} />); });
  return div;
}

describe("PR #113 재현", () => {
  it("F1: 운동이 1건 있는데 kcal 합이 0이면 타일이 '운동 기록 없음'이라 하고 운동 분(20분)이 타일에서 사라진다", async () => {
    const div = await show(base({ exTotal: 0, effectiveTargetK: 1570, carbBonus: 0, adjustedC: 160, exercises: [{ n: "스트레칭", kcal: 0, duration: 20, hour: 9 }] }));
    expect(div.textContent).toContain("운동 기록 없음");
    expect(div.textContent).toContain("운동 1건");
  });

  it("F2: 같은 시간대의 식사 2건 + 운동 1건이 '3건' 한 숫자로 합쳐진다(예전: 식사 2건 / 운동 1건 따로)", async () => {
    const div = await show(base({
      meals: [{ n: "달걀", k: 75, p: 6, c: 1, f: 5, serving: 1, hour: 7 }, { n: "빵", k: 100, p: 3, c: 20, f: 1, serving: 1, hour: 8 }],
      exercises: [{ n: "걷기", kcal: 140, duration: 35, hour: 7 }],
    }));
    expect(div.textContent).toContain("아침 · 3건");
  });

  it("F3: hour가 범위 밖(24)이면 '새벽' 묶음이 앞뒤로 두 번 생겨 같은 key가 겹친다(합성 입력)", () => {
    const g = buildTimeline([{ n: "a", k: 1, p: 0, c: 0, f: 0, serving: 1, hour: 2 }, { n: "b", k: 1, p: 0, c: 0, f: 0, serving: 1, hour: 12 }, { n: "c", k: 1, p: 0, c: 0, f: 0, serving: 1, hour: 24 }], []);
    expect(g.map((x) => x.key)).toEqual(["dawn", "lunch", "dawn"]);
  });

  it("F4: 운동 kcal 합이 소수(300.6)면 다이얼 '목표'가 그날 기본 목표(1570)와 1 어긋난다 — 기준 해시 NetCalCard와 같은 식(기존)", () => {
    const exTotal = 300.6, mode = "cut";
    const effectiveTargetK = 1570 + Math.round(exTotal * exFeedback(mode)); // App.jsx:931 과 같은 식
    expect(netCalStatus({ intake: 1000, exercise: exTotal, targetK: effectiveTargetK, mode }).t).toBe(1569);
  });
});
