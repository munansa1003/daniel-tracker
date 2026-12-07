// 공유 글 체성분 요약 — 감사 #122 F3(측정 건수 표기) · F12(형식이 깨진 기록).
// 숫자(평균·기울기·판정) 줄은 바꾸지 않는다. 건수가 항목마다 다를 때와 깨진 기록이 있을 때만 글이 덧붙는다.
import { describe, it, expect } from "vitest";
import { bodySummary, pickMorningDaily, countNote } from "../bodySummary.js";
import { buildAnalysisPackage } from "../analysisExport.js";

const day = (i) => new Date(Date.UTC(2026, 10, 9 + i, 12)).toISOString().slice(0, 10); // 2026-11-09 부터
const full = (i) => ({ date: day(i), weight: 75 - 0.05 * i, muscle: 34, fatPct: 15 });

describe("countNote — 체중보다 적은 항목만 덧붙인다", () => {
  it("다 같으면 빈 글(예전 문구 그대로)", () => {
    expect(countNote(7, { muscle: 7, fatPct: 7 })).toBe("");
    expect(countNote(7, undefined)).toBe("");
  });
  it("적은 항목만, 골격근 → 체지방 순서", () => {
    expect(countNote(7, { muscle: 1, fatPct: 7 })).toBe(" — 골격근 1건");
    expect(countNote(28, { muscle: 4, fatPct: 3 })).toBe(" — 골격근 4건·체지방 3건");
  });
});

describe("bodySummary — 항목별 건수(F3)", () => {
  it("체중만 손으로 적은 날이 섞이면 골격근·체지방 건수가 따로 나온다, 평균·기울기는 예전 계산 그대로", () => {
    const log = Array.from({ length: 28 }, (_, i) => (i % 7 === 0 ? full(i) : { date: day(i), weight: 75 - 0.05 * i, muscle: 0, fatPct: 0 }));
    const sm = bodySummary(log, day(27));
    expect(sm.avgCount).toBe(7);
    expect(sm.avgCountBy).toEqual({ muscle: 1, fatPct: 1 });
    expect(sm.slopeCount).toBe(28);
    expect(sm.slopeCountBy).toEqual({ muscle: 4, fatPct: 4 });
  });
  it("모든 항목을 다 잰 기록이면 건수가 체중과 같다", () => {
    const sm = bodySummary(Array.from({ length: 28 }, (_, i) => full(i)), day(27));
    expect(sm.avgCountBy).toEqual({ muscle: 7, fatPct: 7 });
    expect(sm.slopeCountBy).toEqual({ muscle: 28, fatPct: 28 });
  });
});

describe("pickMorningDaily·bodySummary — 형식이 깨진 기록(F12)", () => {
  it("날짜가 YYYY-MM-DD 아니거나 체중이 숫자가 아니면 빼고 센다", () => {
    const log = [full(0), full(1), { date: "2026/11/12", weight: 74.9 }, { date: day(3), weight: "74.8" }, null, { date: day(4), weight: 0 }];
    const r = pickMorningDaily(log);
    expect(r.daily.map((b) => b.date)).toEqual([day(0), day(1)]);
    expect(r.skipped).toBe(4);
  });
  it("예전에는 깨진 날짜 하나가 7일 평균을 전부 '—'(NaN)로 만들었다 → 이제는 정상 기록으로 계산", () => {
    const log = [...Array.from({ length: 7 }, (_, i) => full(i)), { date: "2026/11/16", weight: 70 }];
    const sm = bodySummary(log, day(6));
    expect(Number.isFinite(sm.avg7.weight)).toBe(true);
    expect(sm.avgCount).toBe(7);
    expect(sm.skipped).toBe(1);
  });
  it("깨진 기록이 없으면 skipped = 0", () => {
    expect(bodySummary([full(0), full(1)], day(1)).skipped).toBe(0);
  });
});

describe("공유 글 줄", () => {
  const state = (bodyLog) => ({
    allDays: { [day(27)]: { meals: [{ n: "밥", k: 500, p: 20, c: 80, f: 5, serving: 1, hour: 12 }], exercises: [] } },
    bodyLog, goals: {}, user: { height: 175, age: 35 }, mode: "cut",
    targetsByMode: { cut: { p: 150, c: 160, f: 45, k: 1600 } }, targets: { p: 150, c: 160, f: 45, k: 1600 },
  });
  const range = { start: day(0), end: day(27) };
  const lines = (log) => buildAnalysisPackage(state(log), range, day(27)).split("\n");

  it("다 잰 기록: '측정 N건)' 문구 예전 그대로, 깨진 기록 줄 없음", () => {
    const L = lines(Array.from({ length: 28 }, (_, i) => full(i)));
    expect(L.find((l) => l.startsWith("- 7일 평균("))).toContain("측정 7건): 체중");
    expect(L.find((l) => l.startsWith("- 주간 기울기("))).toContain("측정 28건, kg/주)");
    expect(L.some((l) => l.startsWith("- 형식이 깨진 기록"))).toBe(false);
  });
  it("체중만 적은 날 섞임: 건수 옆에 항목별 건수", () => {
    const L = lines(Array.from({ length: 28 }, (_, i) => (i % 7 === 0 ? full(i) : { date: day(i), weight: 75 - 0.05 * i, muscle: 0, fatPct: 0 })));
    expect(L.find((l) => l.startsWith("- 7일 평균("))).toContain("측정 7건 — 골격근 1건·체지방 1건): 체중");
    expect(L.find((l) => l.startsWith("- 주간 기울기("))).toContain("측정 28건 — 골격근 4건·체지방 4건, kg/주)");
  });
  it("문자열 체중 기록: 요약에서 뺐다고 한 줄로 알린다", () => {
    const L = lines([...Array.from({ length: 27 }, (_, i) => full(i)), { date: day(27), weight: "74.0", muscle: 34, fatPct: 15 }]);
    expect(L).toContain('- 형식이 깨진 기록 1건(날짜가 YYYY-MM-DD 아님·체중이 숫자 아님)은 요약 숫자에서 뺐다 — 맨 끝 "체성분 기록"에는 저장된 모양 그대로 있다');
  });
});
