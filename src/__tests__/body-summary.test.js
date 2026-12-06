import { describe, it, expect } from "vitest";
import { pickMorningDaily, slopePerWeek, measurementGaps, bodySummary, fmtSigned } from "../bodySummary.js";

// KST 벽시계 → sampleTs(UTC ms). 유입 계층과 같은 +09:00 고정 오프셋.
const ts = (date, hhmm) => Date.parse(`${date}T${hhmm}:00+09:00`);

describe("pickMorningDaily — 같은 날 여러 측정 중 아침(가장 이른) 하나", () => {
  it("시각이 있으면 가장 이른 측정을 고른다 (목록 순서와 무관)", () => {
    const log = [
      { date: "2026-12-01", weight: 74.2, fatPct: 14, sampleTs: ts("2026-12-01", "21:10") },
      { date: "2026-12-01", weight: 73.3, fatPct: 13.8, sampleTs: ts("2026-12-01", "06:30") },
    ];
    const { daily, dupDays } = pickMorningDaily(log);
    expect(daily).toHaveLength(1);
    expect(daily[0].weight).toBe(73.3);
    expect(daily[0].fatMass).toBe(10.1); // 73.3 × 13.8% = 10.115 → 10.1 (bodyMetrics.fatMassOf)
    expect(dupDays).toBe(1);
  });
  it("시각을 모르는 기록은 뒤로 — 시각 있는 측정이 이긴다, 모두 모르면 목록에서 먼저 나온 것", () => {
    const mixed = pickMorningDaily([
      { date: "2026-12-02", weight: 75 },
      { date: "2026-12-02", weight: 74, sampleTs: ts("2026-12-02", "19:00") },
    ]);
    expect(mixed.daily[0].weight).toBe(74);
    const none = pickMorningDaily([{ date: "2026-12-03", weight: 76 }, { date: "2026-12-03", weight: 77 }]);
    expect(none.daily[0].weight).toBe(76);
  });
  it("날짜 오름차순 정렬, 오염 레코드(날짜·체중 없음)는 버린다", () => {
    const { daily, dupDays } = pickMorningDaily([
      { date: "2026-12-05", weight: 73 }, null, { date: null, weight: 70 }, { date: "2026-12-04", weight: 0 },
      { date: "2026-12-03", weight: 74 },
    ]);
    expect(daily.map((b) => b.date)).toEqual(["2026-12-03", "2026-12-05"]);
    expect(dupDays).toBe(0);
    expect(pickMorningDaily(null).daily).toEqual([]);
  });
});

describe("slopePerWeek — 최근 4주 최소제곱 기울기(kg/주)", () => {
  const line = (n, step, perDay) => Array.from({ length: n }, (_, i) => ({
    date: new Date(Date.UTC(2026, 10, 1 + i * step)).toISOString().slice(0, 10), weight: 80 + perDay * i * step,
  }));
  it("하루 −0.05kg씩 줄면 −0.35kg/주", () => {
    expect(slopePerWeek(line(28, 1, -0.05), "weight")).toBe(-0.35);
  });
  it("4주보다 오래된 점은 쓰지 않는다", () => {
    const old = [{ date: "2026-01-01", weight: 120 }];
    expect(slopePerWeek([...old, ...line(28, 1, -0.05)], "weight")).toBe(-0.35);
  });
  it("점 4개 미만이거나 기간 14일 미만이면 null (믿기 어려움)", () => {
    expect(slopePerWeek(line(3, 7, -0.1), "weight")).toBeNull();
    expect(slopePerWeek(line(10, 1, -0.1), "weight")).toBeNull(); // 9일 범위
    expect(slopePerWeek([], "weight")).toBeNull();
  });
  it("값이 0인 칸(골격근 미입력)은 빼고 계산한다", () => {
    const d = line(28, 1, 0).map((b, i) => ({ ...b, muscle: i % 2 ? 0 : 34 }));
    expect(slopePerWeek(d, "muscle")).toBe(0);
  });
});

describe("measurementGaps — 7일 이상 측정 없는 구간", () => {
  it("주 1회 측정(빈 날 6일)은 공백이 아니고, 빈 날 7일부터 공백", () => {
    expect(measurementGaps([{ date: "2026-11-01" }, { date: "2026-11-08" }])).toEqual([]);
    expect(measurementGaps([{ date: "2026-11-01" }, { date: "2026-11-09" }])).toEqual([{ from: "2026-11-02", to: "2026-11-08", days: 7 }]);
  });
  it("기간 첫날을 주면 첫 측정 앞 무측정도 공백 (감사 #122 F4)", () => {
    const d = [{ date: "2026-11-20" }, { date: "2026-11-21" }];
    expect(measurementGaps(d, 7, "2026-10-01")).toEqual([{ from: "2026-10-01", to: "2026-11-19", days: 50 }]);
    expect(measurementGaps(d, 7, "2026-11-14")).toEqual([]); // 6일은 공백 아님
    expect(measurementGaps(d)).toEqual([]);                  // 첫날을 안 주면 예전 그대로
  });
});

describe("bodySummary — 공유 글 맨 앞 요약 숫자", () => {
  const log = [];
  for (let i = 0; i < 21; i++) {
    const date = new Date(Date.UTC(2026, 10, 16 + i)).toISOString().slice(0, 10); // 11-16 ~ 12-06
    log.push({ date, weight: 75 - 0.05 * i, muscle: 34, fatPct: 15, sampleTs: ts(date, "06:40") });
  }
  // 12-06 저녁 재측정 — 요약에서는 아침 값이 이겨야 한다
  log.push({ date: "2026-12-06", weight: 76.5, muscle: 34, fatPct: 15, sampleTs: ts("2026-12-06", "21:00") });
  const sm = bodySummary(log, "2026-12-06");

  it("최근 측정 = 마지막 날의 아침 값", () => {
    expect(sm.latest.date).toBe("2026-12-06");
    expect(sm.latest.weight).toBe(74);
    expect(sm.dupDays).toBe(1);
  });
  it("7일 평균·변화·기울기", () => {
    expect(sm.avgCount).toBe(7);
    expect(sm.avg7.weight).toBe(74.1);   // (74.3+…+74.0)/7 = 74.1499… (부동소수) → 74.1 — bodyTrend.rollingAverage 그대로
    expect(sm.avg7.fatMass).toBeCloseTo(11.1, 5);
    expect(sm.change.weight).toEqual({ diff: -0.4, gap: 7 }); // 74.1 − 74.5 (bodyTrend.changeSince)
    expect(sm.slope.weight).toBe(-0.35);
    expect(sm.slope.muscle).toBe(0);
  });
  it("최근 4주 표 = 기간 끝에서 28일 안 측정(하루 1건) + 그날 기준 7일 평균", () => {
    expect(sm.recent).toHaveLength(21);
    expect(sm.recent[0].avgWeight).toBe(75);
    expect(sm.eveningRecent).toBe(0); // 저녁 재측정은 아침 값에 밀려 표에 없다
  });
  it("기간 끝까지 측정이 없으면 며칠째인지 알려 준다", () => {
    expect(bodySummary(log, "2026-12-15").daysSinceLast).toBe(9);
  });
  it("측정이 없으면 null", () => {
    expect(bodySummary([], "2026-12-06")).toBeNull();
  });
});

describe("fmtSigned", () => {
  it("부호·자릿수 고정, 값 없으면 —", () => {
    expect(fmtSigned(0.24)).toBe("+0.2");
    expect(fmtSigned(-0.35, 2)).toBe("-0.35");
    expect(fmtSigned(0)).toBe("0.0");
    expect(fmtSigned(-0.001, 2)).toBe("0.00");
    expect(fmtSigned(null)).toBe("—");
  });
});
