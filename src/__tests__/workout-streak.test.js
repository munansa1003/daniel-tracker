// 운동 연속 일수 순수 함수 — WorkoutStamp에서 뽑아 홈 금색 도장과 같이 쓴다(2026-12 R1).
// 규칙(감사 R-20): 휴식 도장일은 연속을 잇되 운동일로 세지 않는다.
import { describe, it, expect } from "vitest";
import { workoutStreak, prevDay } from "../workoutStreak.js";

const ex = () => ({ meals: [], exercises: [{ n: "조깅", duration: 30, m: 7, kcal: 260 }] });
const rest = () => ({ meals: [], exercises: [], dayType: "rest" });

describe("workoutStreak", () => {
  it("prevDay는 달·해를 넘긴다", () => {
    expect(prevDay("2026-03-01")).toBe("2026-02-28");
    expect(prevDay("2026-01-01")).toBe("2025-12-31");
  });
  it("연속 3일 운동 → 3", () => {
    const d = { "2026-07-01": ex(), "2026-07-02": ex(), "2026-07-03": ex() };
    expect(workoutStreak(d, "2026-07-03").cur).toBe(3);
  });
  it("휴식 도장이 사이에 있으면 이어지지만 세지는 않는다", () => {
    const d = { "2026-07-01": ex(), "2026-07-02": rest(), "2026-07-03": ex() };
    const r = workoutStreak(d, "2026-07-03");
    expect(r.cur).toBe(2);
    expect(r.longest).toBe(2);
  });
  it("빈 날이 있으면 끊긴다 · 직전 연속(prevS)과 최장", () => {
    const d = { "2026-07-01": ex(), "2026-07-02": ex(), "2026-07-04": ex() };
    const r = workoutStreak(d, "2026-07-05");
    expect(r.cur).toBe(0);
    expect(r.prevS).toBe(1);
    expect(r.longest).toBe(2);
  });
  it("최근 7칸: 운동/휴식/없음", () => {
    const d = { "2026-07-05": ex(), "2026-07-06": rest() };
    const r = workoutStreak(d, "2026-07-07");
    expect(r.dots).toEqual(["none", "none", "none", "none", "ex", "rest", "none"]);
    expect(workoutStreak(d, "2026-07-06").isRest).toBe(true);
  });
  it("기록이 없어도 0으로 안전", () => {
    expect(workoutStreak(undefined, "2026-07-07")).toMatchObject({ cur: 0, prevS: 0, longest: 0 });
  });
});
