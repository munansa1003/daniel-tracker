// @vitest-environment happy-dom
// 체성분 탭 큰 숫자 아래 칩 두 개의 문구 (2026-12 R4, 감사 #116 F1·F2).
// F1: 측정 공백 뒤 첫 측정은 "지난주보다"가 아니라 실제 비교한 날("108일 전보다")을 쓴다.
// F2: "오늘 측정"은 달력에서 고른 날짜가 아니라 실제 오늘과 비교한다.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { BodyTab } from "../components/BodyTab.jsx";

const noop = () => {};
const base = {
  addBody: noop, onEditBody: noop, onDeleteBody: noop,
  user: { height: 175, age: 35 }, goals: { mode: "cut" }, onSaveGoals: noop, allDays: {},
};
const render = (bodyLog, date) => renderToStaticMarkup(<BodyTab {...base} bodyLog={bodyLog} date={date} />);

describe("체성분 칩 문구 (감사 #116)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 3, 9, 0)); // 지역 시각 2026-12-03 09:00
  });
  afterEach(() => { vi.useRealTimers(); });

  it("F1: 7일 전 측정과 비교하면 '지난주보다'", () => {
    const h = render([{ date: "2026-11-26", weight: 75, muscle: 34, fatPct: 14 }, { date: "2026-12-03", weight: 74.5, muscle: 34, fatPct: 14 }], "2026-12-03");
    expect(h).toContain("지난주보다 −0.5kg");
  });

  it("F1: 3.5개월 공백 뒤 첫 측정이면 '108일 전보다', '지난주'라고 쓰지 않는다", () => {
    const h = render([{ date: "2026-08-15", weight: 80, muscle: 34, fatPct: 18 }, { date: "2026-12-01", weight: 75, muscle: 34, fatPct: 14 }], "2026-12-01");
    expect(h).toContain("108일 전보다 −5kg");
    expect(h).not.toContain("지난주");
  });

  it("F2: 달력에서 어제를 골랐고 어제가 최신 측정이면 '오늘'이 아니라 날짜", () => {
    const h = render([{ date: "2026-11-20", weight: 75, muscle: 34, fatPct: 14 }, { date: "2026-12-02", weight: 74.8, muscle: 34, fatPct: 14 }], "2026-12-02");
    expect(h).toContain("12.02 측정");
    expect(h).not.toContain("오늘 측정");
  });

  it("F2: 오늘 쟀으면 다른 날짜를 보고 있어도 '오늘 측정'", () => {
    const h = render([{ date: "2026-11-20", weight: 75, muscle: 34, fatPct: 14 }, { date: "2026-12-03", weight: 74.8, muscle: 34, fatPct: 14 }], "2026-12-01");
    expect(h).toContain("오늘 측정");
  });

  it("F3: 큰 숫자 위 글자에 평균한 개수 — 7일 안 3회면 '7일 평균 · 3회'", () => {
    const h = render([
      { date: "2026-11-29", weight: 75, muscle: 34, fatPct: 14 },
      { date: "2026-12-01", weight: 74.6, muscle: 34, fatPct: 14 },
      { date: "2026-12-03", weight: 74.2, muscle: 34, fatPct: 14 },
    ], "2026-12-03");
    expect(h).toContain("7일 평균 · 3회");
  });

  it("F3: 마지막 7일 안에 측정이 1건뿐이면 '7일 평균'이라 쓰지 않고 '최근 측정'", () => {
    const h = render([{ date: "2026-11-20", weight: 75, muscle: 34, fatPct: 14 }, { date: "2026-12-03", weight: 74.8, muscle: 34, fatPct: 14 }], "2026-12-03");
    expect(h).toContain("최근 측정");
    expect(h).not.toMatch(/7일 평균 · \d+회/);
  });
});
