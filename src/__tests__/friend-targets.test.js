// 친구용 목표 계산(4걸음 b) — 숫자·안전선·표시 읽기. 예시 사람은 모두 지어낸 값이다.
import { describe, it, expect } from "vitest";
import { friendTargets, friendBmr, friendCalc, planState, isFriendPlan, readSetup, restoreProfile } from "../friendTargets.js";
import { makeDayTargets, calcTargets, restTargets, effectiveDayMode, exFeedback, isCalOk } from "../utils.js";
import { estimateTDEE, shiftDays } from "../adaptiveTDEE.js";
import { buildAnalysisPackage } from "../analysisExport.js";

const std = (sex, startWeight, height, age) => ({ name: "예시", plan: "std", sex, startWeight, height, age });
const F55 = std("f", 55, 160, 30), M80 = std("m", 80, 178, 40), F45 = std("f", 45, 150, 60);

describe("숫자", () => {
  it("여성 55kg·160cm·30세 → 1,435kcal · 단백질 88 · 지방 44", () => {
    expect(friendTargets(55, F55)).toEqual({ k: 1435, p: 88, f: 44, c: 172, weight: 55 });
  });
  it("남성 80kg·178cm·40세 → 2,105kcal · 단백질 128 · 지방 64", () => {
    expect(friendTargets(80, M80)).toEqual({ k: 2105, p: 128, f: 64, c: 254, weight: 80 });
  });
  it("여성 45kg·150cm·60세 → 997kcal (기초대사량 927보다 높아 그대로)", () => {
    expect(Math.round(friendBmr(45, F45))).toBe(927);
    expect(friendTargets(45, F45).k).toBe(997);
  });
  it("유지 = 하루 소모 그대로", () => {
    expect(friendTargets(55, F55, "maintain").k).toBe(1735);
    expect(friendTargets(80, M80, "maintain").k).toBe(2405);
  });
  it("성별만 다르면 기초대사량이 166 다르다", () => {
    expect(friendBmr(60, { ...F55, sex: "m" }) - friendBmr(60, F55)).toBe(166);
  });
  it("안전선: 기초대사량이 750 아래면 감량 목표를 기초대사량으로 올린다. 유지는 올리지 않는다", () => {
    const small = std("f", 35, 130, 80); // 기초대사량 601.5 → 하루 소모 842.1 − 300 = 542
    expect(friendTargets(35, small).k).toBe(602);
    expect(friendTargets(35, small, "rest").k).toBe(602);
    expect(friendTargets(35, small, "maintain").k).toBe(842);
  });
  it("적응형 보정은 하루 소모에 더하고, 많이 내려가면 안전선에 걸린다", () => {
    expect(friendTargets(55, F55, "cut", 120).k).toBe(1555);
    expect(friendTargets(55, F55, "cut", -300).k).toBe(1239); // 1,135 가 아니라 기초대사량
    expect(friendTargets(55, F55, "maintain", -300).k).toBe(1435);
  });
  it("탄수화물은 0 아래로 내려가지 않는다", () => {
    const t = friendTargets(200, { ...std("f", 200, 100, 100) }, "cut", -300);
    expect(t.p * 4 + t.f * 9).toBeGreaterThan(t.k);
    expect(t.c).toBe(0);
  });
});

describe("쉬는 날 도장 — 고정 1,675를 쓰지 않는다", () => {
  const day = (ex) => ({ dayType: "rest", meals: [], exercises: ex ? [{ n: "걷기", kcal: ex }] : [] });
  const T = makeDayTargets({ bodyLog: [], fallbackWeight: 55, calc: friendCalc(F55) });
  it("평소 감량 목표 그대로, 운동 더 먹기만 0", () => {
    const m = effectiveDayMode(day(200), 200, "cut");
    expect(m).toBe("rest");
    expect(T(m, "2026-12-20")).toEqual(T("cut", "2026-12-20"));
    expect(exFeedback(m)).toBe(0);
    expect(isCalOk(1435, 200, T(m, "2026-12-20").k, m)).toBe(true);
    expect(isCalOk(1436, 200, T(m, "2026-12-20").k, m)).toBe(false);
  });
  it("운동 300 초과면 예전 규칙대로 평소 날로 돌아가 절반을 더 먹는다", () => {
    const m = effectiveDayMode(day(301), 301, "cut");
    expect(m).toBe("cut");
    expect(isCalOk(1435 + 151, 301, T(m, "2026-12-20").k, m)).toBe(true);
  });
  it("쉬는 날에도 그날의 보정이 들어간다(평소 목표와 같아야 하므로)", () => {
    const H = makeDayTargets({ bodyLog: [], fallbackWeight: 55, tdeeHistory: [{ from: "2026-12-10", adjust: 100 }], calc: friendCalc(F55) });
    expect(H("rest", "2026-12-09").k).toBe(1435);
    expect(H("rest", "2026-12-10").k).toBe(1535);
  });
});

describe("체중 고르기 — 기록이 없으면 가입 때 체중, 생기면 그 달 평균", () => {
  it("첫 기록이 생기면 지금 규칙대로", () => {
    const calc = friendCalc(F55);
    const none = makeDayTargets({ bodyLog: [], fallbackWeight: F55.startWeight, calc });
    const some = makeDayTargets({ bodyLog: [{ date: "2026-12-03", weight: 54 }, { date: "2026-12-05", weight: 53 }], fallbackWeight: F55.startWeight, calc });
    expect(none("cut", "2026-12-20").weight).toBe(55);
    expect(some("cut", "2026-12-20").weight).toBe(53.5);
  });
});

describe("표시 읽기 (planState)", () => {
  it("표시가 하나도 없으면 옛 프로필 → 지금 계산", () => {
    expect(planState({ name: "옛", height: 178, age: 42, targetFat: 15 })).toBe("legacy");
    expect(planState(null)).toBe("legacy");
  });
  it("운영자는 표시가 있어도, 깨져 있어도 지금 계산", () => {
    expect(planState(F55, true)).toBe("legacy");
    expect(planState({ ...F55, sex: "x" }, true)).toBe("legacy");
    expect(isFriendPlan({ ...F55, isOwner: true })).toBe(false);
    expect(friendCalc({ ...F55, isOwner: true })).toBe(null);
  });
  it("온전하면 친구 계산", () => {
    expect(planState(F55)).toBe("std");
    expect(isFriendPlan({ ...F55, isOwner: false })).toBe(true);
  });
  it.each([
    ["plan 값이 다름", { plan: "abc" }], ["plan 이 빠짐", { plan: undefined }], ["plan 이 null", { plan: null }],
    ["성별이 다른 글자", { sex: "여" }], ["성별 없음", { sex: undefined }],
    ["체중 없음", { startWeight: undefined }], ["체중이 글자", { startWeight: "55" }], ["체중 NaN", { startWeight: NaN }], ["체중 0", { startWeight: 0 }], ["체중 251", { startWeight: 251 }],
    ["키 없음", { height: undefined }], ["키 99", { height: 99 }], ["나이 18", { age: 18 }], ["나이 101", { age: 101 }],
  ])("깨짐 — %s", (_n, over) => {
    expect(planState({ ...F55, ...over })).toBe("broken");
  });
});

describe("가입 칸 읽기 (readSetup)", () => {
  const ok = { name: "예시", sex: "f", height: "160", age: "30", startWeight: "55" };
  it("다 맞으면 숫자로 바꾸고 막지 않는다", () => {
    expect(readSetup(ok)).toMatchObject({ value: { sex: "f", height: 160, age: 30, startWeight: 55 }, problem: null, ready: true });
  });
  it("소수는 첫째 자리까지, 나이는 내림", () => {
    expect(readSetup({ ...ok, height: "160.26", startWeight: "55.04", age: "30.9" }).value).toEqual({ sex: "f", height: 160.3, age: 30, startWeight: 55 });
  });
  it.each([["height", "99.9", "키는"], ["height", "230.1", "키는"], ["startWeight", "29.9", "체중은"], ["startWeight", "250.1", "체중은"], ["age", "18.9", "19세부터"], ["age", "101", "나이는"], ["age", "-5", "19세부터"], ["height", "abc", "키는"]])("%s=%s 은 막고 까닭을 말한다", (k, v, msg) => {
    const r = readSetup({ ...ok, [k]: v });
    expect(r.ready).toBe(false);
    expect(r.problem).toContain(msg);
  });
  it.each([["height", "100"], ["height", "230"], ["startWeight", "30"], ["startWeight", "250"], ["age", "19"], ["age", "100"]])("경계 %s=%s 는 받는다", (k, v) => {
    const r = readSetup({ ...ok, [k]: v });
    expect(r.problem).toBe(null);
    expect(planState({ plan: "std", name: "예시", ...r.value })).toBe("std"); // 받은 값은 다시 읽을 때도 온전하다
  });
  it("이름만 비면 목표는 보이되 시작은 막는다", () => {
    expect(readSetup({ ...ok, name: "  " })).toMatchObject({ ready: true, problem: "아직 안 적은 칸: 이름" });
  });
  it("빈칸은 빠진 칸 이름을 모두 알린다", () => {
    expect(readSetup({ name: "", sex: null, height: "", age: " ", startWeight: "" }).problem).toBe("아직 안 적은 칸: 이름 · 성별 · 키 · 나이 · 지금 체중");
  });
});

describe("적응형 보정의 기준선", () => {
  const T = "2026-12-20", days = {}, log = [];
  for (let i = 1; i <= 28; i++) {
    days[shiftDays(T, -i)] = { meals: [{ n: "밥", k: 1735, p: 80, c: 150, f: 40, serving: 1 }], exercises: [] };
    log.push({ date: shiftDays(T, -i), weight: 55 });
  }
  const bmr = friendBmr(55, F55);
  it("친구는 기초대사량 × 1.4 — 딱 그만큼 먹고 체중이 그대로면 보정이 0", () => {
    const e = estimateTDEE(log, days, T, bmr, 28, undefined, 1.4);
    expect(e.formulaMaint).toBe(1735);
    expect(Math.abs(e.delta)).toBeLessThanOrEqual(1);
  });
  it("인자를 안 주면 예전 ×1.05 그대로", () => {
    expect(estimateTDEE(log, days, T, bmr).formulaMaint).toBe(Math.round(bmr * 1.05));
  });
});

describe("운영자·옛 프로필은 그대로", () => {
  it("makeDayTargets: calc 를 안 주거나 null 이면 calcTargets·restTargets 와 같다", () => {
    const bodyLog = [{ date: "2026-12-03", weight: 73.4 }];
    for (const extra of [{}, { calc: null }, { calc: friendCalc({ name: "옛", height: 178, age: 42 }) }]) {
      const T = makeDayTargets({ bodyLog, height: 178, age: 42, tdeeHistory: [{ from: "2026-12-10", adjust: 40 }], ...extra });
      expect(T("cut", "2026-12-20")).toEqual(calcTargets(73.4, 178, 42, "cut", 40));
      expect(T("maintain", "2026-12-05")).toEqual(calcTargets(73.4, 178, 42, "maintain", 0));
      expect(T("rest", "2026-12-20")).toEqual(restTargets(73.4));
    }
  });
});

describe("AI 공유 글", () => {
  const rest = { dayType: "rest", meals: [{ n: "밥", k: 1436, p: 80, c: 150, f: 40, serving: 1, hour: 12 }], exercises: [] };
  const text = (user) => {
    const dayTargets = makeDayTargets({ bodyLog: [], fallbackWeight: 55, height: user.height, age: user.age, calc: friendCalc(user) });
    return buildAnalysisPackage({ allDays: { "2026-12-19": rest }, bodyLog: [], user, mode: "cut", targets: dayTargets("cut", "2026-12-20"), dayTargets }, { start: "2026-12-01", end: "2026-12-20" }, "2026-12-20");
  };
  it("친구: 휴식일도 평소 목표로 판정하고, 1,675 와 75kg 이 나오지 않는다", () => {
    const t = text({ ...F55, isOwner: false });
    expect(t).toContain("키 160cm · 나이 30 · 여성 · 가입 때 적은 체중 55kg");
    expect(t).toContain("목표 1,435kcal · P88 C172 F44");
    expect(t).toContain("휴식일(😴 표시): 평소 감량 목표 그대로 · 운동 반영 없음");
    expect(t).toMatch(/12-19 .*1435 {2}✗\(\+1\) 😴/);
    expect(t).not.toMatch(/1,?675|75kg/);
  });
  it("운영자: 휴식일 줄과 프로필 줄이 예전 글자 그대로", () => {
    const t = text({ name: "예시", height: 178, age: 42, isOwner: true });
    expect(t).toContain("- 휴식일(😴 표시): 목표 1,675kcal 고정 · 운동 반영 없음 (운동 300kcal 초과 기록 시 훈련일 기준으로 자동 복귀)");
    expect(t).toContain("- 키 178cm · 나이 42\n");
    expect(t).toMatch(/12-19 .*1675 {2}✓ 😴/);
  });
});

describe("백업 복원의 프로필 (restoreProfile)", () => {
  const legacy = { name: "옛", height: 178, age: 42 };
  it("운영자·옛 프로필은 백업 그대로", () => {
    expect(restoreProfile(legacy, legacy, true)).toBe(legacy);
    expect(restoreProfile(F55, M80, true)).toBe(M80);
    expect(restoreProfile({ ...legacy, age: 41 }, legacy)).toBe(legacy);
  });
  it("친구: 표시가 없거나 깨진 백업이면 계산에 쓰는 값은 지금 것을 지킨다", () => {
    for (const bad of [legacy, { ...M80, sex: "?" }]) {
      const r = restoreProfile(F55, bad);
      expect(r.name).toBe(bad.name);
      expect(friendTargets(55, r)).toEqual(friendTargets(55, F55));
      expect(planState(r)).toBe("std");
    }
  });
  it("친구: 온전한 백업은 백업 값으로", () => { expect(restoreProfile(F55, M80)).toBe(M80); });
  it("동의 기록은 백업이 아니라 지금 계정의 것을 지킨다. 운영자는 백업 그대로", () => {
    const consent = { v: 1, at: "2026-12-29T00:00:00.000Z" }, other = { v: 9, at: "x" };
    expect(restoreProfile({ ...F55, consent }, M80)).toEqual({ ...M80, consent });
    expect(restoreProfile({ ...legacy, consent }, { ...legacy, consent: other })).toEqual({ ...legacy, consent });
    expect(restoreProfile({ ...F55, consent }, legacy).consent).toEqual(consent);
    expect(restoreProfile({ ...legacy, consent }, M80, true)).toBe(M80);
  });
  it("옛 프로필에 깨진 표시가 든 백업은 넣지 않는다", () => { expect(restoreProfile(legacy, { ...M80, sex: "?" })).toBe(legacy); });
});
