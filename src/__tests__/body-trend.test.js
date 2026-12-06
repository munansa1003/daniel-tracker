import { describe, it, expect } from "vitest";
import { rollingAverage, weeklyChange, changeSince, changeLabel, dayNum, lastWindowCount } from "../bodyTrend.js";

const log = [
  { date: "2026-11-01", weight: 74.0, muscle: 34.0, fatPct: 14.5 },
  { date: "2026-11-03", weight: 73.6, muscle: 0, fatPct: 14.3 },
  { date: "2026-11-07", weight: 73.8, muscle: 34.2, fatPct: 14.1 },
  { date: "2026-11-08", weight: 73.2, muscle: 34.1, fatPct: 13.9 },
  { date: "2026-11-15", weight: 72.9, muscle: 34.0, fatPct: 13.7 },
];

describe("dayNum", () => {
  it("하루 차이는 1, 달 경계도 이어진다", () => {
    expect(dayNum("2026-11-02") - dayNum("2026-11-01")).toBe(1);
    expect(dayNum("2026-12-01") - dayNum("2026-11-30")).toBe(1);
  });
});

describe("rollingAverage (7일 평균, 화면 표시용)", () => {
  it("그날 포함 앞 7일(d-6~d) 측정값만 평균한다", () => {
    const a = rollingAverage(log, "weight");
    expect(a).toHaveLength(log.length);
    expect(a[0]).toBe(74.0);
    expect(a[1]).toBe(73.8); // (74.0+73.6)/2
    expect(a[2]).toBe(73.8); // 11/01~11/07: (74.0+73.6+73.8)/3
    expect(a[3]).toBe(73.5); // 11/02~11/08: 11/01 빠짐 → (73.6+73.8+73.2)/3 = 73.53
    expect(a[4]).toBe(72.9); // 11/09~11/15 안에는 11/15 하나뿐
  });
  it("정확히 7일 전 측정은 창 밖이다", () => {
    const a = rollingAverage([{ date: "2026-11-01", weight: 80 }, { date: "2026-11-08", weight: 70 }], "weight");
    expect(a[1]).toBe(70);
  });
  it("0·빈 값(골격근 미입력)은 빼고 평균한다", () => {
    const a = rollingAverage(log, "muscle");
    expect(a[1]).toBe(34.0); // 11/03의 0은 제외
    expect(rollingAverage([{ date: "2026-11-01", muscle: 0 }], "muscle")).toEqual([null]);
  });
  it("빈 기록·배열 아님은 빈 배열", () => {
    expect(rollingAverage([], "weight")).toEqual([]);
    expect(rollingAverage(null, "weight")).toEqual([]);
  });
  it("입력 기록을 바꾸지 않는다", () => {
    const copy = JSON.parse(JSON.stringify(log));
    rollingAverage(log, "fatPct");
    expect(log).toEqual(copy);
  });
});

describe("weeklyChange (지난주 대비)", () => {
  it("최신 평균 − 7일 이상 앞선 마지막 측정일의 평균", () => {
    const a = rollingAverage(log, "weight");
    // 최신 11/15(72.9) vs 11/08 이전 마지막 = 11/08(73.5)
    expect(weeklyChange(log, a)).toBe(-0.6);
  });
  it("비교할 날이 없으면 null", () => {
    const short = log.slice(0, 3);
    expect(weeklyChange(short, rollingAverage(short, "weight"))).toBeNull();
    expect(weeklyChange([log[0]], [74])).toBeNull();
  });
});

describe("changeSince · changeLabel (감사 #116 F1 — 측정 공백 뒤 비교 문구)", () => {
  it("weeklyChange와 같은 차이 + 비교한 날까지의 일수", () => {
    const a = rollingAverage(log, "weight");
    expect(changeSince(log, a)).toEqual({ diff: -0.6, gap: 7 });
  });
  it("3.5개월 공백 뒤 첫 측정: 차이는 그대로, gap은 108일", () => {
    const g = [{ date: "2026-08-15", weight: 80 }, { date: "2026-12-01", weight: 75 }];
    expect(changeSince(g, rollingAverage(g, "weight"))).toEqual({ diff: -5, gap: 108 });
    expect(weeklyChange(g, rollingAverage(g, "weight"))).toBe(-5);
  });
  it("7~13일 전은 '지난주', 14일 이상은 'N일 전'", () => {
    expect(changeLabel(7)).toBe("지난주");
    expect(changeLabel(13)).toBe("지난주");
    expect(changeLabel(14)).toBe("14일 전");
    expect(changeLabel(108)).toBe("108일 전");
  });
  it("비교할 날이 없으면 null", () => {
    expect(changeSince(log.slice(0, 3), rollingAverage(log.slice(0, 3), "weight"))).toBeNull();
  });
});

describe("lastWindowCount (7일 평균에 든 측정 수, 감사 #116 F3)", () => {
  it("마지막 측정일 포함 앞 7일 안 유효 값 개수 — rollingAverage 와 같은 창", () => {
    expect(lastWindowCount(log.slice(0, 4), "weight")).toBe(3); // 11/02~11/08: 11/03·07·08
    expect(lastWindowCount(log.slice(0, 4), "muscle")).toBe(2); // 11/03 골격근 0 은 뺀다
    expect(lastWindowCount(log, "weight")).toBe(1);             // 11/15 하나
  });
  it("빈 기록은 0", () => {
    expect(lastWindowCount([], "weight")).toBe(0);
    expect(lastWindowCount(null, "weight")).toBe(0);
  });
});
